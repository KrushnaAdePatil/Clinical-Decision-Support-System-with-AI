// How each answered question changed the result, in percentage points
// (computed by re-running the fusion model without that answer). Uses result.contributions.
import { esc, signed, label } from "../util.js";

export function render(r) {
  const rows = r.contributions.map((c) => `<div class="contrib">
      <b>${esc(c.label)}</b> <span class="dim">· ${c.answer}</span><br>
      ${c.effects.length ? c.effects.map((e) => `<span class="chip ${e.points > 0 ? "up" : "down"}">${esc(label(e.disease))} ${signed(e.points)} pts</span>`).join("")
        : '<span class="dim">little effect</span>'}
    </div>`).join("");
  return `<div class="card"><h2>How each answer changed the result</h2>
    ${rows || '<div class="muted">No questions answered: the result is based on the X-ray alone.</div>'}
    <div class="hint">Change in percentage points versus leaving that question unanswered.</div></div>`;
}
