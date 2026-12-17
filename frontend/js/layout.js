// Header, navigation and disclaimer, shared by every page.
// Each page has <div id="app-header"></div>; this fills it in.

import { MOCK } from "./config.js";
import { mountChat } from "./components/chat-widget.js";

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
      <nav>${PAGES.map(([href, text]) => `<a href="${href}" class="${href === here ? "active" : ""}">${text}</a>`).join("")}</nav>
    </header>
    ${MOCK ? '<div class="mockbar">MOCK MODE: showing saved example data, not the real backend. Add <code>?mock=0</code> to the URL to switch off.</div>' : ""}
    <div class="disclaimer">
      Research prototype for clinician decision support, not a diagnostic device. The symptom model was trained on a
      <strong>simulated</strong> symptom cohort. The X-ray model expects an adult frontal chest X-ray; its normal-X-ray check
      is deliberately cautious and imperfect. A clinician must review every result.
    </div>`;
}

renderLayout();
mountChat();
