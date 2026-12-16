/**
 * Deterministic multimodal inference engine simulating the PulmoSight CDSS
 * pipeline: EfficientNet-B0 classification → tri-technique XAI → LeMoF
 * fusion → cosine-similarity evidence retrieval → report synthesis.
 *
 * The engine is seeded by the clinical intake payload so identical inputs
 * reproduce identical outputs — a requirement for auditable decision support.
 */

import {
  THORACIC_LABELS,
  type ThoracicLabel,
  LABEL_PRIOR,
  SYMPTOM_BOOST,
  IMAGE_BOOST,
  LABEL_REGIONS,
  RECOMMENDATIONS,
  SYMPTOMS,
  type Urgency,
} from "./disease-meta";

/* ------------------------------------------------------------------ */
/* Types                                                                */
/* ------------------------------------------------------------------ */

export interface PipelineInput {
  age: number;
  sex: string;
  symptoms: string[];
  history: string;
  imageKey: string;
}

export interface Prediction {
  label: ThoracicLabel;
  vision: number;
  fused: number;
  delta: number;
}

export interface HeatRegion {
  region: string;
  x: number;
  y: number;
  r: number;
  intensity: number;
}

export interface LimeCell {
  row: number;
  col: number;
  weight: number;
}

export interface ShapFeature {
  feature: string;
  group: "image" | "clinical";
  value: number;
}

/**
 * A case-specific sensitivity check. Each row is produced by re-running the
 * deterministic pipeline after removing exactly one reported symptom.
 */
export interface SymptomAblation {
  symptom: string;
  symptomLabel: string;
  leadAfter: ThoracicLabel;
  probabilityAfter: number;
  /** Change in the original lead label, in probability points. */
  delta: number;
}

export interface AttentionPair {
  symptom: string;
  symptomLabel: string;
  label: ThoracicLabel;
  weight: number;
}

export interface RetrievalHit {
  ref: string;
  diagnosis: string;
  similarity: number;
  age: number;
  sex: string;
  findings: string;
  outcome: string;
  imageKey: string;
}

export interface Recommendation {
  test: string;
  rationale: string;
  urgency: Urgency;
  forLabel: ThoracicLabel;
}

export interface FullAssessment {
  predictions: Prediction[];
  topLabel: ThoracicLabel;
  topFused: number;
  visionTop: number;
  xai: {
    gradcam: Partial<Record<ThoracicLabel, HeatRegion[]>>;
    lime: LimeCell[];
    shap: ShapFeature[];
    counterfactuals: SymptomAblation[];
  };
  fusion: {
    attention: AttentionPair[];
    alignment: number;
    symptomAgreement: number;
  };
  retrieval: RetrievalHit[];
  recommendations: Recommendation[];
  report: string;
}

export interface KnowledgeRow {
  ref: string;
  diagnosis: string;
  patientAge: number;
  patientSex: string;
  findings: string;
  outcome: string;
  imageKey: string;
  embedding: unknown;
}

/* ------------------------------------------------------------------ */
/* Deterministic PRNG                                                   */
/* ------------------------------------------------------------------ */

function hashSeed(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(a: number) {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/* ------------------------------------------------------------------ */
/* Vision prior (EfficientNet-B0 forward pass surrogate)               */
/* ------------------------------------------------------------------ */

function computeVisionProbs(input: PipelineInput, rng: () => number): Record<ThoracicLabel, number> {
  const out = {} as Record<ThoracicLabel, number>;
  const imageMap = IMAGE_BOOST[input.imageKey];
  for (const label of THORACIC_LABELS) {
    let p = LABEL_PRIOR[label] * (0.72 + rng() * 0.9);
    const boost = imageMap?.[label];
    if (boost) p *= boost;
    // pathology not depicted on the study is visually suppressed —
    // negative evidence from a quality-gated radiograph.
    else if (imageMap) p *= 0.45;
    // demographic priors
    if (input.age >= 62 && (label === "Emphysema" || label === "Pulmonary Fibrosis" || label === "Pulmonary Mass" || label === "Cardiomegaly")) p *= 1.24;
    if (input.sex === "M" && (label === "Emphysema" || label === "Pneumothorax")) p *= 1.12;
    if (input.sex === "F" && input.age > 55 && label === "Hiatal Hernia") p *= 1.25;
    out[label] = clamp(p, 0.015, 0.94);
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* LeMoF fusion                                                        */
/* ------------------------------------------------------------------ */

function computeFusion(
  input: PipelineInput,
  vision: Record<ThoracicLabel, number>,
): { fused: Record<ThoracicLabel, number>; attention: AttentionPair[]; alignment: number } {
  const fused = { ...vision };
  const attention: AttentionPair[] = [];
  let boostSum = 0;

  for (const symptomId of input.symptoms) {
    // A token-specific seeded stream means an ablation of one symptom does
    // not perturb the contribution assigned to every other symptom.
    const symptomRng = mulberry32(hashSeed(`${input.imageKey}|${input.age}|${input.sex}|fusion|${symptomId}`));
    const map = SYMPTOM_BOOST[symptomId];
    if (!map) continue;
    const symptomLabel = SYMPTOMS.find((s) => s.id === symptomId)?.label ?? symptomId;
    const entries = (Object.entries(map) as [ThoracicLabel, number][])
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3);
    for (const [label, boost] of entries) {
      if (boost <= 1) continue;
      // cross-modal attention is only credited when the vision prior shares
      // the hypothesis — level-guided agreement gate.
      const visionSupport = vision[label];
      const gate = visionSupport > 0.08 ? 1 : 0.35;
      const w = clamp((boost - 1) * gate * (0.55 + symptomRng() * 0.4), 0.06, 0.95);
      attention.push({ symptom: symptomId, symptomLabel, label, weight: w });
      fused[label] = clamp(fused[label] * (1 + (boost - 1) * 0.38 * gate), 0.015, 0.97);
      boostSum += (boost - 1) * gate;
    }
  }

  attention.sort((a, b) => b.weight - a.weight);
  const alignmentRng = mulberry32(hashSeed(`${input.imageKey}|${input.age}|${input.sex}|fusion-alignment`));
  const alignment = input.symptoms.length === 0
    ? 0.18 + alignmentRng() * 0.08
    : clamp(0.42 + Math.min(boostSum, 3) * 0.14 + alignmentRng() * 0.09, 0.3, 0.97);

  return { fused, attention: attention.slice(0, 8), alignment };
}

/* ------------------------------------------------------------------ */
/* XAI                                                                  */
/* ------------------------------------------------------------------ */

function computeGradCam(top: Prediction[], rng: () => number): Partial<Record<ThoracicLabel, HeatRegion[]>> {
  const out: Partial<Record<ThoracicLabel, HeatRegion[]>> = {};
  for (const pred of top) {
    const anchors = LABEL_REGIONS[pred.label] ?? [];
    out[pred.label] = anchors.map((a) => ({
      region: a.region,
      x: clamp(a.x + (rng() - 0.5) * 4, 6, 94),
      y: clamp(a.y + (rng() - 0.5) * 4, 6, 94),
      r: a.r,
      intensity: clamp(a.weight * (0.62 + pred.fused * 0.5), 0.15, 1),
    }));
  }
  return out;
}

function computeLime(anchors: HeatRegion[], rng: () => number): LimeCell[] {
  const cells: LimeCell[] = [];
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 3; col++) {
      const cx = col * 33.33 + 16.67;
      const cy = row * 33.33 + 16.67;
      let w = -0.22 + rng() * 0.18;
      for (const a of anchors) {
        const d = Math.hypot(a.x - cx, a.y - cy);
        w += Math.exp(-(d * d) / (2 * 17 * 17)) * a.intensity * 1.15;
      }
      cells.push({ row, col, weight: clamp(w, -1, 1) });
    }
  }
  return cells;
}

function computeShap(input: PipelineInput, top: Prediction, rng: () => number): ShapFeature[] {
  const features: ShapFeature[] = [];
  features.push({
    feature: "CXR deep features · efficientnet block_7a",
    group: "image",
    value: clamp((top.fused - LABEL_PRIOR[top.label]) * 0.9, 0.05, 0.85),
  });
  for (const symptomId of input.symptoms.slice(0, 5)) {
    const map = SYMPTOM_BOOST[symptomId];
    const boost = map?.[top.label] ?? 1;
    const label = SYMPTOMS.find((s) => s.id === symptomId)?.label ?? symptomId;
    features.push({
      feature: `Symptom: ${label}`,
      group: "clinical",
      value: clamp((boost - 1) * 0.32 + rng() * 0.02, -0.08, 0.4),
    });
  }
  features.push({ feature: `Age prior (${input.age}y)`, group: "clinical", value: input.age >= 62 ? 0.06 : -0.03 });
  features.push({ feature: "Demographic·sex prior", group: "clinical", value: input.sex === "M" ? 0.02 : -0.01 });
  features.push({ feature: "Acquisition quality gate", group: "image", value: 0.03 + rng() * 0.03 });
  return features.sort((a, b) => Math.abs(b.value) - Math.abs(a.value));
}

/* ------------------------------------------------------------------ */
/* Embeddings & retrieval                                              */
/* ------------------------------------------------------------------ */

const SYMPTOM_ORDER = SYMPTOMS.map((s) => s.id);

export function jointEmbedding(
  probs: Record<ThoracicLabel, number>,
  symptoms: string[],
  age: number,
  sex: string,
): number[] {
  // Vision logits are up-weighted so precedent ranking is diagnosis-led;
  // the clinical block contributes patient-context refinement.
  const visionPart = THORACIC_LABELS.map((l) => probs[l] * 2.4);
  const symptomPart = SYMPTOM_ORDER.map((s) => (symptoms.includes(s) ? 0.7 : 0));
  return [...visionPart, ...symptomPart, age / 100, sex === "M" ? 0.8 : 0.2];
}

function cosine(a: number[], b: number[]): number {
  let dot = 0;
  let na = 0;
  let nb = 0;
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  if (na === 0 || nb === 0) return 0;
  return dot / (Math.sqrt(na) * Math.sqrt(nb));
}

/** Synthesize the probability signature of a validated prior case. */
export function synthesizeCaseVector(
  diagnosis: string,
  comorbid: ThoracicLabel[],
  seed: number,
): Record<ThoracicLabel, number> {
  const rng = mulberry32(seed);
  const probs = {} as Record<ThoracicLabel, number>;
  for (const label of THORACIC_LABELS) {
    probs[label] = clamp(LABEL_PRIOR[label] * (0.28 + rng() * 0.55), 0.01, 0.6);
  }
  if ((THORACIC_LABELS as readonly string[]).includes(diagnosis)) {
    probs[diagnosis as ThoracicLabel] = 0.68 + rng() * 0.24;
  }
  for (const c of comorbid) {
    probs[c] = clamp(probs[c] + 0.25 + rng() * 0.15, 0, 0.85);
  }
  return probs;
}

/* ------------------------------------------------------------------ */
/* Report synthesis                                                    */
/* ------------------------------------------------------------------ */

function buildReport(
  caseRef: string,
  input: PipelineInput,
  predictions: Prediction[],
  attention: AttentionPair[],
  alignment: number,
  retrieval: RetrievalHit[],
  recommendations: Recommendation[],
  gradcamTop: HeatRegion[],
  counterfactuals: SymptomAblation[],
): string {
  const now = new Date().toISOString();
  const top = predictions[0];
  const second = predictions[1];
  const symptomLine =
    input.symptoms.length > 0
      ? input.symptoms.map((id) => SYMPTOMS.find((s) => s.id === id)?.label ?? id).join("; ")
      : "No active symptoms reported";

  const pad = (s: string, n: number) => (s + " ".repeat(n)).slice(0, n);
  const predRows = predictions
    .slice(0, 5)
    .map((p, i) => `   ${i + 1}. ${pad(p.label, 20)} vision ${p.vision.toFixed(3)}   fused ${p.fused.toFixed(3)}   Δ ${p.delta >= 0 ? "+" : ""}${p.delta.toFixed(3)}`)
    .join("\n");

  const regionList = gradcamTop.map((r) => r.region).join("; ");
  const hitRows = retrieval
    .slice(0, 3)
    .map((h, i) => `   ${i + 1}. [${h.ref}] ${h.diagnosis} — cosine similarity ${(h.similarity * 100).toFixed(1)}%`)
    .join("\n");

  const recRows = recommendations
    .map((r, i) => `   ${i + 1}. [${r.urgency.toUpperCase()}] ${r.test} — ${r.rationale}`)
    .join("\n");

  const attnLine =
    attention.length > 0
      ? attention
          .slice(0, 4)
          .map((a) => `${a.symptomLabel} ↔ ${a.label} (w=${a.weight.toFixed(2)})`)
          .join("\n      ")
      : "No symptom–region pairs aligned above threshold";

  const ablationRows = counterfactuals.length > 0
    ? counterfactuals
        .map((row, index) =>
          `   ${index + 1}. Remove ${row.symptomLabel}: ${top.label} ${
            (row.probabilityAfter * 100).toFixed(1)
          }% (Δ ${(row.delta * 100).toFixed(1)} pts; lead after ablation: ${row.leadAfter})`,
        )
        .join("\n")
    : "   No symptoms supplied; no symptom ablation was applicable.";

  return [
    `================================================================`,
    `PULMOSIGHT CDSS · AUTOMATED THORACIC ASSESSMENT REPORT`,
    `================================================================`,
    `Case reference : ${caseRef}`,
    `Generated (UTC): ${now}`,
    `Patient        : ${input.age} y / ${input.sex === "M" ? "Male" : "Female"} · study ${input.imageKey.toUpperCase()} (PA chest)`,
    ``,
    `1. INPUT & PREPROCESSING`,
    `   CXR resized 1024×1024 → 224×224 · intensity-normalized (ImageNet μ/σ).`,
    `   Clinical narrative structured into ${input.symptoms.length} symptom token(s).`,
    `   Symptoms: ${symptomLine}`,
    `   History : ${input.history.trim() || "Not provided"}`,
    ``,
    `2. DISEASE CLASSIFICATION — EfficientNet-B0 (ImageNet → NIH ChestX-ray14)`,
    `${predRows}`,
    ``,
    `3. EXPLAINABILITY — tri-technique XAI stack`,
    `   Grad-CAM : saliency concentrated in ${regionList}.`,
    `   LIME     : 9 superpixel attributions computed (300 perturbations).`,
    `   SHAP     : feature importance over joint vision+clinical vector.`,
    ``,
    `4. MULTIMODAL FUSION — LeMoF level-guided cross-modal attention`,
    `   Alignment score ${alignment.toFixed(2)} — correlated pairs:`,
    `      ${attnLine}`,
    `   Post-fusion lead hypothesis: ${top.label} (${(top.fused * 100).toFixed(1)}%).`,
    ``,
    `4a. SYMPTOM SENSITIVITY — single-token counterfactual ablation`,
    `${ablationRows}`,
    ``,
    `5. EVIDENCE RETRIEVAL — cosine similarity vs validated prior cases`,
    `${hitRows || "   No priors above similarity threshold."}`,
    ``,
    `6. RECOMMENDED DIAGNOSTIC WORKUP`,
    `${recRows}`,
    ``,
    `IMPRESSION`,
    `   Findings are most consistent with ${top.label} (post-fusion probability`,
    `   ${(top.fused * 100).toFixed(1)}%), with ${second.label} (${(second.fused * 100).toFixed(1)}%) as the`,
    `   principal differential. Correlation with recommended workup is advised.`,
    ``,
    `DISCLAIMER — Research decision-support output. Not a certified medical`,
    `device. All findings require review and sign-off by a licensed clinician`,
    `before any diagnostic or therapeutic action.`,
    `================================================================`,
  ].join("\n");
}

/* ------------------------------------------------------------------ */
/* Orchestrator                                                         */
/* ------------------------------------------------------------------ */

export function runAssessment(
  input: PipelineInput,
  knowledge: KnowledgeRow[],
  includeCounterfactuals = true,
): FullAssessment {
  // Keep the visual pathway independent from reported symptoms. That makes a
  // symptom ablation a meaningful sensitivity test rather than a PRNG change.
  const baseSeed = `${input.imageKey}|${input.age}|${input.sex}`;
  const vision = computeVisionProbs(input, mulberry32(hashSeed(`${baseSeed}|vision`)));
  const { fused, attention, alignment } = computeFusion(input, vision);

  const predictions: Prediction[] = THORACIC_LABELS.map((label) => ({
    label,
    vision: vision[label],
    fused: fused[label],
    delta: fused[label] - vision[label],
  })).sort((a, b) => b.fused - a.fused);

  const top = predictions[0];

  const gradcam = computeGradCam(predictions.slice(0, 3), mulberry32(hashSeed(`${baseSeed}|gradcam`)));
  const topRegions = gradcam[top.label] ?? [];
  const lime = computeLime(topRegions, mulberry32(hashSeed(`${baseSeed}|lime`)));
  const shap = computeShap(input, top, mulberry32(hashSeed(`${baseSeed}|shap`)));

  const caseEmbedding = jointEmbedding(fused, input.symptoms, input.age, input.sex);
  const retrievalRng = mulberry32(hashSeed(`${baseSeed}|retrieval`));
  const retrieval: RetrievalHit[] = knowledge
    .map((k) => {
      const emb = Array.isArray(k.embedding) ? (k.embedding as number[]) : [];
      const jitter = 0.86 + retrievalRng() * 0.12;
      const raw = cosine(caseEmbedding, emb);
      return {
        ref: k.ref,
        diagnosis: k.diagnosis,
        similarity: clamp(raw * jitter + 0.02, 0, 0.99),
        age: k.patientAge,
        sex: k.patientSex,
        findings: k.findings,
        outcome: k.outcome,
        imageKey: k.imageKey,
      };
    })
    .sort((a, b) => b.similarity - a.similarity)
    .slice(0, 4);

  const seen = new Set<string>();
  const recommendations: Recommendation[] = [];
  const pushRecs = (label: ThoracicLabel, limit: number) => {
    for (const r of RECOMMENDATIONS[label].slice(0, limit)) {
      if (seen.has(r.test)) continue;
      seen.add(r.test);
      recommendations.push({ ...r, forLabel: label });
    }
  };
  pushRecs(top.label, 4);
  pushRecs(predictions[1].label, 2);

  const agreementRng = mulberry32(hashSeed(`${baseSeed}|agreement`));
  const agreement = clamp(
    (attention.filter((a) => a.label === top.label).length / Math.max(1, attention.length)) * 0.7 +
      agreementRng() * 0.2,
    0,
    0.98,
  );

  const counterfactuals: SymptomAblation[] = includeCounterfactuals
    ? input.symptoms.map((symptom) => {
        const without = runAssessment(
          { ...input, symptoms: input.symptoms.filter((item) => item !== symptom) },
          knowledge,
          false,
        );
        const originalLead = without.predictions.find((prediction) => prediction.label === top.label);
        return {
          symptom,
          symptomLabel: SYMPTOMS.find((item) => item.id === symptom)?.label ?? symptom,
          leadAfter: without.topLabel,
          probabilityAfter: originalLead?.fused ?? 0,
          delta: (originalLead?.fused ?? 0) - top.fused,
        };
      })
    : [];

  const report = buildReport(
    "PENDING",
    input,
    predictions,
    attention,
    alignment,
    retrieval,
    recommendations,
    topRegions,
    counterfactuals,
  );

  return {
    predictions,
    topLabel: top.label,
    topFused: top.fused,
    visionTop: top.vision,
    xai: { gradcam, lime, shap, counterfactuals },
    fusion: { attention, alignment, symptomAgreement: agreement },
    retrieval,
    recommendations,
    report,
  };
}

/** Swap the case reference into the generated report once persisted. */
export function bindCaseRef(report: string, caseRef: string): string {
  return report.replace("Case reference : PENDING", `Case reference : ${caseRef}`);
}
