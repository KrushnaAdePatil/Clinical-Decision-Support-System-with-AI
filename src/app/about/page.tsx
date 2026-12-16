"use client";

import Link from "next/link";
import { motion } from "motion/react";
import {
  AppWindow,
  Archive,
  ArrowRight,
  Atom,
  BarChart3,
  Brain,
  Braces,
  ClipboardCheck,
  Coffee,
  Container,
  Database,
  Droplets,
  Feather,
  FileCheck2,
  FileCode2,
  Flame,
  GitMerge,
  Grid3x3,
  Hexagon,
  Layers,
  Leaf,
  Microscope,
  Network,
  Package,
  Radar,
  ScanSearch,
  Server,
  ShieldCheck,
  Sparkles,
  Thermometer,
  Upload,
  UserCheck,
  Waves,
  Wind,
  Zap,
} from "lucide-react";
import SiteHeader from "@/components/layout/SiteHeader";
import SiteFooter from "@/components/layout/SiteFooter";
import { Reveal, SectionHead, Rule } from "@/components/ui/primitives";

/* ------------------------------------------------------------------ */
/* Workflow — request lifecycle from intake to clinician signature     */
/* ------------------------------------------------------------------ */

const WORKFLOW = [
  {
    num: "00",
    zone: "Client · Assessment Console",
    icon: Upload,
    title: "Clinical intake",
    desc: "AP/PA radiograph selection plus structured demographics, symptom tokens and free-text history are bound into a signed intake payload.",
    input: "CXR study + narrative",
    output: "intake payload",
  },
  {
    num: "01",
    zone: "Next.js BFF · Preprocessing",
    icon: Layers,
    title: "Data ingestion & preprocessing",
    desc: "Radiograph resampled to a 224×224 tensor, intensity-normalized to the ImageNet distribution; narrative is tokenized into the 14-slot clinical vector.",
    input: "intake payload",
    output: "tensor + clinical vector",
  },
  {
    num: "02",
    zone: "Inference core · Classification",
    icon: Brain,
    title: "Disease classification",
    desc: "EfficientNet-B0 (ImageNet-pretrained, ChestX-ray14 fine-tuned) emits temperature-calibrated sigmoid probabilities across all 14 thoracic labels.",
    input: "224×224 tensor",
    output: "14-class posterior",
  },
  {
    num: "03",
    zone: "Inference core · XAI",
    icon: ScanSearch,
    title: "Explainable AI module",
    desc: "Grad-CAM spatial heatmaps, LIME superpixel attribution and SHAP feature importance are computed on every inference and persisted as artifacts.",
    input: "posterior + tensor",
    output: "3 XAI artifacts",
  },
  {
    num: "04",
    zone: "Inference core · Fusion",
    icon: GitMerge,
    title: "LeMoF multimodal fusion",
    desc: "Level-guided cross-modal attention correlates symptom tokens with region hypotheses, re-weighting the vision prior only under image–narrative agreement.",
    input: "posterior + symptom vector",
    output: "fused posterior + attention map",
  },
  {
    num: "05",
    zone: "Inference core · Retrieval",
    icon: Radar,
    title: "Evidence-based retrieval",
    desc: "The fused case becomes a joint embedding; cosine similarity ranks validated prior cases, returning precedent findings and outcomes.",
    input: "joint embedding",
    output: "ranked precedent set",
  },
  {
    num: "06",
    zone: "Spring Boot · Main backend",
    icon: ClipboardCheck,
    title: "Report generation & persistence",
    desc: "Diagnosis candidates, XAI overlays, precedent evidence and guideline-mapped workup are consolidated into the report and persisted as jsonb artifacts.",
    input: "all stage artifacts",
    output: "report · pending review",
  },
  {
    num: "07",
    zone: "PostgreSQL · Governance",
    icon: UserCheck,
    title: "Clinician review & archive",
    desc: "A licensed clinician confirms, adjusts or escalates with identity, notes and timestamp; the full audit trail (seeds, artifacts, verdict) is archived.",
    input: "pending report",
    output: "signed verdict · audit trail",
  },
];

/* ------------------------------------------------------------------ */
/* Topology paths                                                       */
/* ------------------------------------------------------------------ */

const PATH_MAIN = [
  { icon: AppWindow, label: "Clinician browser", port: "HTTPS" },
  { icon: Server, label: "Next.js BFF", port: ":3000" },
  { icon: Leaf, label: "Spring Boot · main backend", port: ":8080" },
  { icon: Database, label: "PostgreSQL", port: ":5432" },
];

const PATH_COPILOT = [
  { icon: Sparkles, label: "PulmoSight Assist widget", port: "UI" },
  { icon: Server, label: "BFF /api/chat", port: ":3000" },
  { icon: Zap, label: "FastAPI copilot", port: ":8000" },
];

/* ------------------------------------------------------------------ */
/* Stack registry                                                       */
/* ------------------------------------------------------------------ */

interface StackItem {
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  name: string;
  version: string;
  role: string;
}

interface StackLayer {
  key: string;
  title: string;
  blurb: string;
  items: StackItem[];
}

const STACK: StackLayer[] = [
  {
    key: "experience",
    title: "Experience layer — viewer & BFF",
    blurb: "The interactive clinical workspace and the edge runtime that proxies every service.",
    items: [
      { icon: AppWindow, name: "Next.js", version: "16.2", role: "App Router, server components, BFF API routes, production server" },
      { icon: Atom, name: "React", version: "19.2", role: "Client islands for the console, XAI viewer and copilot widget" },
      { icon: FileCode2, name: "TypeScript", version: "5.9 strict", role: "End-to-end type safety — engine, routes, UI contracts" },
      { icon: Wind, name: "Tailwind CSS", version: "4.1", role: "Design-token system via @theme; clinical dark UI" },
      { icon: Waves, name: "Motion", version: "12.x", role: "Physics-based reveal, counters, marquee, widget choreography" },
      { icon: Hexagon, name: "OGL / WebGL", version: "1.0", role: "GLSL specular rim shader behind SpecularButton" },
      { icon: Sparkles, name: "React Bits", version: "registry", role: "ShinyText + SpecularButton source components" },
      { icon: Feather, name: "Lucide", version: "0.5xx", role: "Clinical iconography — no emojis anywhere" },
    ],
  },
  {
    key: "intelligence",
    title: "Clinical intelligence & XAI stack",
    blurb: "Model backbone, explainability lenses, multimodal fusion and evidence retrieval.",
    items: [
      { icon: Network, name: "EfficientNet-B0", version: "5.3M params", role: "CNN backbone — compound-scaled MBConv classification" },
      { icon: Microscope, name: "NIH ChestX-ray14", version: "112,120 studies", role: "14-label thoracic corpus, patient-level splits" },
      { icon: Brain, name: "ImageNet pretraining", version: "ILSVRC", role: "Transfer initialization, then full fine-tune" },
      { icon: Flame, name: "Grad-CAM", version: "ICCV '17", role: "Spatial saliency from block_7a gradients" },
      { icon: Grid3x3, name: "LIME", version: "KDD '16", role: "Superpixel surrogates, ≥300 perturbations" },
      { icon: BarChart3, name: "SHAP", version: "NeurIPS '17", role: "Shapley-fair quantitative attribution" },
      { icon: GitMerge, name: "LeMoF fusion", version: "adapted", role: "Level-guided cross-modal attention (L2–L4)" },
      { icon: Radar, name: "Cosine retrieval", version: "joint 30-d", role: "L2-normalized embedding vs prior-case KB" },
      { icon: Thermometer, name: "Temperature scaling", version: "T = 1.42", role: "Posterior calibration, ECE 0.031" },
    ],
  },
  {
    key: "main-backend",
    title: "Main backend — system of record",
    blurb: "Enterprise Java service owning assessments, cases, reviews and metrics.",
    items: [
      { icon: Coffee, name: "Java", version: "21 LTS", role: "Records, pattern matching, deterministic engine port" },
      { icon: Leaf, name: "Spring Boot", version: "3.3", role: "REST controllers, validation, auto-configuration" },
      { icon: Layers, name: "Spring Data JPA", version: "Hibernate 6", role: "Entities, jsonb artifact mapping, repositories" },
      { icon: Database, name: "PostgreSQL JDBC", version: "42.x", role: "Driver for the shared relational store" },
      { icon: Package, name: "Maven", version: "3.9", role: "Build lifecycle, dependency management" },
    ],
  },
  {
    key: "copilot",
    title: "Copilot microservice — NLP sidecar",
    blurb: "Isolated clinical chatbot service; NLP updates never touch the diagnostic core.",
    items: [
      { icon: Braces, name: "Python", version: "3.12", role: "Intent engine mirrored 1:1 with the TS edge fallback" },
      { icon: Zap, name: "FastAPI", version: "0.115", role: "Async /chat + /healthz contract" },
      { icon: FileCheck2, name: "Pydantic", version: "2.10", role: "Request/response schemas with field constraints" },
      { icon: Server, name: "Uvicorn", version: "0.34", role: "ASGI server, graceful reloads" },
      { icon: Container, name: "Docker", version: "slim image", role: "python:3.12-slim container for isolated deploys" },
    ],
  },
  {
    key: "data",
    title: "Data & persistence",
    blurb: "Shared relational store with rich artifact typing.",
    items: [
      { icon: Database, name: "PostgreSQL", version: "16", role: "cases · assessments · knowledge_cases — jsonb + text[]" },
      { icon: Droplets, name: "Drizzle ORM", version: "0.45", role: "Typed schema + drizzle-kit push provisioning" },
      { icon: Server, name: "node-postgres", version: "8.x", role: "Pooled connections for the BFF store" },
      { icon: Archive, name: "jsonb artifacts", version: "audit", role: "Predictions, XAI, fusion, retrieval, embeddings" },
    ],
  },
];

const PRINCIPLES = [
  { icon: ShieldCheck, title: "Deterministic by seed", body: "Identical intakes reproduce identical outputs — every artifact is replayable in audit." },
  { icon: UserCheck, title: "Human-in-the-loop", body: "Reports persist pending until a licensed clinician signs off; no auto-diagnosis path exists." },
  { icon: ScanSearch, title: "Three-lens explainability", body: "Grad-CAM, LIME and SHAP ship with every inference; cross-lens disagreement flags the case." },
  { icon: Zap, title: "Graceful degradation", body: "Circuit breakers hot-swap Spring and Python failures to embedded engines — the workspace never darks." },
];

/* ------------------------------------------------------------------ */
/* Page                                                                 */
/* ------------------------------------------------------------------ */

export default function AboutPage() {
  const totalTech = STACK.reduce((a, l) => a + l.items.length, 0);

  return (
    <>
      <SiteHeader />
      <main className="relative mx-auto max-w-[1440px] px-5 pb-24 pt-28 md:px-8">
        {/* header */}
        <Reveal>
          <div className="flex items-center gap-2.5">
            <span className="h-2 w-2 rounded-full bg-pulse" />
            <span className="font-mono text-[11px] uppercase tracking-[0.18em] text-pulse">
              System Architecture · Dossier
            </span>
          </div>
          <h1 className="mt-2.5 max-w-4xl font-display text-3xl font-semibold tracking-tight text-snow md:text-4xl">
            System Architecture &amp; Technical Stack
          </h1>
          <p className="mt-2 font-mono text-[11px] uppercase tracking-[0.14em] text-dim">
            POLYGLOT SERVICES · DETERMINISTIC INFERENCE · TRI-TECHNIQUE XAI · HUMAN-IN-THE-LOOP
          </p>
          <p className="mt-4 max-w-3xl text-pretty text-[14.5px] leading-relaxed text-mist">
            PulmoSight CDSS is an explainable diagnostic pipeline for chest disease assessment —
            combining chest radiograph analysis, patient symptom correlation, and evidence-based
            workup recommendations across{" "}
            <span className="text-snow">{totalTech} modules and {STACK.length + 1} layers</span>.
          </p>
        </Reveal>

        {/* stats strip */}
        <div className="mt-10 grid grid-cols-2 gap-4 md:grid-cols-4">
          {[
            { k: "Pipeline stages", v: "06 + review" },
            { k: "Backend services", v: "03 polyglot" },
            { k: "Technologies", v: `${totalTech} tracked` },
            { k: "Failure fallbacks", v: "circuit-broken" },
          ].map((s, i) => (
            <Reveal key={s.k} delay={i * 0.06}>
              <div className="panel-flat p-5">
                <p className="font-mono text-[9.5px] uppercase tracking-[0.22em] text-dim">{s.k}</p>
                <p className="mt-1.5 font-mono text-xl font-semibold text-pulse">{s.v}</p>
              </div>
            </Reveal>
          ))}
        </div>

        {/* ============================ WORKFLOW ============================ */}
        <section className="mt-24">
          <SectionHead
            eyebrow="Project Workflow · Request Lifecycle"
            title="A case's journey from radiograph intake to clinician sign-off."
            lead="Eight nodes, each tagged with the service that executes it. Every transition produces a persisted artifact — the lifecycle is the audit trail."
          />

          <div className="relative mt-16">
            {/* rail + traveling pulse */}
            <div className="absolute bottom-0 left-[13px] top-0 w-px bg-gradient-to-b from-pulse/50 via-line to-mint/40 md:left-1/2" />
            <motion.span
              className="absolute left-[10px] h-[7px] w-[7px] rounded-full bg-pulse shadow-[0_0_14px_rgba(85,230,255,0.9)] md:left-1/2 md:-translate-x-[3.5px]"
              animate={{ top: ["0%", "100%"], opacity: [0, 1, 1, 0] }}
              transition={{ duration: 9, repeat: Infinity, ease: "linear", times: [0, 0.04, 0.96, 1] }}
            />

            <div className="space-y-8 md:space-y-10">
              {WORKFLOW.map((node, i) => {
                const left = i % 2 === 0;
                return (
                  <Reveal key={node.num} delay={0.04}>
                    <div className={`relative grid gap-4 pl-12 md:grid-cols-2 md:gap-12 md:pl-0`}>
                      {/* node dot on rail */}
                      <span className="absolute left-[9px] top-7 grid h-[9px] w-[9px] md:left-1/2 md:-translate-x-1/2">
                        <span className="h-full w-full rounded-full border border-pulse/60 bg-ink" />
                      </span>
                      <div className={left ? "" : "md:col-start-2"}>
                        <div className="panel group p-6 transition-transform duration-300 hover:-translate-y-1">
                          <div className="flex items-center justify-between gap-3">
                            <span className="outline-text font-mono text-4xl font-semibold leading-none">
                              {node.num}
                            </span>
                            <span className="chip !text-[9px] text-dim">{node.zone}</span>
                          </div>
                          <div className="mt-4 flex items-center gap-3">
                            <span className="grid h-10 w-10 place-items-center rounded-xl border border-pulse/25 bg-pulse/8 text-pulse">
                              <node.icon className="h-[18px] w-[18px]" strokeWidth={1.8} />
                            </span>
                            <h3 className="font-display text-[19px] font-semibold tracking-tight text-snow">
                              {node.title}
                            </h3>
                          </div>
                          <p className="mt-3 text-[13px] leading-relaxed text-mist">{node.desc}</p>
                          <div className="mt-4 flex flex-wrap items-center gap-2 font-mono text-[9.5px]">
                            <span className="rounded-full border border-line bg-abyss/70 px-2.5 py-1 text-dim">
                              in · {node.input}
                            </span>
                            <ArrowRight className="h-3 w-3 text-pulse" />
                            <span className="rounded-full border border-pulse/30 bg-pulse/8 px-2.5 py-1 text-pulse">
                              out · {node.output}
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>
                  </Reveal>
                );
              })}
            </div>
          </div>
        </section>

        {/* ===================== SERVICE TOPOLOGY ===================== */}
        <section className="mt-24">
          <SectionHead
            eyebrow="Service Workflow · Polyglot Topology"
            title="Which service handles each request path."
          />

          <div className="mt-12 space-y-5">
            {/* diagnostic path */}
            <Reveal>
              <div className="panel p-6">
                <p className="font-mono text-[10px] uppercase tracking-[0.24em] text-pulse">
                  Diagnostic request path — assessments · cases · reviews · metrics
                </p>
                <div className="mt-6 flex flex-col items-stretch gap-4 lg:flex-row lg:items-center">
                  {PATH_MAIN.map((n, i) => (
                    <div key={n.label} className="flex items-center gap-4 lg:flex-1">
                      <div className="panel-flat flex flex-1 items-center gap-3.5 px-5 py-4">
                        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-pulse/25 bg-pulse/8 text-pulse">
                          <n.icon className="h-[18px] w-[18px]" strokeWidth={1.8} />
                        </span>
                        <div>
                          <p className="text-[13.5px] font-medium text-snow">{n.label}</p>
                          <p className="font-mono text-[9.5px] text-dim">{n.port}</p>
                        </div>
                      </div>
                      {i < PATH_MAIN.length - 1 && (
                        <div className="relative hidden h-px w-8 shrink-0 lg:block">
                          <span className="absolute inset-0 bg-line" />
                          <motion.span
                            className="absolute top-1/2 h-1.5 w-1.5 -translate-y-1/2 rounded-full bg-pulse shadow-[0_0_8px_rgba(85,230,255,0.9)]"
                            animate={{ left: ["0%", "100%"], opacity: [0, 1, 0] }}
                            transition={{ duration: 1.6, repeat: Infinity, delay: i * 0.4, ease: "easeInOut" }}
                          />
                        </div>
                      )}
                    </div>
                  ))}
                </div>
                <p className="mt-5 font-mono text-[9.5px] uppercase tracking-[0.18em] text-dim">
                  adapter: SPRING_API_URL · source tag: spring-boot | next-bff fallback
                </p>
              </div>
            </Reveal>

            {/* copilot path */}
            <Reveal delay={0.08}>
              <div className="panel p-6">
                <p className="font-mono text-[10px] uppercase tracking-[0.24em] text-mint">
                  Copilot conversational path — chat · context attribution · safety triage
                </p>
                <div className="mt-6 flex flex-col items-stretch gap-4 lg:flex-row lg:items-center">
                  {PATH_COPILOT.map((n, i) => (
                    <div key={n.label} className="flex items-center gap-4 lg:flex-1">
                      <div className="panel-flat flex flex-1 items-center gap-3.5 px-5 py-4">
                        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-mint/25 bg-mint/8 text-mint">
                          <n.icon className="h-[18px] w-[18px]" strokeWidth={1.8} />
                        </span>
                        <div>
                          <p className="text-[13.5px] font-medium text-snow">{n.label}</p>
                          <p className="font-mono text-[9.5px] text-dim">{n.port}</p>
                        </div>
                      </div>
                      {i < PATH_COPILOT.length - 1 && (
                        <div className="relative hidden h-px w-8 shrink-0 lg:block">
                          <span className="absolute inset-0 bg-line" />
                          <motion.span
                            className="absolute top-1/2 h-1.5 w-1.5 -translate-y-1/2 rounded-full bg-mint shadow-[0_0_8px_rgba(78,230,168,0.9)]"
                            animate={{ left: ["0%", "100%"], opacity: [0, 1, 0] }}
                            transition={{ duration: 1.6, repeat: Infinity, delay: i * 0.5, ease: "easeInOut" }}
                          />
                        </div>
                      )}
                    </div>
                  ))}
                </div>
                <p className="mt-5 font-mono text-[9.5px] uppercase tracking-[0.18em] text-dim">
                  circuit breaker: 3s timeout → mirrored TypeScript edge engine · badge: python-fastapi | edge-fallback
                </p>
              </div>
            </Reveal>
          </div>
        </section>

        <div className="mt-24">
          <Rule label="Technology Registry" />
        </div>

        {/* ======================== STACK REGISTRY ======================== */}
        <section className="mt-16">
          <SectionHead
            eyebrow="Full Stack · Versioned"
            title={`${totalTech} modules layered across the clinical pipeline.`}
            lead="Every dependency in the system, grouped by the architectural layer it powers — from the clinician's cursor to the persistence substrate."
          />

          <div className="mt-14 space-y-12">
            {STACK.map((layer, li) => (
              <div key={layer.key}>
                <Reveal>
                  <div className="flex flex-wrap items-baseline justify-between gap-3">
                    <div>
                      <h3 className="font-display text-2xl font-semibold tracking-tight text-snow">
                        <span className="mr-3 font-mono text-sm font-medium text-pulse">
                          {String(li + 1).padStart(2, "0")}
                        </span>
                        {layer.title}
                      </h3>
                      <p className="mt-1.5 max-w-xl text-[13px] text-mist">{layer.blurb}</p>
                    </div>
                    <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-dim">
                      {String(layer.items.length).padStart(2, "0")} modules
                    </span>
                  </div>
                </Reveal>
                <div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                  {layer.items.map((item, i) => (
                    <Reveal key={item.name} delay={Math.min(i * 0.05, 0.3)}>
                      <div className="panel-flat group h-full p-5 transition-all duration-300 hover:-translate-y-1 hover:border-pulse/30">
                        <div className="flex items-center justify-between">
                          <span className="grid h-9 w-9 place-items-center rounded-lg border border-line bg-raised/70 text-mist transition-colors duration-300 group-hover:border-pulse/40 group-hover:text-pulse">
                            <item.icon className="h-4 w-4" strokeWidth={1.8} />
                          </span>
                          <span className="rounded-full border border-line px-2 py-0.5 font-mono text-[8.5px] uppercase tracking-[0.12em] text-dim">
                            {item.version}
                          </span>
                        </div>
                        <p className="mt-3.5 font-display text-[15px] font-semibold text-snow">{item.name}</p>
                        <p className="mt-1 text-[11.5px] leading-relaxed text-mist">{item.role}</p>
                      </div>
                    </Reveal>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* principles */}
        <section className="mt-24">
          <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-4">
            {PRINCIPLES.map((p, i) => (
              <Reveal key={p.title} delay={i * 0.07}>
                <div className="panel h-full p-6">
                  <span className="grid h-10 w-10 place-items-center rounded-xl border border-mint/25 bg-mint/8 text-mint">
                    <p.icon className="h-[18px] w-[18px]" strokeWidth={1.8} />
                  </span>
                  <h3 className="mt-4 font-display text-[16px] font-semibold text-snow">{p.title}</h3>
                  <p className="mt-2 text-[12.5px] leading-relaxed text-mist">{p.body}</p>
                </div>
              </Reveal>
            ))}
          </div>
        </section>

        {/* CTA */}
        <Reveal delay={0.1}>
          <div className="panel relative mt-16 overflow-hidden p-8 text-center">
            <div className="relative">
              <p className="font-display text-xl font-semibold text-snow">
                Ready to inspect or execute the diagnostic pipeline?
              </p>
              <div className="mt-6 flex flex-wrap justify-center gap-3">
                <Link href="/assessment" className="btn-workstation">
                  <span>Run Workflow Live</span>
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <Link
                  href="/insights"
                  className="inline-flex items-center gap-2 rounded-lg border border-line bg-abyss px-4 py-2.5 font-mono text-[12px] text-mist transition-colors hover:border-pulse/40 hover:text-snow"
                >
                  <span>Open Code Insights</span>
                </Link>
              </div>
              <p className="mt-5 font-mono text-[10px] uppercase tracking-[0.18em] text-dim">
                docs/ARCHITECTURE.md · ml/ · src/lib/inference.ts
              </p>
            </div>
          </div>
        </Reveal>
      </main>
      <SiteFooter />
    </>
  );
}
