// Disease ranking bars.
//   mode "xray": X-ray model alone (first read), sorted by X-ray score.
//   mode "both": X-ray only (violet) vs with symptoms (blue), look-alike diseases grouped.
// render(result, {mode, limit}) ; wire(el) handles "show all".
import { esc, pct, signed } from "../util.js";

const bar = (cls, v) => `<div class="bar-track"><div class="bar ${cls}" style="width:${Math.min(100, v)}%"></div></div>`;

function row(d, mode) {
  if (mode === "xray") {
    return `<div class="dz"><div class="dz-head"><span>${esc(d.label)}</span><b>${pct(d.xray)}</b></div>
      <div class="bars">${bar("x", d.xray)}</div></div>`;
  }
  const c = d.change;
  return `<div class="dz"><div class="dz-head"><span>${esc(d.label)}</span>
      <span><span class="chg">${pct(d.xray)} →</span> <b>${pct(d.final)}</b>
      <span class="chg ${c > 0.05 ? "up" : c < -0.05 ? "down" : ""}">${signed(c)}</span></span></div>
    <div class="bars">${bar("x", d.xray)}${bar("f", d.final)}</div></div>`;
}

export function render(r, { mode = "both", limit = 7 } = {}) {
  const rows = mode === "xray"
    ? [...r.diseases].sort((a, b) => b.xray - a.xray).map((d) => row(d, mode))
    : r.display_rows.map((x) => x.group
      ? `<div class="group"><div class="group-title">${esc(x.group).toUpperCase()} · LOOK ALIKE ON X-RAY</div>${x.members.map((d) => row(d, mode)).join("")}</div>`
      : row(x, mode));
  const shown = rows.slice(0, limit).join("");
  const hidden = rows.slice(limit).join("");
  const legend = mode === "xray"
    ? '<div class="legend"><span><i style="background:var(--xray)"></i>X-ray model alone</span></div>'
    : `<div class="legend"><span><i style="background:var(--xray)"></i>X-ray only</span>
         <span><i style="background:var(--final)"></i>X-ray + symptoms (final)</span></div>`;
  return `<div class="ranking">${legend}${shown}
    ${hidden ? `<div data-role="rest" hidden>${hidden}</div>
      <button class="btn btn-ghost more no-print" data-role="more">Show all 13 diseases</button>` : ""}
    <div class="hint">Each disease is scored independently (a patient can have several), so the percentages don't add up to 100.</div></div>`;
}

export function wire(el) {
  const more = el.querySelector('[data-role="more"]');
  more?.addEventListener("click", () => {
    const rest = el.querySelector('[data-role="rest"]');
    rest.hidden = !rest.hidden;
    more.textContent = rest.hidden ? "Show all 13 diseases" : "Show fewer";
  });
}
