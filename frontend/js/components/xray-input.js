// X-ray input: drag-and-drop / file picker plus a dropdown of test-set examples.
// mountXrayInput(element, onChange) -> { get(): {file, sample}, clear() }
import { esc } from "../util.js";
import * as api from "../api.js";

export function mountXrayInput(el, onChange = () => {}) {
  const state = { file: null, sample: "" };
  el.innerHTML = `
    <div class="dropzone" data-role="drop" tabindex="0" role="button" aria-label="Choose a chest X-ray file">
      <div data-role="preview"></div>
      <div data-role="text"><svg class="drop-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V4M7.5 8.5 12 4l4.5 4.5"/><path d="M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/></svg>
        <div class="big">Drop a frontal chest X-ray here</div><div>or click to choose a file (PNG / JPEG)</div></div>
      <input type="file" accept="image/*" hidden>
    </div>
    <div class="viewer-foot">
      <label>Or use a test-set example (images the models never trained on)
        <select data-role="samples"><option value="">Choose an example</option></select></label>
      <div data-role="error"></div>
    </div>`;
  const drop = el.querySelector('[data-role="drop"]');
  const input = el.querySelector('input[type="file"]');
  const sel = el.querySelector('[data-role="samples"]');
  const text = el.querySelector('[data-role="text"]');
  const prev = el.querySelector('[data-role="preview"]');

  const preview = (src, caption) => { prev.innerHTML = `<img src="${src}" alt="Selected X-ray">`; text.innerHTML = `<div class="muted">${esc(caption)}</div>`; };
  const error = (msg) => { el.querySelector('[data-role="error"]').innerHTML = msg ? `<div class="error">${esc(msg)}</div>` : ""; };

  function pickFile(file) {
    if (!file) return;
    if (!file.type.startsWith("image/")) { error("Please choose an image file (PNG or JPEG)."); return; }
    error("");
    Object.assign(state, { file, sample: "" });
    sel.value = "";
    preview(URL.createObjectURL(file), `${file.name} · click to change`);
    onChange({ ...state });
  }

  drop.addEventListener("click", () => input.click());
  drop.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); input.click(); } });
  input.addEventListener("change", () => pickFile(input.files[0]));
  drop.addEventListener("dragover", (e) => { e.preventDefault(); drop.classList.add("drag"); });
  drop.addEventListener("dragleave", () => drop.classList.remove("drag"));
  drop.addEventListener("drop", (e) => { e.preventDefault(); drop.classList.remove("drag"); pickFile(e.dataTransfer.files[0]); });

  api.getSamples().then(({ samples }) => {
    sel.innerHTML += samples.map((s) => `<option value="${esc(s.file)}">${esc(s.label)} (test image ${esc(s.file.split("/")[1])})</option>`).join("");
  }).catch((e) => error(`Could not load examples: ${e.message}`));
  sel.addEventListener("change", () => {
    Object.assign(state, { sample: sel.value, file: null });
    if (sel.value) preview(api.sampleImageUrl(sel.value), `Test-set example labelled "${sel.options[sel.selectedIndex].text.split(" (")[0]}"`);
    onChange({ ...state });
  });

  return { get: () => ({ ...state }) };
}
