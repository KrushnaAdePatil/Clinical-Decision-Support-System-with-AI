import { NextResponse } from "next/server";
import { engineReply, type ChatContext } from "@/lib/chatbot";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Copilot BFF route. Prefers the Python FastAPI microservice
 * (PYTHON_CHATBOT_URL, e.g. http://localhost:8000); on timeout/unavailability
 * it hot-swaps to the mirrored TypeScript edge engine so the assistant is
 * never unavailable in the clinical workspace.
 */
export async function POST(req: Request) {
  let body: { message?: string; context?: ChatContext } = {};
  try {
    body = await req.json();
  } catch {
    /* empty body falls through */
  }

  const message = String(body.message ?? "").slice(0, 1200);
  if (!message.trim()) {
    return NextResponse.json({ ok: false, error: "EMPTY_MESSAGE" }, { status: 400 });
  }

  const pyUrl = process.env.PYTHON_CHATBOT_URL;
  const t0 = Date.now();

  if (pyUrl) {
    try {
      const res = await fetch(`${pyUrl.replace(/\/$/, "")}/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message, context: body.context ?? null }),
        signal: AbortSignal.timeout(3000),
      });
      if (res.ok) {
        const data = await res.json();
        return NextResponse.json({
          ok: true,
          engine: "python-fastapi",
          latencyMs: Date.now() - t0,
          ...data,
        });
      }
    } catch {
      /* fall through to edge engine */
    }
  }

  const reply = engineReply(message, body.context);
  return NextResponse.json({
    ok: true,
    engine: "edge-fallback",
    latencyMs: Date.now() - t0,
    ...reply,
  });
}
