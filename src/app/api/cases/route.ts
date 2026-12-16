import { NextResponse } from "next/server";
import { db } from "@/db";
import { cases, assessments } from "@/db/schema";
import { desc, eq } from "drizzle-orm";
import { getMemCases } from "@/lib/in-memory-store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const rows = await db
      .select({
        caseId: cases.id,
        caseRef: cases.caseRef,
        patientAge: cases.patientAge,
        patientSex: cases.patientSex,
        symptoms: cases.symptoms,
        imageKey: cases.imageKey,
        createdAt: cases.createdAt,
        assessmentId: assessments.id,
        topLabel: assessments.topLabel,
        topProbability: assessments.topProbability,
        attentionAlignment: assessments.attentionAlignment,
        reviewStatus: assessments.reviewStatus,
      })
      .from(cases)
      .leftJoin(assessments, eq(assessments.caseId, cases.id))
      .orderBy(desc(cases.createdAt))
      .limit(60);

    return NextResponse.json({ ok: true, cases: rows });
  } catch {
    // Fallback to in-memory store if DB is not available locally
    return NextResponse.json({ ok: true, cases: getMemCases() });
  }
}
