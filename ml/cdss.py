"""The decision-support engine: one place that joins every part.

  X-ray -> image model (13 logits) + Grad-CAM
        -> fusion with symptom answers -> final probabilities
        -> explanations (symptom contributions, X-ray vs final)
        -> next best question, urgency level, test recommendations

The image model runs ONCE per X-ray. Everything after it depends only on the
13 image logits and the answers, so changing an answer (e.g. after a "next best
question") is recomputed instantly without re-running the X-ray model.
"""

from pathlib import Path

import numpy as np
import torch
from PIL import Image

from explain import lime_image, shap_fusion
from fusion_runtime import FusionModel, sigmoid
from image_model import CLASSES, gradcam_layer, load_extra_models, load_image_model, pil_to_gray, to_model_input
from next_question import rank_questions
from normal_runtime import NormalGate
from symptoms import SYMPTOMS, SYMPTOM_IDS, encode
from triage import assess as triage_assess
from workup import recommend
from xai import GradCAM, gray_png_b64, overlay_png_b64

MODELS = Path(__file__).resolve().parent.parent / "models"

# Pneumonia, consolidation and infiltration look alike on X-ray and share
# symptoms, so they are shown together; the group is ranked by its highest member.
GROUPS = {"Infection-type opacity": ["Pneumonia", "Consolidation", "Infiltration"]}
DISPLAY = {c: c.replace("_", " ") for c in CLASSES}


def _clean_answers(answers: dict) -> dict:
    out = {}
    for s in SYMPTOM_IDS:
        a = answers.get(s)
        out[s] = a if a in (True, False) else None
    return out


def image_warnings(pil: Image.Image, age) -> list:
    warnings = []
    rgb = np.asarray(pil.convert("RGB").resize((128, 128)), dtype=np.float32)
    if np.abs(rgb[..., 0] - rgb[..., 1]).mean() + np.abs(rgb[..., 1] - rgb[..., 2]).mean() > 12:
        warnings.append("This image has strong colour. Chest X-rays are grayscale; check that the right image was uploaded.")
    w, h = pil.size
    if max(w, h) / min(w, h) > 1.6:
        warnings.append("Unusual image shape: the model expects a frontal chest X-ray (it is resized to a square).")
    if age is not None and age < 16:
        warnings.append("The model was trained mostly on adult X-rays; results for children are unreliable.")
    return warnings


class CDSS:
    def __init__(self, device=None):
        self.device = torch.device(device or ("cuda" if torch.cuda.is_available() else "cpu"))
        self.image_model = load_image_model(MODELS / "image_model.pth", self.device)
        self.image_size = self.image_model.image_size
        self.extra_models = load_extra_models(MODELS, self.device)  # ensemble members for the disease scores
        self.fusion = FusionModel()
        self.gradcam = GradCAM(self.image_model, gradcam_layer(self.image_model))
        # Optional normal-vs-abnormal layer (ml/train_normal.py). Without it the app works as before.
        self.normal = NormalGate() if (MODELS / "normal_gate.json").exists() else None

    # ------------------------------------------------------------ X-ray part
    def read_xray(self, pil: Image.Image):
        """Returns (grayscale uint8 array at the model's size, X-ray outputs).
        X-ray outputs = the 13 disease logits, plus the normal-gate log-odds as a 14th value
        when the normal layer is installed. They are stored with the case."""
        gray = pil_to_gray(pil, self.image_size)
        x = to_model_input(torch.from_numpy(gray).unsqueeze(0)).to(self.device)
        with torch.no_grad():
            logits, features = self.image_model.forward_with_features(x)
            if self.extra_models:  # ensemble: average the disease logits, each model at its own input size
                members = [logits]
                for m in self.extra_models:
                    g = gray if m.image_size == self.image_size else pil_to_gray(pil, m.image_size)
                    members.append(m(to_model_input(torch.from_numpy(g).unsqueeze(0)).to(self.device)))
                logits = torch.stack([t.float() for t in members]).mean(0)
        logits = logits[0].float().cpu().numpy()
        if self.normal is not None:
            logits = np.append(logits, self.normal.gate_logit(features[0].float().cpu().numpy()))
        return gray, logits

    def heatmap(self, gray: np.ndarray, disease: str) -> str:
        x = to_model_input(torch.from_numpy(gray).unsqueeze(0)).to(self.device)
        cam, _ = self.gradcam.generate(x, CLASSES.index(disease))
        return {"disease": disease, "png": overlay_png_b64(gray, cam), "empty": bool(cam.max() == 0)}

    def lime(self, gray: np.ndarray, disease: str) -> dict:
        return lime_image(self.image_model, gray, disease, self.device)

    def shap(self, image_logits, answers: dict, disease: str) -> dict:
        return shap_fusion(self.fusion, list(image_logits)[:len(CLASSES)], encode(_clean_answers(answers)), disease)

    # ------------------------------------------------------------ everything else
    def assess(self, image_logits, answers: dict) -> dict:
        image_logits = list(image_logits)
        gate_logit = image_logits[len(CLASSES)] if len(image_logits) > len(CLASSES) and self.normal else None
        image_logits = image_logits[:len(CLASSES)]  # the 13 disease logits (older cases have only these)
        answers = _clean_answers(answers)
        vec = encode(answers)
        xray = sigmoid(np.asarray(image_logits, dtype=float))
        final = self.fusion.predict(image_logits, vec)

        diseases = [{
            "disease": c, "label": DISPLAY[c],
            "xray": round(float(xray[i]) * 100, 1),
            "final": round(float(final[i]) * 100, 1),
            "change": round(float(final[i] - xray[i]) * 100, 1),
        } for i, c in enumerate(CLASSES)]
        diseases.sort(key=lambda d: -d["final"])

        by_name = {d["disease"]: d for d in diseases}
        display_rows, used = [], set()
        for d in diseases:
            if d["disease"] in used:
                continue
            group = next((g for g, members in GROUPS.items() if d["disease"] in members), None)
            if group:
                members = [by_name[m] for m in GROUPS[group]]
                members.sort(key=lambda m: -m["final"])
                used.update(GROUPS[group])
                display_rows.append({"group": group, "final": members[0]["final"], "members": members})
            else:
                used.add(d["disease"])
                display_rows.append(d)

        contributions = []
        for c in self.fusion.symptom_contributions(image_logits, vec):
            top_effects = sorted(c["delta_points"].items(), key=lambda kv: -abs(kv[1]))[:4]
            contributions.append({
                "symptom": c["symptom"], "label": SYMPTOMS[c["symptom"]][0], "answer": c["answer"],
                "effects": [{"disease": DISPLAY[k], "points": round(v, 1)} for k, v in top_effects if abs(v) >= 0.5],
            })

        ranked = [(d["disease"], d["final"] / 100) for d in diseases]
        # Every unanswered question, best first (the UI skips ones the doctor answers "don't know").
        questions = rank_questions(self.fusion, image_logits, vec, max_results=len(SYMPTOM_IDS))
        for q in questions["questions"]:
            q["label"] = SYMPTOMS[q["symptom"]][0]
            q["detail"] = SYMPTOMS[q["symptom"]][1]

        answered = sum(a is not None for a in answers.values())
        triage = triage_assess({d["disease"]: d["final"] / 100 for d in diseases}, answers)
        workup = recommend(ranked)
        normal = self.normal.assess(gate_logit, vec) if gate_logit is not None else None
        headline = {"key": diseases[0]["disease"], "label": diseases[0]["label"], "final": diseases[0]["final"]}
        if normal and normal["likely_normal"]:
            headline = {"key": "No_Finding", "label": "No significant abnormality", "final": normal["final"]}
            # Urgency is deliberately NOT lowered: a wrong "normal" must never reduce a patient's priority.
            triage = {**triage, "reasons": triage["reasons"] + [{"level": "ROUTINE",
                      "reason": f"X-ray most likely normal ({normal['final']:.0f}% with symptoms); urgency still follows the rules above"}]}
            workup = {"mode": "normal", "close_candidates": [], "tests": [{
                "test": "Clinical review; no imaging follow-up needed for the X-ray alone",
                "why": "The X-ray looks normal. Re-image or investigate if symptoms persist or worsen, "
                       "or if clinical suspicion stays high", "separates": []}]}
        return {
            "answers": answers,
            "answered": answered,
            "diseases": diseases,
            "display_rows": display_rows,
            "lead": diseases[0],
            "xray_lead": max(diseases, key=lambda d: d["xray"]),
            "contributions": contributions,
            "next_questions": questions,
            "triage": triage,
            "workup": workup,
            "normal": normal,
            "headline": headline,
            "shap": shap_fusion(self.fusion, image_logits, vec, diseases[0]["disease"]),
        }

    def full_assessment(self, pil: Image.Image, answers: dict, age=None) -> dict:
        gray, logits = self.read_xray(pil)
        result = self.assess(logits, answers)
        result["image"] = gray_png_b64(gray)
        result["heatmap"] = self.heatmap(gray, result["lead"]["disease"])
        result["warnings"] = image_warnings(pil, age)
        return result, gray, logits
