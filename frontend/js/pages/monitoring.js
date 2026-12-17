// AI monitoring: how the AI does on real cases, measured against what the reviewing clinicians decided.
// Data: GET /api/ai/monitoring (backend/ai_tracking.py). Shows counts and rates only, never patients.
import * as api from "../api.js";
import { esc, label } from "../util.js";

const $ = (id) => document.getElementById(id);
const name = (d) => (d === "No_Finding" ? "Normal" : label(d));
const rate = (v) => (v == null ? "—" : `${v.toFixed(1)}%`);
let reviewers = "radiologist";

const meter = (v) => `<div class="meter"><span style="width:${v ?? 0}%"></span></div>`;

function table(head, rows, empty) {
  return rows.length
    ? `<table><thead><tr>${head.map((h) => `<th>${h}</th>`).join("")}</tr></thead><tbody>${rows.join("")}</tbody></table>`
    : `<p class="muted">${empty}</p>`;
}

function draw(m) {
  const o = m.overall, t = m.test_set;
  const sc = m.status_counts;
  const reviewed = (sc.confirmed || 0) + (sc.corrected || 0);
  const who = m.reviewer_role === "all" ? "all reviewers" : "radiologists";
  if (!reviewed) {
    $("content").innerHTML = `<div class="card"><h2>No reviewed cases yet</h2>
      <p class="muted">Figures appear once ${who} confirm or correct cases. Confirmed = the AI's first finding was right;
      corrected = the reviewer ticked the right finding(s). Escalated and pending cases are not counted.</p>
      <p class="hint">Escalated: ${sc.escalated || 0} · pending: ${sc.pending || 0}. Loaded model <code>${esc(m.model.version)}</code> (${esc(m.model.description)}).</p></div>`;
    return;
  }
  $("content").innerHTML = `
    <div class="kpis">
      <div class="kpi"><div class="v">${o.n}</div><div class="l">cases confirmed or corrected by ${who}</div>
        <div class="cmp">escalated ${sc.escalated || 0} · pending ${sc.pending || 0} (not counted)</div></div>
      <div class="kpi"><div class="v">${rate(o.agreement)}</div><div class="l">agreement: reviewer kept the AI's first finding</div></div>
      <div class="kpi"><div class="v">${rate(o.top1)}</div><div class="l">Top-1: AI's first finding is a correct one</div>
        <div class="cmp">${t ? `test set: ${rate(t.top1)}` : ""}</div></div>
      <div class="kpi"><div class="v">${rate(o.top3)}</div><div class="l">Top-3: a correct finding in the AI's top 3</div>
        <div class="cmp">${t ? `test set: ${rate(t.top3)}` : ""}</div></div>
    </div>
    ${o.n < 30 ? `<div class="callout amber">Only ${o.n} reviewed case${o.n > 1 ? "s" : ""}: these rates move a lot with each new review. Compare with the test set after about 100.</div>` : ""}
    <div class="grid-2">
      <div class="card"><h2>By the AI's first finding</h2>
        ${table(["AI said", "Kept", "Corrected", "Kept %", ""], m.per_finding.map((f) => `<tr><td>${esc(name(f.finding))}</td>
          <td>${f.confirmed}</td><td>${f.corrected}</td><td>${rate(f.kept)}</td><td>${meter(f.kept)}</td></tr>`), "No data.")}
      </div>
      <div class="stack">
        <div class="card"><h2>Most often corrected</h2><p class="hint" style="margin-top:0">The AI put this first and the reviewer said it was wrong.</p>
          ${table(["AI's first finding", "Times wrong"], m.most_corrected.map((f) => `<tr><td>${esc(name(f.finding))}</td><td>${f.count}</td></tr>`), "None so far.")}</div>
        <div class="card"><h2>Most often missed</h2><p class="hint" style="margin-top:0">The reviewer's finding was not in the AI's top 3.</p>
          ${table(["Finding", "Times missed"], m.most_missed.map((f) => `<tr><td>${esc(name(f.finding))}</td><td>${f.count}</td></tr>`), "None so far.")}</div>
      </div>
    </div>
    <div class="grid-2" style="margin-top:1rem">
      <div class="card"><h2>By week</h2>
        ${table(["Week", "Cases", "Agreement", "Top-1", "Top-3"], m.weekly.map((w) => `<tr><td>${esc(w.week)}</td><td>${w.n}</td>
          <td>${rate(w.agreement)}</td><td>${rate(w.top1)}</td><td>${rate(w.top3)}</td></tr>`), "No data.")}</div>
      <div class="card"><h2>By model version</h2>
        ${table(["Model", "Cases", "Agreement", "Top-1", "Top-3"], m.by_model.map((v) => `<tr><td><code>${esc(v.version)}</code>${v.version === m.model.version ? ' <span class="dim">(loaded)</span>' : ""}</td>
          <td>${v.n}</td><td>${rate(v.agreement)}</td><td>${rate(v.top1)}</td><td>${rate(v.top3)}</td></tr>`), "No data.")}
        <p class="hint">Loaded: <code>${esc(m.model.version)}</code> = ${esc(m.model.description)}. Retraining gives a new version, so its live results can be compared.</p></div>
    </div>
    <p class="hint">The AI's answer is taken as the reviewer saw it (after the doctor's answers). Test-set figures: X-ray + symptoms, 4,572 held-out X-rays.
      Reviews mark the AI right or wrong; they are not a diagnostic gold standard.</p>`;
}

async function load() {
  try { draw(await api.getMonitoring(reviewers)); } catch (e) { $("content").innerHTML = `<div class="error">${esc(e.message)}</div>`; }
}

$("reviewerFilter").querySelectorAll("[data-r]").forEach((b) => b.addEventListener("click", () => {
  reviewers = b.dataset.r;
  $("reviewerFilter").querySelectorAll("[data-r]").forEach((x) => x.classList.toggle("on", x === b));
  load();
}));
load();
