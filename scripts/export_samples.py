"""Copy the app's example X-rays (one test image per disease, plus one normal) into samples/,
so a fresh clone without the Dataset/ folder still has examples to try. Run from the repository root:
    python scripts/export_samples.py
"""

import csv
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "backend"))
sys.path.insert(0, str(ROOT / "ml"))

SRC = ROOT / "Dataset" / "cache224"
DST = ROOT / "samples"


def main():
    import app  # noqa: E402  (loads the engine; uses Dataset/cache224 when it exists)
    files = {s["file"] for s in app.SAMPLES}
    DST.mkdir(exist_ok=True)
    for name in ("manifest.csv", "normals.csv"):
        with open(SRC / name, newline="") as f:
            reader = csv.DictReader(f)
            rows = [r for r in reader if r["file"] in files]
            fields = reader.fieldnames
        with open(DST / name, "w", newline="") as f:
            w = csv.DictWriter(f, fieldnames=fields)
            w.writeheader()
            w.writerows(rows)
    for rel in files:
        (DST / rel).parent.mkdir(parents=True, exist_ok=True)
        shutil.copy(SRC / rel, DST / rel)
    print(f"{len(files)} examples -> {DST}")


if __name__ == "__main__":
    main()
