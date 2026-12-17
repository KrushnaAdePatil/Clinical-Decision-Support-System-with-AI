// Explanations for one chosen disease:
//   renderViewer: a dark image viewer with tabs Original X-ray | Grad-CAM (where the X-ray model looked) | LIME (regions that support / contradict)
//   renderShap:   SHAP (how the X-ray and each answer built the final score).
// wire(el, r) is given an element that contains both.
// One disease selector drives all of them. Results are cached on the result object.
import { esc, pct, label } from "../util.js";
import * as api from "../api.js";
import * as shap from "./shap.js";

/** The image side: one large dark viewer with Original / Grad-CAM / LIME tabs and the disease selector. */
export function renderViewer(r) {
  const d = r.explainDisease || r.lead.disease;
  return `<div class="viewer">
    <div class="viewer-bar">
      <div class="viewer-tabs" role="tablist"><button data-view="img">X-ray</button><button class="on" data-view="cam">Grad-CAM</button><button data-view="lime">LIME</button></div>
      <label class="no-print" style="margin:0">Explain
        <select class="inline" data-role="disease">${r.diseases.map((x) =>
          `<option value="${x.disease}" ${x.disease === d ? "selected" : ""}>${esc(x.label)} (${pct(x.final)})</option>`).join("")}</select></label></div>
    <div class="viewer-stage">
      <div class="img-box" data-pane="img" hidden><img src="${r.image}" alt="Chest X-ray"></div>
      <div class="img-box" data-pane="cam" data-role="cam"><span><span class="spinner"></span>Grad-CAM…</span></div>
      <div class="img-box" data-pane="lime" data-role="lime" hidden><span><span class="spinner"></span>LIME (about 200 test images)…</span></div>
    </div>
    <div class="viewer-cap" data-pane="img" hidden><b>Original</b>The X-ray as the model saw it (grayscale, 224×224).</div>
    <div class="viewer-cap" data-pane="cam" data-role="cam-cap"><b>Grad-CAM</b>Red areas raised this disease's X-ray score: where the model looked, not why.
      If it highlights corners, text or markers instead of the lungs, the model may be using a shortcut.</div>
    <div class="viewer-cap" data-pane="lime" data-role="lime-cap" hidden><b>LIME</b>Regions are hidden in random combinations: green regions support this disease,
      red regions contradict it.</div>
  </div>`;
}

/** The score side: SHAP for the same disease. */
export function renderShap(r) {
  const d = r.explainDisease || r.lead.disease;
  return `<div class="card">
    <h2>What built the score for <span data-role="dname">${esc(label(d))}</span> <span class="dim" style="font-weight:400">· SHAP</span></h2>
    <div data-role="shap"><span class="spinner"></span></div>
    <div class="hint">SHAP values are exact for the fusion model (it is linear), in log-odds units relative to an average
      patient, and add up exactly to the final score. An "unknown" answer can carry a small value because the average patient answered it.</div>
  </div>`;
}

export function wire(el, r) {
  r.camCache = r.camCache || {};
  r.limeCache = r.limeCache || {};
  r.shapCache = r.shapCache || {};
  if (r.heatmap) r.camCache[r.heatmap.disease] = r.heatmap;
  if (r.shap && !r.shapCache[r.shap.disease]) r.shapCache[r.shap.disease] = r.shap;
  const $ = (role) => el.querySelector(`[data-role="${role}"]`);
  const fail = (role) => (e) => { $(role).innerHTML = `<span class="down" style="padding:1rem">${esc(e.message)}</span>`; };

  async function load(disease) {
    r.explainDisease = disease;
    $("dname").textContent = label(disease);
    const current = () => r.explainDisease === disease; // ignore late answers after a change

    (r.shapCache[disease] ? Promise.resolve(r.shapCache[disease]) : api.getShap(r.case_id, disease)).then((s) => {
      r.shapCache[disease] = s; if (current()) $("shap").innerHTML = shap.render(s);
    }).catch(fail("shap"));

    $("cam").innerHTML = '<span><span class="spinner"></span>Grad-CAM…</span>';
    (r.camCache[disease] ? Promise.resolve(r.camCache[disease]) : api.getHeatmap(r.case_id, disease)).then((h) => {
      r.camCache[disease] = h; if (!current()) return;
      $("cam").innerHTML = `<img src="${h.png}" alt="Grad-CAM for ${esc(label(disease))}">`;
      $("cam-cap").innerHTML = h.empty
        ? "<b>Grad-CAM</b>No region raised this disease's score: little visual evidence, or the model uses the image as a whole (common for heart size)."
        : "<b>Grad-CAM</b>Red areas raised this disease's X-ray score: where the model looked, not why. If it highlights corners, text or markers instead of the lungs, the model may be using a shortcut.";
    }).catch(fail("cam"));

    $("lime").innerHTML = '<span><span class="spinner"></span>LIME (about 200 test images)…</span>';
    (r.limeCache[disease] ? Promise.resolve(r.limeCache[disease]) : api.getLime(r.case_id, disease)).then((l) => {
      r.limeCache[disease] = l; if (!current()) return;
      $("lime").innerHTML = `<img src="${l.png}" alt="LIME for ${esc(label(disease))}">`;
      const fit = l.r2 < 0.4 ? "low: read with caution" : l.r2 < 0.7 ? "moderate" : "good";
      $("lime-cap").innerHTML = `<b>LIME · fit R² ${l.r2.toFixed(2)} (${fit})</b>${l.grid}×${l.grid} regions hidden in ${l.samples} combinations.
        <span class="up">Green</span> supports, <span class="down">red</span> contradicts. Strongest (patient's left/right):
        ${l.regions.slice(0, 3).map((x) => `${esc(x.region)} <i>${x.effect}</i>`).join(", ")}.`;
    }).catch(fail("lime"));
  }

  el.querySelectorAll("[data-view]").forEach((b) => b.addEventListener("click", () => {
    el.querySelectorAll("[data-view]").forEach((x) => x.classList.toggle("on", x === b));
    el.querySelectorAll("[data-pane]").forEach((p) => { p.hidden = p.dataset.pane !== b.dataset.view; });
  }));
  $("disease").addEventListener("change", (e) => load(e.target.value));
  load(r.explainDisease || r.lead.disease);
}
