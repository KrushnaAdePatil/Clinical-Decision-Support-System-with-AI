// SHAP bars for one disease (exact SHAP of the linear fusion model, log-odds units).
// render(shapObject) -> HTML. Used inside the explanation panel.
import { esc, pct } from "../util.js";

export function render(sh) {
  const top = sh.items.slice(0, 10);
  const maxAbs = Math.max(...top.map((i) => Math.abs(i.shap)), 0.01);
  const sign = (v) => `${v >= 0 ? "+" : ""}${v.toFixed(2)}`;
  const bar = (i) => {
    const w = (Math.abs(i.shap) / maxAbs) * 50;
    return `<div class="shap-row"><span class="shap-name" title="${esc(i.feature)}">${esc(i.feature)}</span>
      <span class="shap-track"><span class="shap-bar ${i.shap > 0 ? "up" : "down"}" style="width:${w}%;left:${i.shap > 0 ? 50 : 50 - w}%"></span></span>
      <span class="shap-val ${i.shap > 0 ? "up" : "down"}">${sign(i.shap)}</span></div>`;
  };
  return `<div class="shap-summary">Average patient <b>${pct(sh.base_probability)}</b>
      → X-ray evidence <b class="${sh.xray_total >= 0 ? "up" : "down"}">${sign(sh.xray_total)}</b>
      → symptom evidence <b class="${sh.symptom_total >= 0 ? "up" : "down"}">${sign(sh.symptom_total)}</b>
      → final <b>${pct(sh.final_probability)}</b></div>
    ${top.map(bar).join("")}`;
}
