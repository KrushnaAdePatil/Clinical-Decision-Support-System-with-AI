// Step 1 · Intake: X-ray and patient details. Mounted once; keeps its inputs when you come back.
// ctx.start({file, sample, patient}) runs the X-ray model and moves to step 2.
import { esc } from "../util.js";
import { mountXrayInput } from "../components/xray-input.js";

export function mount(el, ctx) {
  el.innerHTML = `
    <div class="intake">
      <div class="viewer">
        <div class="viewer-bar"><span><b>Chest X-ray</b> · adult, frontal (PA or AP)</span></div>
        <div data-role="xray"></div>
      </div>
      <div class="card">
        <div class="form-section">
          <h2>Patient</h2>
          <p class="hint">Optional. Stored with the case for the worklist; the models do not use it.</p>
          <label>Name or ID <input data-role="name" type="text" maxlength="120" placeholder="e.g. MRN or initials"></label>
          <div class="row">
            <label>Age <input data-role="age" type="number" min="1" max="119"></label>
            <label>Sex <select data-role="sex"><option value="">Not given</option><option value="F">Female</option><option value="M">Male</option></select></label>
          </div>
        </div>
        <div class="form-section">
          <h2>Clinical notes</h2>
          <label style="margin-top:.4rem">Presenting complaint, history <textarea data-role="history" maxlength="2000" rows="4"></textarea></label>
        </div>
        <div class="callout" data-role="newcase" hidden>Reading an X-ray starts a <b>new case</b>. The current case stays saved in the Worklist.</div>
        <div class="actions"><span class="hint" style="margin:0">Next, the X-ray model reads the image on its own.</span>
          <button class="btn btn-primary btn-lg" data-role="go">Read X-ray →</button></div>
        <div data-role="error"></div>
      </div>
    </div>`;
  const $ = (r) => el.querySelector(`[data-role="${r}"]`);
  const xray = mountXrayInput($("xray"), () => { $("error").innerHTML = ""; });

  $("go").addEventListener("click", async () => {
    const { file, sample } = xray.get();
    if (!file && !sample) { $("error").innerHTML = '<div class="error">Upload a chest X-ray or choose an example first.</div>'; return; }
    const btn = $("go");
    btn.disabled = true;
    btn.innerHTML = '<span class="spinner"></span>Reading X-ray…';
    try {
      await ctx.start({ file, sample, patient: { name: $("name").value, age: $("age").value, sex: $("sex").value, history: $("history").value } });
    } catch (e) {
      $("error").innerHTML = `<div class="error">${esc(e.message)}</div>`;
    } finally {
      btn.disabled = false;
      btn.textContent = "Read X-ray →";
    }
  });

  return { onShow: () => { $("newcase").hidden = !ctx.state.result; } };
}
