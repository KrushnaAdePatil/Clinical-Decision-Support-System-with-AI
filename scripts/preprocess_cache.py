"""Resize the Kaggle NIH XRays folders once to SIZE px JPEGs (default 224) and write a
multi-label manifest (an image copied into several disease folders gets
several labels). Training reads only this cache, which keeps CPU epochs fast."""
import argparse, csv, sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
from PIL import Image

ap = argparse.ArgumentParser()
ap.add_argument("src", nargs="?", default="/home/the_dev_monarch/Pictures/archive/XRays", help="folder with train/ and test/")
ap.add_argument("--size", type=int, default=224)
ARGS = ap.parse_args()
SRC = Path(ARGS.src)
ROOT = Path(__file__).resolve().parent.parent
DST = ROOT / "Dataset" / f"cache{ARGS.size}"
CLASSES = ["Atelectasis", "Cardiomegaly", "Consolidation", "Edema", "Effusion", "Emphysema",
           "Fibrosis", "Infiltration", "Mass", "Nodule", "Pleural_Thickening", "Pneumonia", "Pneumothorax"]

def convert(job):
    src, dst = job
    if not dst.exists():
        with Image.open(src) as im:
            im.convert("L").resize((ARGS.size, ARGS.size), Image.Resampling.BILINEAR).save(dst, quality=92)
    return dst.name

def main():
    rows, jobs = {}, []
    for split in ("train", "test"):
        (DST / split).mkdir(parents=True, exist_ok=True)
        for c in CLASSES:
            for p in sorted((SRC / split / c).glob("*.png")):
                key = (split, p.name)
                if key not in rows:
                    rows[key] = set()
                    jobs.append((p, DST / split / (p.stem + ".jpg")))
                rows[key].add(c)
    with ProcessPoolExecutor() as ex:
        for i, _ in enumerate(ex.map(convert, jobs, chunksize=64), 1):
            if i % 1000 == 0:
                print(f"{i}/{len(jobs)}", flush=True)
    with open(DST / "manifest.csv", "w", newline="") as f:
        w = csv.writer(f)
        w.writerow(["split", "file", "patient"] + CLASSES)
        for (split, name), labels in sorted(rows.items()):
            w.writerow([split, f"{split}/{Path(name).stem}.jpg", name.split("_")[0]] + [int(c in labels) for c in CLASSES])
    print("done", len(rows), "images")

if __name__ == "__main__":
    main()
