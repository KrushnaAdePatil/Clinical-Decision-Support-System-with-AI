// The 1 → 2 → 3 → 4 bar at the top of the case workflow.
// render(current, reachable) ; wire(el, onGo). Steps up to `reachable` can be clicked.

export const STEPS = [
  ["Intake", "X-ray and patient"],
  ["First read", "X-ray model alone"],
  ["Questions", "Symptoms, best first"],
  ["Report", "Decision and explanations"],
];

export function render(current, reachable) {
  return `<div class="stepper">${STEPS.map(([name, sub], i) => {
    const n = i + 1;
    // ✓ for steps before the current one; later steps stay numbered but can be clicked once reachable.
    const cls = n === current ? "current" : n < current ? "done" : n <= reachable ? "open" : "";
    return `<button class="step ${cls}" data-step="${n}" ${n <= reachable && n !== current ? "" : "disabled"}>
      <span class="num">${n < current ? "✓" : `0${n}`}</span>
      <span><span class="name">${name}</span><span class="sub">${sub}</span></span></button>`;
  }).join("")}</div>`;
}

export function wire(el, onGo) {
  el.querySelectorAll("[data-step]").forEach((b) => b.addEventListener("click", () => onGo(Number(b.dataset.step))));
}
