import { NextResponse } from "next/server";
import { db } from "@/db";
import { cases, assessments } from "@/db/schema";
import { desc, eq } from "drizzle-orm";
import { getMemReports } from "@/lib/in-memory-store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const rows = await db
      .select({
        assessmentId: assessments.id,
        topLabel: assessments.topLabel,
        topProbability: assessments.topProbability,
        visionTopProbability: assessments.visionTopProbability,
        attentionAlignment: assessments.attentionAlignment,
        report: assessments.report,
        recommendations: assessments.recommendations,
        retrieval: assessments.retrieval,
        reviewStatus: assessments.reviewStatus,
        reviewedBy: assessments.reviewedBy,
        reviewVerdict: assessments.reviewVerdict,
        reviewNotes: assessments.reviewNotes,
        reviewedAt: assessments.reviewedAt,
        createdAt: assessments.createdAt,
        caseRef: cases.caseRef,
        patientAge: cases.patientAge,
        patientSex: cases.patientSex,
        symptoms: cases.symptoms,
        imageKey: cases.imageKey,
      })
      .from(assessments)
      .innerJoin(cases, eq(assessments.caseId, cases.id))
      .orderBy(desc(assessments.createdAt))
      .limit(40);

    return NextResponse.json({ ok: true, reports: rows });
  } catch {
    // Fallback to in-memory store for local execution without DB
    return NextResponse.json({ ok: true, reports: getMemReports() });
  }
}
