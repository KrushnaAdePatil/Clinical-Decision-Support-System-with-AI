"""Stage 3a: run the trained X-ray model over the fusion split and the test split
and save its 13 logits per image to models/image_outputs.npz.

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
from image_model import CLASSES, load_image_model, to_model_input  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
MODELS = ROOT / "models"


@torch.no_grad()
def main():
    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    model = load_image_model(MODELS / "image_model.pth", device)
    cache = ROOT / "Dataset" / f"cache{model.image_size}"
    print(f"image size {model.image_size}, reading {cache}")
    splits = json.loads((MODELS / "splits.json").read_text())
    manifest = {r["file"]: r for r in csv.DictReader(open(CACHE / "manifest.csv", newline=""))}

    out = {}
    for split in ("fusion", "test"):
        files = splits[split]
        logits = []
        for i in range(0, len(files), 128):
            batch = np.stack([np.asarray(Image.open(cache / f).convert("L")) for f in files[i:i + 128]])
            x = to_model_input(torch.from_numpy(batch).to(device))
            logits.append(model(x).float().cpu().numpy())
        out[f"{split}_files"] = np.array(files)
        out[f"{split}_logits"] = np.concatenate(logits)
        out[f"{split}_labels"] = np.array([[int(manifest[f][c]) for c in CLASSES] for f in files], dtype=np.float32)
        print(f"{split}: {len(files)} images", flush=True)
    np.savez_compressed(MODELS / "image_outputs.npz", **out)
    print("saved models/image_outputs.npz")


if __name__ == "__main__":
    main()
