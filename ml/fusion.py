"""
Multimodal Symptom-Image Fusion and Evidence-Based Workup Engine
Combines vision class probabilities with structured clinical symptoms
using Level-guided Multimodal Fusion (LeMoF) principles.
"""

# Clinical symptom correlation boost weights for thoracic pathologies
SYMPTOM_BOOST_MAP = {
    "dyspnea": {
        "Effusion": 1.75, "Edema": 1.85, "Pneumothorax": 1.70,
        "Emphysema": 1.60, "Atelectasis": 1.45, "Pneumonia": 1.30
    },
    "cough": {
        "Pneumonia": 1.55, "Infiltration": 1.40, "Fibrosis": 1.25,
        "Consolidation": 1.35, "Emphysema": 1.20
    },
    "chest_pain": {
        "Pneumothorax": 2.10, "Pleural_Thickening": 1.35, "Effusion": 1.25,
        "Pneumonia": 1.20
    },
    "fever": {
        "Pneumonia": 2.25, "Consolidation": 1.80, "Infiltration": 1.60,
        "Effusion": 1.25
    },
    "hemoptysis": {
        "Mass": 2.10, "Nodule": 1.65, "Pneumonia": 1.30, "Fibrosis": 1.20
    },
    "fatigue": {
        "Edema": 1.25, "Cardiomegaly": 1.30, "Fibrosis": 1.20
    },
    "weight_loss": {
        "Mass": 2.20, "Nodule": 1.50, "Fibrosis": 1.30
    },
    "orthopnea": {
        "Edema": 2.15, "Cardiomegaly": 1.75, "Effusion": 1.40
    },
    "smoking": {
        "Emphysema": 1.95, "Mass": 1.55, "Fibrosis": 1.35, "Nodule": 1.30
    },
    "trauma": {
        "Pneumothorax": 2.30, "Atelectasis": 1.25, "Effusion": 1.20
    }
}

RECOMMENDATION_GUIDELINES = {
    "Pneumonia": [
        {"test": "CBC with Differential", "urgency": "PRIORITY", "rationale": "Assess leukocytosis and systemic inflammatory response per IDSA/ATS guidelines."},
        {"test": "Sputum Gram Stain & Culture", "urgency": "ROUTINE", "rationale": "Pathogen-directed targeted antimicrobial therapy prior to second-line escalation."},
        {"test": "Procalcitonin Biomarker", "urgency": "ROUTINE", "rationale": "Guide antibacterial treatment duration and de-escalation protocol."}
    ],
    "Pneumothorax": [
        {"test": "Immediate Needle Decompression / Tube Thoracostomy", "urgency": "URGENT", "rationale": "Emergency decompression if tension pneumothorax or pleural compromise."},
        {"test": "High-Resolution CT Chest", "urgency": "PRIORITY", "rationale": "Identify apical bullae or secondary structural lung etiology."},
        {"test": "Continuous Pulse Oximetry & ABG", "urgency": "URGENT", "rationale": "Evaluate acute hypoxic respiratory failure."}
    ],
    "Cardiomegaly": [
        {"test": "12-Lead Electrocardiogram (ECG)", "urgency": "PRIORITY", "rationale": "Detect ventricular hypertrophy, ischemia, or chamber enlargement."},
        {"test": "Transthoracic Echocardiogram (TTE)", "urgency": "PRIORITY", "rationale": "Measure left ventricular ejection fraction (LVEF) and valvular competence."},
        {"test": "Serum NT-proBNP / BNP", "urgency": "ROUTINE", "rationale": "Quantify ventricular myocardial strain and decompensated heart failure."}
    ],
    "Edema": [
        {"test": "Intravenous Loop Diuretic Administration", "urgency": "URGENT", "rationale": "Prompt decongestion for pulmonary capillary hydrostatic extravasation."},
        {"test": "Urgent Point-of-Care Echocardiography", "urgency": "URGENT", "rationale": "Differentiate cardiogenic vs non-cardiogenic (ARDS) pulmonary edema."},
        {"test": "Arterial Blood Gas Analysis (ABG)", "urgency": "PRIORITY", "rationale": "Monitor acute alveolar gas exchange and PaO2/FiO2 ratio."}
    ],
    "Effusion": [
        {"test": "Diagnostic Thoracentesis with Fluid Analysis", "urgency": "PRIORITY", "rationale": "Light's criteria classification into transudative vs exudative effusion."},
        {"test": "Pleural Fluid Cytology & Culture", "urgency": "ROUTINE", "rationale": "Exclude malignant or parapneumonic empyema etiology."},
        {"test": "Contrast-Enhanced CT Chest", "urgency": "PRIORITY", "rationale": "Evaluate underlying parenchymal, pleural, or diaphragmatic lesions."}
    ],
    "Mass": [
        {"test": "Contrast-Enhanced CT Chest / Abdomen", "urgency": "PRIORITY", "rationale": "Lesion staging, boundary attenuation, and mediastinal lymphadenopathy."},
        {"test": "CT-Guided Transthoracic Core Biopsy", "urgency": "PRIORITY", "rationale": "Histopathological diagnosis and molecular oncogenic marker profiling."},
        {"test": "PET-CT Whole Body Staging", "urgency": "ROUTINE", "rationale": "Assess metabolic activity and distant nodal/organ metastasis."}
    ],
    "Nodule": [
        {"test": "High-Resolution Thin-Slice CT Chest (1mm)", "urgency": "ROUTINE", "rationale": "Follow Fleischner Society guidelines for solid/subsolid nodule stratification."},
        {"test": "Comparison with Prior Historical CXR/CT", "urgency": "PRIORITY", "rationale": "Assess stability over 12-24 months to rule out doubling volume growth."},
        {"test": "Follow-up Surveillance CT in 3-6 Months", "urgency": "ROUTINE", "rationale": "Monitor nodular margins, calcification patterns, and diameter changes."}
    ],
    "Consolidation": [
        {"test": "Serial Chest Radiography in 6-8 Weeks", "urgency": "ROUTINE", "rationale": "Verify complete radiological resolution and rule out underlying endobronchial mass."},
        {"test": "Respiratory Viral PCR Multiplex Panel", "urgency": "PRIORITY", "rationale": "Detect atypical viral pneumonia pathogen etiologies."},
        {"test": "C-Reactive Protein (CRP) & Procalcitonin", "urgency": "PRIORITY", "rationale": "Track biochemical resolution of alveolar inflammatory exudate."}
    ],
    "Atelectasis": [
        {"test": "Incentive Spirometry & Chest Physiotherapy", "urgency": "ROUTINE", "rationale": "Alveolar recruitment and volume expansion therapy."},
        {"test": "Flexible Fiberoptic Bronchoscopy", "urgency": "PRIORITY", "rationale": "Clear mucous plugging or rule out mechanical endobronchial obstruction."},
        {"test": "Repeat CXR Post-Intervention", "urgency": "ROUTINE", "rationale": "Confirm lung parenchymal re-aeration."}
    ],
    "Emphysema": [
        {"test": "Full Pulmonary Function Tests (PFTs & DLCO)", "urgency": "ROUTINE", "rationale": "Quantify irreversible airflow limitation (FEV1/FVC) and diffusion impairment."},
        {"test": "Alpha-1 Antitrypsin Serum Assay", "urgency": "ROUTINE", "rationale": "Rule out hereditary panacinar emphysema deficiency, especially if young or non-smoker."},
        {"test": "Inhaled Bronchodilator (LAMA/LABA) Regimen", "urgency": "PRIORITY", "rationale": "GOLD guideline-directed maintenance therapy for hyperinflation."}
    ],
    "Fibrosis": [
        {"test": "High-Resolution CT (HRCT) Without Contrast", "urgency": "PRIORITY", "rationale": "Evaluate subpleural basal reticulation and honeycombing (UIP pattern)."},
        {"test": "Multidisciplinary Interstitial Lung Disease (ILD) Panel", "urgency": "ROUTINE", "rationale": "Establish consensus idiopathic vs connective tissue disease diagnosis."},
        {"test": "6-Minute Walk Test with Continuous Pulse Oximetry", "urgency": "ROUTINE", "rationale": "Quantify exertional desaturation and functional capacity."}
    ],
    "Infiltration": [
        {"test": "High-Resolution CT Chest", "urgency": "PRIORITY", "rationale": "Clarify ground-glass attenuation vs peribronchovascular interstitium."},
        {"test": "Serum Serology & Autoantibody Screen", "urgency": "ROUTINE", "rationale": "Exclude autoimmune pulmonary involvement or hypersensitivity pneumonitis."},
        {"test": "Empirical Broad-Spectrum Antimicrobial Coverage", "urgency": "PRIORITY", "rationale": "Treat acute infectious pulmonary infiltrates."}
    ],
    "Pleural_Thickening": [
        {"test": "Contrast-Enhanced Chest CT", "urgency": "ROUTINE", "rationale": "Distinguish benign fibrothorax/calcified plaques from nodular pleural malignancy."},
        {"test": "Occupational Asbestos Exposure History Audit", "urgency": "ROUTINE", "rationale": "Document occupational risk factors and surveillance schedule."},
        {"test": "Pleural Biopsy if Nodular or Progressive", "urgency": "PRIORITY", "rationale": "Exclude diffuse malignant mesothelioma if symptomatic."}
    ]
}

def fuse_multimodal_predictions(vision_probs, symptoms, age=55, sex="M", compute_counterfactuals=True):
    """
    Applies LeMoF fusion: vision probabilities x symptom boost factors.
    Returns:
    - fused_probs: normalized dictionary of disease probabilities
    - alignment_score: concordance between symptoms and vision
    - attention_factors: which symptoms reinforced which disease
    - counterfactuals: impact if individual symptoms are removed
    """
    unique_symptoms = list(dict.fromkeys(s.strip() for s in symptoms if s.strip()))
    fused = vision_probs.copy()
    attention_factors = []
    boost_accumulator = 0.0

    for symptom in unique_symptoms:
        s_clean = symptom.lower().replace(" ", "_")
        boost_dict = SYMPTOM_BOOST_MAP.get(s_clean, {})
        for disease, factor in boost_dict.items():
            if disease in fused:
                # Attention gating: boost is scaled by initial visual support
                vis_support = vision_probs.get(disease, 0.05)
                gate = 1.0 if vis_support > 0.05 else 0.45
                effective_boost = 1.0 + (factor - 1.0) * 0.45 * gate
                fused[disease] *= effective_boost
                
                attention_factors.append({
                    "symptom": symptom.replace("_", " ").title(),
                    "disease": disease,
                    "weight": round(effective_boost - 1.0, 3)
                })
                boost_accumulator += (factor - 1.0) * gate

    # Demographic adjustment
    if age >= 62:
        for d in ["Emphysema", "Cardiomegaly", "Mass", "Fibrosis"]:
            if d in fused:
                fused[d] *= 1.20
    if sex == "M":
        for d in ["Emphysema", "Pneumothorax"]:
            if d in fused:
                fused[d] *= 1.12

    # Normalize fused probabilities to sum to 1.0
    total = sum(fused.values())
    if total > 0:
        fused_probs = {k: round(v / total, 4) for k, v in fused.items()}
    else:
        fused_probs = vision_probs

    # Sort ranking
    sorted_fused = sorted(fused_probs.items(), key=lambda x: x[1], reverse=True)
    top_disease, top_prob = sorted_fused[0]

    # Calculate alignment score (0.0 to 1.0)
    if not unique_symptoms:
        alignment_score = 0.50
    else:
        alignment_score = min(0.98, max(0.35, round(0.40 + min(boost_accumulator, 2.5) * 0.22, 2)))

    # Compute symptom counterfactual ablation (non-recursively)
    counterfactuals = []
    if compute_counterfactuals:
        for symptom in unique_symptoms:
            sub_symptoms = [s for s in unique_symptoms if s != symptom]
            fused_sub, _, _, _ = fuse_multimodal_predictions(
                vision_probs, sub_symptoms, age, sex, compute_counterfactuals=False
            )
            prob_after = fused_sub.get(top_disease, 0.0)
            delta = round(prob_after - top_prob, 4)
            lead_after = sorted(fused_sub.items(), key=lambda x: x[1], reverse=True)[0][0]

            counterfactuals.append({
                "removed_symptom": symptom.replace("_", " ").title(),
                "lead_after": lead_after,
                "probability_after": round(prob_after * 100, 1),
                "delta_points": round(delta * 100, 1)
            })

    return fused_probs, alignment_score, attention_factors, counterfactuals

def get_recommendations(top_disease, secondary_disease=None):
    """
    Returns evidence-based diagnostic recommendations for the top and differential diagnoses.
    """
    recs = []
    seen = set()

    for r in RECOMMENDATION_GUIDELINES.get(top_disease, []):
        if r["test"] not in seen:
            seen.add(r["test"])
            recs.append({**r, "for_disease": top_disease})

    if secondary_disease and secondary_disease in RECOMMENDATION_GUIDELINES:
        for r in RECOMMENDATION_GUIDELINES[secondary_disease][:2]:
            if r["test"] not in seen:
                seen.add(r["test"])
                recs.append({**r, "for_disease": secondary_disease})

    return recs
