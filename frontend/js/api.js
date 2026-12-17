// Every call to the backend goes through this file. See docs/API.md for the full contract.
// In mock mode the same functions return the example responses in frontend/mock/ instead.

import { API_BASE, MOCK } from "./config.js";

async function request(path, options = {}) {
  const res = await fetch(API_BASE + path, options);
  let body = null;
  try { body = await res.json(); } catch { /* not JSON */ }
  if (!res.ok) throw new Error(body?.detail || body?.error || `Request failed (${res.status})`);
  return body;
}

async function mock(name) {
  await new Promise((r) => setTimeout(r, 250)); // feel like a network call
  const res = await fetch(new URL(`../mock/${name}.json`, import.meta.url));
  if (!res.ok) throw new Error(`Mock file mock/${name}.json is missing`);
  return res.json();
}

const json = (data) => ({ method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });
const q = encodeURIComponent;

/** List of the 17 symptom questions: {symptoms: [{id, label, detail}]} */
export const getSymptoms = () => (MOCK ? mock("symptoms") : request("/api/symptoms"));

/** Test-set example X-rays: {samples: [{disease, label, file}]} */
export const getSamples = () => (MOCK ? mock("samples") : request("/api/samples"));

/** URL of an example X-ray image (for <img src>). */
export const sampleImageUrl = (file) => (MOCK ? new URL("../mock/sample.jpg", import.meta.url).href : `${API_BASE}/api/samples/${file}`);

/**
 * Run a full assessment. Saves a case and returns the full result (see docs/API.md, "Assessment result").
 * @param {{file?: File, sample?: string, answers: object, patient: {name, age, sex, history}}} input
 */
export function assess({ file, sample, answers, patient }) {
  if (MOCK) return mock("assess");
  const form = new FormData();
  if (file) form.append("image", file);
  else form.append("sample", sample || "");
  form.append("answers", JSON.stringify(answers || {}));
  form.append("patient_name", patient?.name || "");
  form.append("patient_age", patient?.age || "");
  form.append("patient_sex", patient?.sex || "");
  form.append("history", patient?.history || "");
  return request("/api/assess", { method: "POST", body: form });
}

/** Change some answers of an existing case. Returns the new assessment (no image fields). */
export const updateAnswers = (caseId, answers) =>
  MOCK ? mockUpdate(answers) : request(`/api/cases/${caseId}/answers`, json({ answers }));

// Mock mode: the scores stay those of the saved example, but answers are recorded and answered
// questions leave the queue, so the question flow can be clicked through without the backend.
const mockAnswers = {};
async function mockUpdate(changes) {
  Object.assign(mockAnswers, changes);
  const r = await mock("assess");
  r.answers = { ...r.answers, ...mockAnswers };
  r.answered = Object.values(r.answers).filter((v) => v !== null).length;
  r.next_questions.questions = r.next_questions.questions.filter((q) => r.answers[q.symptom] == null);
  return r;
}

/** Grad-CAM overlay for one disease: {disease, png, empty} */
export const getHeatmap = (caseId, disease) =>
  MOCK ? mock("heatmap") : request(`/api/cases/${caseId}/heatmap?disease=${q(disease)}`);

/** LIME region map for one disease: {disease, png, r2, regions, grid, samples}. Takes 1-3 s. */
export const getLime = (caseId, disease) =>
  MOCK ? mock("lime") : request(`/api/cases/${caseId}/lime?disease=${q(disease)}`);

/** Exact SHAP values of the fusion model for one disease. */
export const getShap = (caseId, disease) =>
  MOCK ? mock("shap") : request(`/api/cases/${caseId}/shap?disease=${q(disease)}`);

/** Saved cases, newest first: {cases: [...]} */
export const listCases = () => (MOCK ? mock("cases") : request("/api/cases"));

/** One saved case with its full current assessment and images. */
export const getCase = (caseId) => (MOCK ? mock("case") : request(`/api/cases/${caseId}`));

/** Save a clinician review. status: confirmed | corrected | escalated | pending */
export const saveReview = (caseId, status, notes) =>
  MOCK ? Promise.resolve({ ok: true, status }) : request(`/api/cases/${caseId}/review`, json({ status, notes }));

/** Test-set evaluation results. */
export const getMetrics = () => (MOCK ? mock("metrics") : request("/api/metrics"));

/** URL of an evaluation chart, e.g. figureUrl("auroc_by_condition.png"). */
export const figureUrl = (name) => (MOCK ? new URL(`../mock/figures/${name}`, import.meta.url).href : `${API_BASE}/figures/${name}`);

/** Project chatbot. caseId (optional) lets it explain that case. Returns {answer (HTML), related: [{id, question}], source}. */
export const chat = (message, caseId) =>
  MOCK ? Promise.resolve({ answer: "Mock mode: the chatbot needs the backend (<code>python run.py</code>).", related: [], source: "mock" })
    : request("/api/chat", json({ message, case_id: caseId ?? null }));

/** Starter questions for the chatbot: {suggestions: [...]} */
export const chatSuggestions = (onCase) =>
  MOCK ? Promise.resolve({ suggestions: ["What does this system do?"] }) : request(`/api/chat/suggestions?on_case=${onCase ? "true" : "false"}`);
