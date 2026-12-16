/**
 * Resilient in-memory store for local zero-config execution.
 * When PostgreSQL is not running on localhost (e.g., developer has no DB setup),
 * the app seamlessly falls back to this memory store so all features work
 * out-of-the-box in any local browser without crashes.
 */

import { SEED_KNOWLEDGE_CASES, type SeedCase } from "./seed-data";

export interface MemCase {
  id: number;
  caseRef: string;
  patientAge: number;
  patientSex: string;
  symptoms: string[];
  clinicalHistory: string;
  imageKey: string;
  status: string;
  createdAt: Date;
}

export interface MemAssessment {
  id: number;
  caseId: number;
  topLabel: string;
  topProbability: number;
  visionTopProbability: number;
  attentionAlignment: number;
  predictions: any;
  xai: any;
  fusion: any;
  retrieval: any;
  recommendations: any;
  report: string;
  reviewStatus: string;
  reviewedBy: string | null;
  reviewVerdict: string | null;
  reviewNotes: string | null;
  reviewedAt: Date | null;
  createdAt: Date;
}

interface GlobalStore {
  cases: MemCase[];
  assessments: MemAssessment[];
  caseCounter: number;
  assessmentCounter: number;
}

const g = globalThis as unknown as { __pulmosightMemStore?: GlobalStore };

if (!g.__pulmosightMemStore) {
  g.__pulmosightMemStore = {
    cases: [
      {
        id: 1,
        caseRef: "CX-1401",
        patientAge: 58,
        patientSex: "M",
        symptoms: ["fever", "cough", "dyspnea"],
        clinicalHistory: "Admitted via ER with productive cough and fever.",
        imageKey: "v2",
        status: "analyzed",
        createdAt: new Date(Date.now() - 3600000),
      },
    ],
    assessments: [
      {
        id: 1,
        caseId: 1,
        topLabel: "Pneumonia",
        topProbability: 0.599,
        visionTopProbability: 0.346,
        attentionAlignment: 0.901,
        predictions: [],
        xai: {},
        fusion: { attention: [], alignment: 0.901 },
        retrieval: [],
        recommendations: [
          { test: "CBC with differential", rationale: "Confirm leukocytosis", urgency: "priority", forLabel: "Pneumonia" },
          { test: "Sputum Gram stain & culture", rationale: "Pathogen-directed therapy", urgency: "routine", forLabel: "Pneumonia" },
        ],
        report: `PULMOSIGHT CDSS · AUTOMATED THORACIC ASSESSMENT REPORT\nCase reference : CX-1401\nPatient        : 58 y / Male · study V2\n\n1. INPUT & PREPROCESSING\n   CXR resized 224x224 · ImageNet normalized.\n   Symptoms: Shortness of breath, Cough, Fever.\n\n2. DISEASE CLASSIFICATION\n   1. Pneumonia            vision 0.346   fused 0.599\n\n3. EXPLAINABILITY\n   Grad-CAM: Right lower zone; LIME: superpixels calculated; SHAP: kernel importance.\n\n4. MULTIMODAL FUSION\n   Alignment score 0.90.\n\nIMPRESSION: Findings most consistent with Pneumonia (59.9%).\nDISCLAIMER: Research prototype; requires licensed clinician sign-off.`,
        reviewStatus: "reviewed",
        reviewedBy: "Dr. L. Okafor, MD — Thoracic Radiology",
        reviewVerdict: "confirmed",
        reviewNotes: "Grad-CAM saliency concordant with RLL opacity. Initiated CAP protocol.",
        reviewedAt: new Date(Date.now() - 1800000),
        createdAt: new Date(Date.now() - 3600000),
      },
    ],
    caseCounter: 1401,
    assessmentCounter: 1,
  };
}

export const memStore = g.__pulmosightMemStore;

export function addMemCase(input: {
  age: number;
  sex: string;
  symptoms: string[];
  history: string;
  imageKey: string;
}): { caseRef: string; caseId: number } {
  memStore.caseCounter += 1;
  const caseRef = `CX-${memStore.caseCounter}`;
  const c: MemCase = {
    id: memStore.cases.length + 1,
    caseRef,
    patientAge: input.age,
    patientSex: input.sex,
    symptoms: input.symptoms,
    clinicalHistory: input.history,
    imageKey: input.imageKey,
    status: "analyzed",
    createdAt: new Date(),
  };
  memStore.cases.unshift(c);
  return { caseRef, caseId: c.id };
}

export function addMemAssessment(data: {
  caseId: number;
  topLabel: string;
  topProbability: number;
  visionTopProbability: number;
  attentionAlignment: number;
  predictions: any;
  xai: any;
  fusion: any;
  retrieval: any;
  recommendations: any;
  report: string;
}): number {
  memStore.assessmentCounter += 1;
  const a: MemAssessment = {
    id: memStore.assessmentCounter,
    caseId: data.caseId,
    topLabel: data.topLabel,
    topProbability: data.topProbability,
    visionTopProbability: data.visionTopProbability,
    attentionAlignment: data.attentionAlignment,
    predictions: data.predictions,
    xai: data.xai,
    fusion: data.fusion,
    retrieval: data.retrieval,
    recommendations: data.recommendations,
    report: data.report,
    reviewStatus: "pending",
    reviewedBy: null,
    reviewVerdict: null,
    reviewNotes: null,
    reviewedAt: null,
    createdAt: new Date(),
  };
  memStore.assessments.unshift(a);
  return a.id;
}

export function getMemCases() {
  return memStore.cases.map((c) => {
    const a = memStore.assessments.find((x) => x.caseId === c.id);
    return {
      caseId: c.id,
      caseRef: c.caseRef,
      patientAge: c.patientAge,
      patientSex: c.patientSex,
      symptoms: c.symptoms,
      imageKey: c.imageKey,
      createdAt: c.createdAt.toISOString(),
      assessmentId: a?.id ?? null,
      topLabel: a?.topLabel ?? null,
      topProbability: a?.topProbability ?? null,
      attentionAlignment: a?.attentionAlignment ?? null,
      reviewStatus: a?.reviewStatus ?? null,
    };
  });
}

export function getMemReports() {
  return memStore.assessments.map((a) => {
    const c = memStore.cases.find((x) => x.id === a.caseId);
    return {
      assessmentId: a.id,
      topLabel: a.topLabel,
      topProbability: a.topProbability,
      visionTopProbability: a.visionTopProbability,
      attentionAlignment: a.attentionAlignment,
      report: a.report,
      recommendations: a.recommendations,
      retrieval: a.retrieval,
      reviewStatus: a.reviewStatus,
      reviewedBy: a.reviewedBy,
      reviewVerdict: a.reviewVerdict,
      reviewNotes: a.reviewNotes,
      reviewedAt: a.reviewedAt?.toISOString() ?? null,
      createdAt: a.createdAt.toISOString(),
      caseRef: c?.caseRef ?? `CX-${1400 + a.id}`,
      patientAge: c?.patientAge ?? 55,
      patientSex: c?.patientSex ?? "M",
      symptoms: c?.symptoms ?? [],
      imageKey: c?.imageKey ?? "v1",
    };
  });
}

export function reviewMemAssessment(
  id: number,
  reviewer: string,
  verdict: string,
  notes: string
): boolean {
  const a = memStore.assessments.find((x) => x.id === id);
  if (!a) return false;
  a.reviewStatus = "reviewed";
  a.reviewedBy = reviewer;
  a.reviewVerdict = verdict;
  a.reviewNotes = notes;
  a.reviewedAt = new Date();
  return true;
}

export function getMemMetrics() {
  const total = memStore.assessments.length;
  const pending = memStore.assessments.filter((a) => a.reviewStatus === "pending").length;
  const sumProb = memStore.assessments.reduce((acc, a) => acc + a.topProbability, 0);
  return {
    assessmentsRun: total,
    casesLogged: memStore.cases.length,
    avgFusedConfidence: total > 0 ? sumProb / total : 0.65,
    pendingReview: pending,
    reviewed: total - pending,
  };
}

export function getMemKnowledge() {
  return SEED_KNOWLEDGE_CASES.map((c: SeedCase) => ({
    ref: c.ref,
    diagnosis: c.diagnosis,
    patientAge: c.age,
    patientSex: c.sex,
    modality: "CXR PA",
    findings: c.findings,
    outcome: c.outcome,
    symptoms: c.symptoms,
    imageKey: c.imageKey,
    reviewStage: "Validated",
  }));
}
