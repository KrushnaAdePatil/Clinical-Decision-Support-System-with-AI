import {
  pgTable,
  serial,
  text,
  integer,
  real,
  jsonb,
  timestamp,
} from "drizzle-orm/pg-core";

/**
 * Intake cases — a single patient encounter submitted to the CDSS pipeline.
 */
export const cases = pgTable("cases", {
  id: serial("id").primaryKey(),
  caseRef: text("case_ref").notNull(),
  patientAge: integer("patient_age").notNull(),
  patientSex: text("patient_sex").notNull(),
  symptoms: text("symptoms").array().notNull(),
  clinicalHistory: text("clinical_history").notNull().default(""),
  imageKey: text("image_key").notNull(),
  status: text("status").notNull().default("analyzed"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

/**
 * Full pipeline output for a case — classification, XAI, fusion, retrieval,
 * recommendations and the consolidated report, plus clinician review state.
 */
export const assessments = pgTable("assessments", {
  id: serial("id").primaryKey(),
  caseId: integer("case_id")
    .notNull()
    .references(() => cases.id),
  topLabel: text("top_label").notNull(),
  topProbability: real("top_probability").notNull(),
  visionTopProbability: real("vision_top_probability").notNull(),
  attentionAlignment: real("attention_alignment").notNull(),
  predictions: jsonb("predictions").notNull(),
  xai: jsonb("xai").notNull(),
  fusion: jsonb("fusion").notNull(),
  retrieval: jsonb("retrieval").notNull(),
  recommendations: jsonb("recommendations").notNull(),
  report: text("report").notNull(),
  reviewStatus: text("review_status").notNull().default("pending"),
  reviewedBy: text("reviewed_by"),
  reviewVerdict: text("review_verdict"),
  reviewNotes: text("review_notes"),
  reviewedAt: timestamp("reviewed_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

/**
 * Embedded prior clinical cases — the evidence base for cosine-similarity
 * retrieval against each new assessment.
 */
export const knowledgeCases = pgTable("knowledge_cases", {
  id: serial("id").primaryKey(),
  ref: text("ref").notNull(),
  diagnosis: text("diagnosis").notNull(),
  patientAge: integer("patient_age").notNull(),
  patientSex: text("patient_sex").notNull(),
  modality: text("modality").notNull().default("CXR PA"),
  findings: text("findings").notNull(),
  outcome: text("outcome").notNull(),
  symptoms: text("symptoms").array().notNull(),
  embedding: jsonb("embedding").notNull(),
  imageKey: text("image_key").notNull(),
  reviewStage: text("review_stage").notNull().default("Validated"),
  addedAt: timestamp("added_at").notNull().defaultNow(),
});
