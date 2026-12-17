// Header, navigation and disclaimer, shared by every page.
// Each page has <div id="app-header"></div>; this fills it in.

import { MOCK } from "./config.js";
import { mountChat } from "./components/chat-widget.js";
import * as api from "./api.js";
import { esc } from "./util.js";

const PAGES = [
  ["index.html", "New case"],
  ["worklist.html", "Worklist"],
  ["evaluation.html", "Evaluation"],
  ["method.html", "How it works"],
];

export function renderLayout() {
  const here = location.pathname.split("/").pop() || "index.html";
  document.getElementById("app-header").innerHTML = `
    <header class="navbar">
      <a href="index.html" class="brand">
        <span class="brand-mark">CX</span>
        <span>
          <span class="brand-title">Chest X-ray + Symptom Decision Support</span>
          <span class="brand-sub">X-RAY MODEL · SYMPTOM FUSION · EXPLAINABLE</span>
        </span>
      </a>
      <nav>${PAGES.map(([href, text]) => `<a href="${href}" class="${href === here ? "active" : ""}">${text}</a>`).join("")}
        <a href="admin.html" id="nav-admin" class="${here === "admin.html" ? "active" : ""}" hidden>Admin</a></nav>
      <div class="user-box" id="user-box"></div>
    </header>
    ${MOCK ? '<div class="mockbar">MOCK MODE: showing saved example data, not the real backend. Add <code>?mock=0</code> to the URL to switch off.</div>' : ""}
    <div class="disclaimer">
      Research prototype for clinician decision support, not a diagnostic device. The symptom model was trained on a
      <strong>simulated</strong> symptom cohort. The X-ray model expects an adult frontal chest X-ray; its normal-X-ray check
      is deliberately cautious and imperfect. A clinician must review every result.
    </div>`;
}

/** Show who is logged in. Without a session the page's first API call redirects to login.html. */
async function showUser() {
  const box = document.getElementById("user-box");
  let status;
  try { status = await api.authStatus(); } catch { return; }
  const u = status.user;
  if (!u) {
    location.href = `login.html?next=${encodeURIComponent((location.pathname.split("/").pop() || "index.html") + location.search)}`;
    return;
  }
  if (u.must_change_password) { location.href = "login.html?change=1"; return; }
  document.getElementById("nav-admin").hidden = u.role !== "admin";
  box.innerHTML = `<span class="user-name">${esc(u.full_name)}<span class="user-role">${esc(u.role)}</span></span>
    <a class="btn btn-ghost btn-sm" href="login.html?change=1&voluntary=1" title="Change password">Password</a>
    <button class="btn btn-ghost btn-sm" id="logout">Log out</button>`;
  document.getElementById("logout").addEventListener("click", async () => {
    try { await api.logout(); } finally { location.href = "login.html?bye=1"; }
  });
}

renderLayout();
showUser();
mountChat();
