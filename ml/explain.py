"""SHAP and LIME explanations (Grad-CAM is in xai.py).

SHAP (Lundberg & Lee, 2017) on the FUSION model
  For a linear model f(x) = b + sum_i w_i x_i, the SHAP value of input i with
  independent ("interventional") features is exactly
        phi_i = w_i * (x_i - E[x_i])
  where E[x_i] is its average over the fusion training data. The values are
  exact (no sampling) and satisfy  base + sum_i phi_i = f(x), with
  base = f(E[x]) = the log-odds for an "average patient". We report them in
  log-odds (additive) and show the final probabilities.
  Inputs: 13 X-ray model outputs + 17 symptom answers.

LIME (Ribeiro et al., 2016) on the X-RAY model
  The 224x224 image is split into a GRID x GRID set of regions. We draw
  N_SAMPLES random on/off patterns; "off" regions are replaced by a heavily
  blurred copy of the image (removing local detail while keeping overall
  brightness). The X-ray model scores every perturbed image, and a weighted
  ridge regression of the disease logit on the on/off pattern gives each
  region's weight: positive = supports the disease, negative = contradicts it.
  R^2 of that fit is reported as a fidelity check (how well the simple
  explanation reproduces the model locally).
"""

import base64
from io import BytesIO

import numpy as np
import torch
from PIL import Image, ImageFilter
from sklearn.linear_model import Ridge

from image_model import CLASSES, to_model_input
from symptoms import SYMPTOMS

GRID = 7
N_SAMPLES = 200
BATCH = 50


# ------------------------------------------------------------------ SHAP
def shap_fusion(fusion, image_logits, symptom_vec, disease):
    d = CLASSES.index(disease)
    n = len(CLASSES)
    x = np.concatenate([np.asarray(image_logits, dtype=float), np.asarray(symptom_vec, dtype=float)])
    w = np.concatenate([fusion.w_image[d], fusion.w_symptom[d]])
    mu = fusion.feature_means
    phi = w * (x - mu)
    base = float(fusion.bias[d] + w @ mu)
    final = base + float(phi.sum())

    items = []
    for i, v in enumerate(phi):
        if i < n:
            name = f"X-ray score: {CLASSES[i].replace('_', ' ')}"
            group = "xray"
        else:
            s = fusion.symptoms[i - n]
            ans = "yes" if x[i] > 0 else "no" if x[i] < 0 else "unknown"
            name = f"{SYMPTOMS[s][0]} = {ans}"
            group = "symptom"
        items.append({"feature": name, "group": group, "shap": round(float(v), 4)})
    items.sort(key=lambda it: -abs(it["shap"]))

    sig = lambda z: 1 / (1 + np.exp(-z))
    xray_total = float(phi[:n].sum())
    symptom_total = float(phi[n:].sum())
    return {
        "disease": disease,
        "base_log_odds": round(base, 4), "final_log_odds": round(final, 4),
        "base_probability": round(float(sig(base)) * 100, 1),
        "final_probability": round(float(sig(final)) * 100, 1),
        "xray_total": round(xray_total, 4), "symptom_total": round(symptom_total, 4),
        "additivity_error": float(abs(base + phi.sum() - final)),
        "items": items,
    }


# ------------------------------------------------------------------ LIME
REGION_ROWS = ["top", "upper", "upper-middle", "middle", "lower-middle", "lower", "bottom"]
REGION_COLS = ["far right", "right", "right-centre", "centre", "left-centre", "left", "far left"]  # patient's side


@torch.no_grad()
def lime_image(model, gray: np.ndarray, disease: str, device, seed=0):
    rng = np.random.default_rng(seed)
    d = CLASSES.index(disease)
    h, w = gray.shape
    blurred = np.asarray(Image.fromarray(gray).filter(ImageFilter.GaussianBlur(12)), dtype=np.uint8)
    cell_h, cell_w = h // GRID, w // GRID
    n_regions = GRID * GRID

    masks = rng.integers(0, 2, size=(N_SAMPLES, n_regions)).astype(np.float32)
    masks[0] = 1.0  # the unperturbed image
    model.eval()
    scores = []
    for start in range(0, N_SAMPLES, BATCH):
        batch = []
        for m in masks[start:start + BATCH]:
            keep = np.kron(m.reshape(GRID, GRID), np.ones((cell_h, cell_w)))
            keep = np.pad(keep, ((0, h - keep.shape[0]), (0, w - keep.shape[1])), mode="edge")
            batch.append(np.where(keep > 0, gray, blurred))
        x = to_model_input(torch.from_numpy(np.stack(batch).astype(np.uint8))).to(device)
        scores.append(model(x)[:, d].float().cpu().numpy())
    y = np.concatenate(scores)

    # weight samples by closeness to the original image (fraction of regions kept)
    distance = 1 - masks.mean(axis=1)
    sample_weight = np.exp(-(distance ** 2) / 0.25 ** 2)
    reg = Ridge(alpha=1.0).fit(masks, y, sample_weight=sample_weight)
    weights = reg.coef_.reshape(GRID, GRID)
    r2 = float(reg.score(masks, y, sample_weight=sample_weight))

    order = np.argsort(-np.abs(reg.coef_))[:5]
    regions = [{"region": f"{REGION_ROWS[i // GRID]} {REGION_COLS[i % GRID]}",
                "weight": round(float(reg.coef_[i]), 4),
                "effect": "supports" if reg.coef_[i] > 0 else "contradicts"} for i in order]
    return {"disease": disease, "png": _lime_overlay(gray, weights), "r2": round(r2, 3),
            "regions": regions, "grid": GRID, "samples": N_SAMPLES}


def _lime_overlay(gray, weights, size=448):
    base = np.asarray(Image.fromarray(gray).convert("RGB").resize((size, size)), dtype=np.float32)
    scale = np.abs(weights).max() or 1.0
    cell = size // GRID
    out = base.copy()
    for r in range(GRID):
        for c in range(GRID):
            v = weights[r, c] / scale
            if abs(v) < 0.15:
                continue
            color = np.array([34, 197, 94]) if v > 0 else np.array([239, 68, 68])
            a = 0.55 * abs(v)
            out[r * cell:(r + 1) * cell, c * cell:(c + 1) * cell] = (
                out[r * cell:(r + 1) * cell, c * cell:(c + 1) * cell] * (1 - a) + color * a)
    img = Image.fromarray(out.astype(np.uint8))
    buf = BytesIO()
    img.save(buf, format="PNG")
    return "data:image/png;base64," + base64.b64encode(buf.getvalue()).decode()
