"""Normal-vs-abnormal layer ("is there any finding at all?").

The 13-disease X-ray model was trained only on abnormal X-rays, so it cannot say a chest is normal.
This adds a separate, small layer ON TOP of it, without changing it:

  1. X-ray gate: logistic regression on the X-ray model's pooled image features (the 1024 numbers its
     classifier already uses). The 13-disease model is frozen, so its outputs, results and speed are
     unchanged; the gate costs one extra dot product per X-ray.
  2. Gate + symptoms: logistic regression on [gate log-odds, 17 symptom answers]. Normal patients get
     symptoms from the same simulator with no disease, i.e. only background rates (e.g. smokers).

Data (scripts/prepare_normals.py adds NIH "No Finding" images to Dataset/cache224/normals.csv):
  - Training pool: abnormal images the X-ray model never trained on (image_val + fusion splits) and the
    normal images of non-test patients. Abnormal image_train images are excluded because the frozen
    model has seen them, which would make "seen before" look like "abnormal".
  - Test: Kaggle test images (abnormal) + normal images from the SAME patient-ID range (same acquisition
    era). Normals from other eras are left out of the test set: an early check showed the image features
    can partly tell scan eras apart, so an era mismatch would inflate the result. Never used for fitting.
  - The gate + symptoms model is trained on out-of-fold gate outputs (5-fold, grouped by patient).

Writes models/normal_gate.json and models/normal_metrics.json. Run from the repository root:
  python ml/train_normal.py
"""

import csv
import json
import sys
import time
from pathlib import Path

import numpy as np
import torch
from PIL import Image
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import roc_auc_score
from sklearn.model_selection import GroupKFold

sys.path.insert(0, str(Path(__file__).resolve().parent))
from image_model import CLASSES, load_image_model, to_model_input  # noqa: E402
from symptoms import SYMPTOM_IDS, simulate  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
MODELS = ROOT / "models"
C_GRID = [0.0003, 0.001, 0.003, 0.01, 0.03]
BOOTSTRAP = 500
# "Likely normal" is only shown when confident: the cut-off is chosen on the training pool so that
# at most this share of ABNORMAL X-rays would be labelled normal. Missing a finding is the costly error.
MAX_ABNORMAL_CALLED_NORMAL = 0.02


def patient_of(f):
    return Path(f).name.split("_")[0]


def logistic(C):
    return LogisticRegression(alpha=1.0 / C, max_iter=5000)


@torch.no_grad()
def extract(model, files, cache, device, batch=64):
    feats, logits = [], []
    for i in range(0, len(files), batch):
        imgs = np.stack([np.asarray(Image.open(cache / f).convert("L")) for f in files[i:i + batch]])
        x = to_model_input(torch.from_numpy(imgs).to(device))
        with torch.autocast(device.type, dtype=torch.float16, enabled=device.type == "cuda"):
            lg, ft = model.forward_with_features(x)
        feats.append(ft.float().cpu().numpy())
        logits.append(lg.float().cpu().numpy())
    return np.concatenate(feats), np.concatenate(logits)


def bootstrap_auc(y, score, groups, seed=0, n=BOOTSTRAP):
    rng = np.random.default_rng(seed)
    pats = np.unique(groups)
    idx_by = {p: np.flatnonzero(groups == p) for p in pats}
    vals = []
    for _ in range(n):
        idx = np.concatenate([idx_by[p] for p in rng.choice(pats, len(pats))])
        if len(np.unique(y[idx])) == 2:
            vals.append(roc_auc_score(y[idx], score[idx]))
    return [float(np.percentile(vals, 2.5)), float(np.percentile(vals, 97.5))]


def at_threshold(y, p, t=0.5):
    pred = p >= t
    return {"threshold": t,
            "sensitivity_normal": float((pred & (y == 1)).sum() / max(1, (y == 1).sum())),
            "specificity_normal": float((~pred & (y == 0)).sum() / max(1, (y == 0).sum())),
            "accuracy": float((pred == (y == 1)).mean())}


def main():
    t0 = time.time()
    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    model = load_image_model(MODELS / "image_model.pth", device)
    cache = ROOT / "Dataset" / f"cache{model.image_size}"
    splits = json.loads((MODELS / "splits.json").read_text())
    with open(cache / "normals.csv", newline="") as f:
        normals = list(csv.DictReader(f))

    pool_files = splits["image_val"] + splits["fusion"] + [r["file"] for r in normals if r["split"] != "test"]
    test_ids = [int(patient_of(f)) for f in splits["test"]]
    lo, hi = min(test_ids), max(test_ids)
    era_excluded = [r["file"] for r in normals if r["split"] == "test" and not lo <= int(r["patient"]) <= hi]
    test_files = splits["test"] + [r["file"] for r in normals if r["split"] == "test" and lo <= int(r["patient"]) <= hi]
    normal_set = {r["file"] for r in normals}
    y_pool = np.array([f in normal_set for f in pool_files], dtype=int)
    y_test = np.array([f in normal_set for f in test_files], dtype=int)
    g_pool = np.array([patient_of(f) for f in pool_files])
    g_test = np.array([patient_of(f) for f in test_files])
    print(f"pool: {len(pool_files)} images ({y_pool.sum()} normal), test: {len(test_files)} ({y_test.sum()} normal), "
          f"patients overlapping pool/test: {len(set(g_pool) & set(g_test))}", flush=True)

    F_pool, L_pool = extract(model, pool_files, cache, device)
    F_test, L_test = extract(model, test_files, cache, device)
    mu, sd = F_pool.mean(0), F_pool.std(0) + 1e-6
    Z_pool, Z_test = (F_pool - mu) / sd, (F_test - mu) / sd
    print(f"features extracted in {time.time() - t0:.0f}s", flush=True)

    # 1. X-ray gate: choose C by grouped 5-fold CV; also keep out-of-fold scores for step 2.
    folds = list(GroupKFold(n_splits=5).split(Z_pool, y_pool, g_pool))
    cv = {}
    oof_by_c = {}
    for C in C_GRID:
        oof = np.zeros(len(y_pool))
        for tr, va in folds:
            oof[va] = logistic(C).fit(Z_pool[tr], y_pool[tr]).decision_function(Z_pool[va])
        cv[C] = roc_auc_score(y_pool, oof)
        oof_by_c[C] = oof
        print(f"  gate C={C}: CV AUROC {cv[C]:.4f}", flush=True)
    # Baseline: the 13 disease logits only (does the frozen classifier already know "normal"?)
    oof13 = np.zeros(len(y_pool))
    for tr, va in folds:
        oof13[va] = logistic(1.0).fit(L_pool[tr], y_pool[tr]).decision_function(L_pool[va])
    cv_logits13 = roc_auc_score(y_pool, oof13)
    print(f"  baseline (13 disease logits only): CV AUROC {cv_logits13:.4f}", flush=True)

    best_c = max(cv, key=cv.get)
    gate = logistic(best_c).fit(Z_pool, y_pool)
    gate_test = gate.decision_function(Z_test)
    oof_gate = oof_by_c[best_c]

    # 2. Gate + symptoms (trained on out-of-fold gate scores, so it never sees in-sample gate outputs).
    pool_labels = np.zeros((len(pool_files), len(CLASSES)), dtype=np.float32)
    test_labels = np.zeros((len(test_files), len(CLASSES)), dtype=np.float32)
    io = np.load(MODELS / "image_outputs.npz", allow_pickle=True)
    label_of = {}
    for part in ("fusion", "test"):
        for f, y in zip(io[f"{part}_files"], io[f"{part}_labels"]):
            label_of[str(f)] = y
    with open(cache / "manifest.csv", newline="") as f:  # image_val labels
        for r in csv.DictReader(f):
            label_of.setdefault(r["file"], np.array([int(r[c]) for c in CLASSES], dtype=np.float32))
    for i, f in enumerate(pool_files):
        if f not in normal_set:
            pool_labels[i] = label_of[f]
    for i, f in enumerate(test_files):
        if f not in normal_set:
            test_labels[i] = label_of[f]
    S_pool = simulate(pool_labels, pool_files)
    S_test = simulate(test_labels, test_files)
    X_pool = np.column_stack([oof_gate, S_pool])
    X_test = np.column_stack([gate_test, S_test])
    fused = logistic(1.0).fit(X_pool, y_pool)
    p_fused = fused.predict_proba(X_test)[:, 1]
    p_pool = fused.predict_proba(X_pool)[:, 1]
    cut = float(np.quantile(p_pool[y_pool == 0], 1 - MAX_ABNORMAL_CALLED_NORMAL))
    p_gate = 1 / (1 + np.exp(-gate_test))

    # Controls: shuffled symptoms, and symptoms alone.
    rng = np.random.default_rng(0)
    p_shuf = fused.predict_proba(np.column_stack([gate_test, S_test[rng.permutation(len(S_test))]]))[:, 1]
    p_symp = logistic(1.0).fit(S_pool, y_pool).predict_proba(S_test)[:, 1]

    auc = lambda p: float(roc_auc_score(y_test, p))  # noqa: E731
    metrics = {
        "task": "normal (NIH 'No Finding') vs abnormal (any of the 13 findings)",
        "pool_images": len(pool_files), "pool_normal": int(y_pool.sum()),
        "test_images": len(test_files), "test_normal": int(y_test.sum()),
        "test_patients": int(len(np.unique(g_test))),
        "patients_overlapping_pool_and_test": len(set(g_pool) & set(g_test)),
        "test_patient_id_range": [lo, hi], "normals_excluded_from_test_other_era": len(era_excluded),
        "gate_C": best_c, "gate_cv_auroc": {str(k): round(v, 4) for k, v in cv.items()},
        "baseline_13_logits_cv_auroc": round(cv_logits13, 4),
        "test": {
            "xray_only": {"auroc": auc(p_gate), "ci95": bootstrap_auc(y_test, p_gate, g_test), **at_threshold(y_test, p_gate)},
            "xray_symptoms": {"auroc": auc(p_fused), "ci95": bootstrap_auc(y_test, p_fused, g_test), **at_threshold(y_test, p_fused)},
            "xray_symptoms_at_app_cutoff": at_threshold(y_test, p_fused, cut),
            "xray_shuffled_symptoms": {"auroc": auc(p_shuf)},
            "symptoms_only": {"auroc": auc(p_symp)},
        },
        "bootstrap_resamples": BOOTSTRAP,
    }
    gain = []
    pats = np.unique(g_test)
    idx_by = {p: np.flatnonzero(g_test == p) for p in pats}
    for _ in range(BOOTSTRAP):
        idx = np.concatenate([idx_by[p] for p in rng.choice(pats, len(pats))])
        gain.append(roc_auc_score(y_test[idx], p_fused[idx]) - roc_auc_score(y_test[idx], p_gate[idx]))
    metrics["test"]["gain"] = {"auroc": auc(p_fused) - auc(p_gate),
                               "ci95": [float(np.percentile(gain, 2.5)), float(np.percentile(gain, 97.5))]}

    (MODELS / "normal_gate.json").write_text(json.dumps({
        "description": "normal-vs-abnormal layer on the frozen X-ray model's pooled features; see ml/train_normal.py",
        "image_model_features": int(F_pool.shape[1]),
        "feature_mean": mu.tolist(), "feature_std": sd.tolist(),
        "gate": {"coef": gate.coef_[0].tolist(), "intercept": float(gate.intercept_[0])},
        "fusion": {"w_gate": float(fused.coef_[0][0]), "w_symptom": fused.coef_[0][1:].tolist(),
                   "intercept": float(fused.intercept_[0]), "symptoms": SYMPTOM_IDS,
                   "feature_means": X_pool.mean(0).tolist()},
        "pool_normal_fraction": float(y_pool.mean()),
        "likely_normal_cutoff": cut,
        "max_abnormal_called_normal": MAX_ABNORMAL_CALLED_NORMAL,
    }))
    (MODELS / "normal_metrics.json").write_text(json.dumps(metrics, indent=1))
    t = metrics["test"]
    print(f"\nTEST normal-vs-abnormal AUROC: X-ray only {t['xray_only']['auroc']:.4f} {t['xray_only']['ci95']}"
          f" | + symptoms {t['xray_symptoms']['auroc']:.4f} {t['xray_symptoms']['ci95']}"
          f" | gain {t['gain']['auroc']:+.4f} {t['gain']['ci95']}"
          f" | shuffled {t['xray_shuffled_symptoms']['auroc']:.4f} | symptoms only {t['symptoms_only']['auroc']:.4f}")
    print(f"app cut-off {cut:.3f}: {t['xray_symptoms_at_app_cutoff']}")
    print(f"at 0.5: X-ray only {t['xray_only']} \n        + symptoms {t['xray_symptoms']}")
    print(f"done in {time.time() - t0:.0f}s")


if __name__ == "__main__":
    main()
