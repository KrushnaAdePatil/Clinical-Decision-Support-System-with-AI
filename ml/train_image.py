"""Stage 1: train the X-ray-only model (ResNet-18, 13 diseases, multi-label).

Data: Dataset/cache<size> (made by scripts/preprocess_cache.py --size <size>).
The Kaggle *train* split is divided BY PATIENT into three parts:
  image_train 60%  -> trains this model
  image_val   10%  -> picks the best epoch
  fusion      30%  -> never seen here; Stage 3 trains the symptom-fusion model on it
The Kaggle *test* split is not touched until Stage 4 (ml/evaluate.py).

Run from the repository root, e.g.:
  python ml/train_image.py --arch resnet18 --epochs 6 --lr 1e-4 --tag resnet18_v2
"""

import argparse
import csv
import json
import random
import sys
import time
from pathlib import Path

import numpy as np
import torch
import torch.nn as nn
from PIL import Image
from sklearn.metrics import roc_auc_score
from torch.utils.data import DataLoader, Dataset
from torchvision.transforms import v2

sys.path.insert(0, str(Path(__file__).resolve().parent))
from image_model import CLASSES, build_image_model, to_model_input  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
CACHE = ROOT / "Dataset" / "cache224"  # replaced by cache<size> in main()
MODELS = ROOT / "models"
SEED = 42
SPLIT_FRACTIONS = {"image_train": 0.60, "image_val": 0.10, "fusion": 0.30}


def read_manifest():
    with open(CACHE / "manifest.csv", newline="") as f:
        return list(csv.DictReader(f))


def make_patient_splits(rows):
    """Deterministic patient-level split of the Kaggle train split."""
    patients = sorted({r["patient"] for r in rows if r["split"] == "train"})
    random.Random(SEED).shuffle(patients)
    n = len(patients)
    n_train = round(n * SPLIT_FRACTIONS["image_train"])
    n_val = round(n * SPLIT_FRACTIONS["image_val"])
    groups = {
        "image_train": set(patients[:n_train]),
        "image_val": set(patients[n_train:n_train + n_val]),
        "fusion": set(patients[n_train + n_val:]),
    }
    out = {name: [] for name in groups}
    out["test"] = []
    for r in rows:
        if r["split"] == "test":
            out["test"].append(r)
        else:
            for name, pats in groups.items():
                if r["patient"] in pats:
                    out[name].append(r)
    return out


def load_images(rows):
    """Whole split into memory as uint8 (N, size, size)."""
    images = np.stack([np.asarray(Image.open(CACHE / r["file"]).convert("L")) for r in rows])
    labels = np.array([[int(r[c]) for c in CLASSES] for r in rows], dtype=np.float32)
    return torch.from_numpy(images), torch.from_numpy(labels)


class TensorImages(Dataset):
    def __init__(self, images, labels, augment):
        self.images, self.labels = images, labels
        # Mild geometric jitter only. No horizontal flip: the heart is on the
        # left, and flipping would corrupt cardiomegaly/laterality cues.
        self.augment = v2.RandomAffine(degrees=7, translate=(0.05, 0.05), scale=(0.92, 1.08)) if augment else None

    def __len__(self):
        return len(self.labels)

    def __getitem__(self, i):
        img = self.images[i].unsqueeze(0)  # (1, H, W) uint8
        if self.augment is not None:
            img = self.augment(img)
        return img, self.labels[i]


@torch.no_grad()
def predict(model, loader, device):
    model.eval()
    probs, targets = [], []
    for imgs, labels in loader:
        x = to_model_input(imgs.to(device, non_blocking=True))
        with torch.autocast(device.type, dtype=torch.float16, enabled=device.type == "cuda"):
            logits = model(x)
        probs.append(torch.sigmoid(logits.float()).cpu())
        targets.append(labels)
    return torch.cat(targets).numpy(), torch.cat(probs).numpy()


def per_class_auroc(y_true, y_prob):
    return {c: float(roc_auc_score(y_true[:, i], y_prob[:, i])) for i, c in enumerate(CLASSES)
            if len(np.unique(y_true[:, i])) == 2}


def parse_args():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--arch", default="resnet18", choices=["resnet18", "densenet121", "xrv-chex", "xrv-mimic_ch"])
    p.add_argument("--epochs", type=int, default=12)
    p.add_argument("--lr", type=float, default=3e-4)
    p.add_argument("--weight-decay", type=float, default=1e-4)
    p.add_argument("--dropout", type=float, default=0.0)
    p.add_argument("--batch-size", type=int, default=64)
    p.add_argument("--size", type=int, default=224, help="image size; needs Dataset/cache<size>")
    p.add_argument("--tag", required=True, help="output names: models/image_model_<tag>.pth")
    return p.parse_args()


def main():
    args = parse_args()
    global CACHE
    CACHE = ROOT / "Dataset" / f"cache{args.size}"
    EPOCHS, BATCH_SIZE, LR = args.epochs, args.batch_size, args.lr
    random.seed(SEED); np.random.seed(SEED); torch.manual_seed(SEED)
    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    print(f"Device: {device}" + (f" ({torch.cuda.get_device_name(0)})" if device.type == "cuda" else ""), flush=True)

    splits = make_patient_splits(read_manifest())
    MODELS.mkdir(exist_ok=True)
    (MODELS / "splits.json").write_text(json.dumps(
        {name: sorted({r["file"] for r in rows}) for name, rows in splits.items()}, indent=1))
    for name, rows in splits.items():
        print(f"  {name:12s} {len(rows):6d} images  {len({r['patient'] for r in rows}):5d} patients", flush=True)

    t0 = time.time()
    train_x, train_y = load_images(splits["image_train"])
    val_x, val_y = load_images(splits["image_val"])
    print(f"Loaded images in {time.time() - t0:.0f}s", flush=True)

    pin = device.type == "cuda"
    train_loader = DataLoader(TensorImages(train_x, train_y, augment=True), batch_size=BATCH_SIZE,
                              shuffle=True, num_workers=6, pin_memory=pin, drop_last=True, persistent_workers=True)
    val_loader = DataLoader(TensorImages(val_x, val_y, augment=False), batch_size=128,
                            num_workers=2, pin_memory=pin)

    model = build_image_model(args.arch, pretrained=True, dropout=args.dropout).to(device).to(memory_format=torch.channels_last)
    criterion = nn.BCEWithLogitsLoss()
    optimizer = torch.optim.AdamW(model.parameters(), lr=LR, weight_decay=args.weight_decay)
    scheduler = torch.optim.lr_scheduler.OneCycleLR(optimizer, max_lr=LR, epochs=EPOCHS,
                                                    steps_per_epoch=len(train_loader), pct_start=0.15)
    scaler = torch.amp.GradScaler(enabled=device.type == "cuda")

    history, best_auc = [], -1.0
    checkpoint = MODELS / f"image_model_{args.tag}.pth"
    for epoch in range(1, EPOCHS + 1):
        start = time.time()
        model.train()
        running, seen = 0.0, 0
        for imgs, labels in train_loader:
            x = to_model_input(imgs.to(device, non_blocking=True)).contiguous(memory_format=torch.channels_last)
            labels = labels.to(device, non_blocking=True)
            optimizer.zero_grad(set_to_none=True)
            with torch.autocast(device.type, dtype=torch.float16, enabled=device.type == "cuda"):
                loss = criterion(model(x), labels)
            scaler.scale(loss).backward()
            scaler.step(optimizer)
            scaler.update()
            scheduler.step()
            running += loss.item() * len(labels)
            seen += len(labels)

        y_true, y_prob = predict(model, val_loader, device)
        aucs = per_class_auroc(y_true, y_prob)
        macro = float(np.mean(list(aucs.values())))
        history.append({"epoch": epoch, "train_loss": running / seen, "val_macro_auroc": macro})
        flag = ""
        if macro > best_auc:
            best_auc = macro
            torch.save({"state_dict": model.state_dict(), "classes": CLASSES, "epoch": epoch,
                        "arch": args.arch, "dropout": args.dropout, "format": "wrapped", "image_size": args.size,
                        "val_macro_auroc": macro, "val_per_class_auroc": aucs}, checkpoint)
            flag = "  <- best, saved"
        print(f"Epoch {epoch:2d}/{EPOCHS}  train_loss={running / seen:.4f}  val_macro_AUROC={macro:.4f}"
              f"  ({time.time() - start:.0f}s){flag}", flush=True)

    best = max(history, key=lambda h: h["val_macro_auroc"])
    (MODELS / f"image_training_{args.tag}.json").write_text(json.dumps({
        "model": f"{args.arch}, 13 sigmoid outputs",
        "weight_decay": args.weight_decay, "dropout": args.dropout, "image_size": args.size,
        "train_images": len(train_y), "val_images": len(val_y),
        "epochs": EPOCHS, "batch_size": BATCH_SIZE, "max_lr": LR,
        "best_epoch": best["epoch"], "best_val_macro_auroc": best["val_macro_auroc"],
        "history": history, "trained": time.strftime("%Y-%m-%d %H:%M:%S"),
    }, indent=2))
    print(f"Best epoch {best['epoch']}: val macro AUROC {best['val_macro_auroc']:.4f} -> {checkpoint}")


if __name__ == "__main__":
    main()
