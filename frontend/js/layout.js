// Header, navigation and disclaimer, shared by every page.
// Each page has <div id="app-header"></div>; this fills it in.

import { MOCK } from "./config.js";
import { mountChat } from "./components/chat-widget.js";
import * as api from "./api.js";
import { esc } from "./util.js";

// [page, menu text, permission needed (null = every role), menu section]. The server enforces the same rules (backend/auth.py).
const PAGES = [
  ["index.html", "New case", "case.create", "Clinical"],
  ["worklist.html", "Worklist", "cases", "Clinical"],
  ["monitoring.html", "AI monitoring", "ai.monitor", "Quality"],
  ["admin.html", "Accounts", "users.manage", "System"],
  ["method.html", "How it works", null, "System"],
];
// Line icons for the menu (24×24, drawn with the text colour).
const ICONS = {
  "index.html": '<path d="M12 5v14M5 12h14"/><rect x="3" y="3" width="18" height="18" rx="3"/>',
  "worklist.html": '<path d="M9 6h11M9 12h11M9 18h11"/><path d="M4 6h.01M4 12h.01M4 18h.01" stroke-width="2.4"/>',
  "monitoring.html": '<path d="M3 12h4l2.5-6 5 12L17 12h4"/>',
  "admin.html": '<circle cx="9" cy="8" r="3.2"/><path d="M3.5 19c.6-3 2.8-4.6 5.5-4.6s4.9 1.6 5.5 4.6"/><path d="M16 5.5a3 3 0 0 1 0 5.6M18 14.6c1.4.6 2.3 2 2.6 4.4"/>',
  "method.html": '<path d="M5 4h10a4 4 0 0 1 4 4v12H9a4 4 0 0 1-4-4z"/><path d="M5 16a4 4 0 0 1 4-4h10"/>',
};
/** The product mark: two lung outlines on a dark tile. Also used by the login page. */
export const MARK = `<svg viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="7" fill="#0c0f12"/>
  <path d="M16 7.5v8.5M16 12.5c-1.8 0-2.9 1-4.2 3-1.3 2-2.2 5.4-2.6 7.6-.2 1.1.7 1.7 1.6 1.3l4.2-1.9c.7-.3 1-.9 1-1.6M16 12.5c1.8 0 2.9 1 4.2 3 1.3 2 2.2 5.4 2.6 7.6.2 1.1-.7 1.7-1.6 1.3l-4.2-1.9c-.7-.3-1-.9-1-1.6"
    fill="none" stroke="#9fd3de" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const allowed = (user, perm) => !perm || (perm === "cases"
  ? user.permissions.includes("case.read_own") || user.permissions.includes("case.read_all")
  : user.permissions.includes(perm));

export function renderLayout() {
  const here = location.pathname.split("/").pop() || "index.html";
  let section = "";
  const links = PAGES.map(([href, text, perm, sec]) => {
    const open = PAGES.some((x) => x[3] === sec && !x[2]); // shown before login is known only if a page needs no permission
    const head = sec !== section ? `<div class="nav-label" data-section="${sec}" ${open ? "" : "hidden"}>${sec}</div>` : "";
    section = sec;
    return `${head}<a href="${href}" data-perm="${perm || ""}" data-sec="${sec}" class="${href === here ? "active" : ""}" ${perm ? "hidden" : ""}><svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[href]}</svg>${text}</a>`;
  }).join("");
  document.getElementById("app-header").innerHTML = `
    <aside class="sidebar navbar">
      <a href="/" class="brand">
        <span class="brand-mark">${MARK}</span>
        <span>
          <span class="brand-title">Chest X-ray + Symptoms</span>
          <span class="brand-sub">Clinical decision support</span>
        </span>
      </a>
      <nav>${links}</nav>
      <div class="user-box" id="user-box"></div>
    </aside>
    ${MOCK ? '<div class="mockbar">Mock mode: showing saved example data, not the real backend. Add <code>?mock=0</code> to the URL to switch off.</div>' : ""}
    <div class="topstrip disclaimer"><span class="tag">Research prototype</span>
      <span>Clinician decision support, not a diagnostic device. The symptom model was trained on a
      <strong>simulated</strong> symptom cohort. The X-ray model expects an adult frontal chest X-ray; its normal-X-ray check
      is deliberately cautious and imperfect. A clinician must review every result.</span>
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
  document.querySelectorAll("nav a[data-perm]").forEach((a) => { a.hidden = !allowed(u, a.dataset.perm); });
  // Hide a menu heading when the role sees none of its pages.
  document.querySelectorAll("nav .nav-label").forEach((h) => {
    h.hidden = ![...document.querySelectorAll(`nav a[data-sec="${h.dataset.section}"]`)].some((a) => !a.hidden);
  });
  const initials = u.full_name.replace(/^(dr\.?|prof\.?)\s+/i, "").split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase();
  const onProfile = (location.pathname.split("/").pop() || "") === "profile.html";
  box.innerHTML = `<a class="user-card ${onProfile ? "active" : ""}" href="profile.html" title="My profile"><span class="avatar">${esc(initials)}</span>
    <span class="user-name"><span>${esc(u.full_name)}</span><span class="user-role">${esc(u.role)}</span></span></a>
    <div class="user-links"><a class="btn btn-ghost btn-sm" href="profile.html">Profile</a>
    <button class="btn btn-ghost btn-sm" id="logout">Log out</button></div>`;
  document.getElementById("logout").addEventListener("click", async () => {
    try { await api.logout(); } finally { location.href = "login.html?bye=1"; }
  });
  return u;
}

renderLayout();
/** The logged-in user ({role, permissions, ...}); page scripts await it to adapt to the role. */
export const userReady = showUser();
/** True if the logged-in user has this permission (see PERMISSIONS in backend/auth.py). */
export const can = (user, perm) => !!user?.permissions?.includes(perm);
mountChat();
