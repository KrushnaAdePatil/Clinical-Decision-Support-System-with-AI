"""Stage 3a: run the trained X-ray model over the fusion split and the test split
and save its 13 logits per image to models/image_outputs.npz.

With ensemble members (image_model.ENSEMBLE_EXTRAS) the saved logits are the average of the main
model and the extras, each reading the cache made at its own training size (as the app does).

The fusion split was never used to train or select the X-ray model, so these
outputs are as honest as the X-ray model's outputs on a new patient.

Run from the repository root:  python ml/extract_image_outputs.py
"""

import csv
import json
import sys
from pathlib import Path

import numpy as np
import torch
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent))
from image_model import CLASSES, load_extra_models, load_image_model, to_model_input  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
MODELS = ROOT / "models"


@torch.no_grad()
def main():
    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    models = [load_image_model(MODELS / "image_model.pth", device)] + load_extra_models(MODELS, device)
    for m in models:
        print(f"model at {m.image_size} px, reading Dataset/cache{m.image_size}")
    splits = json.loads((MODELS / "splits.json").read_text())
    labels_csv = ROOT / "Dataset" / f"cache{models[0].image_size}" / "manifest.csv"
    manifest = {r["file"]: r for r in csv.DictReader(open(labels_csv, newline=""))}

    out = {"ensemble_size": np.array(len(models))}
    for split in ("fusion", "test"):
        files = splits[split]
        member_logits = []
        for m in models:
            cache = ROOT / "Dataset" / f"cache{m.image_size}"
            logits = []
            for i in range(0, len(files), 128):
                batch = np.stack([np.asarray(Image.open(cache / f).convert("L")) for f in files[i:i + 128]])
                logits.append(m(to_model_input(torch.from_numpy(batch).to(device))).float().cpu().numpy())
            member_logits.append(np.concatenate(logits))
        out[f"{split}_files"] = np.array(files)
        out[f"{split}_logits"] = np.mean(member_logits, axis=0)
        out[f"{split}_logits_main"] = member_logits[0]  # main model alone, for comparison
        out[f"{split}_labels"] = np.array([[int(manifest[f][c]) for c in CLASSES] for f in files], dtype=np.float32)
        print(f"{split}: {len(files)} images, {len(models)} model(s)", flush=True)
    np.savez_compressed(MODELS / "image_outputs.npz", **out)
    print("saved models/image_outputs.npz")


if __name__ == "__main__":
    main()
