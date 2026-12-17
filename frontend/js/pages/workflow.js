// The case workflow on index.html: 1 Intake → 2 First read → 3 Questions → 4 Report.
// Holds the state, the stepper and the URL (?case=CX-1006&step=4, so refresh and Back work).
// Each screen lives in js/screens/ and gets `ctx` (below).
import * as api from "../api.js";
import { esc, caseIdFromRef } from "../util.js";
import * as stepper from "../components/stepper.js";
import * as intake from "../screens/intake.js";
import * as firstRead from "../screens/first-read.js";
import * as questions from "../screens/questions.js";
import * as report from "../screens/report.js";
import { userReady, can } from "../layout.js";

const SCREENS = { 2: firstRead, 3: questions, 4: report };
// Fields an answer update does not return (or that are only kept in the browser).
const KEEP = ["case_id", "case_ref", "created_at", "image", "heatmap", "warnings", "patient",
  "review_status", "clinician_notes", "created_by", "reviewed_by", "reviewed_at", "ai", "camCache", "limeCache", "explainDisease"];

const $ = (id) => document.getElementById(id);
const state = { step: 1, result: null, skipped: new Set(), questionMode: "one" };
let keyHandler = null;
let chain = Promise.resolve();

const ctx = {
  state,
  readOnly: false, // true for radiologists: they see the report and review it, but do not change answers
  symptoms: [],
  symptomLabel: (id) => ctx.symptoms.find((s) => s.id === id)?.label || id,
  go,
  refresh: () => show(state.step, { push: false }),
  setKeyHandler: (fn) => { keyHandler = fn; },

  /** Step 1: run the X-ray model with no answers yet, then show the first read. */
  async start({ file, sample, patient }) {
    const result = await api.assess({ file, sample, answers: {}, patient });
    setResult({ review_status: "pending", ...result });
    go(2);
  },

  /** Change answers ({id: true|false|null}); updates are sent one after another. */
  answer(changes) {
    chain = chain.then(async () => {
      try {
        const update = await api.updateAnswers(state.result.case_id, changes);
        const kept = Object.fromEntries(KEEP.map((k) => [k, state.result[k]]));
        state.result = { ...update, ...kept }; // new SHAP comes with the update; old SHAP cache dropped
      } catch (e) { toast(e.message); }
    });
    return chain;
  },

  newCase() {
    state.result = null;
    state.skipped = new Set();
    state.questionMode = "one";
    go(1);
  },
};

function setResult(result) {
  state.result = result;
  state.skipped = new Set();
  state.questionMode = "one";
}

function toast(msg) {
  $("flash").innerHTML = `<div class="error">${esc(msg)}</div>`;
  setTimeout(() => { $("flash").innerHTML = ""; }, 6000);
}

function url(step) {
  if (!state.result || step === 1) return location.pathname;
  return `${location.pathname}?case=${state.result.case_ref}&step=${step}`;
}

function go(step) { show(step, { push: true }); }

function show(step, { push }) {
  if (!state.result && step > 1) step = 1;
  if (ctx.readOnly && state.result) step = 4;
  state.step = step;
  if (push) history.pushState({ step }, "", url(step));
  $("stepper").innerHTML = ctx.readOnly
    ? '<div class="callout">Review mode: you can see every result and explanation and confirm, correct or escalate the case. The treating doctor answers the questions.</div>'
    : stepper.render(step, state.result ? 4 : 1);
  if (!ctx.readOnly) stepper.wire($("stepper"), go);
  $("screen-1").hidden = step !== 1;
  const intro = document.querySelector(".intro-banner");
  if (intro) intro.hidden = step !== 1; // the page introduction only on the first screen
  $("screen-n").hidden = step === 1;
  keyHandler = null;
  if (step === 1) intakeScreen.onShow();
  else SCREENS[step].mount($("screen-n"), ctx);
  if (push) window.scrollTo({ top: 0 });
}

async function openFromUrl() {
  const params = new URLSearchParams(location.search);
  const id = caseIdFromRef(params.get("case"));
  if (id === null && ctx.readOnly) { location.href = "worklist.html"; return; }
  const step = Math.min(4, Math.max(1, Number(params.get("step")) || 4));
  if (id === null) { show(1, { push: false }); return; }
  if (!state.result || state.result.case_id !== id) {
    $("screen-n").innerHTML = '<div class="card muted"><span class="spinner"></span>Loading case…</div>';
    try { setResult(await api.getCase(id)); } catch (e) { toast(`Could not open case: ${e.message}`); show(1, { push: false }); return; }
  }
  show(step, { push: false });
}

document.addEventListener("keydown", (e) => {
  if (!keyHandler || state.step !== 3 || e.ctrlKey || e.metaKey || e.altKey) return;
  if (["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement?.tagName)) return;
  keyHandler(e.key);
});
window.addEventListener("popstate", openFromUrl);

const intakeScreen = intake.mount($("screen-1"), ctx);
userReady.then((u) => { ctx.readOnly = !!u && !can(u, "case.answer"); })
  .then(() => api.getSymptoms())
  .then(({ symptoms }) => { ctx.symptoms = symptoms; })
  .catch((e) => toast(`Could not load questions: ${e.message}`))
  .finally(openFromUrl);
