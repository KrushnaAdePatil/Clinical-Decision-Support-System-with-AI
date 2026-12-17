// Every call to the backend goes through this file. See docs/API.md for the full contract.
// In mock mode the same functions return the example responses in frontend/mock/ instead.

import { API_BASE, MOCK } from "./config.js";

// Pages that work without being logged in (they handle 401 themselves).
const AUTH_PAGES = ["login.html"];

async function request(path, options = {}) {
  // credentials: "include" sends the session cookie also when the frontend runs on another local port.
  const res = await fetch(API_BASE + path, { credentials: "include", ...options });
  let body = null;
  try { body = await res.json(); } catch { /* not JSON */ }
  const page = location.pathname.split("/").pop() || "index.html";
  if (!AUTH_PAGES.includes(page) && (body?.code === "login_required" || body?.code === "password_change_required")) {
    // Session ended (logout, 30 min idle, disabled account) or a temporary password must be changed:
    // go to the login page and come back here afterwards.
    const next = encodeURIComponent(page + location.search);
    location.href = `login.html?next=${next}${body.code === "password_change_required" ? "&change=1" : ""}`;
    await new Promise(() => {}); // never resolves: the page is being replaced
  }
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

/** Save a clinician review. status: confirmed | corrected | escalated | pending.
 *  extra: {labels: [...]} for corrected (13 diseases or "No_Finding"), {reason} for escalated.
 *  Returns {ok, status, reviewed_by, labels, reason}. */
export const saveReview = (caseId, status, notes, extra = {}) =>
  MOCK ? Promise.resolve({ ok: true, status, labels: extra.labels || null, reason: extra.reason || null })
    : request(`/api/cases/${caseId}/review`, json({ status, notes, ...extra }));

/** Live AI performance against reviewers' labels (radiologists and admins). reviewers: "radiologist" | "all" */
export const getMonitoring = (reviewers = "radiologist") => request(`/api/ai/monitoring?reviewers=${q(reviewers)}`);

/** Test-set evaluation results. */
export const getMetrics = () => (MOCK ? mock("metrics") : request("/api/metrics"));

/** URL of an evaluation chart, e.g. figureUrl("auroc_by_condition.png"). */
export const figureUrl = (name) => (MOCK ? new URL(`../mock/figures/${name}`, import.meta.url).href : new URL(`../img/figures/${name}`, import.meta.url).href);

/** Project chatbot. caseId (optional) lets it explain that case. Returns {answer (HTML), related: [{id, question}], source}. */
export const chat = (message, caseId) =>
  MOCK ? Promise.resolve({ answer: "Mock mode: the chatbot needs the backend (<code>python run.py</code>).", related: [], source: "mock" })
    : request("/api/chat", json({ message, case_id: caseId ?? null }));

// ------------------------------------------------------------------ accounts (backend/auth.py)
const MOCK_USER = { id: 0, username: "mock", full_name: "Mock user", role: "admin", must_change_password: false };

/** {setup_required, user (or null), idle_minutes, min_password}. Works without logging in. */
export const authStatus = () =>
  MOCK ? Promise.resolve({ setup_required: false, user: MOCK_USER, idle_minutes: 30, min_password: 8 }) : request("/api/auth/status");

/** Log in; sets the session cookie. Returns {user}. */
export const login = (username, password) => request("/api/auth/login", json({ username, password }));

/** First run only: create the first admin account and log in. Returns {user}. */
export const setupAdmin = (username, full_name, password) => request("/api/auth/setup", json({ username, full_name, password }));

export const logout = () => (MOCK ? Promise.resolve({ ok: true }) : request("/api/auth/logout", { method: "POST" }));

/** Change the logged-in user's password. Returns {user}. */
export const changePassword = (old_password, new_password) => request("/api/auth/password", json({ old_password, new_password }));

/** Admin: {users: [...], roles: [...]} */
export const listUsers = () => request("/api/admin/users");

/** Admin: create an account. Returns {user, temporary_password}. */
export const createUser = (username, full_name, role) => request("/api/admin/users", json({ username, full_name, role }));

/** Your own account, with its profile. Returns {user}. */
export const getMe = () => request("/api/auth/me");

/** Change your own profile fields ({hospital, email, ...}; not name or registration number). Returns {user}. */
export const updateProfile = (fields) =>
  request("/api/auth/profile", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(fields) });

/** Admin: change {role, active, full_name, profile: {...}} of an account. Returns {user}. */
export const updateUser = (id, changes) =>
  request(`/api/admin/users/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(changes) });

/** Admin: new temporary password for an account. Returns {temporary_password}. */
export const resetPassword = (id) => request(`/api/admin/users/${id}/reset-password`, { method: "POST" });

/** Admin: audit log, newest first. Returns {entries: [...]} */
export const auditLog = ({ limit = 200, action = "", username = "" } = {}) =>
  request(`/api/admin/audit?limit=${limit}&action=${q(action)}&username=${q(username)}`);

/** Starter questions for the chatbot: {suggestions: [...]} */
export const chatSuggestions = (onCase) =>
  MOCK ? Promise.resolve({ suggestions: ["What does this system do?"] }) : request(`/api/chat/suggestions?on_case=${onCase ? "true" : "false"}`);
