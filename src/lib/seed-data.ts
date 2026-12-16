import type { ThoracicLabel } from "./disease-meta";

export interface SeedCase {
  ref: string;
  diagnosis: ThoracicLabel;
  comorbid: ThoracicLabel[];
  age: number;
  sex: string;
  findings: string;
  outcome: string;
  symptoms: string[];
  imageKey: string;
}

export const SEED_KNOWLEDGE_CASES: SeedCase[] = [
  {
    ref: "KB-0847",
    diagnosis: "Pneumonia",
    comorbid: ["Pulmonary Consolidation", "Pulmonary Infiltrates"],
    age: 58,
    sex: "M",
    findings:
      "Patchy airspace opacity in the right lower lobe with air bronchograms; obscured right heart border suggesting medial segment involvement. No pleural effusion.",
    outcome: "Resolved on 10-day amoxicillin-clavulanate course; follow-up film clear at 6 weeks.",
    symptoms: ["fever", "cough", "dyspnea"],
    imageKey: "v2",
  },
  {
    ref: "KB-0921",
    diagnosis: "Pneumonia",
    comorbid: ["Pulmonary Infiltrates"],
    age: 71,
    sex: "F",
    findings:
      "Reticulonodular infiltrates right base with subtle consolidation; blunting of the right hemidiaphragm contour.",
    outcome: "Hospital-acquired episode; culture-directed ceftriaxone, discharged day 7.",
    symptoms: ["fever", "immunosuppression", "cough"],
    imageKey: "v2",
  },
  {
    ref: "KB-0462",
    diagnosis: "Cardiomegaly",
    comorbid: ["Pulmonary Edema", "Pleural Effusion"],
    age: 67,
    sex: "M",
    findings:
      "Globular enlargement of the cardiac silhouette, cardiothoracic ratio 0.62; cephalization of pulmonary vasculature and small bilateral effusions.",
    outcome: "Echo: EF 32%, dilated LV. Guideline-directed HF therapy initiated.",
    symptoms: ["orthopnea", "dyspnea", "palpitations", "fatigue"],
    imageKey: "v3",
  },
  {
    ref: "KB-1103",
    diagnosis: "Pleural Effusion",
    comorbid: ["Atelectasis"],
    age: 63,
    sex: "F",
    findings:
      "Moderate right-sided pleural effusion with meniscus sign; compressive atelectasis of the adjacent lower lobe.",
    outcome: "Thoracentesis: transudate by Light's criteria; managed with diuresis.",
    symptoms: ["dyspnea", "orthopnea"],
    imageKey: "v4",
  },
  {
    ref: "KB-0278",
    diagnosis: "Pneumothorax",
    comorbid: [],
    age: 24,
    sex: "M",
    findings:
      "Visceral pleural line at the right apex with absent peripheral vascular markings; approximately 2.2 cm apical rim. No mediastinal shift.",
    outcome: "Primary spontaneous pneumothorax; conservative management, re-expanded at 4 weeks.",
    symptoms: ["chest_pain", "dyspnea"],
    imageKey: "v5",
  },
  {
    ref: "KB-1339",
    diagnosis: "Pneumothorax",
    comorbid: ["Emphysema"],
    age: 19,
    sex: "M",
    findings:
      "Small left apical pneumothorax on expiratory film; background hyperinflation with bullous change at the apices.",
    outcome: "Tall, asthenic habitus; VATS blebectomy after second ipsilateral event.",
    symptoms: ["chest_pain", "trauma"],
    imageKey: "v5",
  },
  {
    ref: "KB-0594",
    diagnosis: "Pulmonary Fibrosis",
    comorbid: ["Pleural Thickening"],
    age: 69,
    sex: "F",
    findings:
      "Bibasal reticular opacities with traction bronchiectasis and peripheral honeycombing; volume loss in the lower lobes.",
    outcome: "HRCT: probable UIP. Antifibrotic therapy (pirfenidone) commenced.",
    symptoms: ["cough", "dyspnea", "fatigue", "weight_loss"],
    imageKey: "v6",
  },
  {
    ref: "KB-0716",
    diagnosis: "Emphysema",
    comorbid: ["Pulmonary Fibrosis"],
    age: 66,
    sex: "M",
    findings:
      "Hyperinflation with flattened hemidiaphragms, oligemia of the upper zones and increased retrosternal airspace on lateral view.",
    outcome: "PFT: FEV1 48% predicted, GOLD III. Pulmonary rehabilitation enrolled.",
    symptoms: ["smoking", "copd_history", "wheezing", "dyspnea"],
    imageKey: "v6",
  },
  {
    ref: "KB-0411",
    diagnosis: "Pulmonary Mass",
    comorbid: ["Atelectasis"],
    age: 72,
    sex: "M",
    findings:
      "3.4 cm spiculated right upper lobe mass with associated post-obstructive atelectasis; ipsilateral hilar prominence.",
    outcome: "CT-guided biopsy: adenocarcinoma, stage T2aN0; lobectomy performed.",
    symptoms: ["hemoptysis", "weight_loss", "smoking"],
    imageKey: "v2",
  },
  {
    ref: "KB-0988",
    diagnosis: "Pulmonary Nodule",
    comorbid: [],
    age: 54,
    sex: "F",
    findings:
      "Solitary 9 mm well-circumscribed nodule in the left upper zone; no calcification pattern on review of priors.",
    outcome: "Fleischner follow-up CT at 12 months: stable, benign course.",
    symptoms: ["smoking"],
    imageKey: "v1",
  },
  {
    ref: "KB-0750",
    diagnosis: "Atelectasis",
    comorbid: ["Pleural Effusion"],
    age: 48,
    sex: "M",
    findings:
      "Linear plate-like atelectasis in the right mid zone; small reactive effusion. Post-surgical film, day 2.",
    outcome: "Resolved with incentive spirometry and early mobilization.",
    symptoms: ["dyspnea", "chest_pain"],
    imageKey: "v4",
  },
  {
    ref: "KB-1204",
    diagnosis: "Pulmonary Consolidation",
    comorbid: ["Pneumonia"],
    age: 39,
    sex: "F",
    findings:
      "Dense lobar consolidation, right lower lobe, with silhouette sign against the right hemidiaphragm.",
    outcome: "Community-acquired; full radiographic resolution at 8 weeks.",
    symptoms: ["fever", "cough", "chest_pain"],
    imageKey: "v2",
  },
  {
    ref: "KB-0367",
    diagnosis: "Pulmonary Edema",
    comorbid: ["Cardiomegaly"],
    age: 75,
    sex: "F",
    findings:
      "Bilateral perihilar bat-wing opacities with Kerley B lines and upper-lobe blood diversion; enlarged cardiac silhouette.",
    outcome: "Acute decompensated heart failure; IV diuresis, BNP trending down.",
    symptoms: ["orthopnea", "dyspnea", "palpitations"],
    imageKey: "v3",
  },
  {
    ref: "KB-1450",
    diagnosis: "Pleural Thickening",
    comorbid: ["Pleural Effusion"],
    age: 70,
    sex: "M",
    findings:
      "Circumferential right pleural thickening extending along the lateral chest wall; prior occupational asbestos exposure documented.",
    outcome: "CT: benign pleural plaques, no nodularity; surveillance protocol.",
    symptoms: ["chest_pain", "dyspnea"],
    imageKey: "v4",
  },
];
