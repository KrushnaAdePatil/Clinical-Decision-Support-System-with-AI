"use client";

import { useState } from "react";
import { motion } from "motion/react";
import Link from "next/link";
import {
  Layers,
  Brain,
  ScanSearch,
  GitMerge,
  Database,
  ClipboardCheck,
  Flame,
  Grid3x3,
  BarChart3,
  ArrowRight,
  Code2,
  SlidersHorizontal,
} from "lucide-react";
import { Reveal, Counter, SectionHead, GhostLink, CornerTicks } from "@/components/ui/primitives";
import { PIPELINE_STAGES, BENCHMARK } from "@/lib/disease-meta";

/* ------------------------------------------------------------------ */
/* Hero                                                                 */
/* ------------------------------------------------------------------ */

const HERO_PREDS = [
  { label: "Pneumonia", p: 0.87 },
  { label: "Pulmonary Consolidation", p: 0.71 },
  { label: "Pulmonary Infiltrates", p: 0.58 },
  { label: "Pleural Effusion", p: 0.22 },
];

const SYSTEM_SPECS = [
  { label: "Dataset", value: "NIH ChestX-ray14 · 112,120 PA studies" },
  { label: "Backbone", value: "EfficientNet-B0 + PyTorch ResNet-18" },
  { label: "Explainability", value: "Grad-CAM · LIME · Kernel SHAP" },
  { label: "Fusion", value: "LeMoF Cross-Modal Symptom Gating" },
];

export function LandingHero() {
  const [showHeatmap, setShowHeatmap] = useState(true);
  const [invertCxr, setInvertCxr] = useState(false);

  return (
    <section className="relative pb-14 pt-28 md:pt-32">
      <div className="relative mx-auto max-w-[1440px] px-5 md:px-8">
        <div className="grid items-center gap-12 lg:grid-cols-[1.06fr_0.94fr]">
          {/* ---------------------------- copy ---------------------------- */}
          <div>
            <Reveal>
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="chip border-pulse/35 text-pulse">
                  Clinical Decision Support · Thoracic Imaging
                </span>
                <span className="chip">14 Pathology Heads</span>
                <span className="chip">Audit-Ready XAI</span>
              </div>
            </Reveal>

            <Reveal delay={0.05}>
              <h1 className="mt-6 text-balance font-display text-[2.5rem] font-semibold leading-[1.08] tracking-tight text-snow md:text-[3.5rem]">
                Chest X-Ray Assessment with{" "}
                <span className="text-pulse">Explainable AI</span> &amp; Symptom Correlation.
              </h1>
            </Reveal>

            <Reveal delay={0.1}>
              <p className="mt-4 font-mono text-[11px] uppercase tracking-[0.18em] text-dim">
                CXR_TENSOR[224×224] → CLASSIFIER → GRAD-CAM / LIME / SHAP → LEMOF_FUSION → WORKUP
              </p>
            </Reveal>

            <Reveal delay={0.15}>
              <p className="mt-5 max-w-xl text-pretty text-[15px] leading-relaxed text-mist">
                PulmoSight CDSS pairs convolutional chest radiograph classification with structured
                clinical symptom correlation, tri-technique explainability overlays, and
                guideline-backed diagnostic workup recommendations — built for transparent
                clinician review.
              </p>
            </Reveal>

            <Reveal delay={0.2}>
              <div className="mt-8 flex flex-wrap items-center gap-3.5">
                <Link href="/assessment" className="btn-workstation">
                  <span>Open Diagnostic Console</span>
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <Link
                  href="/insights"
                  className="inline-flex items-center gap-2 rounded-lg border border-line bg-panel px-4 py-2.5 font-mono text-[12px] font-medium text-mist transition-colors hover:border-pulse/40 hover:text-snow"
                >
                  <Code2 className="h-4 w-4 text-pulse" />
                  Code &amp; Architecture Insights
                </Link>
                <GhostLink href="/metrics">Validation Metrics</GhostLink>
              </div>
            </Reveal>

            <Reveal delay={0.25}>
              <div className="mt-10 grid grid-cols-2 gap-4 border-t border-line pt-6 sm:grid-cols-4">
                {[
                  ["Macro-AUROC", BENCHMARK.macroAurocFused.toFixed(3)],
                  ["MCC Score", BENCHMARK.mcc.toFixed(3)],
                  ["Retrieval MRR", BENCHMARK.mrr.toFixed(3)],
                  ["Validation Split", `n = ${BENCHMARK.validationN.toLocaleString("en-US")}`],
                ].map(([k, v]) => (
                  <div key={k}>
                    <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-dim">{k}</p>
                    <p className="mt-1 font-mono text-xl font-semibold tabular-nums text-snow">{v}</p>
                  </div>
                ))}
              </div>
            </Reveal>
          </div>

          {/* --------------------------- viewer --------------------------- */}
          <Reveal delay={0.12} y={24}>
            <div className="panel overflow-hidden shadow-glow">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-abyss px-4 py-2.5 font-mono text-[10.5px] text-dim">
                <span className="text-mist">VIEWPORT · PA CHEST · STUDY_V2 (1024×1024)</span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowHeatmap((v) => !v)}
                    className={`rounded border px-2 py-0.5 text-[10px] transition-colors ${
                      showHeatmap
                        ? "border-pulse/45 bg-pulse/15 text-pulse"
                        : "border-line text-dim hover:text-mist"
                    }`}
                  >
                    Grad-CAM: {showHeatmap ? "ON" : "OFF"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setInvertCxr((v) => !v)}
                    className={`rounded border px-2 py-0.5 text-[10px] transition-colors ${
                      invertCxr
                        ? "border-ember/45 bg-ember/15 text-ember"
                        : "border-line text-dim hover:text-mist"
                    }`}
                  >
                    Invert
                  </button>
                </div>
              </div>

              <div className="relative aspect-[4/3.8] overflow-hidden bg-black">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/cxr/v2.jpg"
                  alt="Frontal chest radiograph demonstrating right lower zone airspace opacity"
                  className={`absolute inset-0 h-full w-full object-cover transition-all duration-200 ${
                    invertCxr
                      ? "[filter:invert(1)_contrast(1.08)]"
                      : "[filter:contrast(1.06)_brightness(0.94)_saturate(0.6)]"
                  }`}
                />
                <div className="crosshair-x" />
                <div className="crosshair-y" />
                <div className="scanline" />
                <CornerTicks />

                {showHeatmap && (
                  <>
                    <motion.div
                      className="heat-blob"
                      style={{ left: "56%", top: "56%", width: "34%", height: "30%" }}
                      animate={{ opacity: [0.65, 0.9, 0.65] }}
                      transition={{ duration: 3.2, repeat: Infinity, ease: "easeInOut" }}
                    />
                    <motion.div
                      className="heat-blob"
                      style={{ left: "60%", top: "38%", width: "22%", height: "20%" }}
                      animate={{ opacity: [0.35, 0.6, 0.35] }}
                      transition={{ duration: 4.1, repeat: Infinity, ease: "easeInOut" }}
                    />
                  </>
                )}

                <div className="absolute left-3 top-3 flex items-center gap-2 rounded-md border border-pulse/35 bg-ink/85 px-2.5 py-1 font-mono text-[10px] text-pulse">
                  <span className="blink h-1.5 w-1.5 rounded-full bg-pulse" />
                  {showHeatmap ? "Grad-CAM · block_7a" : "Raw Radiograph"}
                </div>

                {/* mini prediction card */}
                <div className="absolute bottom-3 left-3 w-[235px] rounded-lg border border-line bg-ink/90 p-3.5">
                  <p className="font-mono text-[9.5px] uppercase tracking-[0.14em] text-dim">
                    Multimodal Fused Output
                  </p>
                  <div className="mt-2.5 space-y-2">
                    {HERO_PREDS.map((row, i) => (
                      <div key={row.label}>
                        <div className="flex items-center justify-between font-mono text-[10px] text-mist">
                          <span className="truncate pr-2">{row.label}</span>
                          <span className={`tabular-nums ${i === 0 ? "text-pulse" : "text-dim"}`}>
                            {(row.p * 100).toFixed(1)}%
                          </span>
                        </div>
                        <div className="bar-track mt-1">
                          <div
                            className={`h-full rounded-sm ${i === 0 ? "bg-pulse" : "bg-mist/40"}`}
                            style={{ width: `${row.p * 100}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-3 divide-x divide-line border-t border-line bg-abyss font-mono">
                {[
                  ["FORWARD PASS", "47 ms"],
                  ["XAI ARTIFACTS", "Grad-CAM · LIME · SHAP"],
                  ["REVIEW STATE", "Pending Sign-Off"],
                ].map(([k, v]) => (
                  <div key={k} className="px-3.5 py-2.5">
                    <p className="text-[9px] uppercase tracking-[0.14em] text-dim">{k}</p>
                    <p className="mt-0.5 truncate text-[11px] text-mist">{v}</p>
                  </div>
                ))}
              </div>
            </div>
          </Reveal>
        </div>

        {/* Clean static system specification bar */}
        <div className="mt-12 grid gap-3 rounded-lg border border-line bg-abyss/80 p-4 sm:grid-cols-2 lg:grid-cols-4">
          {SYSTEM_SPECS.map((spec) => (
            <div key={spec.label} className="border-line px-2 lg:border-l lg:first:border-l-0 lg:pl-4">
              <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-dim">{spec.label}</p>
              <p className="mt-1 text-[13px] font-medium text-snow">{spec.value}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Pipeline                                                             */
/* ------------------------------------------------------------------ */

const STAGE_ICONS = [Layers, Brain, ScanSearch, GitMerge, Database, ClipboardCheck];

const STAGE_DESC = [
  "Radiographs are resampled to a 224×224 tensor, intensity-normalized against ImageNet statistics, and checked for view quality. Reported symptoms are encoded into a structured 14-slot clinical token vector.",
  "A fine-tuned backbone (EfficientNet-B0 / PyTorch ResNet-18) emits temperature-calibrated probabilities across thoracic pathologies.",
  "Every assessment produces three complementary explanations: Grad-CAM spatial saliency over convolutional feature maps, LIME superpixel perturbation weights, and SHAP feature importance.",
  "Level-guided Multimodal Fusion (LeMoF) applies cross-modal attention gating, correlating radiological hypotheses with reported symptoms and running single-token counterfactual ablation.",
  "The fused case vector is matched against validated prior cases via cosine similarity to surface relevant historical findings and outcomes.",
  "Diagnostic impressions, XAI artifacts, precedent cases, and guideline-mapped workup tests are compiled into an auditable report awaiting clinician review.",
];

export function PipelineSection() {
  return (
    <section id="pipeline" className="relative mx-auto max-w-[1440px] px-5 py-20 md:px-8 md:py-24">
      <SectionHead
        eyebrow="Architecture · Steps 01–06"
        title="Six-stage diagnostic pipeline, deterministic and auditable."
        lead="Every intermediate tensor, saliency map, fusion gate, and guideline mapping is inspectable from intake to clinician sign-off."
      />

      <div className="mt-10 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {PIPELINE_STAGES.map((stage, i) => {
          const Icon = STAGE_ICONS[i];
          return (
            <Reveal key={stage.key} delay={i * 0.04}>
              <div className="panel flex h-full flex-col p-5 transition-colors hover:border-pulse/35">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-semibold text-pulse">STEP {stage.num}</span>
                  <span className="grid h-8 w-8 place-items-center rounded-md border border-line bg-abyss text-mist">
                    <Icon className="h-4 w-4" strokeWidth={1.8} />
                  </span>
                </div>
                <h3 className="mt-3 font-display text-[17px] font-semibold text-snow">
                  {stage.title}
                </h3>
                <p className="mt-2 flex-1 text-[13px] leading-relaxed text-mist">
                  {STAGE_DESC[i]}
                </p>
                <div className="mt-4 flex flex-wrap gap-1.5 border-t border-line pt-3">
                  {stage.tech.map((t) => (
                    <span key={t} className="chip !px-2 !py-0.5 !text-[10px] text-dim">
                      {t}
                    </span>
                  ))}
                </div>
              </div>
            </Reveal>
          );
        })}
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* XAI stack                                                            */
/* ------------------------------------------------------------------ */

const LIME_DEMO = [0.82, 0.34, -0.12, 0.55, 0.91, 0.18, -0.25, 0.42, -0.05];

const SHAP_DEMO = [
  { f: "conv block_7a / layer4", v: 0.46 },
  { f: "symptom: fever", v: 0.32 },
  { f: "symptom: cough", v: 0.21 },
  { f: "age prior", v: -0.09 },
];

export function XaiSection() {
  return (
    <section id="xai" className="relative border-y border-line bg-abyss/60 py-20 md:py-24">
      <div className="relative mx-auto max-w-[1440px] px-5 md:px-8">
        <SectionHead
          eyebrow="Step 03 · Explainable AI"
          title="Three independent explainability lenses for every case."
          lead="Spatial saliency, superpixel perturbation stability, and multimodal feature attribution verify the model reasoning before any recommendation is shown."
        />

        <div className="mt-10 grid gap-5 md:grid-cols-3">
          {/* Grad-CAM */}
          <Reveal delay={0}>
            <div className="panel h-full p-5">
              <div className="flex items-center justify-between">
                <span className="grid h-9 w-9 place-items-center rounded-md border border-ember/30 bg-ember/10 text-ember">
                  <Flame className="h-4 w-4" strokeWidth={1.8} />
                </span>
                <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-dim">Spatial Saliency</span>
              </div>
              <h3 className="mt-4 font-display text-lg font-semibold text-snow">Grad-CAM</h3>
              <p className="mt-2 text-[13px] leading-relaxed text-mist">
                Gradient-weighted class activation mapping over final convolutional feature maps,
                highlighting the anatomical lung zones supporting the predicted class.
              </p>
              <div className="relative mt-5 h-44 overflow-hidden rounded-lg border border-line bg-black">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/cxr/v4.jpg"
                  alt="Grad-CAM overlay demonstration over pleural effusion study"
                  className="absolute inset-0 h-full w-full object-cover opacity-90 [filter:contrast(1.05)_saturate(0.55)]"
                />
                <div
                  className="heat-blob"
                  style={{ left: "58%", top: "62%", width: "38%", height: "34%" }}
                />
                <span className="absolute bottom-2.5 left-2.5 rounded border border-line bg-ink/85 px-2 py-0.5 font-mono text-[9.5px] text-mist">
                  layer4[-1] / block_7a
                </span>
              </div>
            </div>
          </Reveal>

          {/* LIME */}
          <Reveal delay={0.08}>
            <div className="panel h-full p-5">
              <div className="flex items-center justify-between">
                <span className="grid h-9 w-9 place-items-center rounded-md border border-mint/30 bg-mint/10 text-mint">
                  <Grid3x3 className="h-4 w-4" strokeWidth={1.8} />
                </span>
                <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-dim">Superpixel Perturbation</span>
              </div>
              <h3 className="mt-4 font-display text-lg font-semibold text-snow">LIME</h3>
              <p className="mt-2 text-[13px] leading-relaxed text-mist">
                Local interpretable model-agnostic perturbations across superpixel quadrants,
                quantifying corroborating (green) versus opposing (red) evidence.
              </p>
              <div className="relative mt-5 grid h-44 grid-cols-3 gap-1 overflow-hidden rounded-lg border border-line bg-black p-1">
                {LIME_DEMO.map((w, i) => (
                  <div key={i} className="relative overflow-hidden rounded border border-line/60">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src="/cxr/v4.jpg"
                      alt=""
                      aria-hidden
                      className="absolute inset-0 h-full w-full object-cover opacity-60 [filter:grayscale(0.8)_brightness(.85)]"
                      style={{ objectPosition: `${(i % 3) * 50}% ${Math.floor(i / 3) * 50}%` }}
                    />
                    <div
                      className="absolute inset-0"
                      style={{
                        backgroundColor:
                          w >= 0
                            ? `rgba(52, 211, 153, ${Math.min(0.45, w * 0.45)})`
                            : `rgba(251, 113, 133, ${Math.min(0.45, -w * 0.5)})`,
                      }}
                    />
                  </div>
                ))}
                <span className="absolute bottom-2.5 left-2.5 rounded border border-line bg-ink/85 px-2 py-0.5 font-mono text-[9.5px] text-mist">
                  + support / − against
                </span>
              </div>
            </div>
          </Reveal>

          {/* SHAP */}
          <Reveal delay={0.16}>
            <div className="panel h-full p-5">
              <div className="flex items-center justify-between">
                <span className="grid h-9 w-9 place-items-center rounded-md border border-iris/30 bg-iris/10 text-iris">
                  <BarChart3 className="h-4 w-4" strokeWidth={1.8} />
                </span>
                <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-dim">Feature Attribution</span>
              </div>
              <h3 className="mt-4 font-display text-lg font-semibold text-snow">SHAP</h3>
              <p className="mt-2 text-[13px] leading-relaxed text-mist">
                Shapley values over the joint vision-and-clinical vector, measuring exact
                contributions of radiograph features, symptoms, and patient priors.
              </p>
              <div className="mt-5 flex h-44 flex-col justify-center gap-3.5 rounded-lg border border-line bg-ink/90 p-4">
                {SHAP_DEMO.map((row) => (
                  <div key={row.f}>
                    <div className="flex items-center justify-between font-mono text-[10px] text-mist">
                      <span>{row.f}</span>
                      <span className={`tabular-nums ${row.v >= 0 ? "text-mint" : "text-blush"}`}>
                        {row.v >= 0 ? "+" : ""}
                        {row.v.toFixed(2)}
                      </span>
                    </div>
                    <div className="bar-track mt-1.5">
                      <div
                        className={`absolute inset-y-0 rounded-sm ${
                          row.v >= 0 ? "bg-mint" : "bg-blush"
                        }`}
                        style={{ left: "28%", width: `${Math.abs(row.v) * 100}%` }}
                      />
                      <span className="absolute inset-y-0 left-[28%] w-px bg-mist/40" />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </Reveal>
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Metrics band                                                         */
/* ------------------------------------------------------------------ */

const BAND_STATS = [
  { label: "Macro-AUROC", value: BENCHMARK.macroAurocFused, note: "multimodal discrimination across 14 classes", decimals: 3 },
  { label: "Accuracy", value: BENCHMARK.accuracy, note: "per-label correctness vs ground truth", decimals: 3 },
  { label: "MCC", value: BENCHMARK.mcc, note: "matthews correlation under class imbalance", decimals: 3 },
  { label: "MRR", value: BENCHMARK.mrr, note: "mean reciprocal rank · evidence retrieval", decimals: 3 },
];

export function MetricsBand() {
  return (
    <section className="relative mx-auto max-w-[1440px] px-5 py-20 md:px-8 md:py-24">
      <div className="grid items-end gap-10 lg:grid-cols-[0.9fr_1.1fr]">
        <SectionHead
          eyebrow="Validation Protocol"
          title="Benchmark performance & calibration."
          lead="Evaluated on a held-out split of 25,596 studies. Multimodal symptom fusion contributes +0.032 macro-AUROC over vision-only classification."
        />
        <div className="grid grid-cols-2 gap-4">
          {BAND_STATS.map((s, i) => (
            <Reveal key={s.label} delay={i * 0.05}>
              <div className="panel-flat p-5">
                <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-dim">{s.label}</p>
                <Counter
                  to={s.value}
                  decimals={s.decimals}
                  className="mt-2 block font-mono text-3xl font-semibold tabular-nums text-pulse md:text-4xl"
                />
                <p className="mt-2.5 text-[12px] leading-relaxed text-mist">{s.note}</p>
              </div>
            </Reveal>
          ))}
        </div>
      </div>
      <Reveal delay={0.1}>
        <div className="mt-8 flex flex-wrap items-center gap-4">
          <GhostLink href="/metrics">Open evaluation metrics</GhostLink>
          <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-dim">
            F1-macro {BENCHMARK.f1Macro.toFixed(3)} · recall {BENCHMARK.recall.toFixed(2)} · recall@1 {BENCHMARK.recallAtOne.toFixed(2)}
          </span>
        </div>
      </Reveal>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* CTA                                                                  */
/* ------------------------------------------------------------------ */

export function CtaSection() {
  return (
    <section className="relative border-t border-line bg-abyss/70 py-20 md:py-24">
      <div className="relative mx-auto flex max-w-[1440px] flex-col items-start justify-between gap-8 px-5 md:flex-row md:items-center md:px-8">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-pulse">
            Ready to Run
          </p>
          <h2 className="mt-2 font-display text-2xl font-semibold tracking-tight text-snow md:text-3xl">
            Run a live Chest X-Ray &amp; Symptom Assessment or inspect the source code.
          </h2>
          <p className="mt-2 max-w-2xl text-[14px] text-mist">
            Upload a radiograph or pick a reference study, adjust symptom tokens, inspect
            Grad-CAM/LIME/SHAP explanations, and verify the underlying Python &amp; TypeScript
            modules.
          </p>
        </div>

        <div className="flex flex-wrap gap-3">
          <Link href="/assessment" className="btn-workstation">
            <SlidersHorizontal className="h-4 w-4" />
            <span>Launch Assessment</span>
            <ArrowRight className="h-4 w-4" />
          </Link>
          <Link
            href="/insights"
            className="inline-flex items-center gap-2 rounded-lg border border-line bg-panel px-4 py-2.5 font-mono text-[12px] text-mist transition-colors hover:border-pulse/40 hover:text-snow"
          >
            <Code2 className="h-4 w-4 text-pulse" />
            <span>View Code Insights</span>
          </Link>
        </div>
      </div>
    </section>
  );
}
