"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Activity, Code2, ScanLine } from "lucide-react";

const NAV = [
  { href: "/", label: "Overview" },
  { href: "/assessment", label: "Assessment" },
  { href: "/explainability", label: "XAI Studio" },
  { href: "/cases", label: "Cases" },
  { href: "/metrics", label: "Metrics" },
  { href: "/reports", label: "Reports" },
  { href: "/insights", label: "Code Insights" },
  { href: "/about", label: "Architecture" },
];

export default function SiteHeader() {
  const pathname = usePathname();

  return (
    <header className="fixed inset-x-0 top-0 z-50 border-b border-line bg-ink/90 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-[1440px] items-center gap-5 px-5 md:px-8">
        <Link href="/" className="group flex items-center gap-3">
          <span className="grid h-9 w-9 place-items-center rounded-lg border border-pulse/35 bg-pulse/10">
            <Activity className="h-[18px] w-[18px] text-pulse" strokeWidth={2.1} />
          </span>
          <span className="leading-none">
            <span className="block font-display text-[15px] font-semibold tracking-tight text-snow">
              PulmoSight <span className="text-pulse">CDSS</span>
            </span>
            <span className="mt-1 block font-mono text-[9.5px] uppercase tracking-[0.18em] text-dim">
              Chest X-Ray · XAI · Clinical Support
            </span>
          </span>
        </Link>

        <nav className="mx-auto hidden items-center gap-1 lg:flex">
          {NAV.map((item) => {
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`relative flex items-center gap-1.5 rounded-md border px-3 py-1.5 font-mono text-[11px] uppercase tracking-[0.08em] transition-colors duration-150 ${
                  active
                    ? "border-pulse/35 bg-pulse/10 text-snow"
                    : "border-transparent text-mist hover:border-line hover:text-snow"
                }`}
              >
                {item.href === "/insights" && <Code2 className="h-3.5 w-3.5 text-pulse" />}
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="ml-auto flex items-center gap-2.5 lg:ml-0">
          <span className="hidden items-center gap-2 rounded-md border border-line bg-abyss px-2.5 py-1.5 font-mono text-[10px] uppercase tracking-[0.12em] text-mist md:flex">
            <ScanLine className="h-3.5 w-3.5 text-pulse" />
            ChestX-ray14
          </span>
          <span className="flex items-center gap-2 rounded-md border border-mint/30 bg-mint/10 px-2.5 py-1.5 font-mono text-[10px] uppercase tracking-[0.12em] text-mint">
            <span className="blink h-1.5 w-1.5 rounded-full bg-mint" />
            Ready
          </span>
        </div>
      </div>

      <nav className="flex items-center gap-1 overflow-x-auto border-t border-line/60 px-5 py-2 lg:hidden">
        {NAV.map((item) => {
          const active = pathname === item.href;
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`whitespace-nowrap rounded-md border px-3 py-1 font-mono text-[10.5px] uppercase tracking-[0.1em] ${
                active
                  ? "border-pulse/35 bg-pulse/10 text-snow"
                  : "border-transparent text-dim hover:text-mist"
              }`}
            >
              {item.label}
            </Link>
          );
        })}
      </nav>
    </header>
  );
}
