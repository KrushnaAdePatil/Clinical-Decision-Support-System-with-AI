// Worklist: saved cases, most urgent first, filter by review status. Click a case to open its report.
import * as api from "../api.js";
import { esc, pct, label, URGENCY_RANK } from "../util.js";
import { userReady, can } from "../layout.js";

const FILTERS = ["all", "pending", "confirmed", "corrected", "escalated"];
let cases = [];
let filter = "all";
let scope = "mine";

function draw() {
  const counts = Object.fromEntries(FILTERS.map((f) => [f, f === "all" ? cases.length : cases.filter((c) => c.review_status === f).length]));
  document.getElementById("filters").innerHTML = FILTERS.map((f) =>
    `<button class="btn ${f === filter ? "on" : ""}" data-f="${f}">${f[0].toUpperCase() + f.slice(1)} · ${counts[f]}</button>`).join("");
  document.querySelectorAll("[data-f]").forEach((b) => b.addEventListener("click", () => { filter = b.dataset.f; draw(); }));

  const rows = cases.filter((c) => filter === "all" || c.review_status === filter);
  const body = document.getElementById("caseRows");
  if (!rows.length) {
    const empty = scope === "mine" ? 'No cases yet. <a href="index.html">Start a new case</a>.' : "No cases yet. Doctors' cases appear here for review.";
    body.innerHTML = `<tr><td colspan="8" class="muted">${cases.length ? "No cases with this status." : empty}</td></tr>`;
    return;
  }
  body.innerHTML = rows.map((c) => `<tr class="click" data-ref="${esc(c.case_ref)}">
    <td><span class="badge ${esc(c.triage)}">${esc(c.triage)}</span></td>
    <td><b>${esc(c.case_ref)}</b></td>
    <td>${esc(label(c.lead || ""))} <span class="dim">${c.lead_final != null ? pct(c.lead_final) : ""}</span></td>
    <td>${esc(c.patient_name || "—")}${c.patient_age ? `, ${c.patient_age}` : ""}${c.patient_sex ? ` ${esc(c.patient_sex)}` : ""}</td>
    <td class="dim">${esc(c.created_at.replace("T", " ").slice(0, 16))}</td>
    <td><span class="status ${esc(c.review_status)}">${esc(c.review_status)}</span></td>
    <td class="dim">${esc(c.created_by_name || "—")}</td>
    <td class="dim" style="max-width:220px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(c.image_name || "")}</td></tr>`).join("");
  body.querySelectorAll("tr.click").forEach((tr) => tr.addEventListener("click", () => {
    location.href = `index.html?case=${encodeURIComponent(tr.dataset.ref)}&step=4`;
  }));
}

(async () => {
  try {
    userReady.then((u) => { document.getElementById("newCaseBtn").hidden = !can(u, "case.create"); });
    const data = await api.listCases();
    cases = data.cases;
    scope = data.scope || "all";
    document.getElementById("scopeNote").textContent = scope === "mine"
      ? "Showing the cases you created. Radiologists and admins see every case."
      : "Showing every doctor's cases for review: open one to confirm, correct or escalate it.";
    cases.sort((a, b) => (URGENCY_RANK[a.triage] ?? 9) - (URGENCY_RANK[b.triage] ?? 9) || b.created_at.localeCompare(a.created_at));
    draw();
  } catch (e) {
    document.getElementById("caseRows").innerHTML = `<tr><td colspan="8"><div class="error">${esc(e.message)}</div></td></tr>`;
  }
})();
