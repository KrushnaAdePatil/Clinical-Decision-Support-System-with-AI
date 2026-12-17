"""Add NIH "No Finding" (normal) chest X-rays to the image cache.

The Kaggle copy we train on has only abnormal X-rays (13 disease folders), so the X-ray model
cannot recognise a normal chest. NIH ChestX-ray14 itself has ~60,000 images labelled "No Finding".
This script reads one NIH image archive (e.g. images_001.zip, ~5,000 images) and the official
label file, keeps the "No Finding" images, resizes them exactly like scripts/preprocess_cache.py and
writes Dataset/cache<size>/normal/*.jpg plus Dataset/cache<size>/normals.csv (split, file, patient).

Splits are by PATIENT and consistent with models/splits.json:
  - a patient already in our data keeps their split (so no test patient's images reach training);
  - a new patient is assigned by a fixed hash of the patient id:
      test 25% | image_train 45% | image_val 7.5% | fusion 22.5%

Usage (from the repository root):
  python scripts/prepare_normals.py ~/Pictures/nih_extra/images_001.zip ~/Pictures/nih_extra/Data_Entry_2017_v2020.csv
"""

import argparse
import csv
import hashlib
import io
import json
import zipfile
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
NEW_PATIENT_SPLITS = [("test", 0.25), ("image_train", 0.45), ("image_val", 0.075), ("fusion", 0.225)]


def patient_of(file_name: str) -> str:
    return Path(file_name).name.split("_")[0]


def hash_split(patient: str) -> str:
    u = int(hashlib.sha256(f"normals:{patient}".encode()).hexdigest()[:8], 16) / 0xFFFFFFFF
    acc = 0.0
    for name, frac in NEW_PATIENT_SPLITS:
        acc += frac
        if u <= acc:
            return name
    return NEW_PATIENT_SPLITS[-1][0]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("zip", type=Path)
    ap.add_argument("labels", type=Path, help="Data_Entry_2017_v2020.csv")
    ap.add_argument("--size", type=int, default=224)
    args = ap.parse_args()

    cache = ROOT / "Dataset" / f"cache{args.size}"
    out_dir = cache / "normal"
    out_dir.mkdir(parents=True, exist_ok=True)

    # Existing patient -> split, from the splits the X-ray model was trained with.
    splits = json.loads((ROOT / "models" / "splits.json").read_text())
    known = {}
    for name, files in splits.items():
        for f in files:
            known[patient_of(f)] = name

    labels = {}
    with open(args.labels, newline="") as f:
        for r in csv.DictReader(f):
            labels[r["Image Index"]] = r

    rows, counts, skipped = [], {}, 0
    with zipfile.ZipFile(args.zip) as z:
        for info in z.infolist():
            name = Path(info.filename).name
            r = labels.get(name)
            if r is None or r["Finding Labels"] != "No Finding":
                continue
            patient = r["Patient ID"].zfill(8)
            split = known.get(patient) or hash_split(patient)
            dst = out_dir / (Path(name).stem + ".jpg")
            try:
                with Image.open(io.BytesIO(z.read(info))) as im:
                    im.convert("L").resize((args.size, args.size), Image.Resampling.BILINEAR).save(dst, quality=92)
            except Exception as e:  # corrupt member: skip, keep going
                print(f"skip {name}: {e}")
                skipped += 1
                continue
            rows.append({"split": split, "file": f"normal/{dst.name}", "patient": patient,
                         "known_patient": int(patient in known), "age": r["Patient Age"], "view": r["View Position"]})
            counts[split] = counts.get(split, 0) + 1

    manifest = cache / "normals.csv"
    existing = []
    if manifest.exists():  # append across several archives, without duplicates
        with open(manifest, newline="") as f:
            existing = [r for r in csv.DictReader(f) if r["file"] not in {x["file"] for x in rows}]
    with open(manifest, "w", newline="") as f:
        w = csv.DictWriter(f, fieldnames=["split", "file", "patient", "known_patient", "age", "view"])
        w.writeheader()
        w.writerows(existing + rows)
    print(f"normal images added: {len(rows)} (skipped {skipped}); by split: {counts}")
    print(f"of which from patients already in our data: {sum(r['known_patient'] for r in rows)}")
    print(f"manifest: {manifest} ({len(existing) + len(rows)} rows)")


if __name__ == "__main__":
    main()
