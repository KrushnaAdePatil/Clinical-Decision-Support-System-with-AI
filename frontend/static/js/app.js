// Chest Disease Assessment CDSS - Client Application Logic

document.addEventListener("DOMContentLoaded", () => {
  initSymptoms();
  initSampleImages();
  initDropzone();
  initPipelineRunner();
  initClinicianReview();
  initChatCopilot();
  initCaseModal();

  // Page-specific initializers
  if (window.location.pathname === "/xai") {
    initXaiStudio();
  } else if (window.location.pathname === "/cases") {
    initCasesArchive();
  } else if (window.location.pathname === "/metrics") {
    loadMetricsPage();
  }
});

let selectedSamplePath = null;
let uploadedFile = null;
let currentCaseId = null;

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

// ------------------------------------------------------------------
// 1. Symptom Selector
// ------------------------------------------------------------------
function initSymptoms() {
  const container = document.getElementById("symptomContainer");
  if (!container) return;

  container.addEventListener("click", (e) => {
    const chip = e.target.closest(".symptom-chip");
    if (chip) {
      chip.classList.toggle("selected");
    }
  });
}

function getSelectedSymptoms() {
  const chips = document.querySelectorAll(".symptom-chip.selected");
  return Array.from(chips).map((c) => c.dataset.symptom);
}

// ------------------------------------------------------------------
// 2. Load Sample Test Images (1-Click Test)
// ------------------------------------------------------------------
async function initSampleImages() {
  const grid = document.getElementById("sampleImagesGrid");
  if (!grid) return;

  try {
    const res = await fetch("/api/sample-images");
    const data = await res.json();

    if (data.ok && data.samples.length > 0) {
      grid.innerHTML = "";
      data.samples.forEach((sample, idx) => {
        const card = document.createElement("div");
        card.className = "sample-card" + (idx === 0 ? " active" : "");
        card.dataset.path = sample.path;
        card.innerHTML = `
          <img src="/api/sample-image-file?path=${encodeURIComponent(sample.path)}" alt="${escapeHtml(sample.class_name)}">
          <span>${escapeHtml(sample.class_name)}</span>
        `;

        card.addEventListener("click", () => {
          document.querySelectorAll(".sample-card").forEach((c) => c.classList.remove("active"));
          card.classList.add("active");
          selectedSamplePath = sample.path;
          uploadedFile = null;
          const fileInput = document.getElementById("fileInput");
          if (fileInput) fileInput.value = "";
          const badge = document.getElementById("filePreviewBadge");
          if (badge) badge.style.display = "none";
        });

        grid.appendChild(card);
      });

      selectedSamplePath = data.samples[0].path;
    } else {
      grid.innerHTML = `<div style="grid-column: span 3; text-align: center; color: #64748b; font-size: 0.8rem;">No test studies found in Dataset/XRays/test.</div>`;
    }
  } catch (err) {
    console.warn("Could not load sample images:", err);
  }
}

// ------------------------------------------------------------------
// 3. Dropzone & File Upload
// ------------------------------------------------------------------
function initDropzone() {
  const dropzone = document.getElementById("dropzone");
  const fileInput = document.getElementById("fileInput");
  const fileBadge = document.getElementById("filePreviewBadge");
  const fileName = document.getElementById("fileName");
  const clearBtn = document.getElementById("clearFile");

  if (!dropzone || !fileInput) return;

  dropzone.addEventListener("click", () => fileInput.click());

  dropzone.addEventListener("dragover", (e) => {
    e.preventDefault();
    dropzone.classList.add("dragover");
  });

  dropzone.addEventListener("dragleave", () => dropzone.classList.remove("dragover"));

  dropzone.addEventListener("drop", (e) => {
    e.preventDefault();
    dropzone.classList.remove("dragover");
    if (e.dataTransfer.files.length > 0) {
      handleFileSelected(e.dataTransfer.files[0]);
    }
  });

  fileInput.addEventListener("change", (e) => {
    if (e.target.files.length > 0) {
      handleFileSelected(e.target.files[0]);
    }
  });

  if (clearBtn) {
    clearBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      uploadedFile = null;
      fileInput.value = "";
      if (fileBadge) fileBadge.style.display = "none";
      // Re-activate first sample card if available
      const firstSample = document.querySelector(".sample-card");
      if (firstSample) {
        firstSample.classList.add("active");
        selectedSamplePath = firstSample.dataset.path;
      }
    });
  }

  function handleFileSelected(file) {
    uploadedFile = file;
    selectedSamplePath = null;
    document.querySelectorAll(".sample-card").forEach((c) => c.classList.remove("active"));
    if (fileBadge && fileName) {
      fileName.textContent = file.name;
      fileBadge.style.display = "flex";
    }
  }
}

// ------------------------------------------------------------------
// 4. Execute Pipeline Runner
// ------------------------------------------------------------------
function initPipelineRunner() {
  const btn = document.getElementById("runPipelineBtn");
  if (!btn) return;

  btn.addEventListener("click", async () => {
    const originalText = btn.innerHTML;
    btn.innerHTML = `<span class="pulse-dot" style="background-color: #fff;"></span> Analyzing CXR & Computing Grad-CAM / LIME / SHAP...`;
    btn.disabled = true;

    try {
      const formData = new FormData();
      formData.append("patient_name", document.getElementById("patientName")?.value || "Anonymous Patient");
      formData.append("patient_age", document.getElementById("patientAge")?.value || "55");
      formData.append("patient_sex", document.getElementById("patientSex")?.value || "M");
      formData.append("clinical_history", document.getElementById("clinicalHistory")?.value || "");
      formData.append("symptoms", getSelectedSymptoms().join(","));

      if (uploadedFile) {
        formData.append("image", uploadedFile);
      } else if (selectedSamplePath) {
        formData.append("sample_key", selectedSamplePath);
      }

      const res = await fetch("/api/predict", {
        method: "POST",
        body: formData,
      });

      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.detail || "Diagnostic pipeline execution failed.");
      }

      try {
        sessionStorage.setItem("activeCaseId", String(data.case_id));
      } catch (storageErr) {
        console.warn("Could not save activeCaseId to sessionStorage:", storageErr);
      }
      currentCaseId = data.case_id;

      renderAssessmentResults(data);
    } catch (err) {
      alert("Error executing pipeline: " + err.message);
    } finally {
      btn.innerHTML = originalText;
      btn.disabled = false;
      if (window.lucide) lucide.createIcons();
    }
  });
}

function renderAssessmentResults(data) {
  const placeholder = document.getElementById("resultsPlaceholder");
  const container = document.getElementById("resultsContainer");

  if (placeholder) placeholder.style.display = "none";
  if (container) {
    container.style.display = "block";
    container.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  document.getElementById("caseRefDisplay").textContent = data.case_ref;
  document.getElementById("leadDiagnosisDisplay").textContent = data.top_diagnosis;
  document.getElementById("leadConfidenceDisplay").textContent = `${data.confidence}%`;
  document.getElementById("visionConfidenceDisplay").textContent = `${data.vision_confidence}%`;
  document.getElementById("alignmentScoreDisplay").textContent = `Alignment: ${data.alignment_score}`;

  const rawImg = document.getElementById("rawImagePreview");
  const gradcamImg = document.getElementById("gradcamImagePreview");
  if (rawImg) rawImg.src = data.image_b64;
  if (gradcamImg) gradcamImg.src = data.gradcam_b64;

  // Differential Diagnoses
  const diffContainer = document.getElementById("differentialContainer");
  if (diffContainer) {
    diffContainer.innerHTML = "";
    const sorted = Object.entries(data.predictions)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5);

    sorted.forEach(([disease, prob]) => {
      const pct = (prob * 100).toFixed(1);
      const isTop = disease === data.top_diagnosis;
      const row = document.createElement("div");
      row.style.marginBottom = "0.75rem";
      row.innerHTML = `
        <div style="display: flex; justify-content: space-between; font-size: 0.8rem; margin-bottom: 0.2rem;">
          <span style="font-weight: ${isTop ? "700" : "500"}; color: ${isTop ? "#38bdf8" : "#cbd5e1"};">${escapeHtml(disease)}</span>
          <span style="font-weight: 600; color: ${isTop ? "#38bdf8" : "#94a3b8"};">${pct}%</span>
        </div>
        <div class="prob-meter">
          <div class="prob-fill" style="width: ${pct}%; background: ${isTop ? "linear-gradient(90deg, #0284c7, #06b6d4)" : "#334155"};"></div>
        </div>
      `;
      diffContainer.appendChild(row);
    });
  }

  // Counterfactuals Table
  const cfTable = document.getElementById("counterfactualsTable");
  if (cfTable) {
    cfTable.innerHTML = "";
    if (data.counterfactuals && data.counterfactuals.length > 0) {
      data.counterfactuals.forEach((cf) => {
        const tr = document.createElement("tr");
        const deltaColor = cf.delta_points < 0 ? "#10b981" : "#f43f5e";
        tr.innerHTML = `
          <td style="font-weight: 600; color: #f8fafc;">${escapeHtml(cf.removed_symptom)}</td>
          <td>${cf.probability_after}% (${escapeHtml(cf.lead_after)})</td>
          <td style="color: ${deltaColor}; font-weight: 600;">${cf.delta_points > 0 ? "+" : ""}${cf.delta_points} pts</td>
        `;
        cfTable.appendChild(tr);
      });
    } else {
      cfTable.innerHTML = `<tr><td colspan="3" style="text-align: center; color: #64748b;">No symptoms selected; baseline vision inference applied.</td></tr>`;
    }
  }

  // Recommendations
  const recList = document.getElementById("recommendationsList");
  if (recList) {
    recList.innerHTML = "";
    data.recommendations.forEach((r) => {
      const badgeClass =
        r.urgency === "URGENT" ? "urgency-urgent" : r.urgency === "PRIORITY" ? "urgency-priority" : "urgency-routine";
      const item = document.createElement("div");
      item.className = "workup-item";
      item.innerHTML = `
        <span class="urgency-badge ${badgeClass}">${escapeHtml(r.urgency)}</span>
        <div>
          <div style="font-weight: 600; font-size: 0.85rem; color: #f8fafc;">${escapeHtml(r.test)}</div>
          <div style="font-size: 0.775rem; color: #94a3b8; margin-top: 0.15rem;">${escapeHtml(r.rationale)}</div>
        </div>
      `;
      recList.appendChild(item);
    });
  }

  // Reset Review Badge & notes
  const reviewBadge = document.getElementById("reviewBadge");
  if (reviewBadge) {
    reviewBadge.className = "status-badge";
    reviewBadge.style.cssText = "background: rgba(245, 158, 11, 0.15); color: #f59e0b; border-color: rgba(245, 158, 11, 0.3);";
    reviewBadge.textContent = "Status: Pending Review";
  }
  const notesEl = document.getElementById("clinicianNotes");
  if (notesEl) notesEl.value = "";

  if (window.lucide) lucide.createIcons();
}

// ------------------------------------------------------------------
// 5. Clinician Review Sign-Off
// ------------------------------------------------------------------
function initClinicianReview() {
  const confirmBtn = document.getElementById("confirmCaseBtn");
  const adjustBtn = document.getElementById("adjustCaseBtn");
  const printBtn = document.getElementById("printReportBtn");

  if (confirmBtn) confirmBtn.addEventListener("click", () => submitReview("confirmed"));
  if (adjustBtn) adjustBtn.addEventListener("click", () => submitReview("adjusted"));
  if (printBtn) printBtn.addEventListener("click", () => window.print());

  async function submitReview(status) {
    if (!currentCaseId) {
      alert("Please execute a case assessment first.");
      return;
    }

    const notes = document.getElementById("clinicianNotes")?.value || "";
    try {
      const res = await fetch(`/api/cases/${currentCaseId}/review`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status, notes }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.detail || "Could not save review.");
      }

      const badge = document.getElementById("reviewBadge");
      if (badge) {
        badge.style.cssText =
          status === "confirmed"
            ? "background: rgba(16, 185, 129, 0.15); color: #10b981; border-color: rgba(16, 185, 129, 0.3);"
            : "background: rgba(2, 132, 199, 0.15); color: #38bdf8; border-color: rgba(2, 132, 199, 0.3);";
        badge.textContent = status === "confirmed" ? "Status: Confirmed by Clinician" : "Status: Adjusted by Clinician";
      }
      alert(`Case ${status.toUpperCase()} recorded in SQLite database.`);
    } catch (err) {
      alert("Error saving review: " + err.message);
    }
  }
}

// ------------------------------------------------------------------
// 6. XAI Studio Loader (supports active case + DB archive fallback)
// ------------------------------------------------------------------
async function initXaiStudio() {
  const refreshBtn = document.getElementById("refreshXaiBtn");
  const caseSelect = document.getElementById("xaiCaseSelect");

  if (refreshBtn) {
    refreshBtn.addEventListener("click", () => loadXaiStudioData());
  }

  if (caseSelect) {
    caseSelect.addEventListener("change", async () => {
      const id = caseSelect.value;
      if (!id) return;
      await fetchAndRenderXaiCase(id);
    });
  }

  await loadXaiStudioData();
}

async function loadXaiStudioData() {
  const caseSelect = document.getElementById("xaiCaseSelect");

  // Populate case selector dropdown from SQLite archive
  try {
    const res = await fetch("/api/cases");
    const listData = await res.json();
    if (listData.ok && listData.cases.length > 0 && caseSelect) {
      caseSelect.innerHTML = "";
      listData.cases.forEach((c) => {
        const opt = document.createElement("option");
        opt.value = c.id;
        opt.textContent = `${c.case_ref} · ${c.top_diagnosis} (${(c.confidence * 100).toFixed(1)}%)`;
        caseSelect.appendChild(opt);
      });
      caseSelect.style.display = "block";
    }
  } catch (err) {
    console.warn("Could not fetch cases list for XAI Studio:", err);
  }

  // Prefer sessionStorage activeCaseId if present, otherwise load latest DB case
  let activeCaseId = null;
  try {
    activeCaseId = sessionStorage.getItem("activeCaseId");
  } catch {
    activeCaseId = null;
  }

  if (activeCaseId) {
    if (caseSelect) caseSelect.value = activeCaseId;
    await fetchAndRenderXaiCase(activeCaseId);
    return;
  }

  if (caseSelect && caseSelect.options.length > 0) {
    await fetchAndRenderXaiCase(caseSelect.options[0].value);
  }
}

async function fetchAndRenderXaiCase(caseId) {
  try {
    const res = await fetch(`/api/cases/${caseId}`);
    const payload = await res.json();
    if (res.ok && payload.ok) {
      const c = payload.case;
      renderXaiStudio({
        case_ref: c.case_ref,
        top_diagnosis: c.top_diagnosis,
        confidence: (c.confidence * 100).toFixed(1),
        gradcam_b64: c.gradcam_b64,
        lime_b64: c.lime_b64,
        shap_features: c.shap_features,
      });
    }
  } catch (err) {
    console.warn("Could not load case for XAI Studio:", err);
  }
}

function renderXaiStudio(data) {
  const metaEl = document.getElementById("xaiActiveMeta");
  const gradcamImg = document.getElementById("xaiGradcamImg");
  const gradcamEmpty = document.getElementById("xaiGradcamEmpty");
  const limeImg = document.getElementById("xaiLimeImg");
  const limeEmpty = document.getElementById("xaiLimeEmpty");
  const shapContainer = document.getElementById("xaiShapContainer");

  if (metaEl && data.case_ref) {
    metaEl.textContent = `| Active Case: ${data.case_ref} (${data.top_diagnosis} · ${data.confidence}%)`;
  }

  if (gradcamImg && data.gradcam_b64) {
    gradcamImg.src = data.gradcam_b64;
    gradcamImg.style.display = "block";
    if (gradcamEmpty) gradcamEmpty.style.display = "none";
  }

  if (limeImg && data.lime_b64) {
    limeImg.src = data.lime_b64;
    limeImg.style.display = "block";
    if (limeEmpty) limeEmpty.style.display = "none";
  }

  if (shapContainer && data.shap_features) {
    shapContainer.innerHTML = "";
    data.shap_features.forEach((feat) => {
      const isPos = feat.value >= 0;
      const widthPct = Math.min(100, Math.abs(feat.value) * 140);
      const row = document.createElement("div");
      row.style.cssText = "background: #0b1320; padding: 0.5rem 0.75rem; border-radius: 6px;";
      row.innerHTML = `
        <div style="display: flex; justify-content: space-between; font-size: 0.75rem; margin-bottom: 0.2rem;">
          <span style="color: #f8fafc; font-weight: 500;">${escapeHtml(feat.feature)}</span>
          <span style="font-weight: 600; color: ${isPos ? "#10b981" : "#f43f5e"};">${isPos ? "+" : ""}${feat.value}</span>
        </div>
        <div style="height: 4px; background: #1e293b; border-radius: 2px;">
          <div style="height: 100%; width: ${widthPct}%; background: ${isPos ? "#10b981" : "#f43f5e"}; border-radius: 2px;"></div>
        </div>
      `;
      shapContainer.appendChild(row);
    });
  }
}

// ------------------------------------------------------------------
// 7. Case Archive Loader & Modal
// ------------------------------------------------------------------
function initCasesArchive() {
  const refreshBtn = document.getElementById("refreshCasesBtn");
  if (refreshBtn) {
    refreshBtn.addEventListener("click", loadCasesArchive);
  }
  loadCasesArchive();
}

async function loadCasesArchive() {
  const tbody = document.getElementById("casesTableBody");
  if (!tbody) return;

  try {
    const res = await fetch("/api/cases");
    const data = await res.json();

    if (data.ok && data.cases.length > 0) {
      tbody.innerHTML = "";
      data.cases.forEach((c) => {
        const tr = document.createElement("tr");
        const statusColor =
          c.review_status === "confirmed" ? "#10b981" : c.review_status === "adjusted" ? "#38bdf8" : "#f59e0b";
        tr.innerHTML = `
          <td style="font-weight: 700; color: #38bdf8;">${escapeHtml(c.case_ref)}</td>
          <td>${escapeHtml(c.patient_name)}</td>
          <td>${c.patient_age}y / ${escapeHtml(c.patient_sex)}</td>
          <td style="font-weight: 600;">${escapeHtml(c.top_diagnosis)}</td>
          <td>${(c.confidence * 100).toFixed(1)}%</td>
          <td><span style="color: ${statusColor}; font-weight: 600; text-transform: capitalize;">● ${escapeHtml(c.review_status)}</span></td>
          <td style="color: #64748b; font-size: 0.8rem;">${escapeHtml(c.created_at)}</td>
          <td>
            <button class="btn btn-secondary" style="padding: 0.25rem 0.6rem; font-size: 0.75rem; width: auto;" onclick="openCaseModal(${Number(c.id)})">
              View
            </button>
          </td>
        `;
        tbody.appendChild(tr);
      });
    } else {
      tbody.innerHTML = `<tr><td colspan="8" style="text-align: center; color: #64748b; padding: 2rem;">No case records found. Run an assessment to create records.</td></tr>`;
    }
  } catch (err) {
    tbody.innerHTML = `<tr><td colspan="8" style="text-align: center; color: #f43f5e; padding: 2rem;">Error loading cases: ${escapeHtml(err.message)}</td></tr>`;
  }
}

function initCaseModal() {
  const modal = document.getElementById("caseModal");
  const closeModalBtn = document.getElementById("closeModalBtn");
  if (!modal) return;

  if (closeModalBtn) {
    closeModalBtn.addEventListener("click", () => {
      modal.style.display = "none";
    });
  }

  modal.addEventListener("click", (e) => {
    if (e.target === modal) {
      modal.style.display = "none";
    }
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && modal.style.display === "flex") {
      modal.style.display = "none";
    }
  });
}

window.openCaseModal = async function (caseId) {
  const modal = document.getElementById("caseModal");
  const modalBody = document.getElementById("modalBody");
  const modalRef = document.getElementById("modalCaseRef");

  try {
    const res = await fetch(`/api/cases/${caseId}`);
    const data = await res.json();
    if (!res.ok || !data.ok) throw new Error(data.detail || "Case not found");

    const c = data.case;
    const recsHtml = (c.recommendations || [])
      .map(
        (r) =>
          `<div style="margin-bottom: 0.35rem;"><strong style="color:#38bdf8;">[${escapeHtml(r.urgency)}]</strong> ${escapeHtml(r.test)} — <span style="color:#94a3b8;">${escapeHtml(r.rationale)}</span></div>`
      )
      .join("");

    modalRef.textContent = `Case ${c.case_ref} — ${c.patient_name}`;
    modalBody.innerHTML = `
      <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 1rem; margin-bottom: 1rem;">
        <div>
          <div style="font-size: 0.8rem; color: #94a3b8;">Patient Demographics</div>
          <div style="font-weight: 600; color: #f8fafc;">${c.patient_age} y / ${escapeHtml(c.patient_sex)}</div>
          <div style="font-size: 0.8rem; color: #94a3b8; margin-top: 0.5rem;">Reported Symptoms</div>
          <div style="font-weight: 500; color: #38bdf8;">${escapeHtml(c.symptoms.join(", ") || "None")}</div>
        </div>
        <div>
          <div style="font-size: 0.8rem; color: #94a3b8;">Primary Diagnosis</div>
          <div style="font-size: 1.25rem; font-weight: 700; color: #38bdf8;">${escapeHtml(c.top_diagnosis)} (${(c.confidence * 100).toFixed(1)}%)</div>
          <div style="font-size: 0.8rem; color: #94a3b8; margin-top: 0.5rem;">Sign-Off Status</div>
          <div style="font-weight: 600; text-transform: capitalize;">${escapeHtml(c.review_status)}</div>
        </div>
      </div>

      <div class="image-comparator" style="margin-bottom: 1rem;">
        <div class="img-container">
          <img src="${c.gradcam_b64}" style="max-height: 240px;" alt="Grad-CAM">
          <div class="img-label">Grad-CAM</div>
        </div>
        <div class="img-container">
          <img src="${c.lime_b64}" style="max-height: 240px;" alt="LIME">
          <div class="img-label">LIME Superpixels</div>
        </div>
      </div>

      ${recsHtml ? `<div style="background: #0b1320; padding: 0.75rem; border-radius: 6px; font-size: 0.78rem; margin-bottom: 0.75rem;">${recsHtml}</div>` : ""}

      <div style="background: #0b1320; padding: 0.75rem; border-radius: 6px; font-size: 0.8rem;">
        <strong>Clinician Notes:</strong> ${escapeHtml(c.clinician_notes || "No notes recorded.")}
      </div>
    `;

    modal.style.display = "flex";
  } catch (err) {
    alert(err.message);
  }
};

// ------------------------------------------------------------------
// 8. Model Metrics Loader
// ------------------------------------------------------------------
async function loadMetricsPage() {
  try {
    const res = await fetch("/api/metrics");
    const data = await res.json();

    if (data.ok) {
      const m = data.metrics;
      document.getElementById("statAccuracy").textContent = `${m.overall_accuracy}%`;
      document.getElementById("statClasses").textContent = m.classes.length;
      document.getElementById("statTrainSamples").textContent = m.total_train_samples;
      document.getElementById("statTestSamples").textContent = m.total_test_samples;
      document.getElementById("trainedDateBadge").textContent = `Trained: ${m.trained_date}`;

      const tbody = document.getElementById("metricsTableBody");
      if (tbody && m.classification_report) {
        tbody.innerHTML = "";
        m.classes.forEach((cls) => {
          const stats = m.classification_report[cls] || {};
          const tr = document.createElement("tr");
          tr.innerHTML = `
            <td style="font-weight: 600; color: #f8fafc;">${escapeHtml(cls)}</td>
            <td>${((stats.precision || 0) * 100).toFixed(1)}%</td>
            <td>${((stats.recall || 0) * 100).toFixed(1)}%</td>
            <td style="font-weight: 600; color: #38bdf8;">${((stats["f1-score"] || 0) * 100).toFixed(1)}%</td>
            <td>${stats.support || 0}</td>
          `;
          tbody.appendChild(tr);
        });
      }

      const epochList = document.getElementById("epochList");
      if (epochList && m.history) {
        epochList.innerHTML = "";
        m.history.train_loss.forEach((tLoss, i) => {
          const testLoss = m.history.test_loss[i];
          const testAcc = m.history.test_accuracy[i];
          const row = document.createElement("div");
          row.style.cssText = "background: #0b1320; padding: 0.65rem 0.85rem; border-radius: 6px; display: flex; justify-content: space-between; font-size: 0.8rem;";
          row.innerHTML = `
            <span style="font-weight: 600; color: #38bdf8;">Epoch ${i + 1}</span>
            <span>Train Loss: <strong>${tLoss}</strong></span>
            <span>Test Loss: <strong>${testLoss}</strong></span>
            <span style="color: #10b981; font-weight: 600;">Acc: ${testAcc}%</span>
          `;
          epochList.appendChild(row);
        });
      }
    }
  } catch (err) {
    console.warn("Could not load metrics:", err);
  }
}

// ------------------------------------------------------------------
// 9. Floating Clinical Copilot Chat
// ------------------------------------------------------------------
function initChatCopilot() {
  const toggle = document.getElementById("chatToggle");
  const panel = document.getElementById("chatPanel");
  const close = document.getElementById("closeChat");
  const input = document.getElementById("chatInput");
  const send = document.getElementById("sendChat");
  const body = document.getElementById("chatBody");

  if (!toggle || !panel) return;

  toggle.addEventListener("click", () => panel.classList.toggle("open"));
  if (close) close.addEventListener("click", () => panel.classList.remove("open"));

  async function handleSend() {
    const text = input.value.trim();
    if (!text) return;

    const uMsg = document.createElement("div");
    uMsg.className = "chat-msg user";
    uMsg.textContent = text;
    body.appendChild(uMsg);
    input.value = "";
    body.scrollTop = body.scrollHeight;

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: text }),
      });
      const data = await res.json();

      const bMsg = document.createElement("div");
      bMsg.className = "chat-msg bot";
      bMsg.textContent = data.reply || "No reply available.";
      body.appendChild(bMsg);
      body.scrollTop = body.scrollHeight;
    } catch (err) {
      const bMsg = document.createElement("div");
      bMsg.className = "chat-msg bot";
      bMsg.textContent = "Error contacting copilot: " + err.message;
      body.appendChild(bMsg);
    }
  }

  if (send) send.addEventListener("click", handleSend);
  if (input) {
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") handleSend();
    });
  }
}
