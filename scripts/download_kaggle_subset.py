"""Download a deterministic, class-balanced subset of the public Kaggle data.

This is a small-workstation bootstrap; use the complete dataset for final
research evaluation. Files are downloaded individually so the full archive is
never stored or extracted at once.
"""

import argparse
import json
import random
import shutil
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path
from urllib.parse import quote, urlencode
from urllib.request import Request, urlopen

OWNER = "animeshshedge"
SLUG = "chest-x-rays-of-14-common-disease"
API_ROOT = f"https://www.kaggle.com/api/v1/datasets"
CLASSES = [
    "Atelectasis", "Cardiomegaly", "Consolidation", "Edema", "Effusion",
    "Emphysema", "Fibrosis", "Infiltration", "Mass", "Nodule",
    "Pleural_Thickening", "Pneumonia", "Pneumothorax",
]


def get_json(url):
    request = Request(url, headers={"User-Agent": "PulmoSight research demo"})
    with urlopen(request, timeout=45) as response:
        return json.load(response)


def list_files():
    cache = Path("/tmp/pulmosight-kaggle-manifest.json")
    if cache.is_file():
        print("Using cached Kaggle file manifest", flush=True)
        return json.loads(cache.read_text())
    files, token, page = [], None, 0
    while True:
        params = {"pageSize": 200}
        if token:
            params["pageToken"] = token
        url = f"{API_ROOT}/list/{OWNER}/{SLUG}?{urlencode(params)}"
        data = get_json(url)
        files.extend(data.get("datasetFiles", []))
        page += 1
        token = data.get("nextPageTokenNullable")
        print(f"Read Kaggle manifest page {page}: {len(files)} entries", flush=True)
        if not token:
            cache.write_text(json.dumps(files))
            return files


def select_files(files, train_per_class, test_per_class):
    by_split_class = {split: {label: [] for label in CLASSES} for split in ("train", "test")}
    for item in files:
        name = item.get("name", "")
        parts = name.split("/")
        if len(parts) != 4 or parts[0] != "XRays" or parts[1] not in by_split_class:
            continue
        if parts[2] in by_split_class[parts[1]] and parts[3].lower().endswith((".png", ".jpg", ".jpeg")):
            by_split_class[parts[1]][parts[2]].append(item)

    selected_names = {"train": set(), "test": set()}
    rng = random.Random(42)
    for split, limit in (("train", train_per_class), ("test", test_per_class)):
        for label in CLASSES:
            rows = sorted(by_split_class[split][label], key=lambda row: row["name"])
            rng.shuffle(rows)
            chosen = rows[:limit]
            selected_names[split].update(Path(row["name"]).name for row in chosen)
            print(f"{split}/{label}: selected {len(chosen)} of {len(rows)}", flush=True)

    # Keep other directory copies of a selected study so repeated images
    # become multi-hot targets in ml/train.py.
    selected = {"train": [], "test": []}
    for split in selected:
        for label in CLASSES:
            for row in by_split_class[split][label]:
                if Path(row["name"]).name in selected_names[split]:
                    selected[split].append(row)
    return selected


def download_one(item, destination):
    relative = item["name"]
    target = destination / relative
    if target.is_file() and target.stat().st_size == item.get("totalBytes"):
        return 0
    target.parent.mkdir(parents=True, exist_ok=True)
    url = f"{API_ROOT}/download/{OWNER}/{SLUG}/{quote(relative, safe='')}"
    error = None
    for attempt in range(4):
        try:
            request = Request(url, headers={"User-Agent": "PulmoSight research demo"})
            with urlopen(request, timeout=90) as response:
                data = response.read()
            if item.get("totalBytes") and len(data) != item["totalBytes"]:
                raise ValueError(f"size mismatch for {relative}: got {len(data)} bytes")
            temp = target.with_suffix(target.suffix + ".part")
            temp.write_bytes(data)
            temp.replace(target)
            return len(data)
        except Exception as exc:  # retry transient Kaggle failures
            error = exc
            time.sleep(1 + attempt)
    raise RuntimeError(f"Could not download {relative}: {error}")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--train-per-class", type=int, default=250)
    parser.add_argument("--test-per-class", type=int, default=50)
    parser.add_argument("--output", type=Path, default=Path("Dataset"))
    parser.add_argument("--max-gb", type=float, default=1.8)
    parser.add_argument("--workers", type=int, default=4)
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()

    selected = select_files(list_files(), args.train_per_class, args.test_per_class)
    items = selected["train"] + selected["test"]
    groups = {}
    for item in items:
        groups.setdefault(Path(item["name"]).name, []).append(item)
    unique_items = [group[0] for group in groups.values()]
    expected = sum(item.get("totalBytes", 0) for item in unique_items)
    print(f"Selected {len(items)} label entries for {len(unique_items)} unique images; "
          f"expected download {expected / 1e9:.2f} GB", flush=True)
    if args.dry_run:
        return
    if expected > args.max_gb * 1e9:
        raise SystemExit(f"Refusing download larger than --max-gb={args.max_gb}")

    downloaded = 0
    with ThreadPoolExecutor(max_workers=args.workers) as executor:
        futures = [executor.submit(download_one, item, args.output) for item in unique_items]
        for index, future in enumerate(as_completed(futures), start=1):
            downloaded += future.result()
            if index % 100 == 0 or index == len(futures):
                print(f"Downloaded {index}/{len(futures)} unique images ({downloaded / 1e9:.2f} GB)", flush=True)

    # Recreate folder-based labels without storing multiple copies of the same
    # image. Hard links share the image data while the loader merges label IDs.
    for basename, group in groups.items():
        source = args.output / group[0]["name"]
        for item in group[1:]:
            target = args.output / item["name"]
            target.parent.mkdir(parents=True, exist_ok=True)
            if target.exists():
                continue
            try:
                target.hardlink_to(source)
            except OSError:
                shutil.copy2(source, target)


if __name__ == "__main__":
    main()
