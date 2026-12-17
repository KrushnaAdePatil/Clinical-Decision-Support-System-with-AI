// Full symptom checklist: each question answered Yes / No / ? (unknown).
// mountSymptomForm(element, symptoms, initialAnswers, onChange) -> { set(id, value) }
// symptoms: [{id, label, detail}]; value: true (yes), false (no), null (unknown).
import { esc } from "../util.js";

export function mountSymptomForm(el, symptoms, initial = {}, onChange = () => {}) {
  const v = (x) => (x === true ? "yes" : x === false ? "no" : "unknown");
  el.innerHTML = `<div class="checklist-cols">${symptoms.map((s) => `
    <div class="symptom">
      <div><div class="name">${esc(s.label)}</div><div class="detail">${esc(s.detail)}</div></div>
      <div class="tri" data-id="${s.id}" role="group" aria-label="${esc(s.label)}">
        ${["yes", "no", "unknown"].map((k) => `<button data-v="${k}" class="${v(initial[s.id]) === k ? "on" : ""}">${k === "unknown" ? "?" : k[0].toUpperCase() + k.slice(1)}</button>`).join("")}
      </div>
    </div>`).join("")}</div>`;
  const paint = (id, value) =>
    el.querySelectorAll(`.tri[data-id="${id}"] button`).forEach((b) => b.classList.toggle("on", b.dataset.v === v(value)));
  el.querySelectorAll(".tri button").forEach((b) => b.addEventListener("click", () => {
    const id = b.parentElement.dataset.id;
    const value = b.dataset.v === "yes" ? true : b.dataset.v === "no" ? false : null;
    paint(id, value);
    onChange(id, value);
  }));
  return { set: paint };
}
