"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { motion, AnimatePresence } from "motion/react";
import {
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ClipboardList,
  FileText,
  Loader2,
  PenLine,
  TriangleAlert,
} from "lucide-react";
import SiteHeader from "@/components/layout/SiteHeader";
import SiteFooter from "@/components/layout/SiteFooter";
import type { Recommendation, RetrievalHit } from "@/lib/inference";

interface ReportRow {
  assessmentId: number;
  topLabel: string;
  topProbability: number;
  visionTopProbability: number;
  attentionAlignment: number;
  report: string;
  recommendations: Recommendation[];
  retrieval: RetrievalHit[];
  reviewStatus: string;
  reviewedBy: string | null;
  reviewVerdict: string | null;
  reviewNotes: string | null;
  reviewedAt: string | null;
  createdAt: string;
  caseRef: string;
  patientAge: number;
  patientSex: string;
  symptoms: string[];
  imageKey: string;
}

export default function ReportsPage() {
  const [reports, setReports] = useState<ReportRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [openId, setOpenId] = useState<number | null>(null);

  async function load() {
    try {
      const res = await fetch("/api/reports");
      const json = await res.json();
      setReports(json.reports ?? []);
    } catch {
      setReports([]);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    // Schedule the initial request after the effect commits. This avoids a
    // synchronous state cascade during hydration while preserving the same UI.
    const request = window.setTimeout(() => {
      void load();
    }, 0);
    return () => window.clearTimeout(request);
  }, []);

  return (
    <>
      <SiteHeader />
      <main className="relative mx-auto max-w-[1440px] px-5 pb-24 pt-28 md:px-8">
        <div className="flex items-center gap-2.5">
          <span className="h-2 w-2 rounded-full bg-pulse" />
          <span className="font-mono text-[11px] uppercase tracking-[0.18em] text-pulse">
            Reports Registry
          </span>
        </div>
        <h1 className="mt-2.5 max-w-3xl font-display text-3xl font-semibold tracking-tight text-snow md:text-4xl">
          Consolidated Diagnostic Reports &amp; Clinician Review
        </h1>
        <p className="mt-3 max-w-2xl text-[14.5px] leading-relaxed text-mist">
          Step 06 artifacts: unified diagnostic reports binding the lead hypothesis, visual XAI,
          precedent evidence, and recommended workup — each gated on human sign-off.
        </p>

        {loading ? (
          <div className="mt-12 flex items-center gap-3 text-mist">
            <Loader2 className="h-4 w-4 animate-spin text-pulse" />
            <span className="font-mono text-[11px] uppercase tracking-[0.2em]">Loading registry…</span>
          </div>
        ) : reports.length === 0 ? (
          <div className="panel mt-12 flex flex-col items-center gap-6 px-6 py-24 text-center">
            <ClipboardList className="h-10 w-10 text-dim" strokeWidth={1.3} />
            <div>
              <p className="font-display text-xl font-semibold text-snow">The registry is empty.</p>
              <p className="mt-2 max-w-md text-[13.5px] text-mist">
                Execute an assessment from the console — the resulting report persists here, pending
                clinician review.
              </p>
            </div>
            <Link href="/assessment" className="btn-workstation">
              <span>Open Assessment Console</span>
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        ) : (
          <div className="mt-10 space-y-4">
            {reports.map((r, i) => (
              <ReportCard
                key={r.assessmentId}
                row={r}
                index={i}
                open={openId === r.assessmentId}
                onToggle={() => setOpenId(openId === r.assessmentId ? null : r.assessmentId)}
                onReviewed={load}
              />
            ))}
          </div>
        )}
      </main>
      <SiteFooter />
    </>
  );
}

/* ------------------------------------------------------------------ */

function ReportCard({
  row,
  index,
  open,
  onToggle,
  onReviewed,
}: {
  row: ReportRow;
  index: number;
  open: boolean;
  onToggle: () => void;
  onReviewed: () => void;
}) {
  const [reviewer, setReviewer] = useState("");
  const [verdict, setVerdict] = useState<"confirmed" | "adjusted" | "escalated">("confirmed");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);

  const pending = row.reviewStatus === "pending";

  async function submit() {
    if (!reviewer.trim()) return;
    setBusy(true);
    try {
      const res = await fetch("/api/review", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ assessmentId: row.assessmentId, reviewer, verdict, notes }),
      });
      const json = await res.json();
      if (json.ok) await onReviewed();
    } finally {
      setBusy(false);
    }
  }

  return (
    <motion.article
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: Math.min(index * 0.05, 0.4) }}
      className="panel overflow-hidden"
    >
      <button onClick={onToggle} className="flex w-full flex-wrap items-center gap-4 px-6 py-5 text-left">
        <FileText className={`h-4.5 h-[18px] w-[18px] shrink-0 ${pending ? "text-ember" : "text-mint"}`} />
        <span className="font-mono text-[12px] font-semibold text-pulse">{row.caseRef}</span>
        <span className="hidden font-mono text-[10.5px] text-dim sm:block">
          {row.patientAge}y/{row.patientSex} · study {row.imageKey.toUpperCase()} ·{" "}
          {new Date(row.createdAt).toLocaleDateString()}
        </span>
        <span className="ml-auto flex items-center gap-3">
          <span className="text-[14px] font-medium text-snow">
            {row.topLabel}
            <span className="ml-2 font-mono text-[12px] text-pulse">
              {(row.topProbability * 100).toFixed(1)}%
            </span>
          </span>
          <span
            className={`rounded-full border px-2.5 py-1 font-mono text-[9px] uppercase tracking-[0.14em] ${
              pending ? "border-ember/35 bg-ember/10 text-ember" : "border-mint/35 bg-mint/10 text-mint"
            }`}
          >
            {pending ? "pending" : row.reviewVerdict ?? "reviewed"}
          </span>
          <ChevronDown
            className={`h-4 w-4 text-dim transition-transform duration-300 ${open ? "rotate-180" : ""}`}
          />
        </span>
      </button>

      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
            className="overflow-hidden border-t border-line"
          >
            <div className="grid gap-6 px-6 py-6 lg:grid-cols-[1.25fr_0.75fr]">
              <div className="max-h-[420px] overflow-y-auto rounded-2xl border border-line bg-black/40 p-5">
                <pre className="report-pre">{row.report}</pre>
              </div>

              <div className="flex flex-col gap-5">
                <div>
                  <p className="font-mono text-[9.5px] uppercase tracking-[0.22em] text-dim">
                    Precedent evidence
                  </p>
                  <div className="mt-2.5 space-y-2">
                    {row.retrieval.slice(0, 3).map((h) => (
                      <div key={h.ref} className="flex items-center justify-between rounded-xl border border-line bg-abyss/60 px-3.5 py-2.5">
                        <span className="font-mono text-[10.5px] text-mist">
                          <span className="text-pulse">{h.ref}</span> · {h.diagnosis}
                        </span>
                        <span className="font-mono text-[10.5px] text-snow">
                          {(h.similarity * 100).toFixed(1)}%
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                {pending ? (
                  <div className="rounded-2xl border border-ember/25 bg-ember/5 p-5">
                    <p className="font-mono text-[9.5px] uppercase tracking-[0.22em] text-ember">
                      Clinician sign-off required
                    </p>
                    <input
                      value={reviewer}
                      onChange={(e) => setReviewer(e.target.value)}
                      placeholder="Reviewing clinician"
                      className="field mt-3.5 !py-2.5 text-[13px]"
                    />
                    <div className="mt-2.5 grid grid-cols-3 gap-2">
                      {(
                        [
                          { id: "confirmed", label: "Confirm", icon: Check },
                          { id: "adjusted", label: "Adjust", icon: PenLine },
                          { id: "escalated", label: "Escalate", icon: TriangleAlert },
                        ] as const
                      ).map((v) => (
                        <button
                          key={v.id}
                          onClick={() => setVerdict(v.id)}
                          className={`flex items-center justify-center gap-1.5 rounded-xl border px-2 py-2 font-mono text-[9.5px] uppercase tracking-[0.1em] transition-all ${
                            verdict === v.id ? "border-mint/50 bg-mint/10 text-snow" : "border-line text-dim hover:text-mist"
                          }`}
                        >
                          <v.icon className="h-3 w-3" />
                          {v.label}
                        </button>
                      ))}
                    </div>
                    <textarea
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="Review notes…"
                      rows={2}
                      className="field mt-2.5 resize-none !py-2.5 text-[13px]"
                    />
                    <div className="mt-3 flex justify-end">
                      <button
                        type="button"
                        disabled={!reviewer.trim() || busy}
                        onClick={submit}
                        className="btn-workstation btn-workstation-emerald"
                      >
                        {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
                        <span>Submit Sign-Off</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="rounded-2xl border border-mint/25 bg-mint/5 p-5">
                    <p className="flex items-center gap-2 font-mono text-[9.5px] uppercase tracking-[0.22em] text-mint">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Reviewed · {row.reviewVerdict}
                    </p>
                    <p className="mt-2.5 text-[12.5px] text-mist">
                      {row.reviewedBy} —{" "}
                      {row.reviewedAt ? new Date(row.reviewedAt).toLocaleString() : ""}
                    </p>
                    {row.reviewNotes && (
                      <p className="mt-2 border-l-2 border-mint/30 pl-3 text-[12px] italic text-mist">
                        “{row.reviewNotes}”
                      </p>
                    )}
                  </div>
                )}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.article>
  );
}
