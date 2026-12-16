"use client";

import { useEffect, useState } from "react";
import { motion } from "motion/react";
import {
  Archive,
  BookOpen,
  CalendarClock,
  CircleDashed,
  FileSearch,
  Loader2,
} from "lucide-react";
import SiteHeader from "@/components/layout/SiteHeader";
import SiteFooter from "@/components/layout/SiteFooter";
import { SAMPLE_CXRS, SYMPTOMS } from "@/lib/disease-meta";

interface CaseRow {
  caseId: number;
  caseRef: string;
  patientAge: number;
  patientSex: string;
  symptoms: string[];
  imageKey: string;
  createdAt: string;
  assessmentId: number | null;
  topLabel: string | null;
  topProbability: number | null;
  attentionAlignment: number | null;
  reviewStatus: string | null;
}

interface KnowledgeRowItem {
  ref: string;
  diagnosis: string;
  patientAge: number;
  patientSex: string;
  modality: string;
  findings: string;
  outcome: string;
  symptoms: string[];
  imageKey: string;
  reviewStage: string;
}

const symptomLabel = (id: string) => SYMPTOMS.find((s) => s.id === id)?.label ?? id;
const study = (key: string) => SAMPLE_CXRS.find((s) => s.key === key);

export default function CasesPage() {
  const [tab, setTab] = useState<"session" | "kb">("session");
  const [cases, setCases] = useState<CaseRow[]>([]);
  const [kb, setKb] = useState<KnowledgeRowItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [dbReady, setDbReady] = useState(true);

  useEffect(() => {
    Promise.all([
      fetch("/api/cases").then((r) => r.json()),
      fetch("/api/knowledge").then((r) => r.json()),
    ])
      .then(([c, k]) => {
        setCases(c.cases ?? []);
        setKb(k.cases ?? []);
        setDbReady(c.ok !== false || k.ok !== false);
      })
      .catch(() => setDbReady(false))
      .finally(() => setLoading(false));
  }, []);

  return (
    <>
      <SiteHeader />
      <main className="relative mx-auto max-w-[1440px] px-5 pb-24 pt-28 md:px-8">
        <div className="flex items-center gap-2.5">
          <span className="h-2 w-2 rounded-full bg-pulse" />
          <span className="font-mono text-[11px] uppercase tracking-[0.18em] text-pulse">Case Archive</span>
        </div>
        <h1 className="mt-2.5 max-w-3xl font-display text-3xl font-semibold tracking-tight text-snow md:text-4xl">
          Session Cases &amp; Validated Evidence Base
        </h1>
        <p className="mt-3 max-w-2xl text-[14.5px] leading-relaxed text-mist">
          Every assessment executed in this environment is persisted for retrospective audit, while
          the validated knowledge base supplies precedent cases for cosine-similarity retrieval.
        </p>

        <div className="mt-10 flex gap-2">
          {(
            [
              { id: "session", label: `Session cases (${cases.length})`, icon: Archive },
              { id: "kb", label: `Knowledge base (${kb.length})`, icon: BookOpen },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`inline-flex items-center gap-2 rounded-full border px-5 py-2.5 font-mono text-[11px] uppercase tracking-[0.14em] transition-all ${
                tab === t.id ? "border-pulse/50 bg-pulse/10 text-snow" : "border-line text-dim hover:text-mist"
              }`}
            >
              <t.icon className="h-3.5 w-3.5" />
              {t.label}
            </button>
          ))}
        </div>

        {!dbReady && !loading && (
          <div className="mt-6 rounded-2xl border border-ember/30 bg-ember/8 px-5 py-4 text-[13px] text-ember">
            Database tables are not provisioned yet — the archive will populate once schema push has
            been applied (npx drizzle-kit push).
          </div>
        )}

        {loading ? (
          <div className="mt-10 flex items-center gap-3 text-mist">
            <Loader2 className="h-4 w-4 animate-spin text-pulse" />
            <span className="font-mono text-[11px] uppercase tracking-[0.2em]">Hydrating archive…</span>
          </div>
        ) : tab === "session" ? (
          <div className="mt-8 overflow-hidden rounded-2xl border border-line">
            <div className="grid grid-cols-[110px_1fr_130px_110px_110px] gap-4 border-b border-line bg-raised/50 px-5 py-3.5 font-mono text-[9.5px] uppercase tracking-[0.2em] text-dim max-lg:hidden">
              <span>Case</span>
              <span>Presentation</span>
              <span>Lead hypothesis</span>
              <span>Confidence</span>
              <span>Review</span>
            </div>
            {cases.length === 0 && (
              <div className="flex flex-col items-center gap-4 px-6 py-20 text-center">
                <CircleDashed className="h-8 w-8 text-dim" strokeWidth={1.4} />
                <p className="max-w-sm text-[13.5px] text-mist">
                  No session cases logged. Execute the six-stage pipeline from the assessment
                  console and cases will persist here.
                </p>
              </div>
            )}
            {cases.map((c, i) => (
              <motion.div
                key={c.caseId}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: Math.min(i * 0.04, 0.4) }}
                className="grid gap-3 border-b border-line/60 px-5 py-4 transition-colors hover:bg-panel/60 max-lg:grid-cols-2 lg:grid-cols-[110px_1fr_130px_110px_110px] lg:items-center lg:gap-4"
              >
                <span className="font-mono text-[11.5px] font-semibold text-pulse">{c.caseRef}</span>
                <div>
                  <p className="text-[13px] text-snow">
                    {c.patientAge}y / {c.patientSex === "M" ? "Male" : "Female"} · study {c.imageKey.toUpperCase()}
                  </p>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {c.symptoms.slice(0, 3).map((s) => (
                      <span key={s} className="rounded-full border border-line px-2 py-0.5 font-mono text-[9px] text-dim">
                        {symptomLabel(s)}
                      </span>
                    ))}
                    {c.symptoms.length > 3 && (
                      <span className="font-mono text-[9px] text-dim">+{c.symptoms.length - 3}</span>
                    )}
                  </div>
                </div>
                <span className="text-[13px] font-medium text-snow">{c.topLabel ?? "—"}</span>
                <span className="font-mono text-[12px] text-mist">
                  {c.topProbability != null ? `${(c.topProbability * 100).toFixed(1)}%` : "—"}
                </span>
                <span
                  className={`w-fit rounded-full border px-2.5 py-1 font-mono text-[9px] uppercase tracking-[0.14em] ${
                    c.reviewStatus === "reviewed"
                      ? "border-mint/35 bg-mint/10 text-mint"
                      : "border-ember/35 bg-ember/10 text-ember"
                  }`}
                >
                  {c.reviewStatus ?? "pending"}
                </span>
              </motion.div>
            ))}
          </div>
        ) : (
          <div className="mt-8 grid gap-5 md:grid-cols-2 xl:grid-cols-3">
            {kb.map((k, i) => (
              <motion.div
                key={k.ref}
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: Math.min(i * 0.05, 0.5) }}
                className="panel group overflow-hidden transition-transform duration-300 hover:-translate-y-1"
              >
                <div className="relative h-44 overflow-hidden bg-black">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={study(k.imageKey)?.src ?? "/cxr/v1.jpg"}
                    alt={`Reference study for ${k.diagnosis}`}
                    className="h-full w-full object-cover opacity-80 [filter:contrast(1.05)_saturate(0.5)] transition-transform duration-500 group-hover:scale-[1.03]"
                  />
                  <span className="absolute left-3 top-3 rounded-full border border-line bg-ink/75 px-2.5 py-1 font-mono text-[9px] uppercase tracking-[0.18em] text-pulse">
                    {k.ref}
                  </span>
                  <span className="absolute right-3 top-3 rounded-full border border-mint/30 bg-ink/75 px-2.5 py-1 font-mono text-[9px] uppercase tracking-[0.18em] text-mint">
                    {k.reviewStage}
                  </span>
                </div>
                <div className="p-5">
                  <div className="flex items-center justify-between">
                    <h3 className="font-display text-[17px] font-semibold text-snow">{k.diagnosis}</h3>
                    <span className="font-mono text-[10px] text-dim">
                      {k.patientAge}y/{k.patientSex} · {k.modality}
                    </span>
                  </div>
                  <p className="mt-2.5 line-clamp-3 text-[12.5px] leading-relaxed text-mist">{k.findings}</p>
                  <p className="mt-3 line-clamp-2 border-l-2 border-mint/30 pl-2.5 text-[11.5px] italic leading-relaxed text-mint/80">
                    {k.outcome}
                  </p>
                  <div className="mt-4 flex flex-wrap items-center gap-1.5">
                    <FileSearch className="h-3 w-3 text-dim" />
                    {k.symptoms.slice(0, 4).map((s) => (
                      <span key={s} className="rounded-full border border-line px-2 py-0.5 font-mono text-[8.5px] text-dim">
                        {symptomLabel(s)}
                      </span>
                    ))}
                  </div>
                </div>
              </motion.div>
            ))}
          </div>
        )}

        <p className="mt-10 flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.2em] text-dim">
          <CalendarClock className="h-3.5 w-3.5" />
          Retention: rolling audit window · embeddings L2-normalized · similarity threshold 0.72
        </p>
      </main>
      <SiteFooter />
    </>
  );
}
