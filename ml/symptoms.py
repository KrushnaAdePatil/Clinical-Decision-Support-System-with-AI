"""Stage 2: simulated clinical cohort (symptoms for each X-ray).

WHY THIS EXISTS
The NIH ChestX-ray14 images come with disease labels only, no symptoms. To
train and evaluate an image + symptom model we attach a SIMULATED symptom
profile to every image, generated from its true labels. Results obtained with
these symptoms show that the fusion method works; they are not evidence of
clinical accuracy on real patients. Report them as a "simulated clinical cohort".

GENERATIVE MODEL (noisy-OR, as in the QMR-DT diagnostic network)
For a patient with disease set D, symptom s is present with probability
    P(s | D) = 1 - (1 - leak_s) * prod_{d in D} (1 - P(s | d))
where leak_s is the background rate (the symptom occurs for an unrelated
reason) and P(s | d) is the chance that disease d alone produces s.
Each answer is then independently "unknown" with probability MISSING_RATE.

The P(s | d) values below are approximate, literature-informed estimates chosen
by hand for this prototype. They were then CALIBRATED: the first draft let
symptoms alone reach a macro AUROC of 0.825, higher than the X-ray model, which
is unrealistic. All P(s|d) were halved and all background rates doubled, which
brings symptoms-only to about 0.65 (5-fold logistic regression on the fusion
split), below the X-ray model. Symptoms are therefore a weaker, complementary
signal, and most of them are shared by several diseases.
ml/evaluate.py also tests the fusion model on symptoms drawn from a randomly
perturbed copy of this table, to check the gain does not depend on exact values.

ENCODING for the fusion model: +1 present, -1 absent, 0 unknown.
"""

import hashlib

import numpy as np

from image_model import CLASSES

# id -> (short label for the UI, longer description)
SYMPTOMS = {
    "fever":              ("Fever", "Temperature of 38 °C or more"),
    "productive_cough":   ("Productive cough", "Cough bringing up sputum"),
    "dry_cough":          ("Dry cough", "Persistent cough without sputum"),
    "acute_dyspnea":      ("Breathlessness, recent", "Shortness of breath that began within the last 2 weeks"),
    "chronic_dyspnea":    ("Breathlessness, long-standing", "Shortness of breath worsening over months"),
    "orthopnea":          ("Breathless lying flat", "Needs to sit up or use extra pillows to breathe"),
    "leg_swelling":       ("Leg swelling", "Swollen ankles or legs (peripheral oedema)"),
    "pleuritic_pain":     ("Chest pain on breathing", "Sharp pain on deep breath or cough"),
    "sudden_chest_pain":  ("Sudden chest pain", "Abrupt one-sided chest pain with breathlessness"),
    "hemoptysis":         ("Coughing up blood", "Blood in sputum"),
    "weight_loss":        ("Weight loss", "Unintentional, more than 5% in 6 months"),
    "night_sweats":       ("Night sweats", "Drenching sweats at night"),
    "wheezing":           ("Wheezing", "Whistling sound when breathing out"),
    "smoking":            ("Smoking history", "Current or former smoker, 10+ pack-years"),
    "asbestos":           ("Asbestos exposure", "Occupational dust or asbestos exposure"),
    "recent_surgery":     ("Recent surgery / bed rest", "Surgery or immobility in the last 4 weeks"),
    "chest_trauma":       ("Chest injury", "Recent blow or injury to the chest"),
}
SYMPTOM_IDS = list(SYMPTOMS)

# Background (leak) rate in this hospital population, without a listed disease cause.
LEAK = {
    "fever": 0.16, "productive_cough": 0.20, "dry_cough": 0.24, "acute_dyspnea": 0.16,
    "chronic_dyspnea": 0.20, "orthopnea": 0.08, "leg_swelling": 0.12, "pleuritic_pain": 0.10,
    "sudden_chest_pain": 0.06, "hemoptysis": 0.04, "weight_loss": 0.10, "night_sweats": 0.10,
    "wheezing": 0.16, "smoking": 0.50, "asbestos": 0.06, "recent_surgery": 0.16,
    "chest_trauma": 0.06,
}

# P(symptom | disease alone). Unlisted pairs are 0 (only the leak applies).
P_SYMPTOM_GIVEN_DISEASE = {
    "Pneumonia": {"fever": 0.375, "productive_cough": 0.325, "dry_cough": 0.075, "acute_dyspnea": 0.3, "pleuritic_pain": 0.175, "night_sweats": 0.075, "hemoptysis": 0.025},
    "Consolidation": {"fever": 0.275, "productive_cough": 0.25, "acute_dyspnea": 0.225, "pleuritic_pain": 0.125},
    "Infiltration": {"fever": 0.2, "productive_cough": 0.175, "dry_cough": 0.125, "acute_dyspnea": 0.2},
    "Edema": {"acute_dyspnea": 0.325, "chronic_dyspnea": 0.1, "orthopnea": 0.3, "leg_swelling": 0.275, "productive_cough": 0.075},
    "Cardiomegaly": {"chronic_dyspnea": 0.225, "orthopnea": 0.175, "leg_swelling": 0.2},
    "Effusion": {"acute_dyspnea": 0.225, "chronic_dyspnea": 0.1, "pleuritic_pain": 0.15, "leg_swelling": 0.1, "fever": 0.1, "weight_loss": 0.05},
    "Pneumothorax": {"sudden_chest_pain": 0.375, "acute_dyspnea": 0.35, "chest_trauma": 0.1, "smoking": 0.225},
    "Atelectasis": {"recent_surgery": 0.225, "acute_dyspnea": 0.15, "fever": 0.075},
    "Emphysema": {"chronic_dyspnea": 0.375, "smoking": 0.4, "wheezing": 0.225, "productive_cough": 0.2, "weight_loss": 0.075},
    "Fibrosis": {"chronic_dyspnea": 0.35, "dry_cough": 0.325, "asbestos": 0.05},
    "Mass": {"weight_loss": 0.2, "hemoptysis": 0.125, "smoking": 0.35, "night_sweats": 0.075, "dry_cough": 0.175},
    "Nodule": {"smoking": 0.25, "hemoptysis": 0.025, "weight_loss": 0.04},
    "Pleural_Thickening": {"asbestos": 0.175, "chronic_dyspnea": 0.15, "pleuritic_pain": 0.05},
}

MISSING_RATE = 0.15
BASE_SEED = 2026


def table_matrix(table=None, leak=None):
    """(n_classes, n_symptoms) matrix of P(s|d) and (n_symptoms,) leak vector."""
    table = table or P_SYMPTOM_GIVEN_DISEASE
    leak = leak or LEAK
    m = np.array([[table.get(c, {}).get(s, 0.0) for s in SYMPTOM_IDS] for c in CLASSES])
    return m, np.array([leak[s] for s in SYMPTOM_IDS])


def perturbed_table(scale=0.3, seed=7):
    """Copy of the table with every probability multiplied by a random factor in
    [1 - scale, 1 + scale]. Used to test robustness to the hand-chosen values."""
    rng = np.random.default_rng(seed)
    jitter = lambda p: float(np.clip(p * rng.uniform(1 - scale, 1 + scale), 0.0, 0.95))
    table = {d: {s: jitter(p) for s, p in row.items()} for d, row in P_SYMPTOM_GIVEN_DISEASE.items()}
    leak = {s: jitter(p) for s, p in LEAK.items()}
    return table, leak


def _image_rng(file_key: str, seed: int):
    digest = hashlib.sha256(f"{seed}:{file_key}".encode()).digest()
    return np.random.default_rng(int.from_bytes(digest[:8], "little"))


def simulate(labels: np.ndarray, file_keys, seed=BASE_SEED, table=None, leak=None,
             missing_rate=MISSING_RATE) -> np.ndarray:
    """labels: (N, 13) multi-hot. Returns (N, n_symptoms) in {+1, -1, 0}.
    Each image's draw depends only on its file name and seed, so it is reproducible."""
    p_sd, p_leak = table_matrix(table, leak)
    out = np.zeros((len(labels), len(SYMPTOM_IDS)), dtype=np.float32)
    for i, (y, key) in enumerate(zip(labels, file_keys)):
        rng = _image_rng(key, seed)
        not_caused = (1 - p_leak) * np.prod(np.where(y[:, None] > 0, 1 - p_sd, 1.0), axis=0)
        present = rng.random(len(SYMPTOM_IDS)) < (1 - not_caused)
        known = rng.random(len(SYMPTOM_IDS)) >= missing_rate
        out[i] = np.where(known, np.where(present, 1.0, -1.0), 0.0)
    return out


def encode(answers: dict) -> np.ndarray:
    """UI answers {symptom_id: True/False/None} -> model vector. Missing ids = unknown."""
    v = np.zeros(len(SYMPTOM_IDS), dtype=np.float32)
    for i, s in enumerate(SYMPTOM_IDS):
        a = answers.get(s)
        v[i] = 0.0 if a is None else (1.0 if a else -1.0)
    return v


def table_markdown() -> str:
    """The probability table as Markdown, for the project report."""
    head = "| Symptom | Background | " + " | ".join(c.replace("_", " ") for c in CLASSES) + " |"
    sep = "|" + "---|" * (len(CLASSES) + 2)
    rows = [head, sep]
    for s in SYMPTOM_IDS:
        cells = [f"{P_SYMPTOM_GIVEN_DISEASE[c][s]:.3f}".rstrip("0") if s in P_SYMPTOM_GIVEN_DISEASE.get(c, {}) else "–"
                 for c in CLASSES]
        rows.append(f"| {SYMPTOMS[s][0]} | {LEAK[s]:.2f} | " + " | ".join(cells) + " |")
    return "\n".join(rows)
