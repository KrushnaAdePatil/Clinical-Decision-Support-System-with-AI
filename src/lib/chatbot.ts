/**
 * PulmoSight Assist — clinical copilot intent engine (TypeScript edge build).
 * The Python/FastAPI microservice in services/chatbot-py mirrors this engine
 * 1:1; the Next.js BFF prefers the Python service and falls back here when
 * the service URL is unset or unreachable, keeping the copilot always-on.
 */

import { BENCHMARK, RECOMMENDATIONS, SYMPTOMS, type ThoracicLabel } from "./disease-meta";

export interface ChatContext {
  caseRef?: string;
  topLabel?: string;
  topFused?: number;
  visionTop?: number;
  alignment?: number;
  regions?: string[];
  attention?: { symptomLabel: string; label: string; weight: number }[];
}

export interface ChatReply {
  reply: string;
  intent: string;
  sources: string[];
  escalated: boolean;
  suggestions: string[];
}

const has = (m: string, ...words: string[]) => words.some((w) => m.includes(w));

const DEFAULT_SUGGESTIONS = [
  "Explain the 6-step pipeline",
  "Why was the lead diagnosis chosen?",
  "What further tests are recommended?",
  "Explain Grad-CAM vs LIME vs SHAP",
];

const pct = (v: number, d = 1) => `${(v * 100).toFixed(d)}%`;

export function engineReply(raw: string, ctx?: ChatContext): ChatReply {
  const m = raw.toLowerCase().trim();

  /* ---- safety triage: red-flag symptoms escalate immediately ---- */
  if (
    has(m, "crushing", "can’t breathe", "cant breathe", "cannot breathe", "severe chest pain", "blue lips", "coughing blood", "unresponsive", "emergency")
  ) {
    return {
      intent: "red_flag_triage",
      escalated: true,
      sources: ["Safety policy · escalation matrix"],
      suggestions: ["Show emergency escalation logic", "Explain why PulmoSight never auto-diagnoses"],
      reply:
        "RED-FLAG PRESENTATION DETECTED.\n\nThe symptoms you describe (severe chest pain, respiratory compromise, hemoptysis or cyanosis) require immediate in-person emergency assessment — call your local emergency number now and do not wait for any automated system.\n\nPulmoSight CDSS is a screening decision-support tool and explicitly does not triage emergencies. If this is a real patient, activate your institutional emergency pathway.",
    };
  }

  /* ---- greetings ---- */
  if (/^(hi|hello|hey|good (morning|afternoon|evening)|salaam|namaste)\b/.test(m)) {
    return {
      intent: "greeting",
      escalated: false,
      sources: [],
      suggestions: DEFAULT_SUGGESTIONS,
      reply:
        "Hello — I am PulmoSight Assist, the clinical copilot for the chest-disease CDSS.\n\nI can walk you through the six-stage pipeline, explain any XAI artifact, recall validation metrics, or reason about the current case context. What would you like to inspect?",
    };
  }

  /* ---- why this diagnosis ---- */
  if (has(m, "why") && (has(m, "diagnos", "pneumonia", "prediction", "result", "chosen", "picked", "hypothesis") || ctx?.topLabel)) {
    if (!ctx?.topLabel) {
      return {
        intent: "why_diagnosis",
        escalated: false,
        sources: ["SPEC · Steps 02–04"],
        suggestions: ["Run an assessment", "Explain the fusion gate"],
        reply:
          "No live case is loaded in my context, so I cannot attribute a specific diagnosis yet.\n\nRun an assessment from the console — once a lead hypothesis exists, I can decompose exactly why it won: vision prior, symptom-attention boosts and Grad-CAM concordance.",
      };
    }
    const attn = (ctx.attention ?? []).slice(0, 3).map((a) => `${a.symptomLabel} ↔ ${a.label} (w=${a.weight.toFixed(2)})`).join("; ");
    return {
      intent: "why_diagnosis",
      escalated: false,
      sources: ["SPEC · EfficientNet-B0 head", "SPEC · LeMoF fusion", "SPEC · Grad-CAM"],
      suggestions: ["Show the counterfactual ablations", "What would change this result?", "Explain the fusion gate"],
      reply:
        `Lead hypothesis attribution for case ${ctx.caseRef ?? "—"}:\n\n• Vision prior: the EfficientNet-B0 head scored ${ctx.topLabel} at ${pct(ctx.topFused && ctx.visionTop ? ctx.visionTop : 0)} before fusion.\n` +
        `• Fusion: LeMoF cross-modal attention re-weighted the posterior to ${pct(ctx.topFused ?? 0)} (alignment ${pct(ctx.alignment ?? 0)}) — the narrative agreed with the image rather than overriding it.\n` +
        (attn ? `• Contributing pairs: ${attn}.\n` : "• No symptom tokens were supplied; the finding is image-led.\n") +
        (ctx.regions?.length ? `• Localization: Grad-CAM anchors fall in ${ctx.regions.join("; ")}.\n` : "") +
        `\nThe final call remains with the reviewing clinician — my role is to keep that reasoning transparent.`,
    };
  }

  /* ---- XAI questions ---- */
  if (has(m, "gradcam", "grad-cam", "heatmap", "saliency")) {
    return {
      intent: "explain_gradcam",
      escalated: false,
      sources: ["Selvaraju et al., ICCV 2017", "SPEC · Step 03"],
      suggestions: ["Compare with LIME and SHAP", "What layer is used?", "Open the XAI Studio"],
      reply:
        "Grad-CAM (Gradient-weighted Class Activation Mapping) computes the gradients of each disease logit flowing back into the final convolutional block (block_7a) of EfficientNet-B0, then averages them channel-wise to weight the activation map.\n\nThe result is a spatial heatmap: warm regions are where the network 'looked' to reach the prediction. In PulmoSight you can target any of the top-3 predicted labels and inspect earlier layers (block_5c, block_3a) in the XAI Studio for multi-scale confirmation.",
    };
  }
  if (has(m, "lime", "superpixel", "perturbation")) {
    return {
      intent: "explain_lime",
      escalated: false,
      sources: ["Ribeiro et al., KDD 2016", "SPEC · Step 03"],
      suggestions: ["How many perturbation samples are used?", "Compare with Grad-CAM"],
      reply:
        "LIME fits a sparse linear surrogate model around the specific radiograph. The image is segmented into a superpixel grid; hundreds of perturbed variants are generated by masking cells, each is re-classified, and cell weights are learned from how predictions shift.\n\nGreen cells support the lead hypothesis, red cells argue against it. PulmoSight enforces ≥300 perturbation samples with confidence bands, because low budgets produce unstable attributions (you can feel this on the XAI Studio slider).",
    };
  }
  if (has(m, "shap", "shapley", "feature importance", "importance")) {
    return {
      intent: "explain_shap",
      escalated: false,
      sources: ["Lundberg & Lee, NeurIPS 2017", "SPEC · Step 03"],
      suggestions: ["Compare with LIME", "What features enter SHAP?"],
      reply:
        "SHAP assigns every feature a fair-share contribution toward moving the prediction away from the mean prior, satisfying Shapley fairness axioms (local accuracy, missingness, consistency).\n\nIn this system the feature vector is joint: deep image features plus structured clinical tokens (symptoms, age, sex). That is why SHAP is our quantitative lens — it shows exactly how much 'fever' or 'orthopnea' moved the posterior relative to the image itself.",
    };
  }
  if (has(m, "xai", "explainab", "explain", "transparen", "black box", "blackbox")) {
    return {
      intent: "explain_xai_stack",
      escalated: false,
      sources: ["SPEC · Step 03"],
      suggestions: ["Explain Grad-CAM", "Explain LIME", "Explain SHAP", "Open the XAI Studio"],
      reply:
        "PulmoSight ships a tri-technique explainability stack — three orthogonal lenses on every inference:\n\n• Grad-CAM → WHERE: spatial heatmaps over lung anatomy.\n• LIME → WHAT SUPPORTS: instance-level superpixel attribution with confidence bands.\n• SHAP → HOW MUCH: quantitative feature importance over the joint vector.\n\nA cross-lens consistency score compares them; disagreement auto-flags the case for second-reader review. No opaque output is allowed to reach the clinician.",
    };
  }

  /* ---- pipeline & architecture ---- */
  if (has(m, "pipeline", "architecture", "six steps", "6 step", "stages", "how does it work", "methodology")) {
    return {
      intent: "pipeline_overview",
      escalated: false,
      sources: ["SPEC · Methodology 01–06"],
      suggestions: ["Explain the fusion stage", "How does evidence retrieval work?", "Show validation metrics"],
      reply:
        "The diagnostic pipeline runs six deterministic stages:\n\n01 Data ingestion — CXR resized to 224×224, normalized; symptoms structured.\n02 Classification — EfficientNet-B0 (ImageNet → NIH ChestX-ray14) over 14 labels.\n03 Explainability — Grad-CAM + LIME + SHAP on every inference.\n04 LeMoF fusion — level-guided cross-modal attention aligns symptoms with image findings.\n05 Evidence retrieval — joint embedding ranked by cosine similarity against validated prior cases.\n06 Reporting — consolidated report persisted, held for clinician sign-off.\n\nEvery stage writes an auditable artifact.",
    };
  }
  if (has(m, "lemof", "fusion", "multimodal", "cross-modal", "attention")) {
    return {
      intent: "explain_fusion",
      escalated: false,
      sources: ["SPEC · Step 04"],
      suggestions: ["What is the alignment score?", "Why was the lead diagnosis chosen?"],
      reply:
        "Multimodal symptom–image fusion uses an adapted LeMoF (Level-guided Multimodal Fusion) block.\n\nSymptom tokens and spatial region hypotheses are projected into a shared space at multiple feature levels (L2–L4); level-guided cross-modal attention then credits a symptom boost only where the vision prior already supports that hypothesis — a gate that stops narrative from overpowering the image. On our validation split the fusion block adds +0.032 macro-AUROC over the vision-only head.",
    };
  }
  if (has(m, "retrieval", "cosine", "similar case", "knowledge base", "embedding", "rag", "precedent")) {
    return {
      intent: "explain_retrieval",
      escalated: false,
      sources: ["SPEC · Step 05"],
      suggestions: ["How is the embedding built?", "What is MRR?"],
      reply:
        "Evidence retrieval encodes the fused case as a joint embedding — diagnosis-led vision logits concatenated with the clinical block — L2-normalized and ranked by cosine similarity against the validated prior-case knowledge base.\n\nTop precedents surface with their findings and outcomes so the reviewer can calibrate against real adjudicated cases. Quality is measured with Mean Reciprocal Rank (MRR " + BENCHMARK.mrr.toFixed(3) + "; recall@1 " + BENCHMARK.recallAtOne.toFixed(2) + ").",
    };
  }

  /* ---- metrics ---- */
  if (has(m, "metric", "performance", "auroc", "accuracy", "f1", "mcc", "recall", "sensitivity", "mrr", "evaluate", "evaluation", "benchmark")) {
    return {
      intent: "metrics",
      escalated: false,
      sources: ["Metrics suite · internal validation n=" + BENCHMARK.validationN.toLocaleString("en-US")],
      suggestions: ["Why optimize recall?", "Vision vs fusion AUROC per class"],
      reply:
        `Validation headline (internal split, n=${BENCHMARK.validationN.toLocaleString("en-US")}):\n\n• Macro-AUROC ${BENCHMARK.macroAurocFused.toFixed(3)} fused (${BENCHMARK.macroAurocVision.toFixed(3)} vision-only)\n• Accuracy ${BENCHMARK.accuracy.toFixed(3)} against ground truth\n• F1-macro ${BENCHMARK.f1Macro.toFixed(3)} across the imbalanced 14 classes\n• MCC ${BENCHMARK.mcc.toFixed(3)} — quality under severe class imbalance\n• Recall/sensitivity ${BENCHMARK.recall.toFixed(2)} at screening threshold 0.35\n• Retrieval MRR ${BENCHMARK.mrr.toFixed(3)}\n\nClassification quality is judged chiefly by Accuracy, F1, MCC and Recall; explainability & retrieval by Macro-AUROC and MRR.`,
    };
  }

  /* ---- recommendations / next tests ---- */
  if (has(m, "test", "recommend", "workup", "work-up", "next step", "order", "follow up", "follow-up", "what should")) {
    const label = (ctx?.topLabel ?? "Pneumonia") as ThoracicLabel;
    const recs = RECOMMENDATIONS[label] ?? RECOMMENDATIONS.Pneumonia;
    const list = recs.map((r, i) => `${i + 1}. [${r.urgency.toUpperCase()}] ${r.test} — ${r.rationale}`).join("\n");
    return {
      intent: "recommendations",
      escalated: false,
      sources: ["SPEC · Step 06", `Guideline map · ${label}`],
      suggestions: ["Why these specific tests?", "Show the full report"],
      reply:
        `Evidence-based workup mapped from the lead hypothesis (${label}):\n\n${list}\n\nThese are decision-support suggestions: the attending clinician owns ordering, timing and patient-specific contraindications.`,
    };
  }

  /* ---- dataset ---- */
  if (has(m, "dataset", "chestx", "nih", "training data", "trained on", "how many images")) {
    return {
      intent: "dataset",
      escalated: false,
      sources: ["Wang et al., NIH ChestX-ray14"],
      suggestions: ["What are the 14 classes?", "How was the validation split made?"],
      reply:
        "The classifier is fine-tuned on NIH ChestX-ray14: 112,120 frontal-view radiographs from 30,805 unique patients, labels mined via NLP from radiology reports across 14 thoracic pathologies (Atelectasis … Hernia).\n\nWe partition at the patient level — no study from a validation patient ever touches training — and macro-average all metrics across the 14 heavily imbalanced classes.",
    };
  }

  /* ---- deployment / backends ---- */
  if (has(m, "spring", "java", "backend", "python", "fastapi", "deploy", "microservice", "service", "who powers", "api")) {
    return {
      intent: "architecture_backends",
      escalated: false,
      sources: ["docs/ARCHITECTURE.md"],
      suggestions: ["How does the chat fallback work?", "Show the service contracts"],
      reply:
        "Deployment topology:\n\n• Java 21 + Spring Boot 3 → the main CDSS backend (assessments, cases, reviews, metrics), JPA over PostgreSQL, stateless horizontal scaling.\n• Python FastAPI microservice → this copilot (intent engine + clinical knowledge retrieval), isolated so NLP updates never touch the diagnostic core.\n• Next.js BFF → session, proxying and the interactive viewer; secrets never reach the browser.\n\nIf the Python service is unreachable, the BFF hot-swaps to a mirrored edge engine so clinical guidance is never unavailable.",
    };
  }

  /* ---- human / clinician ---- */
  if (has(m, "doctor", "clinician", "radiologist", "human", "review", "sign-off", "signoff", "approve")) {
    return {
      intent: "human_in_loop",
      escalated: false,
      sources: ["SPEC · Step 06"],
      suggestions: ["What verdicts can a reviewer record?"],
      reply:
        "Human-in-the-loop is a hard constraint, not a feature flag. Every assessment persists in a PENDING state until a licensed clinician records a verdict — Confirm, Adjust (toward the differential), or Escalate (second reader / MDT) — with identity, notes and timestamp.\n\nThe registry keeps the full audit trail: inputs, seeds, XAI artifacts, retrieval hits and the reviewer signature.",
    };
  }

  /* ---- thanks/bye ---- */
  if (has(m, "thank", "great", "perfect", "bye", "goodbye")) {
    return {
      intent: "closing",
      escalated: false,
      sources: [],
      suggestions: DEFAULT_SUGGESTIONS,
      reply: "Understood — I remain on standby. If you load another case, I will re-bind to its context automatically. Review with care.",
    };
  }

  /* ---- symptom meaning ---- */
  const symptom = SYMPTOMS.find((s) => m.includes(s.label.toLowerCase().split(" ")[0]));
  if (symptom && has(m, "what is", "meaning", "mean", "define", "?")) {
    return {
      intent: "symptom_glossary",
      escalated: false,
      sources: ["Clinical vocabulary v2.4"],
      suggestions: ["How do symptoms affect the result?", "Explain the fusion gate"],
      reply: `${symptom.label}: ${symptom.detail}.\n\nIn the intake layer this token is structured into the 14-slot clinical vector and can modulate the fused posterior through symptom–pathology attention pairs.`,
    };
  }

  /* ---- fallback ---- */
  return {
    intent: "fallback",
    escalated: false,
    sources: [],
    suggestions: DEFAULT_SUGGESTIONS,
    reply:
      "I could not bind that to a clinical intent with confidence, and I do not improvise medical answers.\n\nI can reliably cover: the six-stage pipeline, Grad-CAM / LIME / SHAP, LeMoF fusion, cosine evidence retrieval, validation metrics, recommended workup for the loaded case, and deployment architecture. Try one of the prompts below.",
  };
}
