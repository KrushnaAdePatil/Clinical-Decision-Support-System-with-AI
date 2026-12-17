// Project guide chatbot: a button in the bottom-right corner of every page (mounted by layout.js).
// Answers come from the backend (backend/chatbot.py): a curated knowledge base, offline, no invented answers.
// On a case page (index.html?case=CX-...) it can also explain that case.
import * as api from "../api.js";
import { esc, caseIdFromRef } from "../util.js";

const currentCaseId = () => caseIdFromRef(new URLSearchParams(location.search).get("case"));

export function mountChat() {
  const root = document.createElement("div");
  root.className = "chat no-print";
  root.innerHTML = `
    <button class="chat-fab" aria-label="Ask about this project" title="Ask about this project">
      <span class="chat-fab-icon">?</span><span class="chat-fab-text">Ask the guide</span></button>
    <section class="chat-panel" hidden aria-label="Project guide chat">
      <header class="chat-head"><div><b>Project guide</b><div class="dim" style="font-size:.72rem">Answers from the project's own documentation · offline</div></div>
        <button class="btn btn-ghost chat-close" aria-label="Close">✕</button></header>
      <div class="chat-log" aria-live="polite"></div>
      <div class="chat-chips"></div>
      <form class="chat-form"><input type="text" maxlength="500" placeholder="Ask about the project or this case…" aria-label="Your question">
        <button class="btn btn-primary" type="submit">Send</button></form>
    </section>`;
  document.body.appendChild(root);
  const $ = (s) => root.querySelector(s);
  const log = $(".chat-log"), chips = $(".chat-chips"), input = $(".chat-form input");
  let started = false;

  const scroll = () => { log.scrollTop = log.scrollHeight; };
  const add = (who, html) => {
    const div = document.createElement("div");
    div.className = `msg ${who}`;
    div.innerHTML = html;
    log.appendChild(div);
    scroll();
    return div;
  };
  const setChips = (items) => {
    chips.innerHTML = items.map((q) => `<button class="chip-q">${esc(q)}</button>`).join("");
    chips.querySelectorAll(".chip-q").forEach((b) => b.addEventListener("click", () => ask(b.textContent)));
  };

  async function ask(text) {
    text = text.trim();
    if (!text) return;
    add("user", esc(text));
    input.value = "";
    const pending = add("bot", '<span class="spinner"></span>');
    try {
      const r = await api.chat(text, currentCaseId());
      pending.innerHTML = r.answer + (r.source === "case" ? '<div class="msg-src">from this case\'s result</div>' : "");
      setChips(r.related.map((x) => x.question));
    } catch (e) {
      pending.innerHTML = `<span class="down">${esc(e.message)}</span>`;
    }
    scroll();
  }

  async function open() {
    $(".chat-panel").hidden = false;
    $(".chat-fab").hidden = true;
    input.focus();
    if (started) return;
    started = true;
    const onCase = currentCaseId() !== null;
    add("bot", `Hi! I can explain how this chest X-ray + symptom decision support system works: data, models, results,
      explanations, novelty and limitations.${onCase ? " I can also explain <b>the case on this page</b>." : ""} What would you like to know?`);
    try { setChips((await api.chatSuggestions(onCase)).suggestions); } catch { /* chips are optional */ }
  }

  $(".chat-fab").addEventListener("click", open);
  $(".chat-close").addEventListener("click", () => { $(".chat-panel").hidden = true; $(".chat-fab").hidden = false; });
  $(".chat-form").addEventListener("submit", (e) => { e.preventDefault(); ask(input.value); });
}
