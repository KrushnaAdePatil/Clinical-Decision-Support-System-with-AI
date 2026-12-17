// My profile: every logged-in user sees their account and edits their own details.
// Name and medical registration number are admin-only (the server refuses them here too).
import * as api from "../api.js";
import { esc } from "../util.js";
import * as profileForm from "../components/profile-form.js";

const $ = (id) => document.getElementById(id);
const SELF = new Set(["hospital", "department", "experience_years", "age", "gender", "email", "phone"]);
const when = (t) => (t ? esc(t.replace("T", " ").slice(0, 16)) + " UTC" : "—");

function show(user) {
  const initials = user.full_name.replace(/^(dr\.?|prof\.?)\s+/i, "").split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase();
  const p = user.profile || {};
  $("idCard").innerHTML = `
    <span class="avatar avatar-lg">${esc(initials)}</span>
    <h2>${esc(user.full_name)}</h2>
    <span class="role-pill ${esc(user.role)}">${esc(user.role)}</span>
    <dl class="facts">
      <dt>Username</dt><dd>${esc(user.username)}</dd>
      <dt>Registration no.</dt><dd>${p.registration_no ? esc(p.registration_no) : '<span class="dim">not set</span>'}</dd>
      <dt>Hospital</dt><dd>${p.hospital ? esc(p.hospital) : '<span class="dim">not set</span>'}</dd>
      <dt>Account since</dt><dd>${when(user.created_at)}</dd>
      <dt>Last login</dt><dd>${when(user.last_login)}</dd>
    </dl>`;
  $("fields").innerHTML = profileForm.render(user, { editable: SELF });
  $("profileForm").onsubmit = async (e) => {
    e.preventDefault();
    const { profile } = profileForm.read($("fields"), user);
    if (!Object.keys(profile).length) { $("msg").innerHTML = '<div class="hint">Nothing changed.</div>'; return; }
    $("save").disabled = true;
    try {
      const { user: updated } = await api.updateProfile(profile);
      show(updated);
      $("msg").innerHTML = '<div class="ok-msg">Saved.</div>';
    } catch (err) {
      $("msg").innerHTML = `<div class="error">${esc(err.message)}</div>`;
    } finally { $("save").disabled = false; }
  };
}

api.getMe().then(({ user }) => show(user)).catch((e) => { $("idCard").innerHTML = `<div class="error">${esc(e.message)}</div>`; });
