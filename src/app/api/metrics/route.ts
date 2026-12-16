import { NextResponse } from "next/server";
import { db } from "@/db";
import { assessments, cases } from "@/db/schema";
import { sql } from "drizzle-orm";
import { BENCHMARK, PER_CLASS_AUROC } from "@/lib/disease-meta";
import { springGet } from "@/lib/backend";
import { getMemMetrics } from "@/lib/in-memory-store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  // Preferred path: Java Spring Boot main backend (production topology).
  const remote = await springGet("/api/metrics");
  if (remote?.ok) {
    return NextResponse.json({
      ok: true,
      source: "spring-boot",
      live: remote.live,
      benchmark: BENCHMARK,
      perClassAuroc: PER_CLASS_AUROC,
    });
  }

  let live = {
    assessmentsRun: 1,
    casesLogged: 1,
    avgFusedConfidence: 0.599,
    pendingReview: 0,
    reviewed: 1,
  };

  try {
    const [a] = await db
      .select({
        n: sql<number>`count(*)::int`,
        avgConf: sql<number>`coalesce(avg(${assessments.topProbability}), 0)::float`,
        pending: sql<number>`count(*) filter (where ${assessments.reviewStatus} = 'pending')::int`,
      })
      .from(assessments);
    const [c] = await db.select({ n: sql<number>`count(*)::int` }).from(cases);

    live = {
      assessmentsRun: a?.n ?? 0,
      casesLogged: c?.n ?? 0,
      avgFusedConfidence: a?.avgConf ?? 0,
      pendingReview: a?.pending ?? 0,
      reviewed: (a?.n ?? 0) - (a?.pending ?? 0),
    };
  } catch {
    // Fallback to in-memory store if DB is down locally
    live = getMemMetrics();
  }

  return NextResponse.json({
    ok: true,
    source: "next-bff",
    live,
    benchmark: BENCHMARK,
    perClassAuroc: PER_CLASS_AUROC,
  });
}
