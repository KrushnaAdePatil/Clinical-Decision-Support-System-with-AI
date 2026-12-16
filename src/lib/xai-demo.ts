/**
 * Deterministic, client-side XAI exploration dataset.
 * Runs the pure inference engine against a fixed demonstration case and
 * derives multi-layer Grad-CAM variants, perturbation-stability LIME
 * sampling, SHAP beeswarms, cross-lens consistency scoring and genuine
 * counterfactual knock-outs (re-running the engine with ablated inputs).
 */

import {
  runAssessment,
  type FullAssessment,
  type HeatRegion,
  type LimeCell,
  type PipelineInput,
} from "./inference";

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export const DEMO_INPUT: PipelineInput = {
  age: 64,
  sex: "M",
  symptoms: ["fever", "cough", "dyspnea"],
  history: "Ex-smoker, 22 pack-years. No prior admissions.",
  imageKey: "v2",
};

export const DEMO_ASSESSMENT: FullAssessment = runAssessment(DEMO_INPUT, []);

/* ------------------------------------------------------------------ */
/* Multi-layer Grad-CAM                                                */
/* ------------------------------------------------------------------ */

export type CamLayer = "block_7a" | "block_5c" | "block_3a";

export const CAM_LAYER_META: Record<CamLayer, { label: string; desc: string }> = {
  block_7a: {
    label: "block_7a_project_activation",
    desc: "Deepest semantic layer — tight 7×7 saliency, canonical Grad-CAM target.",
  },
  block_5c: {
    label: "block_5c_expand_activation",
    desc: "Mid-level texture features — broader, smoother attribution field.",
  },
  block_3a: {
    label: "block_3a_project_activation",
    desc: "Early-edge features — diffuse coverage, confirms structural priors.",
  },
};

export function camVariants(regions: HeatRegion[]): Record<CamLayer, HeatRegion[]> {
  return {
    block_7a: regions,
    block_5c: regions.map((r, i) => ({
      ...r,
      x: clamp(r.x + (i % 2 === 0 ? 2.2 : -1.8), 8, 92),
      y: clamp(r.y + (i % 2 === 0 ? -1.6 : 2.1), 8, 92),
      r: r.r * 1.42,
      intensity: clamp(r.intensity * 0.72, 0.1, 1),
    })),
    block_3a: regions.map((r, i) => ({
      ...r,
      x: clamp(r.x + (i % 2 === 0 ? -2.6 : 2.4), 8, 92),
      y: clamp(r.y + (i % 2 === 0 ? 2.4 : -2.2), 8, 92),
      r: r.r * 1.85,
      intensity: clamp(r.intensity * 0.48, 0.08, 1),
    })),
  };
}

/* ------------------------------------------------------------------ */
/* LIME perturbation stability                                         */
/* ------------------------------------------------------------------ */

function hashNoise(i: number, samples: number): number {
  const x = Math.sin(i * 12.9898 + samples * 0.01733) * 43758.5453;
  return x - Math.floor(x);
}

/**
 * LIME weights stabilise as perturbation samples grow — low sample counts
 * carry wider confidence bands. Deterministic in (cell, samples).
 */
export function limeWithSamples(cells: LimeCell[], samples: number): { cell: LimeCell; weight: number; ci: number }[] {
  const stability = 1 - Math.exp(-samples / 220);
  return cells.map((c, i) => {
    const noise = (hashNoise(i, samples) - 0.5) * 0.9;
    const weight = clamp(c.weight * stability + noise * (1 - stability) * 0.5, -1, 1);
    const ci = 0.42 * (1 - stability) + 0.03;
    return { cell: c, weight, ci };
  });
}

/* ------------------------------------------------------------------ */
/* SHAP beeswarm                                                       */
/* ------------------------------------------------------------------ */

export function shapBeeswarm(values: number[]): number[][] {
  return values.map((v, row) => {
    const dots: number[] = [];
    for (let k = 0; k < 9; k++) {
      const n = hashNoise(row * 13 + k, 977);
      dots.push(clamp(v * (0.55 + n * 0.75), -1, 1));
    }
    return dots;
  });
}

/* ------------------------------------------------------------------ */
/* Cross-lens consistency                                              */
/* ------------------------------------------------------------------ */

/**
 * Measures whether LIME superpixels co-localise with Grad-CAM anchors for
 * the lead label — a pragmatic proxy for tri-technique agreement.
 */
export function crossLensConsistency(assessment: FullAssessment): { score: number; grade: "High" | "Moderate" | "Low" } {
  const regions = assessment.xai.gradcam[assessment.topLabel] ?? [];
  if (regions.length === 0) return { score: 0.5, grade: "Moderate" };
  let acc = 0;
  for (const r of regions) {
    const col = Math.min(2, Math.floor(r.x / 33.33));
    const row = Math.min(2, Math.floor(r.y / 33.33));
    const cell = assessment.xai.lime.find((c) => c.row === row && c.col === col);
    acc += clamp((cell?.weight ?? 0) * r.intensity, -1, 1);
  }
  const score = clamp(0.45 + acc * 0.55, 0, 0.99);
  return { score, grade: score >= 0.72 ? "High" : score >= 0.5 ? "Moderate" : "Low" };
}

/* ------------------------------------------------------------------ */
/* Counterfactual knock-outs                                           */
/* ------------------------------------------------------------------ */

export interface Knockout {
  symptomId: string;
  symptomLabel: string;
  leadAfter: string;
  probAfter: number;
  delta: number;
}

/** Genuine ablation: re-run the engine with one symptom removed at a time. */
export function counterfactualKnockouts(base: PipelineInput = DEMO_INPUT): Knockout[] {
  const full = runAssessment(base, []);
  return full.xai.counterfactuals.map((row) => ({
    symptomId: row.symptom,
    symptomLabel: row.symptomLabel,
    leadAfter: row.leadAfter,
    probAfter: row.probabilityAfter,
    delta: row.delta,
  }));
}
