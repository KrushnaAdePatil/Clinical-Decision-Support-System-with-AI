// Step 3 · Questions: one question at a time, best first (expected information gain).
// Yes / No / Don't know (keys Y / N / ?). "Answer all questions instead" switches to the full checklist.
// No live ranking here on purpose: the doctor takes the history first, then sees the report.
import { esc, label } from "../util.js";
import { mountSymptomForm } from "../components/symptom-form.js";

const LOW_GAIN_BITS = 0.01;

export function mount(el, ctx) {
  const s = ctx.state;
  const r = s.result;
  const total = ctx.symptoms.length;
  const answeredIds = Object.keys(r.answers).filter((k) => r.answers[k] !== null);
  const done = answeredIds.length + s.skipped.size;
  const footer = (left) => `<div class="actions">${left}
      <span class="right"><button class="btn btn-ghost" data-role="back">← First read</button>
      <button class="btn btn-primary" data-role="finish">Finish → report</button></span></div>`;

  if (s.questionMode === "all") {
    el.innerHTML = `<div class="card">
      <div class="card-head"><h2>All questions</h2><button class="btn btn-ghost" data-role="one">← One at a time</button></div>
      <div class="hint" style="margin:0 0 .6rem">Leave anything you don't know as "?".</div>
      <div data-role="form"></div>${footer('<span class="hint" data-role="status" style="margin:0"></span>')}</div>`;
    mountSymptomForm(el.querySelector('[data-role="form"]'), ctx.symptoms, r.answers, (id, value) => {
      s.skipped.delete(id);
      const st = el.querySelector('[data-role="status"]');
      st.innerHTML = '<span class="spinner"></span>Updating…';
      ctx.answer({ [id]: value }).then(() => { st.textContent = "Saved."; });
    });
    el.querySelector('[data-role="one"]').addEventListener("click", () => { s.questionMode = "one"; ctx.refresh(); });
    wireFooter();
    ctx.setKeyHandler(null);
    return;
  }

  const queue = r.next_questions.questions.filter((q) => !s.skipped.has(q.symptom));
  const q = queue[0];
  const suspects = r.next_questions.top_candidates.map((c) => esc(label(c.disease)));
  const chips = [
    ...answeredIds.map((id) => [id, r.answers[id] ? "yes" : "no"]),
    ...[...s.skipped].map((id) => [id, "don't know"]),
  ].map(([id, a]) => `<span class="chip ${a === "yes" ? "yes" : a === "no" ? "no" : ""}" data-undo="${id}" title="Click to ask again">
      <span>${esc(ctx.symptomLabel(id))}</span><span>${a} ✕</span></span>`).join("");

  el.innerHTML = `<div class="qwrap">
    <div class="qmeta"><span class="eyebrow">Question ${Math.min(done + 1, total)} of up to ${total} · most informative first</span>
      <button class="btn btn-ghost" data-role="all">Answer all questions instead</button></div>
    <div class="progress"><div style="width:${(done / total) * 100}%"></div></div>
    ${q ? `<div class="card qcard">
        <div class="eyebrow">Ask the patient</div>
        <div class="q">${esc(q.label)}?</div>
        <div class="detail">${esc(q.detail)}</div>
        ${q.info_gain_bits < LOW_GAIN_BITS ? '<div class="callout" style="text-align:left">Further questions are unlikely to change the result much. You can finish now.</div>' : ""}
        <div class="answer-btns">
          <button class="btn yes" data-a="yes">Yes <span class="kbd">Y</span></button>
          <button class="btn no" data-a="no">No <span class="kbd">N</span></button>
          <button class="btn" data-a="skip">Don't know <span class="kbd">?</span></button>
        </div>
        <div class="why">Chosen because it best tells apart the current top suspects (${suspects.join(", ")}):
          expected information gain ${q.info_gain_bits.toFixed(3)} bits.</div>
      </div>`
    : `<div class="card done-box"><h2>No more questions</h2>Every question is answered or marked "don't know".</div>`}
    <div class="answered"><span class="eyebrow">History so far${chips ? " · click to ask again" : ""}</span>
      ${chips ? `<div>${chips}</div>` : '<div class="answered-empty">No answers yet. Answers appear here as you go.</div>'}</div>
    ${footer("")}
  </div>`;

  const buttons = el.querySelectorAll("[data-a]");
  async function respond(a) {
    if (!q || [...buttons].some((b) => b.disabled)) return;
    buttons.forEach((b) => { b.disabled = true; });
    if (a === "skip") { s.skipped.add(q.symptom); ctx.refresh(); return; }
    el.querySelector(`[data-a="${a}"]`).innerHTML = '<span class="spinner"></span>';
    await ctx.answer({ [q.symptom]: a === "yes" });
    ctx.refresh();
  }
  buttons.forEach((b) => b.addEventListener("click", () => respond(b.dataset.a)));
  el.querySelectorAll("[data-undo]").forEach((c) => c.addEventListener("click", async () => {
    const id = c.dataset.undo;
    if (s.skipped.delete(id)) { ctx.refresh(); return; }
    c.innerHTML = '<span class="spinner"></span>';
    await ctx.answer({ [id]: null });
    ctx.refresh();
  }));
  el.querySelector('[data-role="all"]').addEventListener("click", () => { s.questionMode = "all"; ctx.refresh(); });
  wireFooter();
  ctx.setKeyHandler((key) => {
    const k = key.toLowerCase();
    if (k === "y") respond("yes");
    else if (k === "n") respond("no");
    else if (k === "?" || k === "u" || k === "k") respond("skip");
  });

  function wireFooter() {
    el.querySelector('[data-role="back"]').addEventListener("click", () => ctx.go(2));
    el.querySelector('[data-role="finish"]').addEventListener("click", () => ctx.go(4));
  }
}
