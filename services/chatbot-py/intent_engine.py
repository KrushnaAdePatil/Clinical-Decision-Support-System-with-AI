"""
PulmoSight Assist — clinical copilot intent engine (Python build).

Mirrors src/lib/chatbot.ts 1:1 so the Next.js BFF can hot-swap between this
FastAPI microservice and the TypeScript edge fallback without behavioural
drift. Deterministic, retrieval-curated, and safety-first: the engine never
fabricates clinical answers outside its governed intent set.
"""

from __future__ import annotations

from typing import Any, Optional

BENCHMARK = {
    "macroAurocVision": 0.839,
    "macroAurocFused": 0.871,
    "accuracy": 0.927,
    "f1Macro": 0.457,
    "mcc": 0.431,
    "recall": 0.82,
    "mrr": 0.842,
    "recallAtOne": 0.71,
    "validationN": 25596,
}

DEFAULT_SUGGESTIONS = [
    "Explain the 6-step pipeline",
    "Why was the lead diagnosis chosen?",
    "What further tests are recommended?",
    "Explain Grad-CAM vs LIME vs SHAP",
]

SYMPTOMS = {
    "dyspnea": ("Shortness of breath", "Exertional or resting breathlessness (dyspnea)"),
    "cough": ("Cough", "Productive, >= 5 days, sputum-producing"),
    "chest_pain": ("Chest pain on breathing", "Sharp, respiration-linked (pleuritic pain)"),
    "fever": ("Fever", "Highest temperature >= 38.2 C documented"),
    "hemoptysis": ("Coughing up blood", "Blood-streaked sputum (hemoptysis)"),
    "orthopnea": ("Breathless lying flat", "Worse when supine (orthopnea)"),
    "wheezing": ("Wheezing", "Whistling sound when breathing out"),
    "palpitations": ("Racing heartbeat", "Awareness of heartbeat (palpitations)"),
}

RECOMMENDATIONS = {
    "Pneumonia": [
        ("CBC with differential", "Confirm leukocytosis / severity profiling per IDSA-CAP criteria.", "priority"),
        ("Sputum Gram stain & culture", "Pathogen-directed therapy; obtain before antibiotics.", "routine"),
        ("Procalcitonin, serial", "Guide antibiotic duration and de-escalation.", "routine"),
        ("CT chest if no resolution in 72 h", "Exclude obstructing lesion or empyema.", "conditional"),
    ],
    "Pneumothorax": [
        ("Expiratory PA film or bedside US", "Confirm visceral pleural line; ultrasound sensitivity > 95%.", "priority"),
        ("Chest tube thoracostomy evaluation", "If symptomatic or > 2 cm rim on inspiratory film.", "conditional"),
        ("CT chest", "Size quantification and bullous disease mapping pre-VATS.", "routine"),
    ],
    "Cardiomegaly": [
        ("Transthoracic echocardiogram", "Quantify ejection fraction and chamber dilation.", "priority"),
        ("BNP / NT-proBNP", "Differentiate cardiogenic vs non-cardiogenic dyspnea.", "routine"),
        ("12-lead ECG", "Screen for strain pattern, arrhythmia, ischemia.", "routine"),
    ],
    "Pleural Effusion": [
        ("Diagnostic thoracentesis + Light's criteria", "Classify transudate vs exudate.", "priority"),
        ("Pleural fluid cytology", "Malignancy screening in exudative effusions.", "routine"),
        ("CT chest with contrast", "Detect pleural nodularity or parenchymal source.", "conditional"),
    ],
    "Pulmonary Fibrosis": [
        ("HRCT chest", "UIP pattern classification per ATS/ERS criteria.", "priority"),
        ("Full PFTs with DLCO", "Baseline severity and progression monitoring.", "routine"),
        ("Autoimmune serology panel", "Exclude connective-tissue-disease-associated ILD.", "routine"),
    ],
    "Pulmonary Mass": [
        ("Contrast CT chest", "Characterize margins, enhancement, mediastinal nodes.", "priority"),
        ("PET-CT", "Metabolic staging; SUV stratification of malignancy risk.", "routine"),
        ("CT-guided core biopsy", "Histologic confirmation for lesions > 8 mm.", "conditional"),
    ],
    "Emphysema": [
        ("Pulmonary function tests + DLCO", "GOLD grading; diffusion capacity quantification.", "priority"),
        ("HRCT chest", "Phenotype centrilobular vs panlobular distribution.", "routine"),
    ],
}


def _has(m: str, *words: str) -> bool:
    return any(w in m for w in words)


def _pct(v: Optional[float], d: int = 1) -> str:
    try:
        return f"{float(v) * 100:.{d}f}%"
    except (TypeError, ValueError):
        return "—"


def _out(intent: str, reply: str, escalated: bool = False,
         sources: Optional[list] = None, suggestions: Optional[list] = None) -> dict:
    return {
        "intent": intent,
        "reply": reply,
        "escalated": escalated,
        "sources": sources or [],
        "suggestions": suggestions or DEFAULT_SUGGESTIONS,
    }


def reply(raw: str, ctx: Optional[dict[str, Any]] = None) -> dict:
    m = (raw or "").lower().strip()
    ctx = ctx or {}

    # ---- safety triage: red-flag presentations escalate immediately ----
    if _has(m, "crushing", "cant breathe", "can't breathe", "cannot breathe",
            "severe chest pain", "blue lips", "coughing blood", "unresponsive", "emergency"):
        return _out(
            "red_flag_triage",
            "RED-FLAG PRESENTATION DETECTED.\n\n"
            "The symptoms you describe (severe chest pain, respiratory compromise, hemoptysis or cyanosis) "
            "require immediate in-person emergency assessment - call your local emergency number now and do "
            "not wait for any automated system.\n\n"
            "PulmoSight CDSS is a screening decision-support tool and explicitly does not triage emergencies. "
            "If this is a real patient, activate your institutional emergency pathway.",
            escalated=True,
            sources=["Safety policy · escalation matrix"],
            suggestions=["Show emergency escalation logic", "Explain why PulmoSight never auto-diagnoses"],
        )

    # ---- greetings ----
    if m.split(" ")[0].rstrip("!,.") in {"hi", "hello", "hey", "salaam", "namaste", "good"}:
        return _out(
            "greeting",
            "Hello - I am PulmoSight Assist, the clinical copilot for the chest-disease CDSS.\n\n"
            "I can walk you through the six-stage pipeline, explain any XAI artifact, recall validation "
            "metrics, or reason about the current case context. What would you like to inspect?",
        )

    # ---- why this diagnosis ----
    if _has(m, "why") and (_has(m, "diagnos", "pneumonia", "prediction", "result", "chosen", "picked", "hypothesis")
                           or ctx.get("topLabel")):
        if not ctx.get("topLabel"):
            return _out(
                "why_diagnosis",
                "No live case is loaded in my context, so I cannot attribute a specific diagnosis yet.\n\n"
                "Run an assessment from the console - once a lead hypothesis exists, I can decompose exactly "
                "why it won: vision prior, symptom-attention boosts and Grad-CAM concordance.",
                sources=["SPEC · Steps 02-04"],
                suggestions=["Run an assessment", "Explain the fusion gate"],
            )
        attn = ctx.get("attention") or []
        attn_txt = "; ".join(
            f"{a.get('symptomLabel', '')} <-> {a.get('label', '')} (w={float(a.get('weight', 0)):.2f})"
            for a in attn[:3]
        )
        regions = ctx.get("regions") or []
        msg = (
            f"Lead hypothesis attribution for case {ctx.get('caseRef', '—')}:\n\n"
            f"• Vision prior: the EfficientNet-B0 head scored {ctx.get('topLabel')} at "
            f"{_pct(ctx.get('visionTop'))} before fusion.\n"
            f"• Fusion: LeMoF cross-modal attention re-weighted the posterior to "
            f"{_pct(ctx.get('topFused'))} (alignment {_pct(ctx.get('alignment'), 0)}) - the narrative agreed "
            f"with the image rather than overriding it.\n"
        )
        msg += f"• Contributing pairs: {attn_txt}.\n" if attn_txt else "• No symptom tokens were supplied; the finding is image-led.\n"
        msg += f"• Localization: Grad-CAM anchors fall in {'; '.join(regions)}.\n" if regions else ""
        msg += "\nThe final call remains with the reviewing clinician - my role is to keep that reasoning transparent."
        return _out(
            "why_diagnosis", msg,
            sources=["SPEC · EfficientNet-B0 head", "SPEC · LeMoF fusion", "SPEC · Grad-CAM"],
            suggestions=["Show the counterfactual ablations", "What would change this result?"],
        )

    # ---- XAI lenses ----
    if _has(m, "gradcam", "grad-cam", "heatmap", "saliency"):
        return _out(
            "explain_gradcam",
            "Grad-CAM (Gradient-weighted Class Activation Mapping) computes the gradients of each disease "
            "logit flowing back into the final convolutional block (block_7a) of EfficientNet-B0, then averages "
            "them channel-wise to weight the activation map.\n\n"
            "The result is a spatial heatmap: warm regions are where the network 'looked' to reach the "
            "prediction. In PulmoSight you can target any of the top-3 predicted labels and inspect earlier "
            "layers (block_5c, block_3a) in the XAI Studio for multi-scale confirmation.",
            sources=["Selvaraju et al., ICCV 2017", "SPEC · Step 03"],
            suggestions=["Compare with LIME and SHAP", "What layer is used?"],
        )
    if _has(m, "lime", "superpixel", "perturbation"):
        return _out(
            "explain_lime",
            "LIME fits a sparse linear surrogate model around the specific radiograph. The image is segmented "
            "into a superpixel grid; hundreds of perturbed variants are generated by masking cells, each is "
            "re-classified, and cell weights are learned from how predictions shift.\n\n"
            "Green cells support the lead hypothesis, red cells argue against it. PulmoSight enforces >= 300 "
            "perturbation samples with confidence bands, because low budgets produce unstable attributions.",
            sources=["Ribeiro et al., KDD 2016", "SPEC · Step 03"],
            suggestions=["How many perturbation samples are used?", "Compare with Grad-CAM"],
        )
    if _has(m, "shap", "shapley", "importance"):
        return _out(
            "explain_shap",
            "SHAP assigns every feature a fair-share contribution toward moving the prediction away from the "
            "mean prior, satisfying Shapley fairness axioms (local accuracy, missingness, consistency).\n\n"
            "In this system the feature vector is joint: deep image features plus structured clinical tokens "
            "(symptoms, age, sex). That is why SHAP is our quantitative lens - it shows exactly how much 'fever' "
            "or 'orthopnea' moved the posterior relative to the image itself.",
            sources=["Lundberg & Lee, NeurIPS 2017", "SPEC · Step 03"],
            suggestions=["Compare with LIME", "What features enter SHAP?"],
        )
    if _has(m, "xai", "explainab", "explain", "transparen", "black box", "blackbox"):
        return _out(
            "explain_xai_stack",
            "PulmoSight ships a tri-technique explainability stack - three orthogonal lenses on every inference:\n\n"
            "• Grad-CAM -> WHERE: spatial heatmaps over lung anatomy.\n"
            "• LIME -> WHAT SUPPORTS: instance-level superpixel attribution with confidence bands.\n"
            "• SHAP -> HOW MUCH: quantitative feature importance over the joint vector.\n\n"
            "A cross-lens consistency score compares them; disagreement auto-flags the case for "
            "second-reader review. No opaque output is allowed to reach the clinician.",
            sources=["SPEC · Step 03"],
            suggestions=["Explain Grad-CAM", "Explain LIME", "Explain SHAP"],
        )

    # ---- pipeline & architecture ----
    if _has(m, "pipeline", "architecture", "six steps", "6 step", "stages", "how does it work", "methodology"):
        return _out(
            "pipeline_overview",
            "The diagnostic pipeline runs six deterministic stages:\n\n"
            "01 Data ingestion - CXR resized to 224x224, normalized; symptoms structured.\n"
            "02 Classification - EfficientNet-B0 (ImageNet -> NIH ChestX-ray14) over 14 labels.\n"
            "03 Explainability - Grad-CAM + LIME + SHAP on every inference.\n"
            "04 LeMoF fusion - level-guided cross-modal attention aligns symptoms with image findings.\n"
            "05 Evidence retrieval - joint embedding ranked by cosine similarity against validated prior cases.\n"
            "06 Reporting - consolidated report persisted, held for clinician sign-off.\n\n"
            "Every stage writes an auditable artifact.",
            sources=["SPEC · Methodology 01-06"],
            suggestions=["Explain the fusion stage", "How does evidence retrieval work?"],
        )
    if _has(m, "lemof", "fusion", "multimodal", "cross-modal", "attention"):
        return _out(
            "explain_fusion",
            "Multimodal symptom-image fusion uses an adapted LeMoF (Level-guided Multimodal Fusion) block.\n\n"
            "Symptom tokens and spatial region hypotheses are projected into a shared space at multiple feature "
            "levels (L2-L4); level-guided cross-modal attention then credits a symptom boost only where the "
            "vision prior already supports that hypothesis - a gate that stops narrative from overpowering the "
            "image. On our validation split the fusion block adds +0.032 macro-AUROC over the vision-only head.",
            sources=["SPEC · Step 04"],
            suggestions=["What is the alignment score?", "Why was the lead diagnosis chosen?"],
        )
    if _has(m, "retrieval", "cosine", "similar case", "knowledge base", "embedding", "rag", "precedent"):
        return _out(
            "explain_retrieval",
            "Evidence retrieval encodes the fused case as a joint embedding - diagnosis-led vision logits "
            "concatenated with the clinical block - L2-normalized and ranked by cosine similarity against the "
            "validated prior-case knowledge base.\n\n"
            "Top precedents surface with their findings and outcomes so the reviewer can calibrate against real "
            "adjudicated cases. Quality is measured with Mean Reciprocal Rank "
            f"(MRR {BENCHMARK['mrr']:.3f}; recall@1 {BENCHMARK['recallAtOne']:.2f}).",
            sources=["SPEC · Step 05"],
            suggestions=["How is the embedding built?", "What is MRR?"],
        )

    # ---- metrics ----
    if _has(m, "metric", "performance", "auroc", "accuracy", "f1", "mcc", "recall",
            "sensitivity", "mrr", "evaluate", "evaluation", "benchmark"):
        b = BENCHMARK
        return _out(
            "metrics",
            f"Validation headline (internal split, n={b['validationN']:,}):\n\n"
            f"• Macro-AUROC {b['macroAurocFused']:.3f} fused ({b['macroAurocVision']:.3f} vision-only)\n"
            f"• Accuracy {b['accuracy']:.3f} against ground truth\n"
            f"• F1-macro {b['f1Macro']:.3f} across the imbalanced 14 classes\n"
            f"• MCC {b['mcc']:.3f} - quality under severe class imbalance\n"
            f"• Recall/sensitivity {b['recall']:.2f} at screening threshold 0.35\n"
            f"• Retrieval MRR {b['mrr']:.3f}\n\n"
            "Classification quality is judged chiefly by Accuracy, F1, MCC and Recall; explainability & "
            "retrieval by Macro-AUROC and MRR.",
            sources=[f"Metrics suite · internal validation n={b['validationN']:,}"],
            suggestions=["Why optimize recall?", "Vision vs fusion AUROC per class"],
        )

    # ---- recommendations ----
    if _has(m, "test", "recommend", "workup", "work-up", "next step", "order", "follow up", "follow-up", "what should"):
        label = ctx.get("topLabel") or "Pneumonia"
        recs = RECOMMENDATIONS.get(label, RECOMMENDATIONS["Pneumonia"])
        listing = "\n".join(f"{i + 1}. [{u.upper()}] {t} - {r}" for i, (t, r, u) in enumerate(recs))
        return _out(
            "recommendations",
            f"Evidence-based workup mapped from the lead hypothesis ({label}):\n\n{listing}\n\n"
            "These are decision-support suggestions: the attending clinician owns ordering, timing and "
            "patient-specific contraindications.",
            sources=["SPEC · Step 06", f"Guideline map · {label}"],
            suggestions=["Why these specific tests?", "Show the full report"],
        )

    # ---- dataset ----
    if _has(m, "dataset", "chestx", "nih", "training data", "trained on", "how many images"):
        return _out(
            "dataset",
            "The classifier is fine-tuned on NIH ChestX-ray14: 112,120 frontal-view radiographs from 30,805 "
            "unique patients, labels mined via NLP from radiology reports across 14 thoracic pathologies "
            "(Atelectasis ... Hernia).\n\n"
            "We partition at the patient level - no study from a validation patient ever touches training - and "
            "macro-average all metrics across the 14 heavily imbalanced classes.",
            sources=["Wang et al., NIH ChestX-ray14"],
            suggestions=["What are the 14 classes?", "How was the validation split made?"],
        )

    # ---- deployment topology ----
    if _has(m, "spring", "java", "backend", "python", "fastapi", "deploy", "microservice", "service", "api"):
        return _out(
            "architecture_backends",
            "Deployment topology:\n\n"
            "• Java 21 + Spring Boot 3 -> the main CDSS backend (assessments, cases, reviews, metrics), JPA over "
            "PostgreSQL, stateless horizontal scaling.\n"
            "• Python FastAPI microservice -> this copilot (intent engine + clinical knowledge retrieval), "
            "isolated so NLP updates never touch the diagnostic core.\n"
            "• Next.js BFF -> session, proxying and the interactive viewer; secrets never reach the browser.\n\n"
            "If the Python service is unreachable, the BFF hot-swaps to a mirrored edge engine so clinical "
            "guidance is never unavailable.",
            sources=["docs/ARCHITECTURE.md"],
            suggestions=["How does the chat fallback work?", "Show the service contracts"],
        )

    # ---- clinician in the loop ----
    if _has(m, "doctor", "clinician", "radiologist", "human", "review", "sign-off", "signoff", "approve"):
        return _out(
            "human_in_loop",
            "Human-in-the-loop is a hard constraint, not a feature flag. Every assessment persists in a PENDING "
            "state until a licensed clinician records a verdict - Confirm, Adjust (toward the differential), or "
            "Escalate (second reader / MDT) - with identity, notes and timestamp.\n\n"
            "The registry keeps the full audit trail: inputs, seeds, XAI artifacts, retrieval hits and the "
            "reviewer signature.",
            sources=["SPEC · Step 06"],
        )

    # ---- symptom glossary ----
    for key, (label, detail) in SYMPTOMS.items():
        if label.split()[0].lower() in m and _has(m, "what is", "meaning", "mean", "define", "?"):
            return _out(
                "symptom_glossary",
                f"{label}: {detail}.\n\nIn the intake layer this token is structured into the 14-slot clinical "
                "vector and can modulate the fused posterior through symptom-pathology attention pairs.",
                sources=["Clinical vocabulary v2.4"],
                suggestions=["How do symptoms affect the result?", "Explain the fusion gate"],
            )

    # ---- fallback ----
    return _out(
        "fallback",
        "I could not bind that to a clinical intent with confidence, and I do not improvise medical answers.\n\n"
        "I can reliably cover: the six-stage pipeline, Grad-CAM / LIME / SHAP, LeMoF fusion, cosine evidence "
        "retrieval, validation metrics, recommended workup for the loaded case, and deployment architecture. "
        "Try one of the prompts below.",
    )
