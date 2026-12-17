// Clinician review: status buttons and notes, saved with the case.
import { esc } from "../util.js";
import * as api from "../api.js";

const STATUSES = ["confirmed", "corrected", "escalated", "pending"];

function who(r) {
  const parts = [];
  if (r.created_by) parts.push(`Created by ${esc(r.created_by)}`);
  if (r.reviewed_by) parts.push(`last reviewed by ${esc(r.reviewed_by)}${r.reviewed_at ? ` (${esc(r.reviewed_at.replace("T", " ").slice(0, 16))})` : ""}`);
  return parts.join(" · ");
}

export function render(r) {
  return `<div class="card"><div class="card-head"><h2>Clinician review</h2><span class="meta-line" data-role="msg"></span></div>
    <div class="review-btns">${STATUSES.map((s) => `<button class="btn ${r.review_status === s ? "on" : ""}" data-review="${s}">${s}</button>`).join("")}</div>
    <div class="print-only">Status: <b>${esc(r.review_status || "pending")}</b></div>
    <div class="hint" data-role="who">${who(r)}</div>
    <label>Notes (what was decided, corrections) <textarea data-role="notes" maxlength="2000">${esc(r.clinician_notes || "")}</textarea></label></div>`;
}

export function wire(el, r) {
  el.querySelectorAll("[data-review]").forEach((b) => b.addEventListener("click", async () => {
    const notes = el.querySelector('[data-role="notes"]').value;
    const msg = el.querySelector('[data-role="msg"]');
    try {
      const saved = await api.saveReview(r.case_id, b.dataset.review, notes);
      if (saved.reviewed_by) {
        r.reviewed_by = saved.reviewed_by;
        r.reviewed_at = new Date().toISOString().slice(0, 16);
        el.querySelector('[data-role="who"]').innerHTML = who(r);
      }
      r.review_status = b.dataset.review;
      r.clinician_notes = notes;
      el.querySelectorAll("[data-review]").forEach((x) => x.classList.toggle("on", x === b));
      msg.textContent = `SAVED AS ${b.dataset.review.toUpperCase()}`;
    } catch (e) { msg.textContent = e.message; }
  }));
}
