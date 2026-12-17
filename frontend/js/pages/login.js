// Login page. Three forms on one page:
//   set-up    no accounts exist yet: create the first admin (shown only then)
//   login     username + password; on success go to ?next= (or the New case page)
//   change    a temporary password must be replaced (?change=1), or the user chose "Password" in the header
import * as api from "../api.js";
import { esc } from "../util.js";

const params = new URLSearchParams(location.search);
// Only go back to a page of this app (never to another site).
// Without a valid ?next= each role goes to its own start page (user.home: doctor New case, radiologist Worklist,
// admin Admin page). A page the role cannot use is redirected by the server to that start page.
const rawNext = params.get("next") || "";
const safeNext = /^[a-z-]+\.html(\?[^#]*)?$/i.test(rawNext) && !rawNext.startsWith("login.html") ? rawNext : null;
let next = safeNext || "index.html";
const goOn = (user) => { location.href = safeNext || user?.home || "index.html"; };
const card = document.getElementById("auth-card");
let minPassword = 8;

const field = (id, text, type = "text", extra = "") =>
  `<label>${text}<input id="${id}" type="${type}" ${extra} required></label>`;

function form(html, onSubmit) {
  card.innerHTML = `<form novalidate>${html}<div id="msg"></div></form>`;
  const f = card.querySelector("form");
  f.addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = f.querySelector("button[type=submit]");
    btn.disabled = true;
    try { await onSubmit(); } catch (err) { showMsg(err.message, "error"); } finally { btn.disabled = false; }
  });
  f.querySelector("input")?.focus();
}

function showMsg(text, kind = "error") {
  document.getElementById("msg").innerHTML = `<div class="${kind === "ok" ? "ok-msg" : "error"}">${esc(text)}</div>`;
}

const val = (id) => document.getElementById(id).value;

function checkNew(pw, pw2) {
  if (pw.length < minPassword) throw new Error(`Password must be at least ${minPassword} characters.`);
  if (pw !== pw2) throw new Error("The two passwords do not match.");
}

function showSetup() {
  form(`<div class="eyebrow">First-time set-up</div><h1>Create the administrator account</h1>
    <p class="hint">No accounts exist yet. This first account is an <b>admin</b>: it creates the accounts for doctors and
      radiologists. This form disappears once it is done.</p>
    ${field("full_name", "Full name", "text", 'autocomplete="name" maxlength="80"')}
    ${field("username", "Username", "text", 'autocomplete="username" maxlength="32"')}
    ${field("pw", `Password (at least ${minPassword} characters)`, "password", 'autocomplete="new-password"')}
    ${field("pw2", "Repeat password", "password", 'autocomplete="new-password"')}
    <button class="btn btn-primary btn-lg" type="submit">Create admin and log in</button>`, async () => {
    checkNew(val("pw"), val("pw2"));
    await api.setupAdmin(val("username"), val("full_name"), val("pw"));
    location.href = "admin.html?welcome=1";
  });
}

function showLogin(notice) {
  form(`<div class="eyebrow">Sign in</div><h1>Log in</h1>
    ${field("username", "Username", "text", 'autocomplete="username" autocapitalize="none"')}
    ${field("pw", "Password", "password", 'autocomplete="current-password"')}
    <button class="btn btn-primary btn-lg" type="submit">Log in</button>
    <p class="hint">Forgot your password? Ask an administrator to reset it. After 5 wrong attempts the account is locked for 15 minutes.</p>`,
  async () => {
    const { user } = await api.login(val("username"), val("pw"));
    if (user.must_change_password) showChange(true, user);
    else goOn(user);
  });
  if (notice) showMsg(notice, "ok");
}

function showChange(forced, user) {
  form(`<div class="eyebrow">${forced ? "First login" : "Account"}</div><h1>${forced ? "Choose your own password" : "Change password"}</h1>
    ${forced ? '<p class="hint">You logged in with a temporary password from the administrator. Choose a new one to continue.</p>'
      : `<p class="hint">Logged in as <b>${esc(user?.full_name || "")}</b>. Other devices where you are logged in will be signed out.</p>`}
    ${field("old", forced ? "Temporary password" : "Current password", "password", 'autocomplete="current-password"')}
    ${field("pw", `New password (at least ${minPassword} characters)`, "password", 'autocomplete="new-password"')}
    ${field("pw2", "Repeat new password", "password", 'autocomplete="new-password"')}
    <button class="btn btn-primary btn-lg" type="submit">Save new password</button>
    ${forced ? "" : `<p class="hint"><a href="${esc(next)}">Cancel</a></p>`}`, async () => {
    checkNew(val("pw"), val("pw2"));
    const { user: updated } = await api.changePassword(val("old"), val("pw"));
    showMsg("Password changed.", "ok");
    setTimeout(() => goOn(updated), 600);
  });
}

// Browsers that opened the app before login existed may still hold old copies of the scripts (they were then
// served without Cache-Control and kept for a while). Every page goes through this login page first, so here
// we re-download every file into the browser cache once (cache: "reload") and reload: no hard refresh needed.
const ASSETS_VERSION = "2026-12-18-auth";
const ASSETS = ["css/style.css", "js/api.js", "js/config.js", "js/layout.js", "js/util.js",
  ...["admin", "evaluation", "login", "monitoring", "workflow", "worklist"].map((n) => `js/pages/${n}.js`),
  ...["first-read", "intake", "questions", "report"].map((n) => `js/screens/${n}.js`),
  ...["answer-effects", "chat-widget", "explain-panel", "ranking", "review", "shap", "stepper", "symptom-form", "tests",
    "xray-input"].map((n) => `js/components/${n}.js`),
  "index.html", "worklist.html", "evaluation.html", "method.html", "admin.html", "monitoring.html", "login.html"];

async function refreshOldFiles() {
  const stale = typeof api.authStatus !== "function"; // this page loaded an old api.js
  if (!stale && localStorage.getItem("cdss-assets") === ASSETS_VERSION) return false;
  if (stale && sessionStorage.getItem("cdss-refreshed")) return false; // tried once already: avoid a reload loop
  await Promise.all(ASSETS.map((f) => fetch(f, { cache: "reload", credentials: "include", redirect: "manual" }).catch(() => null)));
  localStorage.setItem("cdss-assets", ASSETS_VERSION);
  if (!stale) return false;
  sessionStorage.setItem("cdss-refreshed", "1");
  location.reload();
  return true;
}

(async () => {
  if (await refreshOldFiles()) return;
  if (typeof api.authStatus !== "function") {
    card.innerHTML = '<div class="error">Your browser is still using old files of this app. Press <b>Ctrl + Shift + R</b> to reload them.</div>';
    return;
  }
  sessionStorage.removeItem("cdss-refreshed");
  let status;
  try {
    status = await api.authStatus();
  } catch (e) {
    card.innerHTML = `<div class="error">Cannot reach the server: ${esc(e.message)}. Is <code>python run.py</code> running?</div>`;
    return;
  }
  minPassword = status.min_password || 8;
  if (status.setup_required) return showSetup();
  const u = status.user;
  if (u) next = safeNext || u.home; // "Cancel" on the password form goes back there
  if (u && (u.must_change_password || params.has("change"))) return showChange(u.must_change_password, u);
  if (u) { next = safeNext || u.home; goOn(u); return; }
  showLogin(params.has("bye") ? "You have been logged out." : params.has("next") ? `Your session has ended (after ${status.idle_minutes} minutes without activity, or you logged out). Please log in again.` : "");
})();
