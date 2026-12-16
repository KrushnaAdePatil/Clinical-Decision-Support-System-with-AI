"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";

const ROUTE_MODULES: Record<string, string> = {
  "/": "src/app/page.tsx",
  "/assessment": "src/app/assessment/page.tsx",
  "/explainability": "src/app/explainability/page.tsx",
  "/cases": "src/app/cases/page.tsx",
  "/metrics": "src/app/metrics/page.tsx",
  "/reports": "src/app/reports/page.tsx",
  "/insights": "src/app/insights/page.tsx",
  "/about": "src/app/about/page.tsx",
};

export default function EngineeringBackground() {
  const pathname = usePathname();
  const [coords, setCoords] = useState({ x: 0, y: 0 });

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      setCoords({ x: e.clientX, y: e.clientY });
    };
    window.addEventListener("mousemove", onMove, { passive: true });
    return () => window.removeEventListener("mousemove", onMove);
  }, []);

  const activeFile = ROUTE_MODULES[pathname] ?? "src/app/page.tsx";

  return (
    <>
      <div className="engineering-field" aria-hidden="true">
        {/* Software engineering schematic & tensor pipeline backdrop */}
        <svg
          className="h-full w-full opacity-[0.22]"
          xmlns="http://www.w3.org/2000/svg"
          preserveAspectRatio="none"
        >
          <defs>
            <linearGradient id="traceGrad" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#38bdf8" stopOpacity="0" />
              <stop offset="50%" stopColor="#38bdf8" stopOpacity="0.45" />
              <stop offset="100%" stopColor="#818cf8" stopOpacity="0" />
            </linearGradient>
          </defs>

          {/* Subtle pipeline bus lines */}
          <path d="M 0 180 L 320 180 L 360 220 L 920 220" stroke="url(#traceGrad)" strokeWidth="1" fill="none" />
          <path d="M 100% 540 L 72% 540 L 68% 500 L 18% 500" stroke="url(#traceGrad)" strokeWidth="1" fill="none" />

          {/* Engineering node markers */}
          <circle cx="320" cy="180" r="2.5" fill="#38bdf8" fillOpacity="0.45" />
          <circle cx="360" cy="220" r="2.5" fill="#38bdf8" fillOpacity="0.45" />
          <rect x="916" y="216" width="8" height="8" fill="none" stroke="#818cf8" strokeOpacity="0.4" strokeWidth="1" />

          {/* Corner fiducial crosshairs */}
          <g stroke="#64748b" strokeOpacity="0.35" strokeWidth="1">
            <line x1="24" y1="88" x2="40" y2="88" />
            <line x1="32" y1="80" x2="32" y2="96" />
          </g>
        </svg>

        {/* Discreet right-edge engineering spec ruler */}
        <div className="pointer-events-none fixed right-5 top-28 hidden select-none flex-col items-end gap-1.5 font-mono text-[10px] tracking-[0.14em] text-dim/45 xl:flex">
          <span>CONV_BACKBONE :: RESNET18 / EFFNET-B0</span>
          <span>INPUT_TENSOR :: [1, 3, 224, 224]</span>
          <span>XAI_HOOKS :: GRAD-CAM · LIME · SHAP</span>
          <span>FUSION_GATE :: LEMOF_CROSS_ATTENTION</span>
        </div>
      </div>

      {/* Minimalist bottom-left developer workstation status */}
      <div
        className="pointer-events-none fixed bottom-3 left-4 z-40 hidden items-center gap-3 rounded-md border border-line bg-ink/85 px-2.5 py-1 font-mono text-[10px] text-dim backdrop-blur-sm md:flex"
        aria-hidden="true"
      >
        <span className="h-1.5 w-1.5 rounded-full bg-mint/80" />
        <span className="text-mist">{activeFile}</span>
        <span className="text-dim/60">|</span>
        <span className="tabular-nums">
          X:{String(coords.x).padStart(4, "0")} Y:{String(coords.y).padStart(4, "0")}
        </span>
      </div>
    </>
  );
}
