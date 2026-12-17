"""Test recommendations, including differential-guided workup.

When the top suspected diseases are close (within CLOSE_POINTS percentage
points of the leader), the system suggests tests that DISCRIMINATE between
those specific diseases, the way a clinician resolves a differential
diagnosis. Otherwise it gives the standard first-line workup for the leader.

Pairings follow common guideline practice (e.g. IDSA/ATS community-acquired
pneumonia, ESC heart failure, BTS pleural disease, Fleischner Society nodule
guidance). They are suggestions for a clinician to consider, not orders.
"""

CLOSE_POINTS = 10.0

STANDARD = {
    "Pneumonia": ["CBC with differential", "CRP / procalcitonin", "Sputum Gram stain and culture"],
    "Consolidation": ["CBC with differential", "CRP / procalcitonin", "Repeat chest X-ray in 6-8 weeks"],
    "Infiltration": ["CBC with differential", "CRP", "High-resolution CT chest if persistent"],
    "Edema": ["NT-proBNP", "Echocardiogram", "ECG"],
    "Cardiomegaly": ["Echocardiogram", "ECG", "NT-proBNP"],
    "Effusion": ["Chest ultrasound", "Diagnostic thoracentesis (Light's criteria)"],
    "Pneumothorax": ["Urgent clinical review", "Pulse oximetry", "Repeat erect chest X-ray or CT"],
    "Atelectasis": ["Chest physiotherapy review", "Repeat chest X-ray", "Bronchoscopy if persistent"],
    "Emphysema": ["Spirometry (FEV1/FVC)", "Full pulmonary function tests with DLCO"],
    "Fibrosis": ["High-resolution CT chest", "Pulmonary function tests with DLCO"],
    "Mass": ["Contrast CT chest", "Referral for biopsy / respiratory oncology"],
    "Nodule": ["CT chest (Fleischner follow-up)", "Compare with prior imaging"],
    "Pleural_Thickening": ["Contrast CT chest", "Occupational exposure history"],
}

# Tests that help tell two suspected diseases apart, with the reason.
DISCRIMINATING = {
    frozenset({"Pneumonia", "Edema"}): [("NT-proBNP", "High in heart failure (edema), usually normal in pneumonia"),
                                        ("Procalcitonin", "Raised in bacterial pneumonia, not in edema")],
    frozenset({"Pneumonia", "Atelectasis"}): [("CBC and CRP", "Infection raises white cells and CRP; collapse alone does not"),
                                              ("Repeat X-ray after physiotherapy", "Atelectasis often re-expands, pneumonia does not")],
    frozenset({"Pneumonia", "Mass"}): [("Contrast CT chest", "Shows a solid lesion versus airspace infection"),
                                       ("Repeat X-ray after antibiotics", "Pneumonia clears; a mass persists")],
    frozenset({"Pneumonia", "Effusion"}): [("Chest ultrasound", "Separates fluid from consolidated lung")],
    frozenset({"Pneumonia", "Consolidation"}): [("Procalcitonin and sputum culture", "Confirm an infective cause of the consolidation")],
    frozenset({"Pneumonia", "Infiltration"}): [("CBC, CRP and procalcitonin", "Support or exclude infection as the cause of the opacity")],
    frozenset({"Consolidation", "Infiltration"}): [("High-resolution CT chest", "Distinguishes dense consolidation from interstitial infiltrates")],
    frozenset({"Consolidation", "Atelectasis"}): [("Chest ultrasound", "Air bronchograms and volume loss point to collapse")],
    frozenset({"Consolidation", "Mass"}): [("Contrast CT chest", "Shows a solid lesion versus airspace opacity")],
    frozenset({"Edema", "Effusion"}): [("Chest ultrasound", "Measures pleural fluid; B-lines indicate interstitial edema")],
    frozenset({"Edema", "Cardiomegaly"}): [("Echocardiogram", "Measures heart function and chamber size directly")],
    frozenset({"Edema", "Infiltration"}): [("NT-proBNP", "High in cardiogenic edema"),
                                           ("CRP", "Raised in infective or inflammatory infiltrates")],
    frozenset({"Effusion", "Atelectasis"}): [("Chest ultrasound", "Separates fluid from collapsed lung")],
    frozenset({"Effusion", "Pleural_Thickening"}): [("Chest ultrasound", "Free fluid moves; thickened pleura does not")],
    frozenset({"Mass", "Nodule"}): [("CT chest", "Measures the lesion exactly: under 3 cm is a nodule, over 3 cm a mass")],
    frozenset({"Emphysema", "Fibrosis"}): [("Pulmonary function tests", "Obstructive pattern in emphysema, restrictive in fibrosis")],
    frozenset({"Pneumothorax", "Emphysema"}): [("CT chest", "Separates a large bulla from a true pneumothorax")],
    frozenset({"Pneumothorax", "Pneumonia"}): [("Lung ultrasound", "Absent lung sliding suggests pneumothorax; consolidation suggests pneumonia")],
    frozenset({"Pneumothorax", "Effusion"}): [("Chest ultrasound", "Shows air (no lung sliding) versus fluid")],
    frozenset({"Pneumothorax", "Atelectasis"}): [("Expiratory or erect chest X-ray / CT", "Shows a visceral pleural line in pneumothorax")],
    frozenset({"Pneumothorax", "Mass"}): [("CT chest", "Separates air in the pleural space from a solid lesion")],
    frozenset({"Pneumothorax", "Nodule"}): [("CT chest", "Separates air in the pleural space from a small solid lesion")],
    frozenset({"Edema", "Atelectasis"}): [("NT-proBNP", "High in cardiogenic edema, normal in simple collapse")],
    frozenset({"Edema", "Consolidation"}): [("NT-proBNP", "High in cardiogenic edema"), ("Procalcitonin", "Raised in bacterial consolidation")],
    frozenset({"Cardiomegaly", "Effusion"}): [("Echocardiogram", "Heart failure explains both; also checks for pericardial effusion")],
    frozenset({"Mass", "Atelectasis"}): [("Contrast CT chest / bronchoscopy", "Look for a central tumour causing the collapse")],
    frozenset({"Mass", "Effusion"}): [("Pleural fluid cytology", "Malignant cells point to tumour-related effusion")],
    frozenset({"Nodule", "Infiltration"}): [("CT chest", "Separates a discrete nodule from diffuse infiltrates")],
    frozenset({"Fibrosis", "Pleural_Thickening"}): [("High-resolution CT chest", "Separates lung scarring from pleural disease")],
}


def recommend(ranked):
    """ranked: [(disease, probability 0-1), ...] sorted descending."""
    leader, p_lead = ranked[0]
    close = [d for d, p in ranked[:3] if (p_lead - p) * 100 < CLOSE_POINTS]
    if len(close) >= 2:
        tests, seen = [], set()
        for i in range(len(close)):
            for j in range(i + 1, len(close)):
                for test, why in DISCRIMINATING.get(frozenset({close[i], close[j]}), []):
                    if test not in seen:
                        seen.add(test)
                        tests.append({"test": test, "why": why, "separates": [close[i], close[j]]})
        covered = {d for t in tests for d in t["separates"]}
        for d in close:  # a close candidate with no pairwise test still gets its first-line test
            if d not in covered and STANDARD[d][0] not in seen:
                seen.add(STANDARD[d][0])
                tests.append({"test": STANDARD[d][0], "why": f"First-line test for suspected {d.replace('_', ' ')}",
                              "separates": [d]})
        return {"mode": "differential", "close_candidates": close, "tests": tests}
    return {"mode": "standard", "close_candidates": close,
            "tests": [{"test": t, "why": f"First-line workup for suspected {leader.replace('_', ' ')}",
                       "separates": []} for t in STANDARD[leader]]}
