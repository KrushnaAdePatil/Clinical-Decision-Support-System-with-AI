"""Stage 4: final evaluation on the held-out Kaggle TEST split (4,572 images,
1,623 patients). No model was trained or selected on these images.

Conditions compared
  xray_only          X-ray model alone (sigmoid of its logits)
  xray_symptoms      fusion model: X-ray + simulated symptoms   <- the system
  xray_shuffled      fusion model, symptoms shuffled between patients
                     (control: if the gain disappears, it comes from the
                     symptom information, not from extra model capacity)
  symptoms_only      logistic regression on symptoms alone (trained on the
                     fusion split), to show symptoms alone are not enough
Robustness checks
  perturbed_table    test symptoms drawn from a randomly perturbed copy
                     (+/-30%) of the symptom table; fusion model unchanged
  missing curve      AUROC as 0% ... 100% of symptom answers are unknown

Confidence intervals: 95% patient-level bootstrap (resampling patients).

Outputs: models/metrics.json, docs/results.md, docs/figures/*.png
Run from the repository root:  python ml/evaluate.py
"""

import json
import sys
import time
from pathlib import Path

import numpy as np
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import roc_auc_score

sys.path.insert(0, str(Path(__file__).resolve().parent))
from fusion_runtime import FusionModel, sigmoid  # noqa: E402
from image_model import CLASSES  # noqa: E402
from symptoms import MISSING_RATE, perturbed_table, simulate  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
MODELS, DOCS = ROOT / "models", ROOT / "docs"
FIGS = DOCS / "figures"
N_BOOT = 500
SEED = 42


# ---------------------------------------------------------------- metrics
def per_class_auroc(Y, P):
    return np.array([roc_auc_score(Y[:, d], P[:, d]) for d in range(Y.shape[1])])


def top_k_hit(Y, P, k):
    """Share of images where at least one true disease is among the top-k predictions."""
    top = np.argsort(-P, axis=1)[:, :k]
    return float(np.mean([Y[i, top[i]].any() for i in range(len(Y))]))


def summary(Y, P):
    auc = per_class_auroc(Y, P)
    return {"macro_auroc": float(auc.mean()), "per_class_auroc": dict(zip(CLASSES, auc.round(4).tolist())),
            "top1_hit": top_k_hit(Y, P, 1), "top3_hit": top_k_hit(Y, P, 3)}


def bootstrap(Y, preds, patients, n=N_BOOT):
    """Patient-level bootstrap of macro AUROC for each condition and of the
    paired difference (xray_symptoms - xray_only)."""
    rng = np.random.default_rng(SEED)
    uniq = np.unique(patients)
    rows_of = {p: np.where(patients == p)[0] for p in uniq}
    samples = {k: [] for k in preds}
    diffs = []
    for _ in range(n):
        idx = np.concatenate([rows_of[p] for p in rng.choice(uniq, size=len(uniq), replace=True)])
        if (Y[idx].sum(0) == 0).any():
            continue
        vals = {k: per_class_auroc(Y[idx], P[idx]).mean() for k, P in preds.items()}
        for k, v in vals.items():
            samples[k].append(v)
        diffs.append(vals["xray_symptoms"] - vals["xray_only"])
    ci = lambda a: [float(np.percentile(a, 2.5)), float(np.percentile(a, 97.5))]
    return {k: ci(v) for k, v in samples.items()}, ci(diffs)


# ---------------------------------------------------------------- figures
def make_figures(res, missing_curve):
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt

    FIGS.mkdir(parents=True, exist_ok=True)
    blue, orange, grey = "#2563eb", "#ea580c", "#9ca3af"

    # 1. macro AUROC by condition, with 95% CI
    names = ["symptoms_only", "xray_only", "xray_shuffled", "xray_symptoms"]
    labels = ["Symptoms\nonly", "X-ray\nonly", "X-ray +\nshuffled symptoms", "X-ray +\nsymptoms"]
    vals = [res["conditions"][n]["macro_auroc"] for n in names]
    lo = [vals[i] - res["conditions"][n]["macro_auroc_ci95"][0] for i, n in enumerate(names)]
    hi = [res["conditions"][n]["macro_auroc_ci95"][1] - vals[i] for i, n in enumerate(names)]
    fig, ax = plt.subplots(figsize=(7, 4))
    ax.bar(labels, vals, yerr=[lo, hi], capsize=4, color=[grey, blue, grey, orange])
    for i, v in enumerate(vals):
        ax.text(i, v + 0.012, f"{v:.3f}", ha="center", fontsize=10)
    ax.set_ylim(0.5, max(vals) + 0.06)
    ax.set_ylabel("Macro AUROC (test set)")
    ax.set_title("Adding symptoms to the X-ray model (95% CI, patient bootstrap)")
    ax.spines[["top", "right"]].set_visible(False)
    fig.tight_layout()
    fig.savefig(FIGS / "auroc_by_condition.png", dpi=150)
    plt.close(fig)

    # 2. per-disease AUROC, X-ray only vs X-ray + symptoms
    a = res["conditions"]["xray_only"]["per_class_auroc"]
    b = res["conditions"]["xray_symptoms"]["per_class_auroc"]
    order = sorted(CLASSES, key=lambda c: b[c] - a[c], reverse=True)
    y = np.arange(len(order))
    fig, ax = plt.subplots(figsize=(7, 5.5))
    ax.barh(y + 0.2, [a[c] for c in order], height=0.4, color=blue, label="X-ray only")
    ax.barh(y - 0.2, [b[c] for c in order], height=0.4, color=orange, label="X-ray + symptoms")
    ax.set_yticks(y, [f"{c.replace('_', ' ')} (+{b[c] - a[c]:.3f})" for c in order])
    ax.invert_yaxis()
    ax.set_xlim(0.5, 1.0)
    ax.set_xlabel("AUROC (test set)")
    ax.set_title("Per-disease AUROC, sorted by gain from symptoms")
    ax.legend(loc="lower right")
    ax.spines[["top", "right"]].set_visible(False)
    fig.tight_layout()
    fig.savefig(FIGS / "auroc_per_disease.png", dpi=150)
    plt.close(fig)

    # 3. missing-symptom robustness curve
    xs = [m * 100 for m, _ in missing_curve]
    fig, ax = plt.subplots(figsize=(6, 3.8))
    ax.plot(xs, [v for _, v in missing_curve], marker="o", color=orange, label="X-ray + symptoms")
    ax.axhline(res["conditions"]["xray_only"]["macro_auroc"], color=blue, ls="--", label="X-ray only")
    ax.set_xlabel("Symptom answers unknown (%)")
    ax.set_ylabel("Macro AUROC (test set)")
    ax.set_title("Graceful degradation as symptom answers go missing")
    ax.legend()
    ax.spines[["top", "right"]].set_visible(False)
    fig.tight_layout()
    fig.savefig(FIGS / "missing_symptoms_curve.png", dpi=150)
    plt.close(fig)


# ---------------------------------------------------------------- report
def write_markdown(res, missing_curve):
    c = res["conditions"]
    lines = [
        "# Test-set results (Stage 4)",
        "",
        f"Held-out Kaggle test split: {res['test_images']} images, {res['test_patients']} patients. "
        "No model was trained or selected on these images. Symptoms are SIMULATED from the true labels "
        "(see `docs/symptom_table.md`), so the size of the symptom gain depends on that model; it shows the "
        "fusion method works, not clinical accuracy on real patients. 95% confidence intervals use a "
        f"patient-level bootstrap ({N_BOOT} resamples).",
        "",
        "## Main comparison",
        "",
        "| Condition | Macro AUROC (95% CI) | Top-1 hit | Top-3 hit |",
        "|---|---|---|---|",
    ]
    names = {"xray_only": "X-ray only", "xray_symptoms": "**X-ray + symptoms (the system)**",
             "xray_shuffled": "X-ray + shuffled symptoms (control)", "symptoms_only": "Symptoms only",
             "perturbed_table": "X-ray + symptoms from a perturbed (+/-30%) table"}
    for k, label in names.items():
        r = c[k]
        lines.append(f"| {label} | {r['macro_auroc']:.3f} ({r['macro_auroc_ci95'][0]:.3f}-{r['macro_auroc_ci95'][1]:.3f}) "
                     f"| {r['top1_hit'] * 100:.1f}% | {r['top3_hit'] * 100:.1f}% |")
    d = res["gain_xray_symptoms_minus_xray_only"]
    lines += [
        "",
        f"Gain from symptoms: **{d['macro_auroc']:+.3f}** macro AUROC (95% CI {d['ci95'][0]:+.3f} to {d['ci95'][1]:+.3f}).",
        "",
        "Top-1 hit: the system's highest-ranked disease is one of the image's true labels. "
        "Top-3 hit: at least one true label is in its top three.",
        "",
        "## Per-disease AUROC",
        "",
        "| Disease | X-ray only | X-ray + symptoms | Gain |",
        "|---|---|---|---|",
    ]
    a, b = c["xray_only"]["per_class_auroc"], c["xray_symptoms"]["per_class_auroc"]
    for cl in sorted(CLASSES, key=lambda x: b[x] - a[x], reverse=True):
        lines.append(f"| {cl.replace('_', ' ')} | {a[cl]:.3f} | {b[cl]:.3f} | {b[cl] - a[cl]:+.3f} |")
    lines += ["", "## Missing symptom answers", "", "| Unknown answers | Macro AUROC |", "|---|---|"]
    for m, v in missing_curve:
        lines.append(f"| {m * 100:.0f}% | {v:.3f} |")
    lines += ["", "## Figures", "", "![](figures/auroc_by_condition.png)", "",
              "![](figures/auroc_per_disease.png)", "", "![](figures/missing_symptoms_curve.png)", ""]
    (DOCS / "results.md").write_text("\n".join(lines))


# ---------------------------------------------------------------- main
def main():
    t0 = time.time()
    data = np.load(MODELS / "image_outputs.npz")
    fusion = FusionModel()
    test_files = data["test_files"].tolist()
    Y, img = data["test_labels"], data["test_logits"]
    patients = np.array([f.split("/")[-1].split("_")[0] for f in test_files])
    S = simulate(Y, test_files)

    def fused(S_):
        return sigmoid(fusion.bias + img @ fusion.w_image.T + S_ @ fusion.w_symptom.T)

    # symptoms-only baseline, trained on the fusion split
    fy, ff = data["fusion_labels"], data["fusion_files"].tolist()
    fs = simulate(fy, ff)
    sym_only = np.column_stack([
        LogisticRegression(max_iter=2000).fit(fs, fy[:, d]).predict_proba(S)[:, 1] for d in range(len(CLASSES))])

    shuffled = S[np.random.default_rng(SEED).permutation(len(S))]
    p_table, p_leak = perturbed_table(scale=0.3, seed=7)
    S_pert = simulate(Y, test_files, table=p_table, leak=p_leak)

    preds = {
        "xray_only": sigmoid(img),
        "xray_symptoms": fused(S),
        "xray_shuffled": fused(shuffled),
        "symptoms_only": sym_only,
        "perturbed_table": fused(S_pert),
    }
    cis, diff_ci = bootstrap(Y, preds, patients)
    conditions = {k: {**summary(Y, P), "macro_auroc_ci95": cis[k]} for k, P in preds.items()}

    missing_curve = []
    for rate in (0.0, 0.15, 0.3, 0.5, 0.75, 1.0):
        S_m = simulate(Y, test_files, missing_rate=rate)
        missing_curve.append((rate, float(per_class_auroc(Y, fused(S_m)).mean())))

    res = {
        "evaluated": time.strftime("%Y-%m-%d %H:%M:%S"),
        "image_model": json.loads((MODELS / "image_training.json").read_text())["model"],
        "fusion_model": fusion.cv_macro_auroc and "linear_fusion",
        "test_images": len(Y), "test_patients": int(len(np.unique(patients))),
        "symptoms": "simulated (noisy-OR, ml/symptoms.py)", "training_missing_rate": MISSING_RATE,
        "conditions": conditions,
        "gain_xray_symptoms_minus_xray_only": {
            "macro_auroc": conditions["xray_symptoms"]["macro_auroc"] - conditions["xray_only"]["macro_auroc"],
            "ci95": diff_ci},
        "missing_symptom_curve": [{"missing_rate": m, "macro_auroc": v} for m, v in missing_curve],
        "bootstrap_resamples": N_BOOT,
    }
    (MODELS / "metrics.json").write_text(json.dumps(res, indent=2))
    make_figures(res, missing_curve)
    write_markdown(res, missing_curve)

    for k, r in conditions.items():
        print(f"{k:16s} macro AUROC {r['macro_auroc']:.4f}  CI {r['macro_auroc_ci95'][0]:.4f}-{r['macro_auroc_ci95'][1]:.4f}"
              f"  top1 {r['top1_hit'] * 100:.1f}%  top3 {r['top3_hit'] * 100:.1f}%")
    g = res["gain_xray_symptoms_minus_xray_only"]
    print(f"gain {g['macro_auroc']:+.4f}  CI {g['ci95'][0]:+.4f} to {g['ci95'][1]:+.4f}")
    print("missing curve:", [(m, round(v, 4)) for m, v in missing_curve])
    print(f"done in {time.time() - t0:.0f}s -> models/metrics.json, docs/results.md, docs/figures/")


if __name__ == "__main__":
    main()
