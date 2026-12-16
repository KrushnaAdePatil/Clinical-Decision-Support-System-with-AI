import { NextResponse } from "next/server";
import { createHash } from "node:crypto";
import { db } from "@/db";
import { cases, assessments, knowledgeCases } from "@/db/schema";
import { sql } from "drizzle-orm";
import {
  runAssessment,
  bindCaseRef,
  jointEmbedding,
  synthesizeCaseVector,
  type PipelineInput,
} from "@/lib/inference";
import { ensureKnowledgeSeeded } from "@/lib/seed";
import { addMemAssessment, addMemCase } from "@/lib/in-memory-store";
import { SEED_KNOWLEDGE_CASES } from "@/lib/seed-data";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface AnalyzeRequestBody extends Partial<PipelineInput> {
  customImageDataUrl?: string;
}

interface PyTorchBridgeResult {
  gradcamB64?: string;
  limeB64?: string;
  topDiagnosis?: string;
  confidence?: number;
  engine: "pytorch-resnet18" | "ts-deterministic";
}

async function tryPyTorchXaiBridge(
  input: PipelineInput,
  customImageDataUrl?: string,
): Promise<PyTorchBridgeResult> {
  if (!customImageDataUrl || !customImageDataUrl.startsWith("data:image/")) {
    return { engine: "ts-deterministic" };
  }

  const pyUrl = process.env.PYTHON_CDSS_URL || "http://127.0.0.1:8000";
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3500);

  try {
    const commaIdx = customImageDataUrl.indexOf(",");
    if (commaIdx === -1) return { engine: "ts-deterministic" };
    const header = customImageDataUrl.slice(0, commaIdx);
    const b64 = customImageDataUrl.slice(commaIdx + 1);
    const mimeMatch = header.match(/data:(image\/[a-zA-Z0-9.+-]+);base64/);
    const mime = mimeMatch?.[1] ?? "image/png";
    const buffer = Buffer.from(b64, "base64");

    const form = new FormData();
    form.append("patient_name", "Next.js Assessment Session");
    form.append("patient_age", String(input.age));
    form.append("patient_sex", input.sex);
    form.append("clinical_history", input.history);
    form.append("symptoms", input.symptoms.join(","));
    form.append("image", new Blob([buffer], { type: mime }), "uploaded-cxr.png");

    const res = await fetch(`${pyUrl}/api/predict`, {
      method: "POST",
      body: form,
      signal: controller.signal,
    });
    if (!res.ok) return { engine: "ts-deterministic" };

    const json = (await res.json()) as {
      ok?: boolean;
      gradcam_b64?: string;
      lime_b64?: string;
      top_diagnosis?: string;
      confidence?: number;
    };
    if (!json.ok) return { engine: "ts-deterministic" };

    return {
      engine: "pytorch-resnet18",
      gradcamB64: json.gradcam_b64,
      limeB64: json.lime_b64,
      topDiagnosis: json.top_diagnosis,
      confidence: json.confidence,
    };
  } catch {
    return { engine: "ts-deterministic" };
  } finally {
    clearTimeout(timer);
  }
}

export async function POST(req: Request) {
  let input: PipelineInput = {
    age: 55,
    sex: "M",
    symptoms: [],
    history: "",
    imageKey: "v1",
  };
  let customImageDataUrl: string | undefined;

  try {
    const body = (await req.json()) as AnalyzeRequestBody;
    customImageDataUrl =
      typeof body.customImageDataUrl === "string" && body.customImageDataUrl.startsWith("data:image/")
        ? body.customImageDataUrl.slice(0, 6_000_000)
        : undefined;

    let imageKey = String(body.imageKey ?? "v1");
    if (imageKey === "custom" && customImageDataUrl) {
      // Fingerprint custom uploads so distinct radiographs produce distinct seeds
      const digest = createHash("sha256").update(customImageDataUrl).digest("hex").slice(0, 8);
      imageKey = `custom-${digest}`;
    }

    input = {
      age: Math.min(100, Math.max(1, Number(body.age) || 55)),
      sex: body.sex === "F" ? "F" : "M",
      symptoms: Array.isArray(body.symptoms) ? body.symptoms.slice(0, 14).map(String) : [],
      history: String(body.history ?? "").slice(0, 2000),
      imageKey,
    };
  } catch {
    /* fallback to default input */
  }

  const pyBridge = await tryPyTorchXaiBridge(input, customImageDataUrl);

  // 1. Try PostgreSQL database first
  try {
    await ensureKnowledgeSeeded();

    const countRows = await db.select({ count: sql<number>`count(*)::int` }).from(cases);
    const caseRef = `CX-${1400 + (countRows[0]?.count ?? 0) + 1}`;

    const [caseRow] = await db
      .insert(cases)
      .values({
        caseRef,
        patientAge: input.age,
        patientSex: input.sex,
        symptoms: input.symptoms,
        clinicalHistory: input.history,
        imageKey: input.imageKey,
        status: "analyzed",
      })
      .returning();

    const knowledge = await db.select().from(knowledgeCases);
    const result = runAssessment(input, knowledge);
    const report = bindCaseRef(result.report, caseRef);

    const [assessment] = await db
      .insert(assessments)
      .values({
        caseId: caseRow.id,
        topLabel: result.topLabel,
        topProbability: result.topFused,
        visionTopProbability: result.visionTop,
        attentionAlignment: result.fusion.alignment,
        predictions: result.predictions,
        xai: result.xai,
        fusion: result.fusion,
        retrieval: result.retrieval,
        recommendations: result.recommendations,
        report,
      })
      .returning();

    return NextResponse.json({
      ok: true,
      caseRef,
      caseId: caseRow.id,
      assessmentId: assessment.id,
      reviewStatus: assessment.reviewStatus,
      engine: pyBridge.engine,
      pytorchOverlays: pyBridge.gradcamB64
        ? {
            gradcamB64: pyBridge.gradcamB64,
            limeB64: pyBridge.limeB64,
            topDiagnosis: pyBridge.topDiagnosis,
            confidence: pyBridge.confidence,
          }
        : undefined,
      result: { ...result, report },
    });
  } catch {
    // 2. In-memory fallback for local environments without PostgreSQL running
    console.warn("[analyze] PostgreSQL unreachable, using in-memory store for local execution.");
    const { caseRef, caseId } = addMemCase(input);

    const syntheticKnowledge = SEED_KNOWLEDGE_CASES.map((c, i) => {
      const probs = synthesizeCaseVector(c.diagnosis, c.comorbid, 4100 + i * 97);
      return {
        ref: c.ref,
        diagnosis: c.diagnosis,
        patientAge: c.age,
        patientSex: c.sex,
        modality: "CXR PA",
        findings: c.findings,
        outcome: c.outcome,
        symptoms: c.symptoms,
        embedding: jointEmbedding(probs, c.symptoms, c.age, c.sex),
        imageKey: c.imageKey,
      };
    });

    const result = runAssessment(input, syntheticKnowledge);
    const report = bindCaseRef(result.report, caseRef);

    const assessmentId = addMemAssessment({
      caseId,
      topLabel: result.topLabel,
      topProbability: result.topFused,
      visionTopProbability: result.visionTop,
      attentionAlignment: result.fusion.alignment,
      predictions: result.predictions,
      xai: result.xai,
      fusion: result.fusion,
      retrieval: result.retrieval,
      recommendations: result.recommendations,
      report,
    });

    return NextResponse.json({
      ok: true,
      caseRef,
      caseId,
      assessmentId,
      reviewStatus: "pending",
      engine: pyBridge.engine,
      pytorchOverlays: pyBridge.gradcamB64
        ? {
            gradcamB64: pyBridge.gradcamB64,
            limeB64: pyBridge.limeB64,
            topDiagnosis: pyBridge.topDiagnosis,
            confidence: pyBridge.confidence,
          }
        : undefined,
      result: { ...result, report },
    });
  }
}
