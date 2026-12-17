"""Load the trained fusion model (models/fusion_model.json) and run it.

The fusion model is a per-disease logistic regression:
    logit_d = b_d + sum_k a_dk * image_logit_k + sum_s w_ds * symptom_s
with symptom_s = +1 present, -1 absent, 0 unknown.

Because it is linear in log-odds, each symptom's effect on disease d is exactly
w_ds * symptom_s, so the explanations below are exact, not approximations.
"""

import json
from pathlib import Path

import numpy as np

MODELS = Path(__file__).resolve().parent.parent / "models"


def sigmoid(z):
    return 1.0 / (1.0 + np.exp(-z))


class FusionModel:
    def __init__(self, path=MODELS / "fusion_model.json"):
        cfg = json.loads(Path(path).read_text())
        self.classes = cfg["classes"]
        self.symptoms = cfg["symptoms"]
        n = len(self.classes)
        coef = np.array(cfg["linear_fusion"]["coef"])
        self.w_image = coef[:, :n]          # (13, 13)
        self.w_symptom = coef[:, n:]        # (13, 17)
        self.bias = np.array(cfg["linear_fusion"]["intercept"])
        self.cv_macro_auroc = cfg.get("cv_macro_auroc", {})
        # SHAP baseline: average of each input over the fusion training data.
        self.feature_means = np.array(cfg["feature_means"]) if "feature_means" in cfg else np.zeros(coef.shape[1])

    def image_part(self, image_logits):
        """Log-odds from the X-ray alone (plus bias), before any symptom."""
        return self.bias + self.w_image @ np.asarray(image_logits, dtype=float)

    def predict(self, image_logits, symptom_vec):
        """Final probability per disease."""
        return sigmoid(self.image_part(image_logits) + self.w_symptom @ np.asarray(symptom_vec, dtype=float))

    def symptom_contributions(self, image_logits, symptom_vec):
        """For each answered symptom and each disease: change in probability
        (percentage points) caused by that answer, versus answering 'unknown'."""
        symptom_vec = np.asarray(symptom_vec, dtype=float)
        full = self.predict(image_logits, symptom_vec)
        out = []
        for j, s in enumerate(self.symptoms):
            if symptom_vec[j] == 0:
                continue
            without = symptom_vec.copy()
            without[j] = 0.0
            delta = full - self.predict(image_logits, without)
            out.append({
                "symptom": s,
                "answer": "yes" if symptom_vec[j] > 0 else "no",
                "log_odds": {c: float(self.w_symptom[d, j] * symptom_vec[j]) for d, c in enumerate(self.classes)},
                "delta_points": {c: float(delta[d] * 100) for d, c in enumerate(self.classes)},
            })
        return out
