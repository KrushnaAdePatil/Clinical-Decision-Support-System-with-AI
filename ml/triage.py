"""Novelty 3: urgency (triage) indicator.

This is a RULE-BASED indicator, not a learned one. The NIH dataset has no
severity labels, so no model can learn "how severe". Instead we estimate
"how soon should a clinician look at this case", from three things:
  1. how dangerous each disease is if confirmed (DANGER tier below),
  2. how likely it is (the fused probability),
  3. red-flag symptom combinations that are urgent on their own.
Every rule that fires is returned as a human-readable reason.

Levels:  URGENT (same hour) > PRIORITY (same day) > ROUTINE (outpatient).
Thresholds are prototype settings, not validated clinical cut-offs.
"""

LEVELS = ["ROUTINE", "PRIORITY", "URGENT"]

# Danger if confirmed. URGENT: can be immediately life-threatening.
DANGER = {
    "Pneumothorax": "URGENT", "Edema": "URGENT",
    "Pneumonia": "PRIORITY", "Consolidation": "PRIORITY", "Effusion": "PRIORITY",
    "Mass": "PRIORITY", "Atelectasis": "PRIORITY", "Infiltration": "PRIORITY",
    "Cardiomegaly": "ROUTINE", "Nodule": "ROUTINE", "Emphysema": "ROUTINE",
    "Fibrosis": "ROUTINE", "Pleural_Thickening": "ROUTINE",
}
# (danger tier of the disease, probability threshold 0-1, resulting urgency level),
# checked in this order; the first rule that matches a disease applies to it.
PROBABILITY_RULES = [
    ("URGENT", 0.30, "URGENT"),      # e.g. pneumothorax >= 30%  -> URGENT
    ("URGENT", 0.15, "PRIORITY"),    # e.g. pneumothorax 15-30%  -> PRIORITY
    ("PRIORITY", 0.30, "PRIORITY"),  # e.g. pneumonia >= 30%     -> PRIORITY
]

# (required "yes" symptoms, level, reason)
RED_FLAGS = [
    ({"sudden_chest_pain", "acute_dyspnea"}, "URGENT",
     "Sudden chest pain with recent breathlessness: rule out pneumothorax or pulmonary embolism"),
    ({"orthopnea", "acute_dyspnea"}, "PRIORITY",
     "Recent breathlessness that worsens lying flat: possible acute heart failure"),
    ({"hemoptysis"}, "PRIORITY", "Coughing up blood needs same-day assessment"),
    ({"fever", "acute_dyspnea"}, "PRIORITY", "Fever with recent breathlessness: possible severe infection"),
    ({"chest_trauma", "acute_dyspnea"}, "URGENT", "Chest injury with breathlessness"),
]


def _raise(level, new):
    return new if LEVELS.index(new) > LEVELS.index(level) else level


def assess(probabilities: dict, answers: dict) -> dict:
    """probabilities: {disease: 0-1}; answers: {symptom_id: True/False/None}."""
    level, reasons = "ROUTINE", []
    for disease, p in sorted(probabilities.items(), key=lambda kv: -kv[1]):
        tier = DANGER[disease]
        for rule_tier, cut, new_level in PROBABILITY_RULES:
            if tier == rule_tier and p >= cut:
                reasons.append({"level": new_level, "reason":
                                f"{disease.replace('_', ' ')} {p * 100:.0f}% (danger tier {tier}, threshold {cut * 100:.0f}%)"})
                level = _raise(level, new_level)
                break
    yes = {s for s, a in answers.items() if a is True}
    for needed, flag_level, text in RED_FLAGS:
        if needed <= yes:
            reasons.append({"level": flag_level, "reason": f"Red flag: {text}"})
            level = _raise(level, flag_level)
    if not reasons:
        reasons.append({"level": "ROUTINE", "reason": "No high-danger finding above threshold and no red-flag symptoms"})
    reasons.sort(key=lambda r: -LEVELS.index(r["level"]))
    return {"level": level, "reasons": reasons}
