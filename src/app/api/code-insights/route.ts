import { NextResponse } from "next/server";
import { promises as fs } from "node:fs";
import path from "node:path";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface ModuleSpec {
  id: string;
  relPath: string;
  title: string;
  layer: "ML Backbone" | "Explainable AI" | "Multimodal Fusion" | "API & BFF";
  language: "python" | "typescript";
  summary: string;
  maxLines: number;
}

const MODULES: ModuleSpec[] = [
  {
    id: "ml-model",
    relPath: "ml/model.py",
    title: "ResNet-18 Backbone & Grad-CAM Hook",
    layer: "ML Backbone",
    language: "python",
    summary:
      "Fine-tuned 13-class thoracic pathology classifier with a clinical projection head and layer4[-1] target hook.",
    maxLines: 60,
  },
  {
    id: "ml-xai",
    relPath: "ml/xai.py",
    title: "Grad-CAM · LIME · Multimodal SHAP Engine",
    layer: "Explainable AI",
    language: "python",
    summary:
      "Extracts layer4 activations/gradients for Grad-CAM, fits Ridge superpixel weights for LIME, and computes SHAP feature attributions.",
    maxLines: 110,
  },
  {
    id: "ml-fusion",
    relPath: "ml/fusion.py",
    title: "LeMoF Symptom Fusion & Guideline Mapper",
    layer: "Multimodal Fusion",
    language: "python",
    summary:
      "Cross-modal symptom gating, single-token counterfactual ablation sensitivity, and IDSA/ATS/BTS workup mappings.",
    maxLines: 120,
  },
  {
    id: "ts-inference",
    relPath: "src/lib/inference.ts",
    title: "Deterministic 6-Stage Edge Inference Pipeline",
    layer: "Multimodal Fusion",
    language: "typescript",
    summary:
      "Seeded Next.js pipeline executing classification priors, LeMoF fusion, tri-XAI, cosine retrieval, and report synthesis.",
    maxLines: 120,
  },
  {
    id: "api-analyze",
    relPath: "src/app/api/analyze/route.ts",
    title: "Diagnostic API Route & PyTorch Bridge",
    layer: "API & BFF",
    language: "typescript",
    summary:
      "Handles intake payloads, fingerprints custom CXR uploads, bridges to PyTorch :8000 when live, and persists to Postgres/in-memory store.",
    maxLines: 120,
  },
  {
    id: "py-backend",
    relPath: "backend/app.py",
    title: "FastAPI PyTorch Inference Microservice",
    layer: "API & BFF",
    language: "python",
    summary:
      "Loads models/chest_xray_model.pth, executes forward pass + Grad-CAM + LIME + SHAP, and stores cases in SQLite.",
    maxLines: 120,
  },
];

async function probePyTorch(): Promise<{ reachable: boolean; modelLoaded: boolean }> {
  const pyUrl = process.env.PYTHON_CDSS_URL || "http://127.0.0.1:8000";
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 800);
  try {
    const res = await fetch(`${pyUrl}/api/health`, { signal: controller.signal });
    if (!res.ok) return { reachable: false, modelLoaded: false };
    const data = (await res.json()) as { ok?: boolean; model_loaded?: boolean };
    return { reachable: Boolean(data.ok), modelLoaded: Boolean(data.model_loaded) };
  } catch {
    return { reachable: false, modelLoaded: false };
  } finally {
    clearTimeout(timer);
  }
}

export async function GET() {
  const root = process.cwd();

  const modules = await Promise.all(
    MODULES.map(async (m) => {
      const fullPath = path.join(root, m.relPath);
      try {
        const raw = await fs.readFile(fullPath, "utf-8");
        const lines = raw.split(/\r?\n/);
        return {
          ...m,
          exists: true,
          totalLines: lines.length,
          bytes: Buffer.byteLength(raw, "utf-8"),
          excerpt: lines.slice(0, m.maxLines).join("\n"),
        };
      } catch {
        return {
          ...m,
          exists: false,
          totalLines: 0,
          bytes: 0,
          excerpt: "// File not found in workspace",
        };
      }
    }),
  );

  let trainedMetrics: {
    overall_accuracy?: number;
    total_train_samples?: number;
    total_test_samples?: number;
    classes?: string[];
    trained_date?: string;
  } | null = null;

  try {
    const metricsRaw = await fs.readFile(path.join(root, "models", "metrics.json"), "utf-8");
    trainedMetrics = JSON.parse(metricsRaw);
  } catch {
    trainedMetrics = null;
  }

  const pytorch = await probePyTorch();

  return NextResponse.json({
    ok: true,
    workspace: path.basename(root),
    pytorch,
    trainedMetrics,
    modules,
  });
}
