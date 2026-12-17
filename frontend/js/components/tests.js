// Suggested tests. "differential" when the top suspects are within 10 points: tests that tell them apart.
// "standard": first-line workup for the leading finding. Uses result.workup.
import { esc, label } from "../util.js";

export function render(r) {
  const w = r.workup;
  const intro = w.mode === "differential"
    ? `Top suspects within 10 points (<b>${w.close_candidates.map((c) => esc(label(c))).join(", ")}</b>). These tests help tell them apart:`
    : w.mode === "normal" ? "The X-ray most likely shows no abnormality:" : "First-line workup for the leading finding:";
  return `<div class="card"><h2>Suggested tests</h2>
    <div class="muted" style="font-size:.85rem;margin-bottom:.3rem">${intro}</div>
    ${w.tests.map((t) => `<div class="test"><b>${esc(t.test)}</b><small>${esc(t.why)}${t.separates.length === 2
      ? ` · separates ${esc(label(t.separates[0]))} vs ${esc(label(t.separates[1]))}` : ""}</small></div>`).join("")}
    <div class="hint">For a clinician to consider, based on common guideline practice; not orders.</div></div>`;
}
