"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Check,
  Code2,
  Copy,
  Cpu,
  FileCode2,
  FolderTree,
  GitBranch,
  Layers,
  Loader2,
  Terminal,
} from "lucide-react";
import SiteHeader from "@/components/layout/SiteHeader";
import SiteFooter from "@/components/layout/SiteFooter";

interface CodeModule {
  id: string;
  relPath: string;
  title: string;
  layer: string;
  language: "python" | "typescript";
  summary: string;
  exists: boolean;
  totalLines: number;
  bytes: number;
  excerpt: string;
}

interface InsightsPayload {
  ok: boolean;
  workspace: string;
  pytorch: { reachable: boolean; modelLoaded: boolean };
  trainedMetrics: {
    overall_accuracy?: number;
    total_train_samples?: number;
    total_test_samples?: number;
    classes?: string[];
    trained_date?: string;
  } | null;
  modules: CodeModule[];
}

const TREE = [
  { folder: "src/app/", desc: "Next.js App Router pages (/, /assessment, /explainability, /cases, /metrics, /reports, /insights)" },
  { folder: "src/app/api/", desc: "Serverless API routes (/analyze, /cases, /review, /metrics, /chat, /code-insights, /health)" },
  { folder: "src/lib/", desc: "Deterministic 6-stage TS inference engine, LeMoF fusion, XAI math, disease taxonomy" },
  { folder: "ml/", desc: "PyTorch ResNet-18 training pipeline, Grad-CAM hooks, LIME Ridge perturbation, SHAP, LeMoF fusion" },
  { folder: "models/", desc: "Saved PyTorch weights (chest_xray_model.pth), class labels, and empirical evaluation metrics" },
  { folder: "backend/", desc: "FastAPI PyTorch inference service + SQLite audit store (database/cdss.db)" },
  { folder: "Dataset/XRays/", desc: "13-class chest radiograph train & held-out test directories" },
];

export default function InsightsPage() {
  const [data, setData] = useState<InsightsPayload | null>(null);
  const [selectedId, setSelectedId] = useState<string>("ml-xai");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    fetch("/api/code-insights")
      .then((r) => r.json())
      .then((json: InsightsPayload) => {
        if (json.ok) {
          setData(json);
          if (json.modules.length > 0) {
            setSelectedId(json.modules[1]?.id ?? json.modules[0].id);
          }
        }
      })
      .catch(() => setData(null));
  }, []);

  const activeModule = data?.modules.find((m) => m.id === selectedId) ?? data?.modules[0];

  async function copyCode() {
    if (!activeModule) return;
    try {
      await navigator.clipboard.writeText(activeModule.excerpt);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      /* clipboard unavailable */
    }
  }

  return (
    <>
      <SiteHeader />
      <main className="relative mx-auto max-w-[1440px] px-5 pb-24 pt-28 md:px-8">
        {/* Header */}
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-line pb-6">
          <div>
            <div className="flex items-center gap-2.5">
              <Code2 className="h-4 w-4 text-pulse" />
              <span className="font-mono text-[11px] uppercase tracking-[0.18em] text-pulse">
                Engineering Inspector · Source &amp; Runtime Insights
              </span>
            </div>
            <h1 className="mt-2.5 font-display text-3xl font-semibold tracking-tight text-snow md:text-4xl">
              Codebase &amp; Explainable AI Internals
            </h1>
            <p className="mt-2 max-w-2xl text-[14.5px] leading-relaxed text-mist">
              Live inspection of the repository&apos;s PyTorch ML modules, XAI equations, Next.js API
              handlers, and trained model artifacts directly from disk.
            </p>
          </div>

          <Link href="/assessment" className="btn-workstation">
            <span>Run Assessment</span>
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>

        {/* Runtime Status Strip */}
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="panel-flat p-4">
            <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-dim">
              Next.js BFF Engine
            </p>
            <p className="mt-1.5 flex items-center gap-2 font-mono text-sm font-semibold text-mint">
              <span className="h-2 w-2 rounded-full bg-mint" />
              Online · App Router
            </p>
            <p className="mt-1 font-mono text-[11px] text-dim">src/app/api/analyze/route.ts</p>
          </div>

          <div className="panel-flat p-4">
            <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-dim">
              PyTorch XAI Bridge (:8000)
            </p>
            <p
              className={`mt-1.5 flex items-center gap-2 font-mono text-sm font-semibold ${
                data?.pytorch.reachable ? "text-mint" : "text-ember"
              }`}
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  data?.pytorch.reachable ? "bg-mint" : "bg-ember"
                }`}
              />
              {data ? (data.pytorch.reachable ? "Connected · ResNet-18" : "Standby (TS Edge Active)") : "Checking…"}
            </p>
            <p className="mt-1 font-mono text-[11px] text-dim">
              {data?.pytorch.reachable ? "Live Grad-CAM & LIME active" : "Start with: python run.py"}
            </p>
          </div>

          <div className="panel-flat p-4">
            <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-dim">
              Trained Dataset Classes
            </p>
            <p className="mt-1.5 font-mono text-sm font-semibold text-snow">
              {data?.trainedMetrics?.classes?.length ?? 13} Thoracic Pathologies
            </p>
            <p className="mt-1 font-mono text-[11px] text-dim">
              Train: {data?.trainedMetrics?.total_train_samples ?? 1300} · Test:{" "}
              {data?.trainedMetrics?.total_test_samples ?? 325}
            </p>
          </div>

          <div className="panel-flat p-4">
            <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-dim">
              Mathematical XAI Stack
            </p>
            <p className="mt-1.5 font-mono text-sm font-semibold text-pulse">
              Grad-CAM · LIME · SHAP
            </p>
            <p className="mt-1 font-mono text-[11px] text-dim">
              Target: layer4[-1] / block_7a
            </p>
          </div>
        </div>

        {/* Code Explorer */}
        <div className="mt-6 grid gap-6 lg:grid-cols-[320px_1fr]">
          {/* Module list */}
          <div className="panel flex flex-col p-4">
            <p className="flex items-center gap-2 px-2 pb-3 font-mono text-[10.5px] uppercase tracking-[0.16em] text-dim">
              <FileCode2 className="h-3.5 w-3.5 text-pulse" />
              Source Modules
            </p>

            {!data ? (
              <div className="flex items-center gap-2 p-4 font-mono text-xs text-mist">
                <Loader2 className="h-4 w-4 animate-spin text-pulse" />
                Reading workspace files…
              </div>
            ) : (
              <div className="space-y-1.5">
                {data.modules.map((m) => {
                  const active = m.id === activeModule?.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setSelectedId(m.id)}
                      className={`w-full rounded-lg border p-3 text-left transition-colors ${
                        active
                          ? "border-pulse/45 bg-pulse/10"
                          : "border-transparent bg-abyss/60 hover:border-line"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate font-mono text-[11.5px] font-semibold text-snow">
                          {m.relPath}
                        </span>
                        <span className="rounded border border-line px-1.5 py-0.5 font-mono text-[9px] uppercase text-dim">
                          {m.language === "python" ? "PY" : "TS"}
                        </span>
                      </div>
                      <p className="mt-1 line-clamp-1 text-[12px] text-mist">{m.title}</p>
                      <p className="mt-1 font-mono text-[10px] text-dim">
                        {m.totalLines} lines · {(m.bytes / 1024).toFixed(1)} KB
                      </p>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Quick run commands */}
            <div className="mt-6 rounded-lg border border-line bg-ink p-3.5 font-mono text-[11px]">
              <p className="flex items-center gap-1.5 text-[10px] uppercase tracking-[0.14em] text-pulse">
                <Terminal className="h-3.5 w-3.5" />
                Antigravity Run Commands
              </p>
              <div className="mt-2.5 space-y-2 text-mist">
                <div>
                  <span className="text-dim"># Next.js Web App (:3000)</span>
                  <p className="text-snow">npm run dev</p>
                </div>
                <div>
                  <span className="text-dim"># PyTorch XAI Backend (:8000)</span>
                  <p className="text-snow">python run.py</p>
                </div>
              </div>
            </div>
          </div>

          {/* Code Viewer */}
          <div className="panel flex flex-col overflow-hidden">
            {activeModule && (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-abyss px-5 py-3.5">
                  <div>
                    <div className="flex items-center gap-2.5">
                      <span className="font-mono text-xs font-semibold text-pulse">
                        {activeModule.relPath}
                      </span>
                      <span className="chip !py-0.5 !text-[10px]">{activeModule.layer}</span>
                    </div>
                    <p className="mt-1 text-[12.5px] text-mist">{activeModule.summary}</p>
                  </div>

                  <button
                    type="button"
                    onClick={copyCode}
                    className="inline-flex items-center gap-1.5 rounded-md border border-line bg-panel px-3 py-1.5 font-mono text-[11px] text-mist transition-colors hover:border-pulse/40 hover:text-snow"
                  >
                    {copied ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-mint" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        Copy Excerpt
                      </>
                    )}
                  </button>
                </div>

                <div className="max-h-[560px] flex-1 overflow-auto bg-[#07090d] p-5">
                  <pre className="font-mono text-[12px] leading-relaxed text-[#cbd5e1]">
                    <code>{activeModule.excerpt}</code>
                  </pre>
                </div>
              </>
            )}
          </div>
        </div>

        {/* Folder Architecture & XAI Equations */}
        <div className="mt-6 grid gap-6 lg:grid-cols-2">
          <div className="panel p-6">
            <h2 className="flex items-center gap-2 font-display text-lg font-semibold text-snow">
              <FolderTree className="h-4 w-4 text-pulse" />
              Repository Folder Map
            </h2>
            <div className="mt-4 space-y-2.5">
              {TREE.map((item) => (
                <div
                  key={item.folder}
                  className="flex flex-col gap-1 rounded-lg border border-line bg-abyss/70 px-3.5 py-2.5 sm:flex-row sm:items-center sm:gap-4"
                >
                  <span className="w-36 shrink-0 font-mono text-[11.5px] font-semibold text-pulse">
                    {item.folder}
                  </span>
                  <span className="text-[12.5px] text-mist">{item.desc}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="panel p-6">
            <h2 className="flex items-center gap-2 font-display text-lg font-semibold text-snow">
              <Cpu className="h-4 w-4 text-pulse" />
              Core Mathematical Formulations
            </h2>
            <div className="mt-4 space-y-3 font-mono text-[12px]">
              <div className="rounded-lg border border-line bg-abyss/70 p-3.5">
                <p className="flex items-center gap-2 text-[11px] uppercase tracking-[0.12em] text-ember">
                  <Layers className="h-3.5 w-3.5" />
                  1. Grad-CAM Saliency Map
                </p>
                <p className="mt-1.5 text-snow">
                  L_GradCAM = ReLU( Σ_k α_k^c · A_k ), where α_k^c = (1/Z) Σ_i Σ_j (∂y^c / ∂A_k(i,j))
                </p>
              </div>
              <div className="rounded-lg border border-line bg-abyss/70 p-3.5">
                <p className="flex items-center gap-2 text-[11px] uppercase tracking-[0.12em] text-mint">
                  <GitBranch className="h-3.5 w-3.5" />
                  2. LeMoF Multimodal Gating
                </p>
                <p className="mt-1.5 text-snow">
                  P_fused(d) ∝ P_vision(d) · Π_s [1 + (w(s,d) − 1) · gate(P_vision(d))]
                </p>
              </div>
              <div className="rounded-lg border border-line bg-abyss/70 p-3.5">
                <p className="flex items-center gap-2 text-[11px] uppercase tracking-[0.12em] text-pulse">
                  <Code2 className="h-3.5 w-3.5" />
                  3. Cosine Precedent Similarity
                </p>
                <p className="mt-1.5 text-snow">
                  sim(q, k) = (e_q · e_k) / (||e_q||₂ · ||e_k||₂), e = [2.4·P_fused, 0.7·S, age/100, sex]
                </p>
              </div>
            </div>
          </div>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
