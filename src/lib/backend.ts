/**
 * Backend adapter — routes read traffic to the Java Spring Boot main backend
 * when SPRING_API_URL is configured (production topology), with automatic
 * fallback to the co-located Next.js/Drizzle implementation (embedded demo
 * topology). Read routes share a 1:1 contract; write traffic (analyze,
 * review) remains on the BFF so the demo's full XAI payload contract holds.
 */

export function springBase(): string | null {
  const v = process.env.SPRING_API_URL;
  return v ? v.replace(/\/$/, "") : null;
}

export async function springGet<T extends Record<string, unknown> = Record<string, unknown>>(
  path: string,
  timeoutMs = 2500,
): Promise<T | null> {
  const base = springBase();
  if (!base) return null;
  try {
    const res = await fetch(`${base}${path}`, {
      signal: AbortSignal.timeout(timeoutMs),
      cache: "no-store",
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null; // Spring backend unreachable — degrade to embedded store
  }
}
