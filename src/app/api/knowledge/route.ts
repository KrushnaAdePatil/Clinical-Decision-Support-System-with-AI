import { NextResponse } from "next/server";
import { db } from "@/db";
import { knowledgeCases } from "@/db/schema";
import { asc } from "drizzle-orm";
import { ensureKnowledgeSeeded } from "@/lib/seed";
import { springGet } from "@/lib/backend";
import { getMemKnowledge } from "@/lib/in-memory-store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  // Preferred path: Java Spring Boot main backend (production topology).
  const remote = await springGet("/api/knowledge");
  if (remote?.ok) {
    return NextResponse.json({ ...remote, source: "spring-boot" });
  }

  try {
    const seeded = await ensureKnowledgeSeeded();
    if (!seeded) {
      return NextResponse.json({ ok: true, cases: getMemKnowledge() });
    }
    const rows = await db
      .select({
        ref: knowledgeCases.ref,
        diagnosis: knowledgeCases.diagnosis,
        patientAge: knowledgeCases.patientAge,
        patientSex: knowledgeCases.patientSex,
        modality: knowledgeCases.modality,
        findings: knowledgeCases.findings,
        outcome: knowledgeCases.outcome,
        symptoms: knowledgeCases.symptoms,
        imageKey: knowledgeCases.imageKey,
        reviewStage: knowledgeCases.reviewStage,
      })
      .from(knowledgeCases)
      .orderBy(asc(knowledgeCases.ref));

    return NextResponse.json({ ok: true, cases: rows });
  } catch {
    // In-memory fallback if PostgreSQL is not running
    return NextResponse.json({ ok: true, cases: getMemKnowledge() });
  }
}
