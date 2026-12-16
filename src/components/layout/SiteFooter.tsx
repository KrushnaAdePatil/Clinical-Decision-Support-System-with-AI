import Link from "next/link";
import { Activity, ShieldAlert } from "lucide-react";

const SYSTEM_LINKS = [
  { href: "/assessment", label: "Assessment Console" },
  { href: "/explainability", label: "XAI Studio" },
  { href: "/cases", label: "Case Archive" },
  { href: "/metrics", label: "Model Metrics" },
  { href: "/reports", label: "Reports & Review" },
  { href: "/insights", label: "Code Insights" },
  { href: "/about", label: "System Architecture" },
];

const STACK = [
  "ResNet-18 / EfficientNet-B0 · ChestX-ray14",
  "Grad-CAM spatial saliency",
  "LIME superpixel attribution",
  "SHAP multimodal importance",
  "LeMoF cross-modal fusion",
  "Cosine-similarity precedent retrieval",
];

export default function SiteFooter() {
  return (
    <footer className="relative border-t border-line bg-abyss/90">
      <div className="mx-auto max-w-[1440px] px-5 py-14 md:px-8">
        <div className="grid gap-10 md:grid-cols-[1.4fr_1fr_1fr]">
          <div>
            <div className="flex items-center gap-3">
              <span className="grid h-8 w-8 place-items-center rounded-lg border border-pulse/35 bg-pulse/10">
                <Activity className="h-4 w-4 text-pulse" strokeWidth={2.1} />
              </span>
              <span className="font-display text-base font-semibold tracking-tight text-snow">
                PulmoSight <span className="text-pulse">CDSS</span>
              </span>
            </div>
            <p className="mt-4 max-w-md text-[13.5px] leading-relaxed text-mist">
              Clinical decision-support workstation for chest disease assessment — combining chest
              radiograph classification, symptom correlation, explainable AI attribution, and
              guideline-directed test recommendations.
            </p>
          </div>

          <div>
            <p className="font-mono text-[10.5px] uppercase tracking-[0.2em] text-dim">Workspaces</p>
            <ul className="mt-4 space-y-2.5">
              {SYSTEM_LINKS.map((l) => (
                <li key={l.href}>
                  <Link href={l.href} className="text-[13px] text-mist transition-colors hover:text-pulse">
                    {l.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <p className="font-mono text-[10.5px] uppercase tracking-[0.2em] text-dim">Pipeline Stack</p>
            <ul className="mt-4 space-y-2.5">
              {STACK.map((s) => (
                <li key={s} className="flex items-center gap-2.5 text-[13px] text-mist">
                  <span className="h-1 w-1 rounded-full bg-pulse/70" />
                  {s}
                </li>
              ))}
            </ul>
          </div>
        </div>

        <div className="mt-10 flex items-start gap-3 rounded-lg border border-ember/25 bg-ember/5 p-4">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-ember" />
          <p className="text-[12px] leading-relaxed text-ember/90">
            <span className="font-semibold uppercase tracking-wide">Clinical Safety Notice — </span>
            PulmoSight CDSS is a clinical decision-support research system, not a standalone
            diagnostic device. All outputs remain pending until reviewed and signed off by a
            licensed clinician.
          </p>
        </div>

        <div className="mt-8 flex flex-col items-start justify-between gap-3 border-t border-line pt-6 font-mono text-[10.5px] uppercase tracking-[0.14em] text-dim md:flex-row md:items-center">
          <span>PulmoSight CDSS · Chest Disease Assessment</span>
          <span>Dataset/XRays · 13–14 Thoracic Classes</span>
          <span className="text-mist">Next.js App Router + PyTorch XAI</span>
        </div>
      </div>
    </footer>
  );
}
