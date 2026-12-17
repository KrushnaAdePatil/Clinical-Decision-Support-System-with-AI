"""Redraw the Evaluation page charts in the web app's colours and font.

Reads the saved test results (models/metrics.json); runs no model. Writes frontend/img/figures/*.png,
which the Evaluation page shows. The figures in docs/figures (written by ml/evaluate.py) are not touched.

    python scripts/draw_ui_figures.py
"""
import json
import tempfile
from pathlib import Path

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib import font_manager
from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "frontend" / "img" / "figures"
XRAY, FINAL, OTHER, TEXT, MUTED, GRID = "#9aa6af", "#0d5c6e", "#d5dbdf", "#121619", "#6f7a83", "#e2e5e7"


def use_plex():
    """matplotlib cannot read .woff2, so the app's IBM Plex files are converted to temporary .ttf files."""
    tmp = Path(tempfile.mkdtemp())
    for weight in ("400", "500"):
        font = TTFont(ROOT / "frontend" / "fonts" / f"ibm-plex-sans-{weight}.woff2")
        font.flavor = None
        font.save(tmp / f"plex-{weight}.ttf")
        font_manager.fontManager.addfont(str(tmp / f"plex-{weight}.ttf"))
    plt.rcParams.update({
        "font.family": "IBM Plex Sans", "font.size": 10, "text.color": TEXT,
        "axes.labelcolor": MUTED, "xtick.color": MUTED, "ytick.color": MUTED,
        "axes.edgecolor": GRID, "axes.titleweight": 500, "axes.titlesize": 11.5,
        "axes.titlelocation": "left", "axes.titlepad": 14, "axes.titlecolor": TEXT,
        "legend.frameon": False, "figure.dpi": 150,
    })


def tidy(ax, grid_axis="y"):
    ax.spines[["top", "right", "left"]].set_visible(False)
    ax.tick_params(length=0)
    ax.grid(axis=grid_axis, color=GRID, linewidth=.8)
    ax.set_axisbelow(True)


def main():
    use_plex()
    OUT.mkdir(parents=True, exist_ok=True)
    m = json.loads((ROOT / "models" / "metrics.json").read_text())
    c = m["conditions"]

    # 1. macro AUROC by condition, with 95% CI
    names = ["symptoms_only", "xray_only", "xray_shuffled", "xray_symptoms"]
    labels = ["Symptoms only", "X-ray only", "X-ray + shuffled\nsymptoms (control)", "X-ray + symptoms"]
    vals = [c[n]["macro_auroc"] for n in names]
    err = [[v - c[n]["macro_auroc_ci95"][0] for v, n in zip(vals, names)],
           [c[n]["macro_auroc_ci95"][1] - v for v, n in zip(vals, names)]]
    fig, ax = plt.subplots(figsize=(7, 4))
    ax.bar(labels, vals, width=.56, yerr=err, capsize=3, color=[OTHER, XRAY, OTHER, FINAL],
           error_kw={"ecolor": TEXT, "elinewidth": .9})
    for i, v in enumerate(vals):
        ax.text(i, v + .013, f"{v:.3f}", ha="center", fontsize=10, color=TEXT, weight=500)
    ax.set_ylim(.5, max(vals) + .06)
    ax.set_ylabel("Macro AUROC, test set")
    ax.set_title("Adding symptoms to the X-ray model  ·  95% CI, patient bootstrap")
    tidy(ax)
    fig.tight_layout()
    fig.savefig(OUT / "auroc_by_condition.png")
    plt.close(fig)

    # 2. per-disease AUROC, X-ray only vs X-ray + symptoms (dumbbell)
    a, b = c["xray_only"]["per_class_auroc"], c["xray_symptoms"]["per_class_auroc"]
    order = sorted(a, key=lambda k: b[k] - a[k], reverse=True)
    fig, ax = plt.subplots(figsize=(7, 5.6))
    for i, k in enumerate(order):
        ax.plot([a[k], b[k]], [i, i], color=GRID, linewidth=3, solid_capstyle="round", zorder=1)
    ax.scatter([a[k] for k in order], range(len(order)), s=38, color=XRAY, label="X-ray only", zorder=2)
    ax.scatter([b[k] for k in order], range(len(order)), s=38, color=FINAL, label="X-ray + symptoms", zorder=3)
    for i, k in enumerate(order):
        ax.text(b[k] + .008, i, f"+{b[k] - a[k]:.3f}", va="center", fontsize=8.5, color=MUTED)
    ax.set_yticks(range(len(order)), [k.replace("_", " ") for k in order])
    ax.invert_yaxis()
    ax.set_xlim(.6, 1.0)
    ax.set_xlabel("AUROC, test set")
    ax.set_title("Per-disease AUROC, sorted by gain from symptoms")
    ax.legend(loc="lower right", ncols=2, fontsize=9)
    tidy(ax, "x")
    fig.tight_layout()
    fig.savefig(OUT / "auroc_per_disease.png")
    plt.close(fig)

    # 3. missing-answer curve
    curve = m["missing_symptom_curve"]
    xs = [p["missing_rate"] * 100 for p in curve]
    fig, ax = plt.subplots(figsize=(6.4, 3.9))
    ax.axhline(c["xray_only"]["macro_auroc"], color=XRAY, ls=(0, (4, 3)), linewidth=1.4, label="X-ray only")
    ax.plot(xs, [p["macro_auroc"] for p in curve], marker="o", markersize=5, linewidth=2, color=FINAL, label="X-ray + symptoms")
    ax.set_xlabel("Symptom answers unknown (%)")
    ax.set_ylabel("Macro AUROC, test set")
    ax.set_title("As answers go missing, accuracy falls back towards the X-ray alone")
    ax.legend(fontsize=9)
    tidy(ax)
    fig.tight_layout()
    fig.savefig(OUT / "missing_symptoms_curve.png")
    plt.close(fig)
    print("wrote", ", ".join(p.name for p in sorted(OUT.glob("*.png"))))


if __name__ == "__main__":
    main()
