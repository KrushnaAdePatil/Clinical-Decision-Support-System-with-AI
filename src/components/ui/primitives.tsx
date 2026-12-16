"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { motion, useInView, animate } from "motion/react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";

const EASE = [0.16, 1, 0.3, 1] as const;

/* ------------------------------ Reveal ------------------------------ */

export function Reveal({
  children,
  delay = 0,
  y = 30,
  className,
}: {
  children: ReactNode;
  delay?: number;
  y?: number;
  className?: string;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-60px" }}
      transition={{ duration: 0.9, delay, ease: EASE }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

/* ------------------------------ Counter ----------------------------- */

export function Counter({
  to,
  decimals = 2,
  suffix = "",
  prefix = "",
  duration = 1.8,
  className,
}: {
  to: number;
  decimals?: number;
  suffix?: string;
  prefix?: string;
  duration?: number;
  className?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true, margin: "-40px" });
  const [val, setVal] = useState(0);

  useEffect(() => {
    if (!inView) return;
    const controls = animate(0, to, {
      duration,
      ease: [0.16, 1, 0.3, 1],
      onUpdate: (v) => setVal(v),
    });
    return () => controls.stop();
  }, [inView, to, duration]);

  return (
    <span ref={ref} className={className}>
      {prefix}
      {val.toFixed(decimals)}
      {suffix}
    </span>
  );
}

/* ---------------------------- SectionHead --------------------------- */

export function SectionHead({
  eyebrow,
  title,
  lead,
  align = "left",
}: {
  eyebrow: string;
  title: ReactNode;
  lead?: string;
  align?: "left" | "center";
}) {
  return (
    <Reveal className={align === "center" ? "text-center" : ""}>
      <div className={`flex items-center gap-2.5 ${align === "center" ? "justify-center" : ""}`}>
        <span className="h-2 w-2 rounded-full bg-pulse" />
        <span className="font-mono text-[11px] font-medium uppercase tracking-[0.18em] text-pulse">
          {eyebrow}
        </span>
      </div>
      <h2 className="mt-3 max-w-3xl text-balance font-display text-2xl font-semibold leading-[1.15] tracking-tight text-snow md:text-[2.25rem]">
        {title}
      </h2>
      {lead ? (
        <p className={`mt-3 max-w-2xl text-pretty text-[14.5px] leading-relaxed text-mist ${align === "center" ? "mx-auto" : ""}`}>
          {lead}
        </p>
      ) : null}
    </Reveal>
  );
}

/* ---------------------------- GhostLink ----------------------------- */

export function GhostLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link
      href={href}
      className="group inline-flex items-center gap-2 rounded-lg border border-line bg-abyss px-4 py-2.5 font-mono text-[12px] font-medium text-mist transition-colors duration-150 hover:border-pulse/45 hover:text-snow"
    >
      {children}
      <ArrowRight className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-0.5" />
    </Link>
  );
}

/* ------------------------------ Divider ----------------------------- */

export function Rule({ label }: { label?: string }) {
  return (
    <div className="flex items-center gap-4">
      <div className="h-px flex-1 bg-gradient-to-r from-transparent via-line to-transparent" />
      {label ? (
        <span className="font-mono text-[10px] uppercase tracking-[0.3em] text-dim">{label}</span>
      ) : null}
      <div className="h-px flex-1 bg-gradient-to-r from-transparent via-line to-transparent" />
    </div>
  );
}

/* --------------------------- Corner ticks --------------------------- */

export function CornerTicks({ color = "border-pulse/40" }: { color?: string }) {
  return (
    <>
      <span className={`pointer-events-none absolute left-0 top-0 h-4 w-4 border-l border-t ${color}`} />
      <span className={`pointer-events-none absolute right-0 top-0 h-4 w-4 border-r border-t ${color}`} />
      <span className={`pointer-events-none absolute bottom-0 left-0 h-4 w-4 border-b border-l ${color}`} />
      <span className={`pointer-events-none absolute bottom-0 right-0 h-4 w-4 border-b border-r ${color}`} />
    </>
  );
}
