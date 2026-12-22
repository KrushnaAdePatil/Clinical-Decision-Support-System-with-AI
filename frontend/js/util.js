// Small shared helpers.

/** Escape text before putting it into HTML. Use it for anything that came from the user or the server. */
export const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/** 12.345 -> "12.3%" */
export const pct = (v) => `${Number(v).toFixed(1)}%`;

/** 2 -> "+2.0", -1.5 -> "-1.5" */
export const signed = (v, digits = 1) => `${v > 0 ? "+" : ""}${Number(v).toFixed(digits)}`;

/** "Pleural_Thickening" -> "Pleural Thickening" */
export const label = (disease) => String(disease).replaceAll("_", " ");

/** Sort order for urgency levels (most urgent first). */
export const URGENCY_RANK = { URGENT: 0, PRIORITY: 1, ROUTINE: 2 };

/** "CX-1006" or "6" -> 6 (database id). Case refs are CX-(1000 + id). */
export function caseIdFromRef(ref) {
  const m = String(ref || "").match(/^CX-(\d+)$/i);
  if (m) return Number(m[1]) - 1000;
  return /^\d+$/.test(String(ref)) ? Number(ref) : null;
}

// Shows a stored time in Indian Standard Time as "2026-12-18 08:47". Account and audit times are stored in
// UTC with an offset ("...+00:00") and are converted; case times are stored without an offset, already in
// the server's local time, and are shown as they are.
const IST = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});
export function istTime(t) {
  if (!t) return "—";
  const s = String(t);
  if (!/(Z|[+-]\d\d:?\d\d)$/.test(s)) return esc(s.replace("T", " ").slice(0, 16));
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return esc(s);
  const p = Object.fromEntries(IST.formatToParts(d).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}`;
}
