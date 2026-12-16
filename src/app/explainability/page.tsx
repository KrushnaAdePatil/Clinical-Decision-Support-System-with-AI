"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  BarChart3,
  BookOpen,
  Code2,
  Flame,
  Grid3x3,
  Layers,
  Microscope,
  ShieldCheck,
  TriangleAlert,
} from "lucide-react";
import SiteHeader from "@/components/layout/SiteHeader";
import SiteFooter from "@/components/layout/SiteFooter";
import { Reveal, SectionHead, CornerTicks } from "@/components/ui/primitives";
import {
  DEMO_ASSESSMENT,
  DEMO_INPUT,
  camVariants,
  limeWithSamples,
  shapBeeswarm,
  crossLensConsistency,
  CAM_LAYER_META,
  type CamLayer,
} from "@/lib/xai-demo";
import type { FullAssessment } from "@/lib/inference";
import { SYMPTOMS, SAMPLE_CXRS } from "@/lib/disease-meta";
import type { ThoracicLabel } from "@/lib/disease-meta";

const pct = (v: number, d = 1) => `${(v * 100).toFixed(d)}%`;

type Method = "gradcam" | "lime" | "shap";

interface StoredCase {
  caseRef: string;
  age: number;
  sex: string;
  imageKey: string;
  studySrc: string;
  symptoms: string[];
  result: FullAssessment;
}

export default function ExplainabilityPage() {
  const [method, setMethod] = useState<Method>("gradcam");
  const [layer, setLayer] = useState<CamLayer>("block_7a");
  const [samples, setSamples] = useState(300);
  const [camOpacity, setCamOpacity] = useState(0.85);
  const [invertCxr, setInvertCxr] = useState(false);

  const [storedCase, setStoredCase] = useState<StoredCase | null>(null);
  const [sourceMode, setSourceMode] = useState<"latest" | "demo">("demo");

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const raw = sessionStorage.getItem("pulmosight:latest_assessment");
        if (raw) {
          const parsed = JSON.parse(raw) as StoredCase;
          if (parsed?.result?.xai) {
            setStoredCase(parsed);
            setSourceMode("latest");
          }
        }
      } catch {
        /* ignore sessionStorage parse issues */
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  const activeAssessment =
    sourceMode === "latest" && storedCase ? storedCase.result : DEMO_ASSESSMENT;
  const activeMeta =
    sourceMode === "latest" && storedCase
      ? {
          caseRef: storedCase.caseRef,
          age: storedCase.age,
          sex: storedCase.sex,
          imageKey: storedCase.imageKey,
          symptoms: storedCase.symptoms,
          src: storedCase.studySrc,
        }
      : {
          caseRef: "REF-V2",
          age: DEMO_INPUT.age,
          sex: DEMO_INPUT.sex,
          imageKey: DEMO_INPUT.imageKey,
          symptoms: DEMO_INPUT.symptoms,
          src: SAMPLE_CXRS.find((s) => s.key === DEMO_INPUT.imageKey)?.src ?? "/cxr/v2.jpg",
        };

  const gradLabels = useMemo(
    () => Object.keys(activeAssessment.xai.gradcam) as ThoracicLabel[],
    [activeAssessment],
  );
  const [selectedCamLabel, setSelectedCamLabel] = useState<ThoracicLabel | null>(null);
  const camLabel =
    selectedCamLabel && gradLabels.includes(selectedCamLabel) ? selectedCamLabel : gradLabels[0];

  const top = activeAssessment.predictions[0];
  const baseRegions = useMemo(
    () => activeAssessment.xai.gradcam[camLabel] ?? [],
    [activeAssessment, camLabel],
  );
  const variants = useMemo(() => camVariants(baseRegions), [baseRegions]);
  const lime = useMemo(
    () => limeWithSamples(activeAssessment.xai.lime, samples),
    [activeAssessment, samples],
  );
  const beeswarm = useMemo(
    () => shapBeeswarm(activeAssessment.xai.shap.slice(0, 6).map((f) => f.value)),
    [activeAssessment],
  );
  const consistency = useMemo(
    () => crossLensConsistency(activeAssessment),
    [activeAssessment],
  );
  const knockouts = activeAssessment.xai.counterfactuals;
  const study = SAMPLE_CXRS.find((s) => s.key === activeMeta.imageKey);

  return (
    <>
      <SiteHeader />
      <main className="relative mx-auto max-w-[1440px] px-5 pb-24 pt-28 md:px-8">
        {/* header */}
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-line pb-6">
          <div>
            <div className="flex items-center gap-2.5">
              <span className="h-2 w-2 rounded-full bg-pulse" />
              <span className="font-mono text-[11px] uppercase tracking-[0.18em] text-pulse">
                XAI Studio · Step 03 Deep-Dive
              </span>
            </div>
            <h1 className="mt-2.5 font-display text-3xl font-semibold tracking-tight text-snow md:text-4xl">
              Explainable AI Attribution Inspector
            </h1>
            <p className="mt-2 font-mono text-[11px] uppercase tracking-[0.14em] text-dim">
              MULTI-LAYER GRAD-CAM · PERTURBATION-STABLE LIME · SHAP BEESWARM · COUNTERFACTUAL ABLATION
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {storedCase && (
              <div className="inline-flex rounded-lg border border-line bg-abyss p-1 font-mono text-[11px]">
                <button
                  type="button"
                  onClick={() => {
                    setSourceMode("latest");
                    setSelectedCamLabel(null);
                  }}
                  className={`rounded-md px-3 py-1.5 transition-colors ${
                    sourceMode === "latest" ? "bg-pulse/15 text-pulse" : "text-dim hover:text-mist"
                  }`}
                >
                  Latest Case ({storedCase.caseRef})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSourceMode("demo");
                    setSelectedCamLabel(null);
                  }}
                  className={`rounded-md px-3 py-1.5 transition-colors ${
                    sourceMode === "demo" ? "bg-pulse/15 text-pulse" : "text-dim hover:text-mist"
                  }`}
                >
                  Reference V2
                </button>
              </div>
            )}
            <Link
              href="/insights"
              className="inline-flex items-center gap-2 rounded-lg border border-line bg-panel px-3.5 py-2 font-mono text-[11px] text-mist transition-colors hover:border-pulse/40 hover:text-snow"
            >
              <Code2 className="h-3.5 w-3.5 text-pulse" />
              View XAI Code
            </Link>
          </div>
        </div>

        {/* active case metadata */}
        <div className="panel relative mt-6 p-5">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="chip border-pulse/35 text-pulse">
              {activeMeta.caseRef} · {activeMeta.imageKey.toUpperCase()}
            </span>
            <span className="chip">
              {activeMeta.age}y / {activeMeta.sex === "F" ? "female" : "male"}
            </span>
            {activeMeta.symptoms.map((s) => (
              <span key={s} className="chip text-mist">
                {SYMPTOMS.find((x) => x.id === s)?.label ?? s}
              </span>
            ))}
            {study && <span className="chip border-ember/30 text-ember">{study.tag}</span>}
            <span className="ml-auto font-mono text-[11px] text-mist">
              lead: <span className="text-pulse">{top.label} {pct(top.fused)}</span>
              <span className="text-dim">
                {" "}
                · vision {pct(top.vision)} · aligned {pct(activeAssessment.fusion.alignment, 0)}
              </span>
            </span>
          </div>
        </div>

        {/* explorer */}
        <div className="mt-6 grid gap-6 lg:grid-cols-[1.05fr_0.95fr]">
          {/* viewer */}
          <div className="panel overflow-hidden">
            <div className="flex flex-wrap items-center gap-1.5 border-b border-line bg-abyss px-4 py-3">
              {(
                [
                  { id: "gradcam", label: "Grad-CAM", icon: Flame },
                  { id: "lime", label: "LIME", icon: Grid3x3 },
                  { id: "shap", label: "SHAP", icon: BarChart3 },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setMethod(t.id)}
                  className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 font-mono text-[10.5px] uppercase tracking-[0.1em] transition-colors ${
                    method === t.id
                      ? "border-pulse/45 bg-pulse/12 text-snow"
                      : "border-transparent text-dim hover:text-mist"
                  }`}
                >
                  <t.icon className="h-3.5 w-3.5" />
                  {t.label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setInvertCxr((v) => !v)}
                className={`ml-auto rounded border px-2.5 py-1 font-mono text-[10px] uppercase ${
                  invertCxr ? "border-ember/45 bg-ember/15 text-ember" : "border-line text-dim hover:text-mist"
                }`}
              >
                Invert CXR
              </button>
            </div>

            <div className="relative aspect-[4/3.8] overflow-hidden bg-black">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={activeMeta.src}
                alt="Chest radiograph under explainability analysis"
                className={`absolute inset-0 h-full w-full object-cover transition-all ${
                  invertCxr
                    ? "[filter:invert(1)_contrast(1.08)]"
                    : "[filter:contrast(1.06)_brightness(0.95)_saturate(0.55)]"
                }`}
              />
              <div className="crosshair-x" />
              <div className="crosshair-y" />
              <CornerTicks />

              {method === "gradcam" &&
                variants[layer].map((r, i) => (
                  <div
                    key={`${layer}-${i}`}
                    className="heat-blob"
                    style={{
                      left: `${r.x - r.r}%`,
                      top: `${r.y - r.r}%`,
                      width: `${r.r * 2}%`,
                      height: `${r.r * 2}%`,
                      opacity: r.intensity * camOpacity,
                    }}
                  />
                ))}

              {method === "lime" && (
                <div className="absolute inset-0 grid grid-cols-3 grid-rows-3">
                  {lime.map(({ cell, weight, ci }) => (
                    <div key={`${cell.row}-${cell.col}`} className="relative border border-white/10">
                      <div
                        className="absolute inset-0 transition-colors duration-200"
                        style={{
                          backgroundColor:
                            weight >= 0
                              ? `rgba(52, 211, 153, ${Math.min(0.48, Math.abs(weight) * 0.48)})`
                              : `rgba(251, 113, 133, ${Math.min(0.44, Math.abs(weight) * 0.5)})`,
                        }}
                      />
                      <span className="absolute bottom-1 right-1.5 font-mono text-[9px] text-snow/90">
                        {weight >= 0 ? "+" : ""}
                        {weight.toFixed(2)} ±{ci.toFixed(2)}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {method === "shap" && (
                <div className="absolute inset-0 flex flex-col justify-center gap-3 bg-ink/85 px-6 backdrop-blur-sm">
                  {activeAssessment.xai.shap.slice(0, 6).map((f, i) => (
                    <div key={f.feature} className="flex items-center gap-3">
                      <span className="w-44 truncate text-right font-mono text-[10px] text-mist">
                        {f.feature.replace("Symptom: ", "")}
                      </span>
                      <div className="relative h-4 flex-1 border-y border-line/50">
                        <span className="absolute inset-y-0 left-1/2 w-px bg-mist/40" />
                        {(beeswarm[i] ?? []).map((v, k) => (
                          <span
                            key={k}
                            className={`absolute top-1/2 h-2 w-2 -translate-y-1/2 rounded-full ${
                              v >= 0 ? "bg-mint/85" : "bg-blush/85"
                            }`}
                            style={{
                              left: `${50 + v * 46}%`,
                              top: `${18 + ((k * 29) % 62)}%`,
                              opacity: 0.45 + Math.abs(v) * 0.55,
                            }}
                          />
                        ))}
                      </div>
                      <span
                        className={`w-14 font-mono text-[10px] tabular-nums ${
                          f.value >= 0 ? "text-mint" : "text-blush"
                        }`}
                      >
                        {f.value >= 0 ? "+" : ""}
                        {f.value.toFixed(2)}
                      </span>
                    </div>
                  ))}
                  <p className="mt-1 text-center font-mono text-[9.5px] uppercase tracking-[0.16em] text-dim">
                    beeswarm · 9 pooled kernel draws per feature
                  </p>
                </div>
              )}

              <span className="absolute left-3 top-3 flex items-center gap-2 rounded-md border border-pulse/35 bg-ink/85 px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.12em] text-pulse">
                <span className="blink h-1.5 w-1.5 rounded-full bg-pulse" />
                {method === "gradcam"
                  ? `Grad-CAM · ${camLabel} · ${layer}`
                  : method === "lime"
                    ? `LIME · ${samples} perturbations`
                    : "SHAP · kernel nsamples=512"}
              </span>
            </div>
          </div>

          {/* controls + narrative */}
          <div className="flex flex-col gap-6">
            <div className="panel flex-1 p-6">
              {method === "gradcam" && (
                <>
                  <div className="flex items-center justify-between">
                    <p className="font-mono text-[10.5px] uppercase tracking-[0.18em] text-dim">
                      Multi-layer inspection
                    </p>
                    <label className="flex items-center gap-2 font-mono text-[10px] text-dim">
                      <span>Opacity</span>
                      <input
                        type="range"
                        min={0.2}
                        max={1}
                        step={0.05}
                        value={camOpacity}
                        onChange={(e) => setCamOpacity(Number(e.target.value))}
                        className="w-20 accent-[#38bdf8]"
                      />
                    </label>
                  </div>
                  <div className="mt-4 flex flex-wrap gap-2">
                    {(Object.keys(CAM_LAYER_META) as CamLayer[]).map((l) => (
                      <button
                        key={l}
                        type="button"
                        onClick={() => setLayer(l)}
                        className={`rounded-md border px-3 py-1.5 font-mono text-[10.5px] transition-colors ${
                          layer === l
                            ? "border-ember/50 bg-ember/12 text-snow"
                            : "border-line text-dim hover:text-mist"
                        }`}
                      >
                        {l}
                      </button>
                    ))}
                  </div>
                  <p className="mt-3 text-[13px] leading-relaxed text-mist">
                    {CAM_LAYER_META[layer].desc}
                  </p>
                  <div className="mt-4 flex flex-wrap gap-2">
                    {gradLabels.map((l) => (
                      <button
                        key={l}
                        type="button"
                        onClick={() => setSelectedCamLabel(l)}
                        className={`rounded-md border px-3 py-1 font-mono text-[10px] uppercase tracking-[0.1em] transition-colors ${
                          camLabel === l
                            ? "border-pulse/50 bg-pulse/12 text-snow"
                            : "border-line text-dim hover:text-mist"
                        }`}
                      >
                        target: {l}
                      </button>
                    ))}
                  </div>
                  <p className="mt-4 font-mono text-[10.5px] leading-relaxed text-dim">
                    saliency anchors ·{" "}
                    {baseRegions.map((r) => `${r.region} ${pct(r.intensity, 0)}`).join(" · ")}
                  </p>
                </>
              )}

              {method === "lime" && (
                <>
                  <p className="font-mono text-[10.5px] uppercase tracking-[0.18em] text-dim">
                    Perturbation budget — stability check
                  </p>
                  <input
                    type="range"
                    min={50}
                    max={600}
                    step={50}
                    value={samples}
                    onChange={(e) => setSamples(Number(e.target.value))}
                    className="mt-4 w-full accent-[#34d399]"
                  />
                  <div className="mt-1 flex justify-between font-mono text-[10px] text-dim">
                    <span>50 samples · unstable</span>
                    <span className="text-mint">{samples} samples</span>
                    <span>600 · converged</span>
                  </div>
                  <p className="mt-4 text-[13px] leading-relaxed text-mist">
                    Each superpixel quadrant displays its Ridge regression attribution ±95%
                    confidence band. Below ~200 perturbations, borderline quadrants can flip sign —
                    the pipeline enforces nsamples ≥ 300 in standard runs.
                  </p>
                </>
              )}

              {method === "shap" && (
                <>
                  <p className="font-mono text-[10.5px] uppercase tracking-[0.18em] text-dim">
                    Kernel SHAP decomposition
                  </p>
                  <p className="mt-4 text-[13px] leading-relaxed text-mist">
                    Contributions decompose the deviation from the mean prior. The deep-feature block
                    contributes (+{activeAssessment.xai.shap[0]?.value.toFixed(2) ?? "0.00"}), with
                    symptom tokens acting as signed refinements — giving reviewers an auditable
                    breakdown of the fusion gate.
                  </p>
                  <div className="mt-4 space-y-1.5 font-mono text-[10.5px] text-dim">
                    <p>base value · mean prior logit</p>
                    <p>explainer · kernel, 512 background samples</p>
                    <p>additivity · Σφᵢ = f(x) − E[f(x)]</p>
                  </div>
                </>
              )}
            </div>

            {/* consistency */}
            <div className="panel p-6">
              <p className="font-mono text-[10.5px] uppercase tracking-[0.18em] text-dim">
                Cross-lens consistency gate
              </p>
              <div className="mt-4 flex items-center gap-5">
                <div
                  className="relative grid h-[72px] w-[72px] shrink-0 place-items-center rounded-full"
                  style={{
                    background: `conic-gradient(${
                      consistency.grade === "High" ? "#34d399" : "#fbbf24"
                    } ${consistency.score * 360}deg, rgba(148,163,184,0.12) 0deg)`,
                  }}
                >
                  <div className="grid h-[56px] w-[56px] place-items-center rounded-full bg-panel">
                    <span className="font-mono text-sm font-semibold text-mint">
                      {pct(consistency.score, 0)}
                    </span>
                  </div>
                </div>
                <p className="text-[12.5px] leading-relaxed text-mist">
                  LIME superpixels co-localize with Grad-CAM anchors for the lead label — verdict:{" "}
                  <span className={consistency.grade === "High" ? "text-mint" : "text-ember"}>
                    {consistency.grade} agreement
                  </span>
                  . Low agreement flags the case for second-reader review.
                </p>
              </div>
            </div>

            {/* counterfactuals */}
            <div className="panel p-6">
              <p className="font-mono text-[10.5px] uppercase tracking-[0.18em] text-dim">
                Counterfactual ablation — symptom sensitivity
              </p>
              <div className="mt-4 space-y-2.5">
                {knockouts.length === 0 && (
                  <p className="text-[12.5px] text-dim">
                    No symptoms were supplied for this case; predictions are purely image-led.
                  </p>
                )}
                {knockouts.map((k) => (
                  <div key={k.symptom} className="flex items-center gap-3">
                    <span className="w-40 truncate font-mono text-[10.5px] text-mist">
                      − {k.symptomLabel}
                    </span>
                    <div className="bar-track flex-1">
                      <div
                        className="absolute inset-y-0 left-0 rounded-sm bg-blush"
                        style={{ width: `${Math.min(100, Math.abs(k.delta) * 260)}%` }}
                      />
                    </div>
                    <span className="w-24 text-right font-mono text-[10.5px] tabular-nums text-blush">
                      Δ {(k.delta * 100).toFixed(1)} pts
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* methodology */}
        <div className="mt-16">
          <SectionHead
            eyebrow="Method References"
            title="Grounded in published explainability methods."
            lead="Spatial localization, local surrogate fidelity, and Shapley feature attribution operate together on every assessment."
          />
          <div className="mt-8 grid gap-5 md:grid-cols-3">
            {[
              {
                icon: Flame,
                name: "Grad-CAM",
                cite: "Selvaraju et al., ICCV 2017",
                body: "Class-discriminative localization via gradients flowing into the final convolutional block; generalizes CAM to arbitrary CNN architectures without retraining.",
              },
              {
                icon: Grid3x3,
                name: "LIME",
                cite: "Ribeiro et al., KDD 2016",
                body: "Local interpretable model-agnostic explanations — sparse linear surrogates fitted over perturbed superpixel neighborhoods of the query instance.",
              },
              {
                icon: BarChart3,
                name: "SHAP",
                cite: "Lundberg & Lee, NeurIPS 2017",
                body: "Shapley additive explanations unify LIME, DeepLIFT, and layer-wise propagation under fairness axioms with local accuracy.",
              },
            ].map((m, i) => (
              <Reveal key={m.name} delay={i * 0.06}>
                <div className="panel h-full p-5">
                  <div className="flex items-center justify-between">
                    <span className="grid h-9 w-9 place-items-center rounded-md border border-pulse/30 bg-pulse/10 text-pulse">
                      <m.icon className="h-4 w-4" strokeWidth={1.8} />
                    </span>
                    <span className="flex items-center gap-1.5 font-mono text-[9.5px] uppercase tracking-[0.12em] text-dim">
                      <BookOpen className="h-3 w-3" />
                      {m.cite}
                    </span>
                  </div>
                  <h3 className="mt-4 font-display text-lg font-semibold text-snow">{m.name}</h3>
                  <p className="mt-2 text-[13px] leading-relaxed text-mist">{m.body}</p>
                </div>
              </Reveal>
            ))}
          </div>
        </div>

        {/* governance */}
        <div className="mt-12 grid gap-6 lg:grid-cols-2">
          <div className="panel p-6">
            <p className="flex items-center gap-2 font-mono text-[10.5px] uppercase tracking-[0.18em] text-mint">
              <ShieldCheck className="h-4 w-4" />
              Engineering &amp; Governance Guarantees
            </p>
            <ul className="mt-4 space-y-3">
              {[
                "Every inference persists all three explanation artifacts alongside logits — explanation is never optional post-processing.",
                "Cross-lens disagreement below the consistency threshold flags the case for second-reader clinician review.",
                "Counterfactual ablations are recomputed deterministically so identical inputs reproduce identical explanations.",
                "Saliency overlays render with adjustable opacity so the native radiograph remains clearly readable.",
              ].map((g) => (
                <li key={g} className="flex gap-2.5 text-[13px] leading-relaxed text-mist">
                  <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-mint/70" />
                  {g}
                </li>
              ))}
            </ul>
          </div>
          <div className="panel flex flex-col p-6">
            <p className="flex items-center gap-2 font-mono text-[10.5px] uppercase tracking-[0.18em] text-ember">
              <TriangleAlert className="h-4 w-4" />
              Known Technical Scope &amp; Limitations
            </p>
            <ul className="mt-4 flex-1 space-y-3">
              {[
                "Heatmaps localize discriminative regions, not total pathology extent — low saliency does not exclude findings outside highlighted zones.",
                "LIME superpixel granularity trades spatial detail for stability across fine reticular patterns.",
                "Model predictions reflect NIH ChestX-ray14 / Dataset/XRays distributions and require clinician verification.",
              ].map((g) => (
                <li key={g} className="flex gap-2.5 text-[13px] leading-relaxed text-mist">
                  <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-ember/70" />
                  {g}
                </li>
              ))}
            </ul>
            <div className="mt-5">
              <Link href="/assessment" className="btn-workstation">
                <span>Run Live Case Assessment</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </div>
        </div>

        <p className="mt-10 flex items-center gap-2 font-mono text-[10.5px] uppercase tracking-[0.16em] text-dim">
          <Microscope className="h-3.5 w-3.5" />
          <Layers className="h-3.5 w-3.5" />
          Deterministic &amp; auditable XAI · verified across Grad-CAM, LIME, and SHAP
        </p>
      </main>
      <SiteFooter />
    </>
  );
}
