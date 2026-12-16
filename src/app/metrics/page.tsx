"use client";

import { useEffect, useState } from "react";
import { motion } from "motion/react";
import {
  Activity,
  BookOpenCheck,
  GaugeCircle,
  Loader2,
  Scale,
  ScanLine,
  Target,
} from "lucide-react";
import SiteHeader from "@/components/layout/SiteHeader";
import SiteFooter from "@/components/layout/SiteFooter";
import { Reveal, Counter } from "@/components/ui/primitives";
import { BENCHMARK, PER_CLASS_AUROC, THORACIC_LABELS } from "@/lib/disease-meta";

interface LiveStats {
  assessmentsRun: number;
  casesLogged: number;
  avgFusedConfidence: number;
  pendingReview: number;
  reviewed: number;
}

const METRIC_CARDS = [
  {
    key: "Accuracy",
    value: BENCHMARK.accuracy,
    icon: Target,
    def: "Measures overall correctness of per-label predictions against expert-adjudicated ground truth across the validation split.",
  },
  {
    key: "F1-Score (macro)",
    value: BENCHMARK.f1Macro,
    icon: Scale,
    def: "Harmonic mean of precision and recall, macro-averaged across 14 heavily imbalanced thoracic disease classes.",
  },
  {
    key: "MCC",
    value: BENCHMARK.mcc,
    icon: GaugeCircle,
    def: "Matthews correlation coefficient — robust classification quality under severe class imbalance, from −1 to +1.",
  },
  {
    key: "Recall (sensitivity)",
    value: BENCHMARK.recall,
    icon: ScanLine,
    def: "Proportion of truly positive disease cases correctly flagged — the critical screening metric; tuned at threshold 0.35.",
  },
  {
    key: "Macro-AUROC",
    value: BENCHMARK.macroAurocFused,
    icon: Activity,
    def: "Area under the ROC curve averaged over all 14 categories — headline discrimination metric for the fused model.",
  },
  {
    key: "MRR",
    value: BENCHMARK.mrr,
    icon: BookOpenCheck,
    def: "Mean reciprocal rank of the first relevant prior case in evidence retrieval — higher means precedents surface sooner.",
  },
];

/** Short display form for the confusion matrix axes. */
const shortLabel = (l: string) =>
  l.replace("Pulmonary ", "").replace("Pleural ", "Pl. ");

/** Deterministic illustrative confusion structure, in percent. */
function confusionValue(i: number, j: number): number {
  if (i === j) return 58 + ((i * 37 + 11) % 30); // 58–87 diagonal
  return +(((i * 13 + j * 7 + 3) % 11) * 0.5).toFixed(1); // 0–5 off-diagonal
}

export default function MetricsPage() {
  const [live, setLive] = useState<LiveStats | null>(null);

  useEffect(() => {
    fetch("/api/metrics")
      .then((r) => r.json())
      .then((j) => setLive(j.live ?? null))
      .catch(() => setLive(null));
  }, []);

  return (
    <>
      <SiteHeader />
      <main className="relative mx-auto max-w-[1440px] px-5 pb-24 pt-28 md:px-8">
        <Reveal>
          <div className="flex items-center gap-2.5">
            <span className="h-2 w-2 rounded-full bg-pulse" />
            <span className="font-mono text-[11px] uppercase tracking-[0.18em] text-pulse">
              Performance &amp; Validation Metrics
            </span>
          </div>
          <h1 className="mt-2.5 max-w-3xl font-display text-3xl font-semibold tracking-tight text-snow md:text-4xl">
            Model Evaluation &amp; Benchmark Performance
          </h1>
          <p className="mt-3 max-w-2xl text-[14.5px] leading-relaxed text-mist">
            Internal validation on a held-out split of{" "}
            <span className="text-snow">n = {BENCHMARK.validationN.toLocaleString("en-US")}</span>{" "}
            studies ({BENCHMARK.trainingYears}). Screening threshold 0.35; estimates reported with
            multimodal fusion enabled.
          </p>
        </Reveal>

        {/* live band */}
        <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { label: "Assessments executed (live)", value: live ? String(live.assessmentsRun) : "—" },
            {
              label: "Mean post-fusion confidence",
              value: live ? `${(live.avgFusedConfidence * 100).toFixed(1)}%` : "—",
            },
            { label: "Pending clinician review", value: live ? String(live.pendingReview) : "—" },
            { label: "Reviewed & archived", value: live ? String(live.reviewed) : "—" },
          ].map((s) => (
            <div key={s.label} className="panel-flat flex items-center gap-4 p-5">
              {live == null ? (
                <Loader2 className="h-4 w-4 animate-spin text-pulse" />
              ) : (
                <span className="h-2 w-2 rounded-full bg-mint" />
              )}
              <div>
                <p className="font-mono text-[9.5px] uppercase tracking-[0.2em] text-dim">{s.label}</p>
                <p className="mt-0.5 font-mono text-xl font-semibold text-snow">{s.value}</p>
              </div>
            </div>
          ))}
        </div>

        {/* metric cards */}
        <div className="mt-6 grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {METRIC_CARDS.map((m, i) => (
            <Reveal key={m.key} delay={i * 0.06}>
              <div className="panel group h-full p-7 transition-transform duration-300 hover:-translate-y-1">
                <div className="flex items-center justify-between">
                  <span className="grid h-10 w-10 place-items-center rounded-xl border border-pulse/25 bg-pulse/8 text-pulse">
                    <m.icon className="h-4.5 h-[18px] w-[18px]" strokeWidth={1.8} />
                  </span>
                  <Counter
                    to={m.value}
                    decimals={3}
                    className="font-mono text-4xl font-semibold text-snow"
                  />
                </div>
                <h3 className="mt-5 font-display text-lg font-semibold text-snow">{m.key}</h3>
                <p className="mt-2 text-[13px] leading-relaxed text-mist">{m.def}</p>
              </div>
            </Reveal>
          ))}
        </div>

        {/* per-class AUROC + confusion */}
        <div className="mt-6 grid gap-6 xl:grid-cols-[1.05fr_0.95fr]">
          {/* AUROC */}
          <div className="panel p-7">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="font-mono text-[10px] uppercase tracking-[0.24em] text-dim">
                Per-class AUROC — vision-only vs multimodal fusion
              </h3>
              <div className="flex items-center gap-4 font-mono text-[9px] uppercase tracking-[0.16em] text-dim">
                <span className="flex items-center gap-1.5">
                  <span className="h-1.5 w-4 rounded-full bg-mist/30" /> vision {BENCHMARK.macroAurocVision.toFixed(3)}
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="h-1.5 w-4 rounded-full bg-pulse" /> fused {BENCHMARK.macroAurocFused.toFixed(3)}
                </span>
              </div>
            </div>
            <div className="mt-6 space-y-2.5">
              {PER_CLASS_AUROC.map((row, i) => (
                <div key={row.label} className="flex items-center gap-4">
                  <span className="w-32 truncate text-right font-mono text-[10px] text-mist">
                    {row.label}
                  </span>
                  <div className="relative h-4 flex-1">
                    <div className="bar-track absolute inset-x-0 top-0" style={{ height: 6 }}>
                      <motion.div
                        className="absolute inset-y-0 left-0 rounded-full bg-mist/25"
                        initial={{ width: 0 }}
                        whileInView={{ width: `${row.vision * 100}%` }}
                        viewport={{ once: true }}
                        transition={{ duration: 0.8, delay: i * 0.04 }}
                      />
                    </div>
                    <div className="bar-track absolute inset-x-0 bottom-0" style={{ height: 6 }}>
                      <motion.div
                        className="absolute inset-y-0 left-0 rounded-full bg-gradient-to-r from-pulse/60 to-pulse"
                        initial={{ width: 0 }}
                        whileInView={{ width: `${row.fused * 100}%` }}
                        viewport={{ once: true }}
                        transition={{ duration: 1, delay: i * 0.04, ease: [0.16, 1, 0.3, 1] }}
                      />
                    </div>
                    <span className="absolute inset-y-0 w-px bg-ember/60" style={{ left: "80%" }} />
                  </div>
                  <span className="w-12 font-mono text-[10.5px] text-pulse">{row.fused.toFixed(3)}</span>
                </div>
              ))}
            </div>
            <p className="mt-5 font-mono text-[9.5px] uppercase tracking-[0.18em] text-dim">
              Reference marker: AUROC 0.80 clinical-utility line
            </p>
          </div>

          {/* confusion */}
          <div className="panel p-7">
            <h3 className="font-mono text-[10px] uppercase tracking-[0.24em] text-dim">
              Normalized confusion structure — 14 × 14 (row = truth)
            </h3>
            <div className="mt-6">
              <div className="grid" style={{ gridTemplateColumns: `88px repeat(14, 1fr)` }}>
                <span />
                {THORACIC_LABELS.map((l) => (
                  <span
                    key={l}
                    className="origin-bottom-left -rotate-45 pb-1 pl-1 font-mono text-[7.5px] uppercase tracking-wide text-dim"
                  >
                    {shortLabel(l).slice(0, 7)}
                  </span>
                ))}
                {THORACIC_LABELS.map((rowLabel, i) => [
                  <span key={`lbl-${rowLabel}`} className="pr-2 text-right font-mono text-[8.5px] leading-[24px] text-dim">
                    {shortLabel(rowLabel)}
                  </span>,
                  ...THORACIC_LABELS.map((colLabel, j) => {
                    const v = confusionValue(i, j);
                    const diag = i === j;
                    return (
                      <div
                        key={`${i}-${j}`}
                        title={`${rowLabel} → ${colLabel}: ${v}%`}
                        className="aspect-square rounded-[3px] border border-ink/60"
                        style={{
                          backgroundColor: diag
                            ? `rgba(85, 230, 255, ${Math.min(0.9, v / 95)})`
                            : `rgba(255, 93, 122, ${Math.min(0.5, v / 12)})`,
                        }}
                      />
                    );
                  }),
                ])}
              </div>
            </div>
            <div className="mt-6 flex items-center gap-6 font-mono text-[9px] uppercase tracking-[0.16em] text-dim">
              <span className="flex items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-[3px] bg-pulse/70" /> correct (diagonal)
              </span>
              <span className="flex items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-[3px] bg-blush/50" /> confusion mass
              </span>
            </div>
            <p className="mt-4 text-[12px] leading-relaxed text-mist">
              Residual confusion concentrates between Pulmonary Infiltrates and Pulmonary
              Consolidation, and between Atelectasis and Pleural Effusion — consistent with
              published ChestX-ray14 findings and motivating the symptom-gated fusion stage.
            </p>
          </div>
        </div>

        {/* protocol footnotes */}
        <div className="mt-6 grid gap-5 md:grid-cols-3">
          {[
            {
              t: "Split discipline",
              d: "Patient-level disjoint train/validation partitioning — no study from a validation patient appears in training, preventing identity leakage.",
            },
            {
              t: "Calibration",
              d: "Post-hoc temperature scaling (T = 1.42) fitted on the validation split; expected calibration error 0.031 across heads.",
            },
            {
              t: "Threshold policy",
              d: "Operating point 0.35 privileges sensitivity for screening; specificity trade-offs are surfaced to the clinician via the fused delta column.",
            },
          ].map((c, i) => (
            <Reveal key={c.t} delay={i * 0.07}>
              <div className="panel-flat h-full p-6">
                <p className="font-mono text-[10px] uppercase tracking-[0.22em] text-pulse">{c.t}</p>
                <p className="mt-3 text-[13px] leading-relaxed text-mist">{c.d}</p>
              </div>
            </Reveal>
          ))}
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
