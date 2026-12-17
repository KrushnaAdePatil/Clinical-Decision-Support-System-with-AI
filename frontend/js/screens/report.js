// Step 4 · Decision report: summary and urgency, ranking, tests, answer effects, explanations, review, print.
import { esc, pct } from "../util.js";
import * as ranking from "../components/ranking.js";
import * as tests from "../components/tests.js";
import * as answerEffects from "../components/answer-effects.js";
import * as explain from "../components/explain-panel.js";
import * as review from "../components/review.js";

/** For the reviewer: where the symptoms changed the AI's ranking (X-ray only vs final), so the review can focus there. */
function focusCard(r) {
  const byX = [...r.diseases].sort((a, b) => b.xray - a.xray).map((d) => d.disease);
  const byF = r.diseases.map((d) => d.disease); // already sorted by final
  const moved = r.diseases
    .filter((d) => Math.abs(d.change) >= 5 || (byX.indexOf(d.disease) < 3) !== (byF.indexOf(d.disease) < 3))
    .sort((a, b) => Math.abs(b.change) - Math.abs(a.change)).slice(0, 5);
  const top = byX[0] !== byF[0]
    ? `<p>The symptoms changed the AI's first finding: <b>${esc(r.xray_lead.label)}</b> (X-ray alone) → <b>${esc(r.lead.label)}</b>.</p>`
    : `<p>The AI's first finding is the same with and without symptoms (<b>${esc(r.lead.label)}</b>).</p>`;
  const rows = moved.map((d) => `<li><b>${esc(d.label)}</b>: rank ${byX.indexOf(d.disease) + 1} → ${byF.indexOf(d.disease) + 1},
    ${pct(d.xray)} → ${pct(d.final)} <span class="${d.change >= 0 ? "up" : "down"}">(${d.change >= 0 ? "+" : ""}${d.change.toFixed(1)})</span></li>`).join("");
  return `<div class="card focus-card"><div class="eyebrow">For your review</div><h2 style="margin:.25rem 0 .5rem">Where the symptoms changed the AI's ranking</h2>
    ${r.answered ? top : "<p>No questions were answered: the result is the X-ray model alone.</p>"}
    ${r.answered && rows ? `<ul class="focus-list">${rows}</ul>` : r.answered ? "<p class=\"muted\">No finding moved by 5 points or more.</p>" : ""}
    <p class="hint">${r.answered} of ${Object.keys(r.answers).length} questions answered by ${esc(r.created_by || "the treating doctor")}.
      Check these findings on the image first (Grad-CAM and LIME on the left, SHAP below).</p></div>`;
}

export function mount(el, ctx) {
  const r = ctx.state.result;
  const lead = r.lead, xl = r.xray_lead, t = r.triage, p = r.patient || {};
  const total = Object.keys(r.answers).length;
  const changed = lead.disease !== xl.disease
    ? `The X-ray alone ranked <b>${esc(xl.label)}</b> first (${pct(xl.xray)}); the symptoms moved <b>${esc(lead.label)}</b> to the top.`
    : `The symptoms ${lead.change >= 0 ? "support" : "weaken"} the X-ray's leading finding (${pct(lead.xray)} → ${pct(lead.final)}).`;
  const who = [p.name, p.age ? `${p.age} y` : "", p.sex].filter(Boolean).map(esc).join(" · ");
  const when = (r.created_at || new Date().toISOString()).slice(0, 16).replace("T", " ");
  const nrm = r.normal; // null when the normal-vs-abnormal layer is not installed
  const normal = nrm?.likely_normal;
  const nrmShap = nrm ? nrm.shap.map((i) => `<span class="chip ${i.shap > 0 ? "up" : "down"}">${esc(i.feature)} ${i.shap > 0 ? "+" : ""}${i.shap.toFixed(2)}</span>`).join("") : "";
  const nState = !nrm ? "" : nrm.likely_normal ? '<span class="up">likely normal</span>'
    : nrm.final >= 50 ? '<span style="color:var(--ember)">uncertain</span>' : '<span class="down">likely abnormal</span>';
  const normalBlock = nrm ? `<div class="normal-row">
      <div class="dz-head"><span><b style="font-family:inherit">Normal X-ray?</b> ${nState}
        <span class="dim">· called normal only above ${nrm.threshold.toFixed(0)}%, to avoid missing findings</span></span>
        <span><span class="chg">${pct(nrm.xray)} →</span> <b>${pct(nrm.final)}</b></span></div>
      <div class="bars"><div class="bar-track"><div class="bar x" style="width:${nrm.xray}%"></div></div>
        <div class="bar-track"><div class="bar f" style="width:${nrm.final}%"></div></div></div>
      <div class="hint" style="margin-top:.35rem">What moved it (SHAP, log-odds; + means more likely normal): ${nrmShap}</div>
    </div>` : "";

  el.innerHTML = `
    <div class="print-only"><h1>Chest X-ray + Symptom Decision Support: case report</h1><br></div>
    <div class="report-head">
      <div class="report-top">
        <div class="meta-line">${esc(r.case_ref)} · ${esc(when)}${who ? ` · ${who}` : ""}</div>
        <div class="eyebrow">Most likely finding</div>
        ${normal
          ? `<div class="lead-name">No significant abnormality <span class="pct">${pct(nrm.final)}</span></div>
             <div class="muted">The X-ray most likely shows none of the 13 findings. <b>If</b> there is an abnormality, the most
               likely is <b>${esc(lead.label)}</b> (${pct(lead.final)}). ${r.answered} of ${total} questions answered.</div>`
          : `<div class="lead-name">${esc(lead.label)} <span class="pct">${pct(lead.final)}</span></div>
             <div class="muted">${changed} ${r.answered} of ${total} questions answered.</div>`}
      </div>
      <div class="urgency"><span class="eyebrow">Urgency · rule-based</span><span class="badge ${t.level}">${t.level}</span></div>
    </div>
    <div class="report-grid">
      <div class="report-side">
        ${explain.renderViewer(r)}
        ${(r.warnings || []).map((w) => `<div class="warning">⚠ ${esc(w)}</div>`).join("")}
      </div>
      <div class="report-main">
        ${ctx.readOnly ? focusCard(r) : ""}
        <div class="card">
          <h2>Assessment</h2>
          <ul class="reasons">${t.reasons.map((x) => `<li class="${x.level}"><b>${x.level}</b> · ${esc(x.reason)}</li>`).join("")}</ul>
          ${normalBlock ? `<div style="margin-top:1rem">${normalBlock}</div>` : ""}
          ${p.history ? `<div class="hint">Notes: ${esc(p.history)}</div>` : ""}
        </div>
        <div class="card" data-role="ranking"><h2>${normal ? "If abnormal: " : ""}Ranking, X-ray only vs with symptoms</h2>
          ${normal ? '<div class="hint" style="margin:-.3rem 0 .6rem">The X-ray most likely looks normal; these are the scores <b>if</b> there is an abnormality.</div>' : ""}${ranking.render(r, { mode: "both", limit: 8 })}</div>
        <div class="grid-2">${tests.render(r)}${answerEffects.render(r)}</div>
        ${explain.renderShap(r)}
        <div data-role="review">${review.render(r)}</div>
        <div class="actions">
          ${ctx.readOnly ? '<a class="btn btn-ghost" href="worklist.html">← Worklist</a>' : '<button class="btn btn-ghost" data-role="edit">← Edit answers</button>'}
          <span class="right"><button class="btn" data-role="print">Print / save PDF</button>
            ${ctx.readOnly ? "" : '<button class="btn btn-primary" data-role="new">New case</button>'}</span>
        </div>
      </div>
    </div>`;
  ranking.wire(el.querySelector('[data-role="ranking"]'));
  explain.wire(el.querySelector(".report-grid"), r);
  review.wire(el.querySelector('[data-role="review"]'), r);
  el.querySelector('[data-role="edit"]')?.addEventListener("click", () => ctx.go(3));
  el.querySelector('[data-role="print"]').addEventListener("click", () => window.print());
  el.querySelector('[data-role="new"]')?.addEventListener("click", () => ctx.newCase());
}
