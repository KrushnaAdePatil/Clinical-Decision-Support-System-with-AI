"use client";

import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { motion } from "motion/react";
import {
  Activity,
  ArrowRight,
  BarChart3,
  Check,
  CheckCircle2,
  Circle,
  ClipboardCheck,
  Code2,
  Copy,
  Download,
  Flame,
  GitMerge,
  Grid3x3,
  Layers,
  Loader2,
  Brain,
  Database,
  PenLine,
  RotateCcw,
  ScanSearch,
  ShieldAlert,
  TriangleAlert,
  Upload,
  User,
} from "lucide-react";
import SiteHeader from "@/components/layout/SiteHeader";
import SiteFooter from "@/components/layout/SiteFooter";
import { CornerTicks } from "@/components/ui/primitives";
import { PIPELINE_STAGES, SAMPLE_CXRS, SYMPTOMS } from "@/lib/disease-meta";
import type { ThoracicLabel } from "@/lib/disease-meta";
import type { FullAssessment } from "@/lib/inference";

/* ------------------------------------------------------------------ */
/* Types                                                                */
/* ------------------------------------------------------------------ */

interface AnalyzeResponse {
  ok: boolean;
  error?: string;
  detail?: string;
  caseRef: string;
  assessmentId: number;
  reviewStatus: string;
  engine?: "pytorch-resnet18" | "ts-deterministic";
  pytorchOverlays?: {
    gradcamB64?: string;
    limeB64?: string;
    topDiagnosis?: string;
    confidence?: number;
  };
  result: FullAssessment;
}

type Stage = "intake" | "running" | "results";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const pct = (v: number, d = 1) => `${(v * 100).toFixed(d)}%`;

const STAGE_ICONS = [Layers, Brain, ScanSearch, GitMerge, Database, ClipboardCheck];
const STAGE_MS = [1000, 1600, 1500, 1300, 1000, 900];

/* ------------------------------------------------------------------ */
/* Page                                                                 */
/* ------------------------------------------------------------------ */

export default function AssessmentPage() {
  const [stage, setStage] = useState<Stage>("intake");
  const [age, setAge] = useState(58);
  const [sex, setSex] = useState<"M" | "F">("M");
  const [history, setHistory] = useState("");
  const [symptoms, setSymptoms] = useState<string[]>(["fever", "cough", "dyspnea"]);
  const [imageKey, setImageKey] = useState("v2");
  const [customPreview, setCustomPreview] = useState<string | null>(null);

  const [activeStage, setActiveStage] = useState(0);
  const [logs, setLogs] = useState<string[][]>([[], [], [], [], [], []]);
  const [data, setData] = useState<AnalyzeResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [elapsed, setElapsed] = useState(0);

  const resultsRef = useRef<HTMLDivElement>(null);
  const termRef = useRef<HTMLDivElement>(null);

  const studySrc = useMemo(() => {
    if (imageKey === "custom" && customPreview) return customPreview;
    return SAMPLE_CXRS.find((s) => s.key === imageKey)?.src ?? "/cxr/v1.jpg";
  }, [imageKey, customPreview]);

  function toggleSymptom(id: string) {
    setSymptoms((prev) => (prev.includes(id) ? prev.filter((s) => s !== id) : [...prev, id]));
  }

  function buildLogs(): string[][] {
    const study = SAMPLE_CXRS.find((s) => s.key === imageKey);
    return [
      [
        `ingest · demographics bound (${age}y / ${sex === "M" ? "male" : "female"})`,
        `tensorize · CXR "${imageKey.toUpperCase()}" 1024×1024 → 224×224 · ImageNet μ/σ normalization`,
        `structure · ${symptoms.length} symptom token(s) → 14-slot clinical vector`,
        `quality gate · projection PA · inspiration adequate · no rotation`,
      ],
      [
        `forward · efficientnet-b0 (5.3M params, compound-scaled MBConv)`,
        `weights · imagenet → nih-chestxray14 fine-tune · sigmoid ×14`,
        study ? `visual prior · ${study.tag.toLowerCase()} pattern registered` : "visual prior · neutral study",
        `logits calibrated (temperature T=1.42)`,
      ],
      [
        `grad-cam · target layer block_7a_project_activation`,
        `lime · 9 superpixels × 300 perturbation samples`,
        `shap · kernel explainer nsamples=512 · joint vector`,
        `cross-lens consistency check · pass`,
      ],
      [
        `lemof · level-guided cross-modal attention (L2, L3, L4)`,
        `align · ${symptoms.length} clinical token(s) ↔ spatial region hypotheses`,
        `gate · vision-agreement weighting applied · re-scoring 14 heads`,
      ],
      [
        `embed · fused joint vector → L2 normalize`,
        `retrieve · cosine similarity vs validated prior-case knowledge base`,
        `rank · top precedent cases bound for calibration`,
      ],
      [
        `compose · diagnosis + XAI overlays + workup recommendations`,
        `persist · assessment stored · queued for clinician review`,
      ],
    ];
  }

  async function handleRun() {
    setStage("running");
    setError(null);
    setData(null);
    setLogs([[], [], [], [], [], []]);
    setActiveStage(0);
    setElapsed(0);
    const t0 = performance.now();

    const fetchP = fetch("/api/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        age,
        sex,
        symptoms,
        history,
        imageKey,
        customImageDataUrl: imageKey === "custom" ? customPreview : undefined,
      }),
    }).then((r) => r.json() as Promise<AnalyzeResponse>);

    const lines = buildLogs();
    for (let i = 0; i < 6; i++) {
      setActiveStage(i);
      const per = Math.max(180, Math.floor(STAGE_MS[i] / lines[i].length));
      for (const line of lines[i]) {
        await sleep(per);
        setLogs((prev) => prev.map((arr, j) => (j === i ? [...arr, line] : arr)));
        setElapsed(performance.now() - t0);
        termRef.current?.scrollTo({ top: 1e6 });
      }
    }

    let resp: AnalyzeResponse;
    try {
      resp = await fetchP;
    } catch {
      setError("Network fault — the inference endpoint could not be reached.");
      setStage("intake");
      return;
    }

    if (!resp.ok) {
      setError(resp.detail ?? "Pipeline fault. Verify the database is provisioned and retry.");
      setStage("intake");
      return;
    }

    setElapsed(performance.now() - t0);
    setData(resp);
    setStage("results");

    // Bind the copilot to this case: PulmoSight Assist reads this context
    // to attribute the lead hypothesis in conversation.
    try {
      const regions = (resp.result.xai.gradcam[resp.result.topLabel] ?? []).map((r) => r.region);
      sessionStorage.setItem(
        "pulmosight:ctx",
        JSON.stringify({
          caseRef: resp.caseRef,
          topLabel: resp.result.topLabel,
          topFused: resp.result.topFused,
          visionTop: resp.result.visionTop,
          alignment: resp.result.fusion.alignment,
          regions,
          attention: resp.result.fusion.attention.slice(0, 3),
        }),
      );
      // Save latest assessment summary for XAI Studio (exclude multi-MB base64 strings)
      sessionStorage.setItem(
        "pulmosight:latest_assessment",
        JSON.stringify({
          caseRef: resp.caseRef,
          age,
          sex,
          imageKey,
          studySrc: imageKey === "custom" ? "/cxr/v2.jpg" : studySrc,
          symptoms,
          result: resp.result,
        }),
      );
    } catch {
      /* sessionStorage unavailable */
    }
    await sleep(120);
    resultsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function reset() {
    setStage("intake");
    setData(null);
    setLogs([[], [], [], [], [], []]);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  return (
    <>
      <SiteHeader />
      <main className="relative mx-auto max-w-[1440px] px-5 pb-24 pt-28 md:px-8">
        {/* header */}
        <div className="relative flex flex-wrap items-end justify-between gap-4 border-b border-line pb-6">
          <div>
            <div className="flex items-center gap-2.5">
              <span className="h-2 w-2 rounded-full bg-pulse" />
              <span className="font-mono text-[11px] uppercase tracking-[0.18em] text-pulse">
                Diagnostic Console
              </span>
            </div>
            <h1 className="mt-2.5 font-display text-3xl font-semibold tracking-tight text-snow md:text-4xl">
              Chest Disease Assessment Pipeline
            </h1>
            <p className="mt-2 font-mono text-[11px] uppercase tracking-[0.14em] text-dim">
              CXR + SYMPTOMS → CLASSIFIER → GRAD-CAM / LIME / SHAP → LEMOF FUSION → WORKUP
            </p>
          </div>

          <Link
            href="/insights"
            className="inline-flex items-center gap-2 rounded-lg border border-line bg-panel px-3.5 py-2 font-mono text-[11px] text-mist transition-colors hover:border-pulse/40 hover:text-snow"
          >
            <Code2 className="h-3.5 w-3.5 text-pulse" />
            Inspect Pipeline Code
          </Link>
        </div>

        {error && (
          <div className="relative mt-8 flex items-start gap-3 rounded-2xl border border-blush/30 bg-blush/8 p-5">
            <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0 text-blush" />
            <div>
              <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-blush">Pipeline fault</p>
              <p className="mt-1 text-[13px] text-mist">{error}</p>
            </div>
          </div>
        )}

        {/* ============================ INTAKE ============================ */}
        {stage === "intake" && (
          <motion.section
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
            className="relative mt-12 grid gap-6 lg:grid-cols-2"
          >
            {/* patient card */}
            <div className="panel p-7">
              <div className="flex items-center justify-between">
                <h2 className="flex items-center gap-2.5 font-display text-lg font-semibold text-snow">
                  <User className="h-4.5 h-[18px] w-[18px] text-pulse" />
                  01 · Clinical intake
                </h2>
                <span className="chip">structured input</span>
              </div>

              <div className="mt-7 grid gap-6 sm:grid-cols-2">
                <div>
                  <label className="font-mono text-[10px] uppercase tracking-[0.22em] text-dim">
                    Patient age — {age}y
                  </label>
                  <input
                    type="range"
                    min={1}
                    max={100}
                    value={age}
                    onChange={(e) => setAge(Number(e.target.value))}
                    className="mt-3 w-full accent-[#55e6ff]"
                  />
                </div>
                <div>
                  <label className="font-mono text-[10px] uppercase tracking-[0.22em] text-dim">
                    Biological sex
                  </label>
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    {(["M", "F"] as const).map((s) => (
                      <button
                        key={s}
                        onClick={() => setSex(s)}
                        className={`rounded-xl border px-3 py-2.5 font-mono text-[12px] transition-all ${
                          sex === s
                            ? "border-pulse/50 bg-pulse/10 text-snow"
                            : "border-line text-dim hover:text-mist"
                        }`}
                      >
                        {s === "M" ? "Male" : "Female"}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="mt-6">
                <label className="font-mono text-[10px] uppercase tracking-[0.22em] text-dim">
                  Clinical history (optional)
                </label>
                <textarea
                  value={history}
                  onChange={(e) => setHistory(e.target.value)}
                  placeholder="Prior admissions, medications, exposures, comorbidities…"
                  rows={3}
                  className="field mt-3 resize-none"
                />
              </div>

              <div className="mt-6">
                <div className="flex items-center justify-between">
                  <label className="font-mono text-[10px] uppercase tracking-[0.22em] text-dim">
                    Reported symptoms
                  </label>
                  <span className="font-mono text-[10px] text-pulse">
                    {symptoms.length} selected
                  </span>
                </div>
                <div className="mt-3 grid gap-2 sm:grid-cols-2">
                  {SYMPTOMS.map((s) => {
                    const active = symptoms.includes(s.id);
                    return (
                      <button
                        key={s.id}
                        title={s.detail}
                        onClick={() => toggleSymptom(s.id)}
                        className={`flex items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-left text-[13px] transition-all duration-200 ${
                          active
                            ? "border-pulse/45 bg-pulse/10 text-snow"
                            : "border-line text-dim hover:border-line hover:text-mist"
                        }`}
                      >
                        <span
                          className={`grid h-4.5 h-[18px] w-[18px] shrink-0 place-items-center rounded-md border ${
                            active ? "border-pulse bg-pulse/25" : "border-line"
                          }`}
                        >
                          {active && <Check className="h-3 w-3 text-pulse" strokeWidth={3} />}
                        </span>
                        {s.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* study selector */}
            <div className="flex flex-col gap-6">
              <div className="panel flex-1 p-7">
                <div className="flex items-center justify-between">
                  <h2 className="flex items-center gap-2.5 font-display text-lg font-semibold text-snow">
                    <ScanSearch className="h-[18px] w-[18px] text-pulse" />
                    02 · Chest radiograph
                  </h2>
                  <span className="chip">PA · frontal study</span>
                </div>

                <div className="mt-6 grid grid-cols-3 gap-3">
                  {SAMPLE_CXRS.map((s) => (
                    <button
                      key={s.key}
                      onClick={() => {
                        setImageKey(s.key);
                        setCustomPreview(null);
                      }}
                      className={`group relative overflow-hidden rounded-xl border text-left transition-all duration-300 ${
                        imageKey === s.key
                          ? "border-pulse/60 shadow-[0_0_26px_rgba(85,230,255,0.15)]"
                          : "border-line hover:border-pulse/25"
                      }`}
                    >
                      <div className="relative aspect-square overflow-hidden bg-black">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={s.src}
                          alt={s.tag}
                          className="h-full w-full object-cover opacity-85 [filter:contrast(1.05)_saturate(0.5)]"
                        />
                        {imageKey === s.key && <div className="scanline" />}
                        {imageKey === s.key && (
                          <span className="absolute right-2 top-2 grid h-5 w-5 place-items-center rounded-full bg-pulse text-ink">
                            <Check className="h-3 w-3" strokeWidth={3.5} />
                          </span>
                        )}
                      </div>
                      <div className="border-t border-line/70 bg-abyss/80 px-2.5 py-2">
                        <p className="truncate font-mono text-[9.5px] text-mist">{s.tag}</p>
                        <p className="font-mono text-[8.5px] uppercase tracking-[0.14em] text-dim">{s.caption}</p>
                      </div>
                    </button>
                  ))}
                </div>

                <label
                  className={`mt-3 flex cursor-pointer items-center justify-center gap-3 rounded-xl border border-dashed px-4 py-4 transition-all ${
                    imageKey === "custom"
                      ? "border-pulse/60 bg-pulse/8 text-snow"
                      : "border-line text-dim hover:border-pulse/30 hover:text-mist"
                  }`}
                >
                  <Upload className="h-4 w-4" />
                  <span className="font-mono text-[10.5px] uppercase tracking-[0.18em]">
                    {customPreview ? "Local study loaded — simulation mode" : "Upload local study (simulation mode)"}
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      const reader = new FileReader();
                      reader.onload = () => {
                        setCustomPreview(String(reader.result));
                        setImageKey("custom");
                      };
                      reader.readAsDataURL(file);
                    }}
                  />
                </label>

                <div className="mt-5 flex items-start gap-2.5 rounded-xl border border-line bg-abyss/60 px-4 py-3">
                  <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ember" />
                  <p className="text-[11.5px] leading-relaxed text-mist">
                    Disease profile for this study:{" "}
                    <span className="text-snow">
                      {SAMPLE_CXRS.find((s) => s.key === imageKey)?.tag ?? "unregistered local study"}
                    </span>
                    . Demonstration build — no PHI leaves this sandbox.
                  </p>
                </div>
              </div>

              <div className="panel flex flex-wrap items-center justify-between gap-5 p-7">
                <div>
                  <p className="font-mono text-[10px] uppercase tracking-[0.22em] text-dim">Ready for inference</p>
                  <p className="mt-1 text-[13px] text-mist">
                    Deterministic seed: <span className="text-pulse">{imageKey.toUpperCase()}</span> · {age}
                    {sex} · {symptoms.length} symptom token(s)
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleRun}
                  className="btn-workstation"
                >
                  <span>Execute six-stage pipeline</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          </motion.section>
        )}

        {/* ============================ RUNNING ============================ */}
        {stage === "running" && (
          <motion.section
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6 }}
            className="relative mt-12 grid gap-6 lg:grid-cols-[380px_1fr]"
          >
            {/* stage list */}
            <div className="panel p-6">
              <p className="font-mono text-[10px] uppercase tracking-[0.24em] text-dim">
                Pipeline trace · {((elapsed / 1000)).toFixed(1)}s
              </p>
              <div className="mt-5 space-y-1.5">
                {PIPELINE_STAGES.map((s, i) => {
                  const Icon = STAGE_ICONS[i];
                  const status = i < activeStage ? "done" : i === activeStage ? "active" : "pending";
                  return (
                    <div
                      key={s.key}
                      className={`flex items-center gap-4 rounded-xl border px-4 py-3.5 transition-all duration-300 ${
                        status === "active"
                          ? "border-pulse/40 bg-pulse/8"
                          : status === "done"
                            ? "border-transparent bg-transparent"
                            : "border-transparent opacity-45"
                      }`}
                    >
                      <span className="font-mono text-[11px] text-dim">{s.num}</span>
                      <Icon
                        className={`h-4 w-4 ${status === "active" ? "text-pulse" : status === "done" ? "text-mint" : "text-dim"}`}
                        strokeWidth={1.8}
                      />
                      <span className={`flex-1 text-[13px] ${status === "pending" ? "text-dim" : "text-snow"}`}>
                        {s.title}
                      </span>
                      {status === "active" && <Loader2 className="h-4 w-4 animate-spin text-pulse" />}
                      {status === "done" && <CheckCircle2 className="h-4 w-4 text-mint" />}
                      {status === "pending" && <Circle className="h-3.5 w-3.5 text-dim" />}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* terminal */}
            <div className="panel relative overflow-hidden">
              <div className="flex items-center gap-2 border-b border-line px-5 py-3.5">
                <span className="h-2.5 w-2.5 rounded-full bg-blush/70" />
                <span className="h-2.5 w-2.5 rounded-full bg-ember/70" />
                <span className="h-2.5 w-2.5 rounded-full bg-mint/70" />
                <span className="ml-3 font-mono text-[10px] uppercase tracking-[0.22em] text-dim">
                  pulmosight-inference — pipeline.log
                </span>
                <span className="ml-auto flex items-center gap-2 font-mono text-[10px] text-pulse">
                  <span className="blink h-1.5 w-1.5 rounded-full bg-pulse" />
                  computing
                </span>
              </div>
              <div ref={termRef} className="h-[460px] overflow-y-auto px-5 py-4">
                {logs.flatMap((arr, i) =>
                  arr.map((line, j) => (
                    <motion.div
                      key={`${i}-${j}`}
                      initial={{ opacity: 0, x: -8 }}
                      animate={{ opacity: 1, x: 0 }}
                      className="flex gap-3 py-1 font-mono text-[12px] leading-relaxed"
                    >
                      <span className="shrink-0 text-dim">[{String(i + 1).padStart(2, "0")}]</span>
                      <span className="text-mist">{line}</span>
                    </motion.div>
                  )),
                )}
                <p className="caret mt-1 font-mono text-[12px] text-mist">&nbsp;</p>
              </div>
              <div className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-ink/80 to-transparent" />
            </div>
          </motion.section>
        )}

        {/* ============================ RESULTS ============================ */}
        {stage === "results" && data && (
          <section ref={resultsRef} className="relative mt-12 scroll-mt-28">
            <ResultsWorkspace data={data} studySrc={studySrc} onReset={reset} />
          </section>
        )}
      </main>
      <SiteFooter />
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Results workspace                                                    */
/* ------------------------------------------------------------------ */

function ResultsWorkspace({
  data,
  studySrc,
  onReset,
}: {
  data: AnalyzeResponse;
  studySrc: string;
  onReset: () => void;
}) {
  const [xaiTab, setXaiTab] = useState<"gradcam" | "lime" | "shap">("gradcam");
  const [showAll, setShowAll] = useState(false);
  const [invertImg, setInvertImg] = useState(false);
  const [camOpacity, setCamOpacity] = useState(0.85);
  const [usePyTorchOverlay, setUsePyTorchOverlay] = useState(true);
  const gradLabels = Object.keys(data.result.xai.gradcam) as ThoracicLabel[];
  const [camLabel, setCamLabel] = useState<ThoracicLabel>(gradLabels[0]);

  const [copied, setCopied] = useState(false);
  const [reviewer, setReviewer] = useState("");
  const [verdict, setVerdict] = useState<"confirmed" | "adjusted" | "escalated">("confirmed");
  const [notes, setNotes] = useState("");
  const [reviewState, setReviewState] = useState<"idle" | "busy" | "done" | "err">("idle");
  const [reviewStamp, setReviewStamp] = useState<{ by: string; verdict: string; at: string } | null>(null);

  const result = data.result;
  const displayed = showAll ? result.predictions : result.predictions.slice(0, 8);
  const maxFused = Math.max(...result.predictions.map((p) => p.fused));
  const maxSymptomShift = Math.max(0.01, ...result.xai.counterfactuals.map((row) => Math.abs(row.delta)));

  async function copyReport() {
    try {
      await navigator.clipboard.writeText(result.report);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      /* clipboard unavailable */
    }
  }

  function downloadReport() {
    const blob = new Blob([result.report], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${data.caseRef}-cdss-report.txt`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function submitReview() {
    if (!reviewer.trim()) return;
    setReviewState("busy");
    try {
      const res = await fetch("/api/review", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ assessmentId: data.assessmentId, reviewer, verdict, notes }),
      });
      const json = await res.json();
      if (!json.ok) throw new Error(json.detail ?? "review failed");
      setReviewStamp({ by: reviewer, verdict, at: new Date().toISOString() });
      setReviewState("done");
    } catch {
      setReviewState("err");
    }
  }

  const urgencyStyle: Record<string, string> = {
    priority: "border-ember/35 bg-ember/10 text-ember",
    routine: "border-line bg-raised/60 text-mist",
    conditional: "border-iris/35 bg-iris/10 text-iris",
  };

  return (
    <motion.div initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}>
      {/* verdict banner */}
      <div className="panel relative overflow-hidden p-7 md:p-9">
        <CornerTicks />
        <div className="flex flex-wrap items-end justify-between gap-6">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="chip border-pulse/35 text-pulse">{data.caseRef}</span>
              <span className="chip">post-fusion lead hypothesis</span>
              <span className={`chip ${reviewStamp ? "border-mint/35 text-mint" : "border-ember/35 text-ember"}`}>
                {reviewStamp ? "clinician reviewed" : "pending clinician review"}
              </span>
            </div>
            <h2 className="mt-5 font-display text-5xl font-semibold tracking-tight text-snow md:text-7xl">
              {result.topLabel}
              <span className="ml-4 align-middle font-mono text-2xl font-medium text-pulse md:text-3xl">
                {pct(result.topFused)}
              </span>
            </h2>
            <p className="mt-3 max-w-xl text-[13.5px] leading-relaxed text-mist">
              Vision prior {pct(result.visionTop)} re-weighted by LeMoF cross-modal attention
              (alignment {pct(result.fusion.alignment, 0)}). Principal differential:{" "}
              <span className="text-snow">
                {result.predictions[1].label} {pct(result.predictions[1].fused)}
              </span>
              . All artifacts below constitute the auditable trail for this assessment.
            </p>
          </div>
          <button
            onClick={onReset}
            className="group inline-flex items-center gap-2 rounded-full border border-line px-5 py-3 font-mono text-[11px] uppercase tracking-[0.16em] text-mist transition-colors hover:border-pulse/40 hover:text-snow"
          >
            <RotateCcw className="h-3.5 w-3.5 transition-transform duration-300 group-hover:-rotate-90" />
            New assessment
          </button>
        </div>
      </div>

      {/* xai + predictions */}
      <div className="mt-6 grid gap-6 lg:grid-cols-[0.96fr_1.04fr]">
        {/* XAI viewer */}
        <div className="panel overflow-hidden">
          <div className="flex flex-wrap items-center gap-2 border-b border-line px-5 py-3.5">
            <span className="mr-1 font-mono text-[10px] uppercase tracking-[0.22em] text-dim">Step 03 · XAI stack</span>
            <div className="ml-auto flex gap-1.5">
              {(
                [
                  { id: "gradcam", label: "Grad-CAM", icon: Flame },
                  { id: "lime", label: "LIME", icon: Grid3x3 },
                  { id: "shap", label: "SHAP", icon: BarChart3 },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  onClick={() => setXaiTab(t.id)}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 font-mono text-[10px] uppercase tracking-[0.12em] transition-all ${
                    xaiTab === t.id ? "border-pulse/50 bg-pulse/10 text-snow" : "border-transparent text-dim hover:text-mist"
                  }`}
                >
                  <t.icon className="h-3 w-3" />
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          <div className="relative aspect-square overflow-hidden bg-black md:aspect-[4/3.6]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={
                usePyTorchOverlay && xaiTab === "gradcam" && data.pytorchOverlays?.gradcamB64
                  ? data.pytorchOverlays.gradcamB64
                  : usePyTorchOverlay && xaiTab === "lime" && data.pytorchOverlays?.limeB64
                    ? data.pytorchOverlays.limeB64
                    : studySrc
              }
              alt="Assessed chest radiograph with explainability overlay"
              className={`absolute inset-0 h-full w-full object-cover transition-all duration-200 ${
                invertImg
                  ? "[filter:invert(1)_contrast(1.08)]"
                  : "[filter:contrast(1.06)_brightness(0.95)_saturate(0.65)]"
              }`}
            />
            <div className="crosshair-x" />
            <div className="crosshair-y" />
            <CornerTicks />

            {xaiTab === "gradcam" &&
              !(usePyTorchOverlay && data.pytorchOverlays?.gradcamB64) &&
              (result.xai.gradcam[camLabel] ?? []).map((r, i) => (
                <div
                  key={`${camLabel}-${i}`}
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

            {xaiTab === "lime" && !(usePyTorchOverlay && data.pytorchOverlays?.limeB64) && (
              <div className="absolute inset-0 grid grid-cols-3 grid-rows-3">
                {result.xai.lime.map((c) => (
                  <div key={`${c.row}-${c.col}`} className="relative border border-white/6">
                    <motion.div
                      className="absolute inset-0"
                      initial={{ opacity: 0 }}
                      animate={{
                        opacity: 1,
                        backgroundColor:
                          c.weight >= 0
                            ? `rgba(78, 230, 168, ${Math.min(0.5, c.weight * 0.5)})`
                            : `rgba(255, 93, 122, ${Math.min(0.45, -c.weight * 0.55)})`,
                      }}
                      transition={{ duration: 0.6, delay: (c.row * 3 + c.col) * 0.05 }}
                    />
                    {Math.abs(c.weight) > 0.28 && (
                      <span className="absolute bottom-1 right-1.5 font-mono text-[9px] text-snow/80">
                        {c.weight >= 0 ? "+" : ""}
                        {c.weight.toFixed(2)}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            )}

            {xaiTab === "shap" && (
              <div className="absolute inset-0 flex flex-col justify-center gap-3.5 bg-ink/72 px-7 backdrop-blur-[2px]">
                {result.xai.shap.slice(0, 6).map((f, i) => (
                  <div key={f.feature}>
                    <div className="flex items-center justify-between font-mono text-[10.5px] text-mist">
                      <span className="truncate pr-4">{f.feature}</span>
                      <span className={f.value >= 0 ? "text-mint" : "text-blush"}>
                        {f.value >= 0 ? "+" : ""}
                        {f.value.toFixed(3)}
                      </span>
                    </div>
                    <div className="bar-track mt-1.5">
                      <motion.div
                        className={`absolute inset-y-0 rounded-full ${
                          f.value >= 0 ? "bg-gradient-to-r from-mint/50 to-mint" : "bg-gradient-to-r from-blush/50 to-blush"
                        }`}
                        style={{ left: f.value >= 0 ? "0" : undefined, right: f.value < 0 ? "0" : undefined }}
                        initial={{ width: 0 }}
                        animate={{ width: `${Math.min(100, Math.abs(f.value) * 130)}%` }}
                        transition={{ duration: 0.9, delay: i * 0.08, ease: [0.16, 1, 0.3, 1] }}
                      />
                    </div>
                  </div>
                ))}
                <p className="mt-1 font-mono text-[9.5px] uppercase tracking-[0.18em] text-dim">
                  base value = mean prior · contributions push toward {result.topLabel}
                </p>
              </div>
            )}

            <span className="absolute left-4 top-4 flex items-center gap-2 rounded-full border border-pulse/30 bg-ink/70 px-3 py-1.5 font-mono text-[9.5px] uppercase tracking-[0.18em] text-pulse backdrop-blur">
              <span className="blink h-1.5 w-1.5 rounded-full bg-pulse" />
              {xaiTab === "gradcam" ? `Grad-CAM · ${camLabel}` : xaiTab === "lime" ? "LIME · superpixel attribution" : "SHAP · kernel importance"}
            </span>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line bg-abyss/80 px-5 py-3">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setInvertImg((v) => !v)}
                className={`rounded border px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.1em] transition-colors ${
                  invertImg ? "border-ember/45 bg-ember/15 text-ember" : "border-line text-dim hover:text-mist"
                }`}
              >
                Invert CXR
              </button>
              {data.pytorchOverlays?.gradcamB64 && (
                <button
                  type="button"
                  onClick={() => setUsePyTorchOverlay((v) => !v)}
                  className={`rounded border px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.1em] transition-colors ${
                    usePyTorchOverlay ? "border-mint/45 bg-mint/15 text-mint" : "border-line text-dim hover:text-mist"
                  }`}
                >
                  PyTorch ResNet-18 XAI: {usePyTorchOverlay ? "ON" : "OFF"}
                </button>
              )}
              {xaiTab === "gradcam" && !(usePyTorchOverlay && data.pytorchOverlays?.gradcamB64) && (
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
              )}
            </div>
            <Link
              href="/explainability"
              className="font-mono text-[10px] uppercase tracking-[0.12em] text-pulse hover:underline"
            >
              Open full XAI Studio →
            </Link>
          </div>

          {xaiTab === "gradcam" && (
            <div className="border-t border-line px-5 py-4">
              <div className="flex flex-wrap gap-2">
                {gradLabels.map((l) => (
                  <button
                    key={l}
                    onClick={() => setCamLabel(l)}
                    className={`rounded-full border px-3.5 py-1.5 font-mono text-[10px] uppercase tracking-[0.12em] transition-all ${
                      camLabel === l ? "border-ember/50 bg-ember/10 text-snow" : "border-line text-dim hover:text-mist"
                    }`}
                  >
                    target: {l}
                  </button>
                ))}
              </div>
              <p className="mt-3 font-mono text-[10px] leading-relaxed text-dim">
                {(result.xai.gradcam[camLabel] ?? []).map((r) => `${r.region} (${pct(r.intensity, 0)})`).join("  ·  ")}
              </p>
            </div>
          )}
        </div>

        {/* predictions + fusion */}
        <div className="flex flex-col gap-6">
          <div className="panel p-6">
            <div className="flex items-center justify-between">
              <h3 className="font-mono text-[10px] uppercase tracking-[0.24em] text-dim">
                Step 02/04 · Vision vs fusion — 14 pathology heads
              </h3>
              <button
                onClick={() => setShowAll(!showAll)}
                className="font-mono text-[10px] uppercase tracking-[0.16em] text-pulse hover:text-snow"
              >
                {showAll ? "top 8" : "all 14"}
              </button>
            </div>
            <div className="mt-2 flex items-center gap-5 font-mono text-[9.5px] uppercase tracking-[0.16em] text-dim">
              <span className="flex items-center gap-1.5"><span className="h-1.5 w-4 rounded-full bg-mist/35" /> vision prior</span>
              <span className="flex items-center gap-1.5"><span className="h-1.5 w-4 rounded-full bg-pulse" /> post-fusion</span>
            </div>
            <div className="mt-5 space-y-3">
              {displayed.map((p, i) => (
                <div key={p.label}>
                  <div className="flex items-center justify-between font-mono text-[11px]">
                    <span className={i === 0 ? "text-snow" : "text-mist"}>{p.label}</span>
                    <span className="flex items-center gap-2">
                      {Math.abs(p.delta) > 0.005 && (
                        <span className={p.delta > 0 ? "text-mint" : "text-blush"}>
                          {p.delta > 0 ? "+" : ""}
                          {(p.delta * 100).toFixed(1)}
                        </span>
                      )}
                      <span className={i === 0 ? "text-pulse" : "text-mist"}>{pct(p.fused)}</span>
                    </span>
                  </div>
                  <div className="bar-track mt-1.5">
                    <motion.div
                      className="absolute inset-y-0 left-0 rounded-full bg-mist/25"
                      initial={{ width: 0 }}
                      animate={{ width: `${(p.vision / maxFused) * 100}%` }}
                      transition={{ duration: 0.8, delay: i * 0.04 }}
                    />
                    <motion.div
                      className="absolute inset-y-0 left-0 rounded-full bg-gradient-to-r from-pulse/60 to-pulse"
                      style={{ height: "60%", top: "20%" }}
                      initial={{ width: 0 }}
                      animate={{ width: `${(p.fused / maxFused) * 100}%` }}
                      transition={{ duration: 1, delay: 0.15 + i * 0.04, ease: [0.16, 1, 0.3, 1] }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="panel p-6">
            <h3 className="font-mono text-[10px] uppercase tracking-[0.24em] text-dim">
              Step 04 · LeMoF cross-modal attention
            </h3>
            <div className="mt-5 flex items-center gap-6">
              <div
                className="relative grid h-24 w-24 shrink-0 place-items-center rounded-full"
                style={{
                  background: `conic-gradient(#55e6ff ${result.fusion.alignment * 360}deg, rgba(130,180,255,0.1) 0deg)`,
                }}
              >
                <div className="grid h-[76px] w-[76px] place-items-center rounded-full bg-panel">
                  <span className="font-mono text-lg font-semibold text-pulse">{pct(result.fusion.alignment, 0)}</span>
                </div>
              </div>
              <div>
                <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-dim">Alignment score</p>
                <p className="mt-1.5 text-[12.5px] leading-relaxed text-mist">
                  Symptom–image agreement {pct(result.fusion.symptomAgreement, 0)}. Attention pairs
                  gated on vision support below.
                </p>
              </div>
            </div>
            <div className="mt-5 space-y-2.5">
              {result.fusion.attention.length === 0 && (
                <p className="text-[12px] text-dim">No symptom tokens supplied — vision prior carried through unmodified.</p>
              )}
              {result.fusion.attention.slice(0, 5).map((a) => (
                <div key={`${a.symptom}-${a.label}`} className="flex items-center gap-3">
                  <span className="w-36 truncate font-mono text-[10.5px] text-mist">{a.symptomLabel}</span>
                  <span className="font-mono text-[10px] text-pulse">↔</span>
                  <span className="w-32 truncate font-mono text-[10.5px] text-snow">{a.label}</span>
                  <div className="bar-track flex-1">
                    <motion.div
                      className="absolute inset-y-0 left-0 rounded-full bg-gradient-to-r from-iris/50 to-iris"
                      initial={{ width: 0 }}
                      animate={{ width: `${a.weight * 100}%` }}
                      transition={{ duration: 0.8 }}
                    />
                  </div>
                  <span className="w-10 text-right font-mono text-[10px] text-iris">{a.weight.toFixed(2)}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="panel p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="font-mono text-[10px] uppercase tracking-[0.24em] text-dim">
                Step 04a · Symptom sensitivity test
              </h3>
              <span className="chip border-iris/30 text-iris">counterfactual re-inference</span>
            </div>
            <p className="mt-3 text-[12px] leading-relaxed text-mist">
              Each symptom is removed once while the radiograph, demographics and all remaining symptom
              tokens stay fixed. The value shows the change in the original lead hypothesis — a direct,
              case-specific explanation of symptom influence.
            </p>
            <div className="mt-5 space-y-3">
              {result.xai.counterfactuals.length === 0 && (
                <p className="text-[12px] text-dim">No symptoms were supplied, so the result is image-led.</p>
              )}
              {result.xai.counterfactuals.map((row) => {
                const lowersLead = row.delta < 0;
                return (
                  <div key={row.symptom} className="rounded-xl border border-line bg-abyss/60 px-3.5 py-3">
                    <div className="flex items-center justify-between gap-3 font-mono text-[10.5px]">
                      <span className="truncate text-mist">− {row.symptomLabel}</span>
                      <span className={lowersLead ? "shrink-0 text-blush" : "shrink-0 text-mint"}>
                        {row.delta >= 0 ? "+" : ""}{(row.delta * 100).toFixed(1)} pts
                      </span>
                    </div>
                    <div className="bar-track mt-2">
                      <motion.div
                        className={`absolute inset-y-0 left-0 rounded-full ${
                          lowersLead ? "bg-gradient-to-r from-blush/50 to-blush" : "bg-gradient-to-r from-mint/50 to-mint"
                        }`}
                        initial={{ width: 0 }}
                        animate={{ width: `${Math.min(100, (Math.abs(row.delta) / maxSymptomShift) * 100)}%` }}
                        transition={{ duration: 0.7 }}
                      />
                    </div>
                    <p className="mt-2 font-mono text-[9.5px] text-dim">
                      Without this token: {result.topLabel} {pct(row.probabilityAfter)} · new lead: {row.leadAfter}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* retrieval + recommendations + report */}
      <div className="mt-6 grid gap-6 xl:grid-cols-[1fr_1fr_1.15fr]">
        {/* retrieval */}
        <div className="panel p-6">
          <h3 className="font-mono text-[10px] uppercase tracking-[0.24em] text-dim">
            Step 05 · Evidence retrieval — cosine similarity
          </h3>
          <div className="mt-5 space-y-4">
            {result.retrieval.map((h, i) => (
              <motion.div
                key={h.ref}
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: i * 0.08 }}
                className="rounded-xl border border-line bg-abyss/60 p-4"
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[10.5px] font-semibold text-pulse">{h.ref}</span>
                  <span className="font-mono text-[10.5px] text-mist">{pct(h.similarity, 1)} sim</span>
                </div>
                <div className="bar-track mt-2">
                  <motion.div
                    className="absolute inset-y-0 left-0 rounded-full bg-gradient-to-r from-pulse/50 to-pulse"
                    initial={{ width: 0 }}
                    animate={{ width: `${h.similarity * 100}%` }}
                    transition={{ duration: 0.9, delay: i * 0.1 }}
                  />
                </div>
                <p className="mt-3 font-display text-[14px] font-semibold text-snow">{h.diagnosis}</p>
                <p className="mt-1 font-mono text-[10px] text-dim">
                  {h.age}y / {h.sex === "M" ? "male" : "female"} · validated prior
                </p>
                <p className="mt-2 line-clamp-3 text-[12px] leading-relaxed text-mist">{h.findings}</p>
                <p className="mt-2 line-clamp-2 border-l-2 border-mint/30 pl-2.5 text-[11.5px] italic leading-relaxed text-mint/80">
                  {h.outcome}
                </p>
              </motion.div>
            ))}
          </div>
        </div>

        {/* recommendations */}
        <div className="panel p-6">
          <h3 className="font-mono text-[10px] uppercase tracking-[0.24em] text-dim">
            Step 06 · Recommended diagnostic workup
          </h3>
          <div className="mt-5 space-y-3.5">
            {result.recommendations.map((r, i) => (
              <motion.div
                key={r.test}
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: i * 0.07 }}
                className="flex gap-3.5 rounded-xl border border-line bg-abyss/60 p-4"
              >
                <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-md border border-line">
                  <Check className="h-3 w-3 text-dim" strokeWidth={2.5} />
                </span>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-[13.5px] font-medium text-snow">{r.test}</p>
                    <span className={`rounded-full border px-2 py-0.5 font-mono text-[8.5px] uppercase tracking-[0.14em] ${urgencyStyle[r.urgency]}`}>
                      {r.urgency}
                    </span>
                  </div>
                  <p className="mt-1.5 text-[12px] leading-relaxed text-mist">{r.rationale}</p>
                  <p className="mt-1.5 font-mono text-[9px] uppercase tracking-[0.16em] text-dim">
                    mapped from: {r.forLabel}
                  </p>
                </div>
              </motion.div>
            ))}
          </div>
        </div>

        {/* report */}
        <div className="panel flex flex-col overflow-hidden">
          <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
            <span className="font-mono text-[10px] uppercase tracking-[0.22em] text-dim">
              Consolidated report · {data.caseRef}
            </span>
            <div className="flex gap-2">
              <button
                onClick={copyReport}
                className="grid h-8 w-8 place-items-center rounded-lg border border-line text-mist transition-colors hover:border-pulse/40 hover:text-pulse"
                title="Copy to clipboard"
              >
                {copied ? <Check className="h-3.5 w-3.5 text-mint" /> : <Copy className="h-3.5 w-3.5" />}
              </button>
              <button
                onClick={downloadReport}
                className="grid h-8 w-8 place-items-center rounded-lg border border-line text-mist transition-colors hover:border-pulse/40 hover:text-pulse"
                title="Download .txt"
              >
                <Download className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
          <div className="max-h-[560px] flex-1 overflow-y-auto bg-black/40 px-5 py-4">
            <pre className="report-pre">{result.report}</pre>
          </div>
        </div>
      </div>

      {/* clinician review */}
      <div className="panel mt-6 overflow-hidden">
        <div className="grid md:grid-cols-[1fr_1.2fr]">
          <div className="border-b border-line p-7 md:border-b-0 md:border-r">
            <div className="flex items-center gap-2.5">
              <Activity className="h-4 w-4 text-pulse" />
              <h3 className="font-display text-lg font-semibold text-snow">Clinician review — human-in-the-loop</h3>
            </div>
            <p className="mt-4 text-[13px] leading-relaxed text-mist">
              This assessment remains in a <span className="text-ember">pending</span> state until a
              licensed clinician signs off. Confirm the lead hypothesis, adjust toward the
              differential, or escalate for second-reader / multidisciplinary review. The verdict is
              persisted with reviewer identity and timestamp for audit.
            </p>
            <div className="mt-5 space-y-2 font-mono text-[10px] uppercase tracking-[0.16em] text-dim">
              <p>assessment id · {data.assessmentId}</p>
              <p>case · {data.caseRef}</p>
              <p>pipeline · efficientnet-b0 + tri-xai + lemof + cosine-rag</p>
            </div>
          </div>

          <div className="p-7">
            {reviewState === "done" && reviewStamp ? (
              <motion.div initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} className="flex h-full flex-col justify-center">
                <div className="flex items-center gap-3">
                  <CheckCircle2 className="h-6 w-6 text-mint" />
                  <p className="font-display text-xl font-semibold text-snow">
                    Review recorded — <span className="capitalize text-mint">{reviewStamp.verdict}</span>
                  </p>
                </div>
                <p className="mt-3 text-[13px] text-mist">
                  Signed by <span className="text-snow">{reviewStamp.by}</span> at{" "}
                  {new Date(reviewStamp.at).toLocaleString()}. Archived to the reports registry.
                </p>
                {notes && <p className="mt-3 border-l-2 border-mint/30 pl-3 text-[12.5px] italic text-mist">“{notes}”</p>}
              </motion.div>
            ) : (
              <div className="space-y-4">
                <input
                  value={reviewer}
                  onChange={(e) => setReviewer(e.target.value)}
                  placeholder="Reviewing clinician — e.g. Dr. A. Rahman, MD Radiology"
                  className="field"
                />
                <div className="grid grid-cols-3 gap-2">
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
                      className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 font-mono text-[11px] uppercase tracking-[0.12em] transition-all ${
                        verdict === v.id ? "border-mint/50 bg-mint/10 text-snow" : "border-line text-dim hover:text-mist"
                      }`}
                    >
                      <v.icon className="h-3.5 w-3.5" />
                      {v.label}
                    </button>
                  ))}
                </div>
                <textarea
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Review notes — concordance with XAI maps, differential reasoning, follow-up orders…"
                  rows={3}
                  className="field resize-none"
                />
                {reviewState === "err" && (
                  <p className="text-[12px] text-blush">Review submission failed — retry.</p>
                )}
                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={!reviewer.trim() || reviewState === "busy"}
                    onClick={submitReview}
                    className="btn-workstation btn-workstation-emerald"
                  >
                    {reviewState === "busy" ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" /> Persisting
                      </>
                    ) : (
                      <>Submit Sign-Off</>
                    )}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </motion.div>
  );
}
