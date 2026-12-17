"""Runtime for the normal-vs-abnormal layer trained by ml/train_normal.py (models/normal_gate.json).

  gate log-odds  = w · standardised(pooled X-ray features) + b      (X-ray alone)
  final log-odds = w_gate · gate + w_symptom · answers + b'         (with symptoms)

Optional: if models/normal_gate.json does not exist, the app works exactly as before.
"""

import json
from pathlib import Path

import numpy as np

from fusion_runtime import sigmoid
from symptoms import SYMPTOMS

MODELS = Path(__file__).resolve().parent.parent / "models"
DEFAULT_CUTOFF = 0.5  # used only if the model file has no tuned cut-off


class NormalGate:
    def __init__(self, path=MODELS / "normal_gate.json"):
        cfg = json.loads(Path(path).read_text())
        self.mean = np.array(cfg["feature_mean"])
        self.std = np.array(cfg["feature_std"])
        self.w = np.array(cfg["gate"]["coef"])
        self.b = float(cfg["gate"]["intercept"])
        f = cfg["fusion"]
        self.w_gate = float(f["w_gate"])
        self.w_symptom = np.array(f["w_symptom"])
        self.b_fused = float(f["intercept"])
        self.symptoms = f["symptoms"]
        self.feature_means = np.array(f["feature_means"])  # SHAP baseline: [gate, 17 symptoms]
        # "No significant abnormality" only above this (tuned so few abnormal X-rays are called normal).
        self.cutoff = float(cfg.get("likely_normal_cutoff", DEFAULT_CUTOFF))

    def gate_logit(self, features) -> float:
        """X-ray-only log-odds that the X-ray is normal, from the image model's pooled features."""
        return float(self.w @ ((np.asarray(features, dtype=float) - self.mean) / self.std) + self.b)

    def assess(self, gate_logit: float, symptom_vec) -> dict:
        s = np.asarray(symptom_vec, dtype=float)
        x = np.concatenate([[gate_logit], s])
        w = np.concatenate([[self.w_gate], self.w_symptom])
        final_logit = float(w @ x + self.b_fused)
        p_final = float(sigmoid(final_logit))
        # Exact SHAP of this linear model (log-odds), relative to the average training patient.
        phi = w * (x - self.feature_means)
        items = [{"feature": "X-ray appearance", "shap": round(float(phi[0]), 4)}]
        for j, sid in enumerate(self.symptoms):
            if s[j] != 0 and abs(phi[j + 1]) >= 0.01:
                items.append({"feature": f"{SYMPTOMS[sid][0]} = {'yes' if s[j] > 0 else 'no'}", "shap": round(float(phi[j + 1]), 4)})
        items.sort(key=lambda i: -abs(i["shap"]))
        return {
            "xray": round(float(sigmoid(gate_logit)) * 100, 1),
            "final": round(p_final * 100, 1),
            "likely_normal": p_final >= self.cutoff,
            "xray_likely_normal": float(sigmoid(gate_logit)) >= self.cutoff,
            "threshold": round(self.cutoff * 100, 1),
            "shap": items[:6],
        }
