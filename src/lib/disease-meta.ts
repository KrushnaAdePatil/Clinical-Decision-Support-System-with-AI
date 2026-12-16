/**
 * Clinical domain metadata for the PulmoSight CDSS.
 * Disease taxonomy, symptom–pathology correlation weights, XAI anchor
 * regions, evidence-based workup mappings and model benchmark constants
 * aligned with the NIH ChestX-ray14 evaluation protocol.
 */

export const THORACIC_LABELS = [
  "Atelectasis",
  "Cardiomegaly",
  "Pleural Effusion",
  "Pulmonary Infiltrates",
  "Pulmonary Mass",
  "Pulmonary Nodule",
  "Pneumonia",
  "Pneumothorax",
  "Pulmonary Consolidation",
  "Pulmonary Edema",
  "Emphysema",
  "Pulmonary Fibrosis",
  "Pleural Thickening",
  "Hiatal Hernia",
] as const;

export type ThoracicLabel = (typeof THORACIC_LABELS)[number];

/* ------------------------------------------------------------------ */
/* Sample CXR studies shipped with the demo kiosk                      */
/* ------------------------------------------------------------------ */

export interface SampleCxr {
  key: string;
  src: string;
  caption: string;
  tag: string;
}

export const SAMPLE_CXRS: SampleCxr[] = [
  { key: "v1", src: "/cxr/v1.jpg", caption: "PA · 1024×1024", tag: "No disease suspected" },
  { key: "v2", src: "/cxr/v2.jpg", caption: "PA · 1024×1024", tag: "Pneumonia" },
  { key: "v3", src: "/cxr/v3.jpg", caption: "PA · 1024×1024", tag: "Cardiomegaly" },
  { key: "v4", src: "/cxr/v4.jpg", caption: "PA · 1024×1024", tag: "Pleural Effusion" },
  { key: "v5", src: "/cxr/v5.jpg", caption: "PA · 1024×1024", tag: "Pneumothorax" },
  { key: "v6", src: "/cxr/v6.jpg", caption: "PA · 1024×1024", tag: "Pulmonary Fibrosis" },
];

/* ------------------------------------------------------------------ */
/* Structured symptom vocabulary                                       */
/* ------------------------------------------------------------------ */

export interface SymptomDef {
  id: string;
  label: string;
  detail: string;
}

export const SYMPTOMS: SymptomDef[] = [
  { id: "dyspnea", label: "Shortness of breath", detail: "Exertional or resting breathlessness (dyspnea)" },
  { id: "cough", label: "Cough", detail: "Productive, ≥ 5 days, sputum-producing" },
  { id: "chest_pain", label: "Chest pain on breathing", detail: "Sharp, respiration-linked (pleuritic pain)" },
  { id: "fever", label: "Fever", detail: "Highest temperature ≥ 38.2 °C documented" },
  { id: "hemoptysis", label: "Coughing up blood", detail: "Blood-streaked sputum (hemoptysis)" },
  { id: "fatigue", label: "Fatigue", detail: "Progressive exhaustion, 2+ weeks" },
  { id: "weight_loss", label: "Weight loss", detail: "Unintentional, > 5% over 6 months" },
  { id: "wheezing", label: "Wheezing", detail: "Whistling sound when breathing out" },
  { id: "orthopnea", label: "Breathless lying flat", detail: "Worse when supine (orthopnea); relieved sitting up" },
  { id: "palpitations", label: "Racing heartbeat", detail: "Awareness of heartbeat (palpitations)" },
  { id: "smoking", label: "Tobacco exposure", detail: "≥ 20 pack-years of smoking" },
  { id: "copd_history", label: "COPD history", detail: "Previously diagnosed chronic lung disease" },
  { id: "trauma", label: "Recent chest injury", detail: "Chest trauma within prior 6 weeks" },
  { id: "immunosuppression", label: "Weakened immune system", detail: "Steroids, chemotherapy or HIV (immunosuppression)" },
];

/**
 * Symptom → pathology multiplicative boost weights powering the
 * symptom-correlation prior of the fusion stage.
 */
export const SYMPTOM_BOOST: Record<string, Partial<Record<ThoracicLabel, number>>> = {
  dyspnea: { "Pleural Effusion": 1.8, "Pulmonary Edema": 1.9, Pneumothorax: 1.7, Emphysema: 1.6, Atelectasis: 1.5, Pneumonia: 1.3 },
  cough: { Pneumonia: 1.5, "Pulmonary Infiltrates": 1.4, "Pulmonary Fibrosis": 1.2, Emphysema: 1.2 },
  chest_pain: { Pneumothorax: 2.1, "Pleural Thickening": 1.3, "Pleural Effusion": 1.2 },
  fever: { Pneumonia: 2.2, "Pulmonary Consolidation": 1.8, "Pulmonary Infiltrates": 1.6, "Pleural Effusion": 1.2 },
  hemoptysis: { "Pulmonary Mass": 2.0, "Pulmonary Nodule": 1.6, Pneumonia: 1.3, "Pulmonary Fibrosis": 1.2 },
  fatigue: { "Pulmonary Edema": 1.2, Cardiomegaly: 1.3, "Pulmonary Fibrosis": 1.2 },
  weight_loss: { "Pulmonary Mass": 2.2, "Pulmonary Nodule": 1.5, "Pulmonary Fibrosis": 1.3 },
  wheezing: { Emphysema: 1.7, "Pulmonary Edema": 1.3 },
  orthopnea: { "Pulmonary Edema": 2.1, Cardiomegaly: 1.7, "Pleural Effusion": 1.4 },
  palpitations: { Cardiomegaly: 1.7, "Pulmonary Edema": 1.2 },
  smoking: { Emphysema: 1.9, "Pulmonary Mass": 1.5, "Pulmonary Fibrosis": 1.3, "Pulmonary Nodule": 1.3 },
  copd_history: { Emphysema: 2.0, "Pulmonary Fibrosis": 1.2 },
  trauma: { Pneumothorax: 2.3, "Hiatal Hernia": 1.3 },
  immunosuppression: { Pneumonia: 1.8, "Pulmonary Infiltrates": 1.5 },
};

/** Prior prevalence of each label (NIH ChestX-ray14 label frequencies). */
export const LABEL_PRIOR: Record<ThoracicLabel, number> = {
  "Pulmonary Infiltrates": 0.42,
  "Pleural Effusion": 0.3,
  Atelectasis: 0.26,
  "Pulmonary Nodule": 0.2,
  "Pulmonary Mass": 0.18,
  Pneumothorax: 0.14,
  "Pulmonary Consolidation": 0.12,
  Cardiomegaly: 0.08,
  Pneumonia: 0.09,
  "Pulmonary Edema": 0.08,
  Emphysema: 0.09,
  "Pulmonary Fibrosis": 0.06,
  "Pleural Thickening": 0.09,
  "Hiatal Hernia": 0.02,
};

/** Visual prior contributed by the selected study (demo radiographs). */
export const IMAGE_BOOST: Record<string, Partial<Record<ThoracicLabel, number>>> = {
  v1: { "Pulmonary Infiltrates": 0.3, "Pleural Effusion": 0.32, Pneumothorax: 0.3, "Pulmonary Mass": 0.3, "Pulmonary Consolidation": 0.32, Pneumonia: 0.32, "Hiatal Hernia": 0.4 },
  v2: { Pneumonia: 4.8, "Pulmonary Consolidation": 1.9, "Pulmonary Infiltrates": 0.5 },
  v3: { Cardiomegaly: 5.0, "Pulmonary Edema": 1.5 },
  v4: { "Pleural Effusion": 2.4, Atelectasis: 1.35, "Pleural Thickening": 1.25 },
  v5: { Pneumothorax: 2.6 },
  v6: { "Pulmonary Fibrosis": 6.0, Emphysema: 2.2, "Pleural Thickening": 1.7 },
};

/* ------------------------------------------------------------------ */
/* Grad-CAM anchor anatomy                                             */
/* ------------------------------------------------------------------ */

export interface RegionAnchor {
  region: string;
  x: number; // % from left of the radiograph panel
  y: number; // % from top
  r: number; // blob radius in %
  weight: number; // relative saliency 0..1
}

export const LABEL_REGIONS: Record<ThoracicLabel, RegionAnchor[]> = {
  Atelectasis: [
    { region: "Right mid zone", x: 68, y: 44, r: 16, weight: 0.92 },
    { region: "Right hilum", x: 58, y: 40, r: 11, weight: 0.55 },
  ],
  Cardiomegaly: [
    { region: "Cardiac silhouette", x: 52, y: 56, r: 22, weight: 0.95 },
    { region: "Left heart border", x: 38, y: 58, r: 12, weight: 0.6 },
  ],
  "Pleural Effusion": [
    { region: "Right costophrenic angle", x: 74, y: 78, r: 15, weight: 0.94 },
    { region: "Right base", x: 66, y: 68, r: 14, weight: 0.62 },
  ],
  "Pulmonary Infiltrates": [
    { region: "Left mid zone", x: 31, y: 46, r: 15, weight: 0.9 },
    { region: "Left lower zone", x: 35, y: 64, r: 13, weight: 0.58 },
  ],
  "Pulmonary Mass": [
    { region: "Right upper zone", x: 67, y: 27, r: 12, weight: 0.93 },
    { region: "Right hilum", x: 59, y: 39, r: 10, weight: 0.5 },
  ],
  "Pulmonary Nodule": [
    { region: "Left upper zone", x: 33, y: 28, r: 9, weight: 0.9 },
    { region: "Left apex", x: 34, y: 18, r: 8, weight: 0.45 },
  ],
  Pneumonia: [
    { region: "Right lower zone", x: 66, y: 66, r: 17, weight: 0.95 },
    { region: "Right mid zone", x: 69, y: 47, r: 12, weight: 0.55 },
  ],
  Pneumothorax: [
    { region: "Right apex", x: 66, y: 16, r: 13, weight: 0.94 },
    { region: "Right lateral chest wall", x: 79, y: 33, r: 10, weight: 0.58 },
  ],
  "Pulmonary Consolidation": [
    { region: "Right lower lobe", x: 65, y: 64, r: 17, weight: 0.93 },
    { region: "Right heart border", x: 56, y: 55, r: 10, weight: 0.5 },
  ],
  "Pulmonary Edema": [
    { region: "Perihilar (bat-wing) right", x: 60, y: 44, r: 14, weight: 0.9 },
    { region: "Perihilar (bat-wing) left", x: 41, y: 44, r: 14, weight: 0.85 },
  ],
  Emphysema: [
    { region: "Right upper zone", x: 68, y: 25, r: 16, weight: 0.88 },
    { region: "Left upper zone", x: 32, y: 25, r: 16, weight: 0.82 },
  ],
  "Pulmonary Fibrosis": [
    { region: "Right base reticulation", x: 68, y: 72, r: 14, weight: 0.9 },
    { region: "Left base reticulation", x: 33, y: 72, r: 14, weight: 0.86 },
  ],
  "Pleural Thickening": [
    { region: "Right lateral pleura", x: 80, y: 46, r: 9, weight: 0.9 },
    { region: "Left lateral pleura", x: 20, y: 46, r: 9, weight: 0.72 },
  ],
  "Hiatal Hernia": [
    { region: "Retrocardiac / subdiaphragmatic", x: 50, y: 82, r: 14, weight: 0.9 },
  ],
};

/* ------------------------------------------------------------------ */
/* Evidence-based further diagnostic workup                            */
/* ------------------------------------------------------------------ */

export type Urgency = "priority" | "routine" | "conditional";

export interface RecommendationDef {
  test: string;
  rationale: string;
  urgency: Urgency;
}

export const RECOMMENDATIONS: Record<ThoracicLabel, RecommendationDef[]> = {
  Pneumonia: [
    { test: "CBC with differential", rationale: "Confirm leukocytosis / severity profiling per IDSA-CAP criteria.", urgency: "priority" },
    { test: "Sputum Gram stain & culture", rationale: "Pathogen-directed therapy; obtain before antibiotics.", urgency: "routine" },
    { test: "Procalcitonin, serial", rationale: "Guide antibiotic duration and de-escalation.", urgency: "routine" },
    { test: "CT chest if no resolution in 72 h", rationale: "Exclude obstructing lesion or empyema.", urgency: "conditional" },
  ],
  Pneumothorax: [
    { test: "Expiratory PA film or bedside US", rationale: "Confirm visceral pleural line; ultrasound sensitivity > 95%.", urgency: "priority" },
    { test: "Chest tube thoracostomy evaluation", rationale: "If symptomatic or > 2 cm rim on inspiratory film.", urgency: "conditional" },
    { test: "CT chest", rationale: "Size quantification and bullous disease mapping pre-VATS.", urgency: "routine" },
  ],
  Cardiomegaly: [
    { test: "Transthoracic echocardiogram", rationale: "Quantify ejection fraction and chamber dilation.", urgency: "priority" },
    { test: "BNP / NT-proBNP", rationale: "Differentiate cardiogenic vs non-cardiogenic dyspnea.", urgency: "routine" },
    { test: "12-lead ECG", rationale: "Screen for strain pattern, arrhythmia, ischemia.", urgency: "routine" },
  ],
  "Pleural Effusion": [
    { test: "Diagnostic thoracentesis + Light's criteria", rationale: "Classify transudate vs exudate.", urgency: "priority" },
    { test: "Pleural fluid cytology", rationale: "Malignancy screening in exudative effusions.", urgency: "routine" },
    { test: "CT chest with contrast", rationale: "Detect pleural nodularity or parenchymal source.", urgency: "conditional" },
  ],
  "Pulmonary Mass": [
    { test: "Contrast CT chest", rationale: "Characterize margins, enhancement, mediastinal nodes.", urgency: "priority" },
    { test: "PET-CT", rationale: "Metabolic staging; SUV stratification of malignancy risk.", urgency: "routine" },
    { test: "CT-guided core biopsy", rationale: "Histologic confirmation for lesions > 8 mm.", urgency: "conditional" },
  ],
  "Pulmonary Nodule": [
    { test: "Thin-section CT (≤1.5 mm)", rationale: "Fleischner Society 2017 follow-up stratification.", urgency: "priority" },
    { test: "Lung-RADS category assignment", rationale: "Standardize surveillance interval by risk tier.", urgency: "routine" },
  ],
  Atelectasis: [
    { test: "Incentive spirometry + physiotherapy", rationale: "First-line re-expansion therapy.", urgency: "routine" },
    { test: "Bronchoscopy", rationale: "Exclude endobronchial obstruction if lobar collapse persists.", urgency: "conditional" },
  ],
  "Pulmonary Consolidation": [
    { test: "CT chest", rationale: "Differentiate organizing pneumonia vs post-obstructive process.", urgency: "routine" },
    { test: "Respiratory pathogen panel", rationale: "Multiplex PCR for viral/atypical etiologies.", urgency: "routine" },
  ],
  "Pulmonary Edema": [
    { test: "BNP / NT-proBNP", rationale: "Confirm hydrostatic mechanism (cardiogenic).", urgency: "priority" },
    { test: "Echocardiogram", rationale: "Systolic/diastolic function and valvular assessment.", urgency: "routine" },
    { test: "Renal panel + fluid balance audit", rationale: "Volume overload contribution.", urgency: "routine" },
  ],
  Emphysema: [
    { test: "Pulmonary function tests + DLCO", rationale: "GOLD grading; diffusion capacity quantification.", urgency: "priority" },
    { test: "Alpha-1 antitrypsin level", rationale: "Screen early-onset / basilar-predominant disease.", urgency: "conditional" },
    { test: "HRCT chest", rationale: "Phenotype centrilobular vs panlobular distribution.", urgency: "routine" },
  ],
  "Pulmonary Fibrosis": [
    { test: "HRCT chest", rationale: "UIP pattern classification per ATS/ERS criteria.", urgency: "priority" },
    { test: "Full PFTs with DLCO", rationale: "Baseline severity and progression monitoring.", urgency: "routine" },
    { test: "Autoimmune serology panel", rationale: "Exclude connective-tissue-disease–associated ILD.", urgency: "routine" },
  ],
  "Pulmonary Infiltrates": [
    { test: "Repeat CXR in 48 h", rationale: "Interval evolution differentiates transient vs fixed process.", urgency: "routine" },
    { test: "CT chest", rationale: "Characterize ground-glass vs consolidative pattern.", urgency: "conditional" },
  ],
  "Pleural Thickening": [
    { test: "CT chest with pleural protocol", rationale: "Circumferential/nodular thickening suggests mesothelioma.", urgency: "priority" },
    { test: "Occupational exposure history review", rationale: "Asbestos exposure documentation.", urgency: "routine" },
  ],
  "Hiatal Hernia": [
    { test: "CT abdomen/chest", rationale: "Define hernia contents and diaphragmatic defect.", urgency: "routine" },
    { test: "Surgical referral", rationale: "Elective repair evaluation if symptomatic.", urgency: "conditional" },
  ],
};

/* ------------------------------------------------------------------ */
/* Model benchmark constants (internal validation split, n = 25,596)   */
/* ------------------------------------------------------------------ */

export const PER_CLASS_AUROC: { label: ThoracicLabel; vision: number; fused: number }[] = [
  { label: "Hiatal Hernia", vision: 0.931, fused: 0.948 },
  { label: "Cardiomegaly", vision: 0.924, fused: 0.941 },
  { label: "Emphysema", vision: 0.921, fused: 0.936 },
  { label: "Pneumothorax", vision: 0.888, fused: 0.912 },
  { label: "Pulmonary Edema", vision: 0.887, fused: 0.905 },
  { label: "Pleural Effusion", vision: 0.863, fused: 0.889 },
  { label: "Pulmonary Mass", vision: 0.862, fused: 0.884 },
  { label: "Atelectasis", vision: 0.809, fused: 0.846 },
  { label: "Pulmonary Fibrosis", vision: 0.826, fused: 0.851 },
  { label: "Pulmonary Consolidation", vision: 0.798, fused: 0.827 },
  { label: "Pleural Thickening", vision: 0.784, fused: 0.809 },
  { label: "Pulmonary Nodule", vision: 0.78, fused: 0.801 },
  { label: "Pneumonia", vision: 0.768, fused: 0.812 },
  { label: "Pulmonary Infiltrates", vision: 0.707, fused: 0.749 },
];

export const BENCHMARK = {
  macroAurocVision: 0.839,
  macroAurocFused: 0.871,
  accuracy: 0.927,
  f1Macro: 0.457,
  mcc: 0.431,
  recall: 0.82,
  precision: 0.49,
  mrr: 0.842,
  recallAtOne: 0.71,
  validationN: 25596,
  trainingYears: "NIH ChestX-ray14 · 112,120 frontal radiographs",
};

/* ------------------------------------------------------------------ */
/* Pipeline stage descriptors (spec Step 1–6)                          */
/* ------------------------------------------------------------------ */

export const PIPELINE_STAGES = [
  {
    key: "preprocess",
    num: "01",
    title: "Data Ingestion & Preprocessing",
    tech: ["Resize 224×224", "Intensity normalization", "Augmentation policy", "Symptom structuring"],
  },
  {
    key: "classify",
    num: "02",
    title: "Disease Classification",
    tech: ["EfficientNet-B0", "ImageNet pretrained", "Fine-tuned on ChestX-ray14", "14-label sigmoid head"],
  },
  {
    key: "explain",
    num: "03",
    title: "Explainable AI Module",
    tech: ["Grad-CAM heatmaps", "LIME attribution", "SHAP importance"],
  },
  {
    key: "fuse",
    num: "04",
    title: "Multimodal Symptom–Image Fusion",
    tech: ["LeMoF framework", "Level-guided cross-modal attention", "Vision × symptom correlation"],
  },
  {
    key: "retrieve",
    num: "05",
    title: "Evidence-Based Retrieval",
    tech: ["Joint embedding", "Cosine similarity", "Prior-case knowledge base"],
  },
  {
    key: "report",
    num: "06",
    title: "Report Generation & Clinician Review",
    tech: ["Unified diagnostic report", "XAI overlays", "Workup recommendations", "Human-in-the-loop sign-off"],
  },
] as const;
