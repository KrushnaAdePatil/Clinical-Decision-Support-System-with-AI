# Backend API

The frontend talks to the backend only through these endpoints, all wrapped in `frontend/js/api.js`.
A real example of every response is saved in `frontend/mock/*.json` (made by `scripts/export_mock_data.py`).
All responses are JSON; errors return an HTTP 4xx/5xx with `{"detail": "message"}`.

Percentages are 0–100 numbers with one decimal. Disease ids are the 13 NIH names:
Atelectasis, Cardiomegaly, Consolidation, Edema, Effusion, Emphysema, Fibrosis, Infiltration, Mass, Nodule,
Pleural_Thickening, Pneumonia, Pneumothorax. Each disease is scored independently, so scores don't sum to 100.

| Method | Path | Body / query | Returns | Mock file |
|---|---|---|---|---|
| GET | `/api/health` | – | `{status, device, image_model, fusion}` | – |
| GET | `/api/symptoms` | – | `{symptoms: [{id, label, detail}]}`, 17 questions | symptoms.json |
| GET | `/api/samples` | – | `{samples: [{disease, label, file}]}`, one test image per disease | samples.json |
| GET | `/api/samples/{file}` | – | the JPEG image | sample.jpg |
| POST | `/api/assess` | multipart: `image` (file) **or** `sample` (file from /api/samples), `answers` (JSON string), `patient_name`, `patient_age`, `patient_sex` (F/M), `history` | **Assessment result** (saves a new case) | assess.json |
| POST | `/api/cases/{id}/answers` | JSON `{answers: {symptom_id: true/false/null}}`, only the changed ones | Assessment result **without** `image`, `heatmap`, `warnings`, `patient` | answers.json |
| GET | `/api/cases/{id}/heatmap?disease=X` | – | `{disease, png, empty}` Grad-CAM overlay; `png` is a data URL | heatmap.json |
| GET | `/api/cases/{id}/lime?disease=X` | – | `{disease, png, r2, regions: [{region, weight, effect}], grid, samples}` (1–3 s) | lime.json |
| GET | `/api/cases/{id}/shap?disease=X` | – | **SHAP object** (below) | shap.json |
| GET | `/api/cases` | – | `{cases: [{id, case_ref, created_at, patient_name, patient_age, patient_sex, image_name, lead, lead_final, triage, review_status}]}` | cases.json |
| GET | `/api/cases/{id}` | – | full Assessment result + `review_status`, `clinician_notes` | case.json |
| POST | `/api/cases/{id}/review` | JSON `{status: confirmed/corrected/escalated/pending, notes}` | `{ok, status}` | – |
| GET | `/api/metrics` | – | test-set evaluation (see `models/metrics.json`) | metrics.json |
| POST | `/api/chat` | JSON `{message, case_id?}` | `{answer (HTML), source: knowledge/case/fallback, topic, related: [{id, question}]}` | – |
| GET | `/api/chat/suggestions?on_case=true` | – | `{suggestions: [...]}` | – |
| GET | `/figures/{name}.png` | – | evaluation charts | mock/figures/ |

## Assessment result

```jsonc
{
  "case_id": 6, "case_ref": "CX-1006",
  "image": "data:image/png;base64,...",          // the X-ray as the model saw it
  "heatmap": {"disease": "Pneumonia", "png": "data:...", "empty": false},  // Grad-CAM for the lead
  "warnings": ["..."],                            // e.g. colour image, patient under 16
  "patient": {"name": "...", "age": 54, "sex": "F", "history": "..."},
  "answers": {"fever": true, "dry_cough": null, ...},   // all 17; null = unknown
  "answered": 4,
  "diseases": [                                   // all 13, sorted by final
    {"disease": "Pneumonia", "label": "Pneumonia", "xray": 4.7, "final": 31.7, "change": 27.0}
  ],
  "display_rows": [                               // for the ranking card: diseases, or a group of look-alikes
    {"group": "Infection-type opacity", "final": 31.7, "members": [ /* disease objects */ ]},
    {"disease": "Mass", ...}
  ],
  "lead": { /* disease object, highest final */ },
  "xray_lead": { /* disease object, highest X-ray-only score */ },
  "contributions": [                              // effect of each answered question, in % points
    {"symptom": "fever", "label": "Fever", "answer": "yes",
     "effects": [{"disease": "Pneumonia", "points": 12.4}]}
  ],
  "next_questions": {
    "top_candidates": [{"disease": "Pneumonia", "probability": 31.7}],
    "uncertainty_bits": 1.53, "close_call": true, "gap_points": 6.7,
    "questions": [                                // every unanswered question, best first
      {"symptom": "hemoptysis", "label": "Coughing up blood", "detail": "Blood in sputum",
       "info_gain_bits": 0.085, "p_yes": 0.069,
       "if_yes": {"lead": "Pneumonia", "probs": {"Pneumonia": 27.9}},
       "if_no":  {"lead": "Pneumonia", "probs": {"Pneumonia": 35.0}}}
    ]
  },
  "triage": {"level": "URGENT | PRIORITY | ROUTINE", "reasons": [{"level": "PRIORITY", "reason": "..."}]},
  "workup": {"mode": "differential | standard", "close_candidates": ["Pneumonia", "Infiltration"],
             "tests": [{"test": "...", "why": "...", "separates": ["Pneumonia", "Infiltration"]}]},
  "shap": { /* SHAP object for the lead disease */ },
  "normal": {                                     // null if the normal check is not installed or the case is older
    "xray": 71.7, "final": 86.3,                  // chance the X-ray is normal: X-ray alone, with symptoms
    "likely_normal": true, "xray_likely_normal": false, "threshold": 84.4,
    "shap": [{"feature": "X-ray appearance", "shap": 1.09}]   // + = more likely normal (log-odds)
  },
  "headline": {"key": "No_Finding", "label": "No significant abnormality", "final": 86.3}  // else the lead disease
}
```

## SHAP object

```jsonc
{
  "disease": "Pneumonia",
  "base_probability": 3.4, "final_probability": 31.7,     // average patient -> this patient
  "base_log_odds": -3.35, "final_log_odds": -0.77,
  "xray_total": 0.36, "symptom_total": 2.23,              // log-odds; base + xray + symptom = final
  "additivity_error": 0.0,
  "items": [{"feature": "Fever = yes", "group": "symptom", "shap": 0.98},   // sorted by |shap|
            {"feature": "X-ray score: Infiltration", "group": "xray", "shap": 0.31}]
}
```
