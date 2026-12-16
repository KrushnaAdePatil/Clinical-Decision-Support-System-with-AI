"use client";

import { useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "motion/react";
import {
  Bot,
  Loader2,
  Send,
  ShieldAlert,
  Sparkles,
  X,
} from "lucide-react";

interface Msg {
  id: number;
  role: "user" | "assistant";
  text: string;
  intent?: string;
  engine?: string;
  escalated?: boolean;
  latencyMs?: number;
  suggestions?: string[];
}

interface ChatApiResponse {
  ok: boolean;
  reply?: string;
  intent?: string;
  engine?: string;
  escalated?: boolean;
  latencyMs?: number;
  suggestions?: string[];
}

const WELCOME =
  "PulmoSight Assist online.\n\nI am bound to the CDSS knowledge graph — ask me about the six-stage pipeline, any XAI artifact, validation metrics, or the clinical reasoning behind the loaded case.";

function readContext(): Record<string, unknown> | undefined {
  try {
    const raw = sessionStorage.getItem("pulmosight:ctx");
    return raw ? (JSON.parse(raw) as Record<string, unknown>) : undefined;
  } catch {
    return undefined;
  }
}

export default function ChatWidget() {
  const [open, setOpen] = useState(false);
  const [msgs, setMsgs] = useState<Msg[]>([
    { id: 0, role: "assistant", text: WELCOME, suggestions: [
      "Explain the 6-step pipeline",
      "Explain Grad-CAM vs LIME vs SHAP",
      "Show model performance metrics",
      "How do the Python & Java backends connect?",
    ] },
  ]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [engine, setEngine] = useState<string>("standby");
  const [unread, setUnread] = useState(false);
  const idRef = useRef(1);
  const bodyRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bodyRef.current?.scrollTo({ top: 1e6, behavior: "smooth" });
  }, [msgs, open]);

  async function send(text: string) {
    const message = text.trim();
    if (!message || busy) return;
    setInput("");
    setMsgs((p) => [...p, { id: idRef.current++, role: "user", text: message }]);
    setBusy(true);
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message, context: readContext() }),
      });
      const data = (await res.json()) as ChatApiResponse;
      if (!data.ok) throw new Error("fault");
      setEngine(data.engine ?? "edge-fallback");
      setMsgs((p) => [
        ...p,
        {
          id: idRef.current++,
          role: "assistant",
          text: data.reply ?? "No response payload.",
          intent: data.intent,
          engine: data.engine,
          escalated: data.escalated,
          latencyMs: data.latencyMs,
          suggestions: data.suggestions,
        },
      ]);
      if (!open) setUnread(true);
    } catch {
      setMsgs((p) => [
        ...p,
        {
          id: idRef.current++,
          role: "assistant",
          text: "Copilot link fault. The clinical workspace remains fully operational — retry in a moment.",
          escalated: true,
        },
      ]);
    } finally {
      setBusy(false);
    }
  }

  const lastSuggestions = [...msgs].reverse().find((m) => m.role === "assistant" && m.suggestions?.length)?.suggestions;

  return (
    <>
      {/* floating trigger */}
      <motion.button
        initial={{ scale: 0, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ delay: 1.2, type: "spring", stiffness: 260, damping: 18 }}
        onClick={() => {
          setOpen(!open);
          setUnread(false);
        }}
        className="fixed bottom-6 right-6 z-[80] grid h-14 w-14 place-items-center rounded-2xl border border-pulse/35 bg-panel/90 shadow-[0_8px_40px_rgba(0,0,0,0.5),0_0_30px_rgba(85,230,255,0.12)] backdrop-blur-xl transition-colors hover:border-pulse/60"
        aria-label="Open clinical copilot"
      >
        {open ? <X className="h-5 w-5 text-pulse" /> : <Bot className="h-5.5 h-[22px] w-[22px] text-pulse" />}
        {unread && !open && (
          <span className="absolute -right-1 -top-1 h-3 w-3 rounded-full border-2 border-ink bg-ember" />
        )}
        <span className="pulse-ring absolute inset-0 rounded-2xl" />
      </motion.button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: 24, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 24, scale: 0.96 }}
            transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
            className="panel fixed bottom-24 right-6 z-[80] flex h-[560px] w-[min(400px,calc(100vw-3rem))] flex-col overflow-hidden !rounded-3xl"
          >
            {/* header */}
            <div className="flex items-center gap-3 border-b border-line px-5 py-4">
              <span className="relative grid h-9 w-9 place-items-center rounded-xl border border-pulse/30 bg-pulse/10">
                <Sparkles className="h-4 w-4 text-pulse" />
                <span className="blink absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-mint" />
              </span>
              <div className="flex-1">
                <p className="font-display text-[14px] font-semibold text-snow">PulmoSight Assist</p>
                <p className="font-mono text-[9px] uppercase tracking-[0.2em] text-dim">
                  Clinical copilot · tri-XAI aware
                </p>
              </div>
              <span
                className={`rounded-full border px-2.5 py-1 font-mono text-[8.5px] uppercase tracking-[0.14em] ${
                  engine === "python-fastapi"
                    ? "border-mint/35 bg-mint/10 text-mint"
                    : engine === "edge-fallback"
                      ? "border-ember/35 bg-ember/10 text-ember"
                      : "border-line text-dim"
                }`}
              >
                {engine === "python-fastapi" ? "python · fastapi" : engine === "edge-fallback" ? "edge fallback" : "standby"}
              </span>
            </div>

            {/* messages */}
            <div ref={bodyRef} className="flex-1 space-y-4 overflow-y-auto px-4 py-4">
              {msgs.map((m) => (
                <div key={m.id} className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}>
                  <div
                    className={
                      m.role === "user"
                        ? "max-w-[85%] rounded-2xl rounded-br-md border border-pulse/25 bg-pulse/12 px-4 py-3 text-[13px] leading-relaxed text-snow"
                        : `max-w-[88%] rounded-2xl rounded-bl-md border-l-2 bg-raised/70 px-4 py-3 text-[13px] leading-relaxed ${
                            m.escalated ? "border-l-blush border border-blush/25 text-blush/90" : "border-l-pulse border border-line text-mist"
                          }`
                    }
                  >
                    {m.escalated && (
                      <p className="mb-2 flex items-center gap-1.5 font-mono text-[9px] uppercase tracking-[0.18em] text-blush">
                        <ShieldAlert className="h-3 w-3" /> safety escalation
                      </p>
                    )}
                    <p className="whitespace-pre-wrap">{m.text}</p>
                    {m.role === "assistant" && m.intent && (
                      <p className="mt-2.5 flex flex-wrap items-center gap-2 font-mono text-[8.5px] uppercase tracking-[0.16em] text-dim">
                        <span>intent: {m.intent}</span>
                        {m.latencyMs != null && <span>· {m.latencyMs}ms</span>}
                      </p>
                    )}
                  </div>
                </div>
              ))}
              {busy && (
                <div className="flex justify-start">
                  <div className="flex items-center gap-2 rounded-2xl border border-line bg-raised/70 px-4 py-3">
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-pulse" />
                    <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-dim">
                      reasoning over clinical graph…
                    </span>
                  </div>
                </div>
              )}
            </div>

            {/* suggestions */}
            {!busy && lastSuggestions && (
              <div className="flex flex-wrap gap-1.5 border-t border-line/60 px-4 py-3">
                {lastSuggestions.slice(0, 4).map((s) => (
                  <button
                    key={s}
                    onClick={() => send(s)}
                    className="rounded-full border border-line px-3 py-1.5 text-left font-mono text-[9.5px] text-mist transition-colors hover:border-pulse/40 hover:text-snow"
                  >
                    {s}
                  </button>
                ))}
              </div>
            )}

            {/* composer */}
            <div className="flex items-center gap-2 border-t border-line px-4 py-3.5">
              <input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") send(input);
                }}
                placeholder="Ask about the pipeline, XAI, metrics…"
                className="field !rounded-xl !py-2.5 text-[13px]"
              />
              <button
                onClick={() => send(input)}
                disabled={busy || !input.trim()}
                className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-pulse/40 bg-pulse/15 text-pulse transition-all hover:bg-pulse/25 disabled:opacity-40"
                aria-label="Send message"
              >
                <Send className="h-4 w-4" />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
