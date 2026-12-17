// Clinician review: the human check on the AI, saved with the case (backend/ai_tracking.py).
//   confirmed  the AI's first finding is right (saved at once)
//   corrected  the reviewer ticks the right finding(s): any of the 13, or Normal on its own
//   escalated  needs a senior opinion: a short reason is required
//   pending    not reviewed yet
// Also shows which model produced the result and who ran it.
import { esc, label } from "../util.js";
import * as api from "../api.js";

const STATUSES = ["confirmed", "corrected", "escalated", "pending"];
const NORMAL = "No_Finding";
const name = (d) => (d === NORMAL ? "Normal" : label(d));

function who(r) {
  const parts = [];
  if (r.created_by) parts.push(`Created by ${esc(r.created_by)}`);
  if (r.reviewed_by) parts.push(`last reviewed by ${esc(r.reviewed_by)}${r.reviewed_at ? ` (${esc(r.reviewed_at.replace("T", " ").slice(0, 16))})` : ""}`);
  return parts.join(" · ");
}

function aiLine(r) {
  const ai = r.ai;
  if (!ai) return "";
  const version = ai.model_version ? `model <code>${esc(ai.model_version)}</code> (${esc(ai.model)})` : esc(ai.model);
  const top = ai.snapshot?.ranking?.map(name).join(" → ");
  return `AI result by ${version}${ai.run_by ? `, run by ${esc(ai.run_by)}` : ""}.${top ? ` At creation the AI ranked: ${esc(top)}.` : ""}`;
}

function verdict(r) {
  const ai = r.ai || {};
  if (r.review_status === "corrected" && ai.review_labels?.length)
    return `Correct finding${ai.review_labels.length > 1 ? "s" : ""}: <b>${ai.review_labels.map(name).map(esc).join(", ")}</b>`;
  if (r.review_status === "confirmed" && ai.review_labels?.length) return `Confirmed: <b>${esc(name(ai.review_labels[0]))}</b>`;
  if (r.review_status === "escalated" && ai.review_reason) return `Escalated: ${esc(ai.review_reason)}`;
  return "";
}

export function render(r) {
  const chosen = new Set(r.ai?.review_labels || []);
  const options = [NORMAL, ...r.diseases.map((d) => d.disease).sort()];
  return `<div class="card"><div class="card-head"><h2>Clinician review</h2><span class="meta-line" data-role="msg"></span></div>
    <p class="hint" style="margin-top:0">Your check of the AI. <b>Confirmed</b>: the AI's first finding is right ·
      <b>Corrected</b>: tick the right finding(s) · <b>Escalated</b>: needs a senior opinion. Used to measure the AI in real use.</p>
    <div class="review-btns">${STATUSES.map((s) => `<button class="btn ${r.review_status === s ? "on" : ""}" data-review="${s}">${s}</button>`).join("")}</div>
    <div class="review-panel" data-panel="corrected" hidden>
      <div class="eyebrow" style="margin:.9rem 0 .4rem">Correct finding(s)</div>
      <div class="label-grid">${options.map((d) => `<label class="label-opt"><input type="checkbox" value="${d}" ${chosen.has(d) ? "checked" : ""}> ${esc(name(d))}</label>`).join("")}</div>
      <button class="btn btn-primary" data-save="corrected" style="margin-top:.7rem">Save correction</button>
    </div>
    <div class="review-panel" data-panel="escalated" hidden>
      <label>Reason for escalating (required)<input data-role="reason" maxlength="300" value="${esc(r.ai?.review_reason || "")}" placeholder="e.g. possible small pneumothorax, needs CT"></label>
      <button class="btn btn-primary" data-save="escalated" style="margin-top:.7rem">Save escalation</button>
    </div>
    <div class="hint" data-role="verdict">${verdict(r)}</div>
    <div class="print-only">Status: <b>${esc(r.review_status || "pending")}</b></div>
    <label>Notes (what was decided, corrections) <textarea data-role="notes" maxlength="2000">${esc(r.clinician_notes || "")}</textarea></label>
    <div class="hint" data-role="who">${who(r)}</div>
    <div class="hint" data-role="ai">${aiLine(r)}</div></div>`;
}

export function wire(el, r) {
  const msg = el.querySelector('[data-role="msg"]');
  const panels = el.querySelectorAll("[data-panel]");
  const showPanel = (status) => panels.forEach((p) => { p.hidden = p.dataset.panel !== status; });

  // Normal cannot be combined with a finding.
  el.querySelectorAll(".label-opt input").forEach((box) => box.addEventListener("change", () => {
    if (!box.checked) return;
    el.querySelectorAll(".label-opt input").forEach((other) => {
      if (other !== box && (box.value === NORMAL || other.value === NORMAL)) other.checked = false;
    });
  }));

  async function save(status) {
    const notes = el.querySelector('[data-role="notes"]').value;
    const extra = {};
    if (status === "corrected") extra.labels = [...el.querySelectorAll(".label-opt input:checked")].map((b) => b.value);
    if (status === "escalated") extra.reason = el.querySelector('[data-role="reason"]').value.trim();
    try {
      const saved = await api.saveReview(r.case_id, status, notes, extra);
      r.review_status = status;
      r.clinician_notes = notes;
      r.ai = { ...(r.ai || {}), review_labels: saved.labels || null, review_reason: saved.reason || null };
      if (saved.reviewed_by) {
        r.reviewed_by = saved.reviewed_by;
        r.reviewed_at = new Date().toISOString().slice(0, 16);
      }
      el.querySelectorAll("[data-review]").forEach((x) => x.classList.toggle("on", x.dataset.review === status));
      el.querySelector('[data-role="who"]').innerHTML = who(r);
      el.querySelector('[data-role="verdict"]').innerHTML = verdict(r);
      showPanel(null);
      msg.textContent = `SAVED AS ${status.toUpperCase()}`;
    } catch (e) { msg.textContent = e.message; }
  }

  el.querySelectorAll("[data-review]").forEach((b) => b.addEventListener("click", () => {
    const status = b.dataset.review;
    msg.textContent = "";
    if (status === "corrected" || status === "escalated") { showPanel(status); return; } // details first
    save(status);
  }));
  el.querySelectorAll("[data-save]").forEach((b) => b.addEventListener("click", () => save(b.dataset.save)));
}
