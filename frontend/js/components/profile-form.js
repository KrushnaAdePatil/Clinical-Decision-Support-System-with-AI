// Staff profile fields, shared by the admin's "Edit account" dialog and the "My profile" page.
//   render(user, {editable}) -> form fields HTML;  read(el, user) -> {full_name?, profile: {changed fields}}
// The server checks every value again (backend/auth.py, _clean_profile) and decides who may change what.
import { esc } from "../util.js";

// [key, label, input type, extra attributes]. Name is a column of its own; the rest live under user.profile.
export const FIELDS = [
  ["full_name", "Full name", "text", 'maxlength="80" required'],
  ["registration_no", "Medical registration number", "text", 'maxlength="40" placeholder="e.g. MMC 2014/05/1234"'],
  ["hospital", "Hospital", "text", 'maxlength="120"'],
  ["department", "Department", "text", 'maxlength="120" placeholder="e.g. Radiology, Emergency, Pulmonology"'],
  ["experience_years", "Years of experience", "number", 'min="0" max="70"'],
  ["age", "Age", "number", 'min="18" max="100"'],
  ["gender", "Gender", "select", ""],
  ["email", "Email", "email", 'maxlength="120" placeholder="name@hospital.org"'],
  ["phone", "Phone", "tel", 'maxlength="20" placeholder="+91 98765 43210"'],
];
const GENDERS = [["", "Not given"], ["female", "Female"], ["male", "Male"], ["other", "Other"]];

const valueOf = (user, key) => (key === "full_name" ? user.full_name : user.profile?.[key]) ?? "";

/** Form fields for one account. editable: set of keys this person may change (others are shown read-only). */
export function render(user, { editable }) {
  return `<div class="profile-grid">${FIELDS.map(([key, label, type, attrs]) => {
    const v = valueOf(user, key);
    const locked = !editable.has(key);
    const input = type === "select"
      ? `<select data-field="${key}" ${locked ? "disabled" : ""}>${GENDERS.map(([g, t]) => `<option value="${g}" ${g === v ? "selected" : ""}>${t}</option>`).join("")}</select>`
      : `<input data-field="${key}" type="${type}" value="${esc(String(v))}" ${attrs} ${locked ? "disabled" : ""}>`;
    return `<label class="${key === "full_name" || key === "registration_no" ? "span-2" : ""}">${label}${locked ? ' <span class="dim">· set by the administrator</span>' : ""}${input}</label>`;
  }).join("")}</div>`;
}

/** The changed, editable values: {full_name?, profile: {...}}. Empty fields are sent as "" (= clear). */
export function read(el, user) {
  const out = { profile: {} };
  el.querySelectorAll("[data-field]:not(:disabled)").forEach((input) => {
    const key = input.dataset.field;
    const value = input.value.trim();
    if (value === String(valueOf(user, key))) return; // unchanged
    if (key === "full_name") out.full_name = value;
    else out.profile[key] = value;
  });
  return out;
}

/** One-line summary for tables: "Radiology · City Hospital". */
export const summary = (user) => [user.profile?.department, user.profile?.hospital].filter(Boolean).map(esc).join(" · ");
