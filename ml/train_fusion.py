"""Stage 3b: train the X-ray + symptom fusion model.

Data: the 30% "fusion" split (never seen by the X-ray model), with the X-ray
model's 13 logits (models/image_outputs.npz) and simulated symptoms
(ml/symptoms.py). The Kaggle test split is NOT used here.

Candidates, compared by 5-fold patient-grouped cross-validation:
  image_only_lr : logistic regression on the 13 X-ray logits (fair baseline)
  linear_fusion : logistic regression on 13 X-ray logits + 17 symptoms
  mlp_fusion    : 2-layer neural network on the same 30 inputs

The deployed fusion model is linear_fusion unless mlp_fusion beats it by more
than MLP_MARGIN in macro AUROC: the linear model gives exact per-symptom
explanations (contribution = weight x answer in log-odds).

Run from the repository root:  python ml/train_fusion.py
"""

import json
import sys
from pathlib import Path

import numpy as np
import torch
import torch.nn as nn
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import roc_auc_score
from sklearn.model_selection import GroupKFold

sys.path.insert(0, str(Path(__file__).resolve().parent))
from image_model import CLASSES  # noqa: E402
from symptoms import SYMPTOM_IDS, simulate  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
MODELS = ROOT / "models"
MLP_MARGIN = 0.005
SEED = 42
N_IMG = len(CLASSES)


# ---------------------------------------------------------------- models
class LinearFusion:
    """One logistic regression per disease. Inputs: [image logits..., symptoms...]."""

    def __init__(self, C=1.0):
        self.C = C
        self.coef = None
        self.intercept = None

    def fit(self, X, Y):
        self.coef = np.zeros((Y.shape[1], X.shape[1]))
        self.intercept = np.zeros(Y.shape[1])
        for d in range(Y.shape[1]):
            lr = LogisticRegression(alpha=1.0 / self.C, max_iter=2000).fit(X, Y[:, d])
            self.coef[d], self.intercept[d] = lr.coef_[0], lr.intercept_[0]
        return self

    def logits(self, X):
        return X @ self.coef.T + self.intercept

    def predict_proba(self, X):
        return 1 / (1 + np.exp(-self.logits(X)))


class MLP(nn.Module):
    def __init__(self, n_in, n_out, hidden=64):
        super().__init__()
        self.net = nn.Sequential(nn.Linear(n_in, hidden), nn.ReLU(), nn.Dropout(0.2), nn.Linear(hidden, n_out))

    def forward(self, x):
        return self.net(x)


class MLPFusion:
    def __init__(self, steps=400):
        self.steps = steps
        self.net = None

    def fit(self, X, Y):
        torch.manual_seed(SEED)
        self.net = MLP(X.shape[1], Y.shape[1])
        opt = torch.optim.AdamW(self.net.parameters(), lr=3e-3, weight_decay=1e-2)
        x, y = torch.tensor(X, dtype=torch.float32), torch.tensor(Y, dtype=torch.float32)
        self.net.train()
        for _ in range(self.steps):  # full-batch; the split has ~3.5k rows
            opt.zero_grad()
            nn.functional.binary_cross_entropy_with_logits(self.net(x), y).backward()
            opt.step()
        self.net.eval()
        return self

    def predict_proba(self, X):
        with torch.no_grad():
            return torch.sigmoid(self.net(torch.tensor(X, dtype=torch.float32))).numpy()


# ---------------------------------------------------------------- helpers
def macro_auroc(Y, P):
    aucs = [roc_auc_score(Y[:, d], P[:, d]) for d in range(Y.shape[1]) if len(np.unique(Y[:, d])) == 2]
    return float(np.mean(aucs))


def load_fusion_split():
    data = np.load(MODELS / "image_outputs.npz")
    files = data["fusion_files"].tolist()
    Y = data["fusion_labels"]
    S = simulate(Y, files)
    groups = [f.split("/")[-1].split("_")[0] for f in files]
    return data["fusion_logits"], S, Y, groups


def cross_validate(make_model, X, Y, groups):
    P = np.zeros_like(Y)
    for tr, va in GroupKFold(n_splits=5).split(X, Y, groups):
        P[va] = make_model().fit(X[tr], Y[tr]).predict_proba(X[va])
    return macro_auroc(Y, P)


# ---------------------------------------------------------------- main
def main():
    img, S, Y, groups = load_fusion_split()
    X_fused = np.hstack([img, S])
    print(f"fusion split: {len(Y)} images, {len(set(groups))} patients, "
          f"{N_IMG} image inputs + {len(SYMPTOM_IDS)} symptom inputs")

    raw = macro_auroc(Y, 1 / (1 + np.exp(-img)))
    cv = {
        "image_only_raw": raw,
        "image_only_lr": cross_validate(LinearFusion, img, Y, groups),
        "linear_fusion": cross_validate(LinearFusion, X_fused, Y, groups),
        "mlp_fusion": cross_validate(MLPFusion, X_fused, Y, groups),
    }
    for name, auc in cv.items():
        print(f"  5-fold CV macro AUROC  {name:15s} {auc:.4f}")

    use_mlp = cv["mlp_fusion"] > cv["linear_fusion"] + MLP_MARGIN
    chosen = "mlp_fusion" if use_mlp else "linear_fusion"
    print(f"chosen: {chosen}")

    feature_names = [f"image:{c}" for c in CLASSES] + [f"symptom:{s}" for s in SYMPTOM_IDS]
    linear = LinearFusion().fit(X_fused, Y)
    image_lr = LinearFusion().fit(img, Y)
    payload = {
        "chosen": chosen,
        "classes": CLASSES,
        "symptoms": SYMPTOM_IDS,
        "feature_names": feature_names,
        "symptom_encoding": "+1 present, -1 absent, 0 unknown",
        "linear_fusion": {"coef": linear.coef.round(6).tolist(), "intercept": linear.intercept.round(6).tolist()},
        "image_only_lr": {"coef": image_lr.coef.round(6).tolist(), "intercept": image_lr.intercept.round(6).tolist()},
        "cv_macro_auroc": cv,
        # Average of each input over the fusion training data: the SHAP baseline
        # ("an average patient") used by ml/explain.py.
        "feature_means": X_fused.mean(axis=0).round(6).tolist(),
        "train_images": int(len(Y)),
    }
    if use_mlp:
        mlp = MLPFusion().fit(X_fused, Y)
        torch.save(mlp.net.state_dict(), MODELS / "fusion_mlp.pth")
    (MODELS / "fusion_model.json").write_text(json.dumps(payload, indent=1))
    print("saved models/fusion_model.json")


if __name__ == "__main__":
    main()
