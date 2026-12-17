// Evaluation page: test-set results, per-disease table, missing-answer curve and charts.
import * as api from "../api.js";
import { esc, label } from "../util.js";

const NAMES = {
  xray_only: "X-ray only", xray_symptoms: "X-ray + symptoms (this system)",
  xray_shuffled: "X-ray + shuffled symptoms (control)", symptoms_only: "Symptoms only",
  perturbed_table: "X-ray + symptoms from a ±30% perturbed table",
};

(async () => {
  const el = document.getElementById("metrics");
  let m;
  try { m = await api.getMetrics(); } catch (e) { el.innerHTML = `<div class="error">${esc(e.message)}</div>`; return; }
  const t = m.test, c = t.conditions, g = t.gain_xray_symptoms_minus_xray_only;
  const ci = (x) => `${x[0].toFixed(3)}–${x[1].toFixed(3)}`;
  const a = c.xray_only.per_class_auroc, b = c.xray_symptoms.per_class_auroc;
  const order = Object.keys(a).sort((x, y) => (b[y] - a[y]) - (b[x] - a[x]));
  el.innerHTML = `
    <div class="kpis">
      <div class="kpi"><div class="v">${c.xray_only.macro_auroc.toFixed(3)}</div><div class="l">X-ray only · macro AUROC</div></div>
      <div class="kpi"><div class="v" style="color:var(--final)">${c.xray_symptoms.macro_auroc.toFixed(3)}</div><div class="l">X-ray + symptoms · macro AUROC</div></div>
      <div class="kpi"><div class="v" style="color:var(--good)">+${g.macro_auroc.toFixed(3)}</div><div class="l">Gain (95% CI +${g.ci95[0].toFixed(3)} to +${g.ci95[1].toFixed(3)})</div></div>
      <div class="kpi"><div class="v">${t.test_images.toLocaleString()}</div><div class="l">Test images (${t.test_patients.toLocaleString()} patients), never trained on</div></div>
    </div>
    <div class="grid-2">
      <div class="card">
        <h2>Main comparison (held-out test set)</h2>
        <table><thead><tr><th>Condition</th><th>Macro AUROC</th><th>95% CI</th><th>Top-1</th><th>Top-3</th></tr></thead><tbody>
        ${Object.entries(NAMES).map(([k, n]) => `<tr><td>${n}</td><td><b>${c[k].macro_auroc.toFixed(3)}</b></td><td class="muted">${ci(c[k].macro_auroc_ci95)}</td>
          <td>${(c[k].top1_hit * 100).toFixed(1)}%</td><td>${(c[k].top3_hit * 100).toFixed(1)}%</td></tr>`).join("")}
        </tbody></table>
        <div class="hint">AUROC: 0.5 = guessing, 1.0 = perfect. Top-1: the first-ranked disease is one of the true labels.
          95% CIs from a patient-level bootstrap (${t.bootstrap_resamples} resamples). Symptoms are simulated from the true labels,
          so the gain shows the method works, not clinical accuracy on real patients.</div>
      </div>
      <div class="card"><img class="figure" src="${api.figureUrl("auroc_by_condition.png")}" alt="AUROC by condition chart"></div>
      <div class="card">
        <h2>Per-disease AUROC</h2>
        <table><thead><tr><th>Disease</th><th>X-ray only</th><th>+ symptoms</th><th>Gain</th></tr></thead><tbody>
        ${order.map((d) => `<tr><td>${esc(label(d))}</td><td>${a[d].toFixed(3)}</td><td><b>${b[d].toFixed(3)}</b></td>
          <td style="color:var(--good)">+${(b[d] - a[d]).toFixed(3)}</td></tr>`).join("")}
        </tbody></table>
      </div>
      <div class="card"><img class="figure" src="${api.figureUrl("auroc_per_disease.png")}" alt="Per-disease AUROC chart"></div>
      <div class="card">
        <h2>When symptom answers are missing</h2>
        <table><thead><tr><th>Answers unknown</th><th>Macro AUROC</th></tr></thead><tbody>
        ${t.missing_symptom_curve.map((r) => `<tr><td>${(r.missing_rate * 100).toFixed(0)}%</td><td>${r.macro_auroc.toFixed(3)}</td></tr>`).join("")}
        </tbody></table>
        <div class="hint">Accuracy falls smoothly towards X-ray-only as answers go missing; partial answers still help.</div>
      </div>
      <div class="card"><img class="figure" src="${api.figureUrl("missing_symptoms_curve.png")}" alt="Missing symptom curve"></div>
      ${m.normal ? normalCard(m.normal) : ""}
      <div class="card span-2">
        <h2>Model selection (validation data only)</h2>
        <p class="muted">X-ray model: <b>${esc(m.image_training?.model || "")}</b>${m.image_training?.image_size ? `, ${m.image_training.image_size}px` : ""},
          best validation macro AUROC ${m.image_training ? m.image_training.best_val_macro_auroc.toFixed(3) : "—"} at epoch ${m.image_training?.best_epoch ?? "—"}.
          Fusion model chosen by 5-fold patient-grouped cross-validation:
          ${m.fusion ? Object.entries(m.fusion.cv_macro_auroc).map(([k, v]) => `${k.replaceAll("_", " ")} ${v.toFixed(3)}`).join(" · ") : "—"}.</p>
      </div>
    </div>`;
})();

// Normal vs abnormal: "is there any finding at all?" (models/normal_metrics.json, ml/train_normal.py)
function normalCard(n) {
  const t = n.test, f = (x) => x.toFixed(3), pc = (x) => `${(x * 100).toFixed(0)}%`;
  const ci = (x) => `${f(x[0])}–${f(x[1])}`;
  return `<div class="card span-2">
    <h2>Normal vs abnormal X-ray</h2>
    <p class="muted">Added after the first version could not recognise a healthy chest: ${n.pool_normal.toLocaleString()} NIH "No Finding"
      X-rays train a small layer on top of the (unchanged) X-ray model. Test: ${n.test_images.toLocaleString()} images
      (${n.test_normal} normal) from the same patient-ID range, so normal and abnormal scans come from the same era.</p>
    <table><thead><tr><th>Condition</th><th>AUROC</th><th>95% CI</th><th>Normal correctly called normal</th><th>Abnormal correctly called abnormal</th></tr></thead><tbody>
      <tr><td>X-ray only</td><td><b>${f(t.xray_only.auroc)}</b></td><td class="muted">${ci(t.xray_only.ci95)}</td>
        <td>${pc(t.xray_only.sensitivity_normal)}</td><td>${pc(t.xray_only.specificity_normal)}</td></tr>
      <tr><td>X-ray + symptoms</td><td><b>${f(t.xray_symptoms.auroc)}</b></td><td class="muted">${ci(t.xray_symptoms.ci95)}</td>
        <td>${pc(t.xray_symptoms.sensitivity_normal)}</td><td>${pc(t.xray_symptoms.specificity_normal)}</td></tr>
      <tr><td>X-ray + shuffled symptoms (control)</td><td>${f(t.xray_shuffled_symptoms.auroc)}</td><td></td><td></td><td></td></tr>
      <tr><td>Symptoms only</td><td>${f(t.symptoms_only.auroc)}</td><td></td><td></td><td></td></tr>
    </tbody></table>
    <div class="hint">Gain from symptoms ${t.gain.auroc >= 0 ? "+" : ""}${f(t.gain.auroc)} (95% CI ${f(t.gain.ci95[0])} to ${f(t.gain.ci95[1])}).
      Rates at a 50% cut-off. NIH "No Finding" labels were text-mined from reports and are noisy, which limits every model on this task.</div>
  </div>`;
}
