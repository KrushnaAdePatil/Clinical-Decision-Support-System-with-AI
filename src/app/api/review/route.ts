import { NextResponse } from "next/server";
import { db } from "@/db";
import { assessments } from "@/db/schema";
import { eq } from "drizzle-orm";
import { reviewMemAssessment } from "@/lib/in-memory-store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const VERDICTS = new Set(["confirmed", "adjusted", "escalated"]);

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const assessmentId = Number(body.assessmentId);
    const reviewer = String(body.reviewer ?? "").trim().slice(0, 120);
    const verdict = String(body.verdict ?? "");
    const notes = String(body.notes ?? "").slice(0, 2000);

    if (!assessmentId || !reviewer || !VERDICTS.has(verdict)) {
      return NextResponse.json(
        { ok: false, error: "INVALID_PAYLOAD", detail: "assessmentId, reviewer and a valid verdict are required." },
        { status: 400 },
      );
    }

    try {
      const [updated] = await db
        .update(assessments)
        .set({
          reviewStatus: "reviewed",
          reviewedBy: reviewer,
          reviewVerdict: verdict,
          reviewNotes: notes,
          reviewedAt: new Date(),
        })
        .where(eq(assessments.id, assessmentId))
        .returning();

      if (updated) {
        return NextResponse.json({ ok: true, assessment: updated });
      }
    } catch {
      // Fallback to in-memory store
      const success = reviewMemAssessment(assessmentId, reviewer, verdict, notes);
      if (success) {
        return NextResponse.json({
          ok: true,
          assessment: {
            id: assessmentId,
            reviewStatus: "reviewed",
            reviewedBy: reviewer,
            reviewVerdict: verdict,
            reviewNotes: notes,
            reviewedAt: new Date().toISOString(),
          },
        });
      }
    }

    return NextResponse.json({ ok: false, error: "NOT_FOUND" }, { status: 404 });
  } catch (error) {
    console.error("[review]", error);
    return NextResponse.json(
      { ok: false, error: "REVIEW_FAILED", detail: error instanceof Error ? error.message : "Unknown fault." },
      { status: 500 },
    );
  }
}
