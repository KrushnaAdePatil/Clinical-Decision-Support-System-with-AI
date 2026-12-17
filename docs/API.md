# Backend API

The frontend talks to the backend only through these endpoints, all wrapped in `frontend/js/api.js`.
A real example of every response is saved in `frontend/mock/*.json` (made by `scripts/export_mock_data.py`).
All responses are JSON; errors return an HTTP 4xx/5xx with `{"detail": "message"}`.

**Login is required** for every `/api` endpoint except `/api/health`, `/api/auth/status`, `/api/auth/login` and
`/api/auth/setup` (see "Accounts" below). Without a valid session the answer is `401 {"detail", "code": "login_required"}`;
while an account still has a temporary password it is `403 {"code": "password_change_required"}` for everything but
`/api/auth/me`, `/api/auth/password` and `/api/auth/logout`. `api.js` sends the cookie and redirects to `login.html` on both.
A doctor only sees their own cases: someone else's case answers `404`, as if it did not exist. A radiologist sees
every case but gets `403` on `POST /api/assess` and `/answers`; an admin gets `403` on every case endpoint.

Percentages are 0–100 numbers with one decimal. Disease ids are the 13 NIH names:
Atelectasis, Cardiomegaly, Consolidation, Edema, Effusion, Emphysema, Fibrosis, Infiltration, Mass, Nodule,
Pleural_Thickening, Pneumonia, Pneumothorax. Each disease is scored independently, so scores don't sum to 100.

| Method | Path | Body / query | Returns | Mock file |
|---|---|---|---|---|
| GET | `/api/health` | – | `{status, device, image_model, fusion}` | – |
| GET | `/api/symptoms` | – | `{symptoms: [{id, label, detail}]}`, 17 questions | symptoms.json |
| GET | `/api/samples` | – | `{samples: [{disease, label, file}]}`, one test image per disease | samples.json |
| GET | `/api/samples/{file}` | – | the JPEG image | sample.jpg |
| POST | `/api/assess` (doctors; 10 per minute, then `429`) | multipart: `image` (file) **or** `sample` (file from /api/samples), `answers` (JSON string), `patient_name`, `patient_age`, `patient_sex` (F/M), `history` | **Assessment result** (saves a new case) | assess.json |
| POST | `/api/cases/{id}/answers` | JSON `{answers: {symptom_id: true/false/null}}`, only the changed ones | Assessment result **without** `image`, `heatmap`, `warnings`, `patient` | answers.json |
| GET | `/api/cases/{id}/heatmap?disease=X` | – | `{disease, png, empty}` Grad-CAM overlay; `png` is a data URL | heatmap.json |
| GET | `/api/cases/{id}/lime?disease=X` | – | `{disease, png, r2, regions: [{region, weight, effect}], grid, samples}` (1–3 s) | lime.json |
| GET | `/api/cases/{id}/shap?disease=X` | – | **SHAP object** (below) | shap.json |
| GET | `/api/cases` | – | `{scope: mine/all, cases: [{id, case_ref, created_at, patient_name, patient_age, patient_sex, image_name, lead, lead_final, triage, review_status, created_by, created_by_name}]}`; doctors get only their own | cases.json |
| GET | `/api/cases/{id}` | – | full Assessment result + `review_status`, `clinician_notes`, `created_by`, `reviewed_by` (names), `reviewed_at`, `ai: {model_version, model, current_model, run_by, snapshot: {ranking, final, xray_top, normal, likely_normal, answered}, review_labels, review_reason}` | case.json |
| POST | `/api/cases/{id}/review` | JSON `{status: confirmed/corrected/escalated/pending, notes, labels?, reason?}`: `labels` (13 disease ids or `"No_Finding"` alone) required for corrected, `reason` for escalated | `{ok, status, reviewed_by, labels, reason}`; confirmed stores the AI's first finding as the label | – |
| GET | `/api/ai/monitoring?reviewers=radiologist\|all` | radiologist, admin | – | `{overall: {n, agreement, top1, top3}, status_counts, per_finding, most_corrected, most_missed, weekly, by_model, model, test_set}`; counts only |
| GET | `/api/metrics` | – | test-set evaluation (see `models/metrics.json`) | metrics.json |
| POST | `/api/chat` | JSON `{message, case_id?}` | `{answer (HTML), source: knowledge/case/fallback, topic, related: [{id, question}]}` | – |
| GET | `/api/chat/suggestions?on_case=true` | – | `{suggestions: [...]}` | – |
| GET | `/figures/{name}.png` | – | evaluation charts | mock/figures/ |

## Accounts

Implemented in `backend/auth.py`; tables `users`, `sessions` and `audit_log` in the same SQLite file as the cases.

| Method | Path | Who | Body | Returns |
|---|---|---|---|---|
| GET | `/api/auth/status` | anyone | – | `{setup_required, user (or null), idle_minutes, min_password}` |
| POST | `/api/auth/setup` | anyone, only while no account exists | `{username, full_name, password}` | `{user}`; creates the first **admin** and logs in |
| POST | `/api/auth/login` | anyone | `{username, password}` | `{user}`; sets the `cdss_session` cookie |
| POST | `/api/auth/logout` | logged in | – | `{ok}` |
| GET | `/api/auth/me` | logged in | – | `{user}` |
| POST | `/api/auth/password` | logged in | `{old_password, new_password}` | `{user}`; ends the user's other sessions |
| PATCH | `/api/auth/profile` | logged in | any of `{hospital, department, experience_years, age, gender, email, phone}` | `{user}`; your own details. Name and `registration_no` are admin-only (400) |
| GET | `/api/admin/users` | admin | – | `{users: [...], roles}` |
| POST | `/api/admin/users` | admin | `{username, full_name, role}` | `{user, temporary_password}` (shown once) |
| PATCH | `/api/admin/users/{id}` | admin | any of `{role, active, full_name, profile: {...every profile field}}` | `{user}`; disabling ends the user's sessions |
| POST | `/api/admin/users/{id}/reset-password` | admin | – | `{temporary_password}`; unlocks and logs the user out |
| GET | `/api/admin/audit?limit=&action=&username=` | admin | – | `{entries: [{at, user_id, username, action, case_id, detail, ip}]}`, newest first |

`user` is `{id, username, full_name, role, active, must_change_password, created_at, last_login, profile}`; `profile` is
`{hospital, department, registration_no, experience_years, age, gender, email, phone}` (null when not given; age 18–100,
experience 0–70, gender female/male/other; the audit log records which profile fields changed, not their values). The password hash
is never sent; it also carries `permissions` and `home` (the role's start page). Roles and permissions
(`PERMISSIONS` in `backend/auth.py`):

| Role | Permissions | Start page |
|---|---|---|
| doctor | `case.create`, `case.answer`, `case.review`, `case.read_own` | index.html |
| radiologist | `case.read_all`, `case.review`, `ai.monitor` | worklist.html |
| admin | `users.manage`, `audit.read`, `ai.monitor` (no case access) | admin.html |

Rules: passwords at least 8 characters, hashed with scrypt and a random salt; 5 wrong passwords lock the account for
15 minutes; a session ends after 30 minutes idle or 12 hours in total; the cookie is `HttpOnly` and `SameSite=Strict`
(set `CDSS_SECURE_COOKIE=1` behind HTTPS); the database stores only the SHA-256 of each session token. Audit actions:
`setup_first_admin, login, login_failed, logout, password_change, password_change_failed, password_reset, user_create,
user_update, case_create, case_view, case_answers, case_review`. Patient names and passwords are never written to it.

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
