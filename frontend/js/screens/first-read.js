// Step 2 · First read: what the X-ray model says on its own, with Grad-CAM, before any questions.
import { esc, pct } from "../util.js";
import * as api from "../api.js";
import * as ranking from "../components/ranking.js";

export function mount(el, ctx) {
  const r = ctx.state.result;
  const byXray = [...r.diseases].sort((a, b) => b.xray - a.xray);
  const [a, b] = byXray;
  const close = a.xray - b.xray < 10;
  const nrm = r.normal; // null when the normal-vs-abnormal layer is not installed
  const looksNormal = nrm && nrm.xray_likely_normal;
  el.innerHTML = `
    <div class="first-read">
      <div class="card">
        <div class="explain-imgs" style="grid-template-columns:1fr 1fr">
          <figure><div class="img-box"><img src="${r.image}" alt="Chest X-ray"></div><figcaption><b>X-ray</b>As the model saw it.</figcaption></figure>
          <figure><div class="img-box" data-role="cam"><span><span class="spinner"></span>Grad-CAM…</span></div>
            <figcaption data-role="cam-cap"><b>Grad-CAM · ${esc(a.label)}</b>Where the model looked for its top finding.</figcaption></figure>
        </div>
        ${(r.warnings || []).map((w) => `<div class="warning">⚠ ${esc(w)}</div>`).join("")}
      </div>
      <div class="card">
        <div class="eyebrow">X-ray model alone · case ${esc(r.case_ref)}</div>
        ${looksNormal
          ? `<div class="headline">X-ray looks normal <span class="up">(${pct(nrm.xray)})</span></div>
             <div class="callout">No significant abnormality is the most likely reading. <b>If</b> there is one, the most likely is
               ${esc(a.label)} (${pct(a.xray)}). The symptom questions can still change this.</div>`
          : `<div class="headline">X-ray suggests ${esc(a.label)} (${pct(a.xray)})</div>
             ${nrm ? `<div class="meta-line">CHANCE THE X-RAY IS NORMAL: ${pct(nrm.xray)}</div>` : ""}
             <div class="callout ${close ? "amber" : ""}">${close
               ? `<b>Close call</b> with ${esc(b.label)} (${pct(b.xray)}). The symptom questions are chosen to separate them.`
               : `Next, the symptom questions refine this. The X-ray alone cannot confirm a diagnosis.`}</div>`}
        ${looksNormal ? '<div class="hint" style="margin:.2rem 0 .4rem">Disease scores below are <b>if there is an abnormality</b>.</div>' : ""}
        ${ranking.render(r, { mode: "xray", limit: 6 })}
        <div class="actions">
          <button class="btn btn-ghost" data-role="back">← Change X-ray</button>
          <span class="right"><button class="btn" data-role="skip">Skip to report</button>
            <button class="btn btn-primary btn-lg" data-role="next">Ask symptom questions →</button></span>
        </div>
      </div>
    </div>`;
  ranking.wire(el);
  const $ = (x) => el.querySelector(`[data-role="${x}"]`);
  $("back").addEventListener("click", () => ctx.go(1));
  $("skip").addEventListener("click", () => ctx.go(4));
  $("next").addEventListener("click", () => ctx.go(3));

  r.camCache = r.camCache || {};
  if (r.heatmap) r.camCache[r.heatmap.disease] = r.heatmap;
  (r.camCache[a.disease] ? Promise.resolve(r.camCache[a.disease]) : api.getHeatmap(r.case_id, a.disease)).then((h) => {
    r.camCache[a.disease] = h;
    $("cam").innerHTML = `<img src="${h.png}" alt="Grad-CAM">`;
    if (h.empty) $("cam-cap").innerHTML = `<b>Grad-CAM · ${esc(a.label)}</b>No single region drove this score.`;
  }).catch((e) => { $("cam").innerHTML = `<span class="down">${esc(e.message)}</span>`; });
}
