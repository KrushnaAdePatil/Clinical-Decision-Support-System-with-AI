import { db } from "@/db";
import { knowledgeCases } from "@/db/schema";
import { sql } from "drizzle-orm";
import { synthesizeCaseVector, jointEmbedding } from "./inference";
import { SEED_KNOWLEDGE_CASES } from "./seed-data";

export async function ensureKnowledgeSeeded(): Promise<boolean> {
  try {
    const rows = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(knowledgeCases);
    const count = rows[0]?.count ?? 0;
    if (count > 0) return true;

    await db.insert(knowledgeCases).values(
      SEED_KNOWLEDGE_CASES.map((c, i) => {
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
          reviewStage: "Validated",
        };
      }),
    );
    return true;
  } catch {
    // Tables not provisioned yet — pages degrade to in-memory fallback.
    return false;
  }
}
