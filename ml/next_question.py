"""Novelty 1: "next best question" (active symptom acquisition).

Given the X-ray and the answers so far, recommend the unanswered symptom
question whose answer is expected to best separate the top suspected diseases.

Method (expected information gain):
  1. Take the top-K diseases by current probability and normalise their
     probabilities into a distribution q over "which one is the lead diagnosis".
     Uncertainty = Shannon entropy H(q), in bits.
  2. For each unanswered symptom s, estimate P(yes) with the noisy-OR symptom
     model (ml/symptoms.py) using the current disease probabilities:
         P(yes) = 1 - (1 - leak_s) * prod_d (1 - p_d * P(s|d))
  3. Re-run the fusion model with s = yes and with s = no, giving q_yes, q_no.
  4. Information gain  IG(s) = H(q) - [P(yes) H(q_yes) + P(no) H(q_no)].
The question with the largest IG is asked next. IG is 0 when no answer would
change the picture, and at most log2(K) bits.

P(yes) comes from the same knowledge base used to simulate the training
cohort, so it inherits that model's assumptions (see ml/symptoms.py).
"""

import numpy as np

from symptoms import SYMPTOMS, table_matrix

TOP_K = 3
CLOSE_POINTS = 10.0  # top two within this many percentage points = "close call"


def entropy_bits(p):
    p = np.asarray(p, dtype=float)
    p = p / p.sum()
    p = p[p > 0]
    return float(-(p * np.log2(p)).sum())


def prob_yes(disease_probs, symptom_index, p_sd, p_leak):
    """Noisy-OR probability that the patient answers yes."""
    not_caused = (1 - p_leak[symptom_index]) * np.prod(1 - disease_probs * p_sd[:, symptom_index])
    return float(1 - not_caused)


def rank_questions(fusion, image_logits, symptom_vec, top_k=TOP_K, max_results=3):
    """Return the current top candidates and the best questions to ask next."""
    symptom_vec = np.asarray(symptom_vec, dtype=float)
    probs = fusion.predict(image_logits, symptom_vec)
    top = list(np.argsort(-probs)[:top_k])
    h_now = entropy_bits(probs[top])
    p_sd, p_leak = table_matrix()

    ranked = []
    for j, s in enumerate(fusion.symptoms):
        if symptom_vec[j] != 0:
            continue  # already answered
        py = prob_yes(probs, j, p_sd, p_leak)
        outcome = {}
        for answer, value in (("yes", 1.0), ("no", -1.0)):
            v = symptom_vec.copy()
            v[j] = value
            p = fusion.predict(image_logits, v)
            lead = top[int(np.argmax(p[top]))]
            outcome[answer] = {
                "entropy": entropy_bits(p[top]),
                "lead": fusion.classes[lead],
                "probs": {fusion.classes[d]: round(float(p[d]) * 100, 1) for d in top},
            }
        expected_h = py * outcome["yes"]["entropy"] + (1 - py) * outcome["no"]["entropy"]
        ranked.append({
            "symptom": s,
            "question": f"Does the patient have: {SYMPTOMS[s][0].lower()}? ({SYMPTOMS[s][1]})",
            "info_gain_bits": round(h_now - expected_h, 4),
            "p_yes": round(py, 3),
            "if_yes": outcome["yes"],
            "if_no": outcome["no"],
        })
    ranked.sort(key=lambda r: -r["info_gain_bits"])

    gap = float(probs[top[0]] - probs[top[1]]) * 100 if len(top) > 1 else 100.0
    return {
        "top_candidates": [{"disease": fusion.classes[d], "probability": round(float(probs[d]) * 100, 1)} for d in top],
        "uncertainty_bits": round(h_now, 4),
        "close_call": gap < CLOSE_POINTS,
        "gap_points": round(gap, 1),
        "questions": ranked[:max_results],
    }
