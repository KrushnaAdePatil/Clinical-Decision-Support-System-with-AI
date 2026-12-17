# Chest X-ray + Symptom Clinical Decision Support

A decision-support prototype that combines a **chest X-ray model** with the patient's **symptoms** to rank 13 thoracic
findings, explain the result, recommend the most useful next question, estimate urgency and suggest tests.

> Research prototype, not a diagnostic device. The symptom part was trained and evaluated on a **simulated** symptom
> cohort (the X-ray dataset has no symptoms). A clinician must review every result.

## Results (held-out test set: 4,572 images, 1,623 patients)

| Condition | Macro AUROC (95% CI) | Top-1 hit | Top-3 hit |
|---|---|---|---|
| Symptoms only | 0.670 (0.662–0.679) | 23.1% | 49.2% |
| X-ray only | 0.757 (0.748–0.765) | 33.8% | 63.3% |
| X-ray + shuffled symptoms (control) | 0.716 (0.706–0.725) | 29.1% | 56.8% |
| **X-ray + symptoms** | **0.790 (0.782–0.798)** | **38.2%** | **66.6%** |

Adding symptoms improves macro AUROC by **+0.033 (95% CI +0.027 to +0.038)**. The largest gain is for pneumonia
(0.685 → 0.791), one of the findings the X-ray model handles worst. Full tables and charts: [`docs/results.md`](docs/results.md).

### Normal vs abnormal X-ray (added later; era-matched test set)

| Condition | AUROC | 95% CI |
|---|---|---|
| X-ray only | 0.697 | 0.677–0.716 |
| **X-ray + symptoms** | **0.725** | 0.707–0.742 |

A small layer on the frozen X-ray model's features, trained with 7,465 NIH "No Finding" X-rays (`scripts/prepare_normals.py`,
`ml/train_normal.py`). The 13-disease model and its results above are unchanged. "No significant abnormality" is shown only
above a cautious cut-off: 20% of normal and 5% of abnormal test X-rays get that call. Normal and
abnormal test X-rays come from the same patient-ID range, because image features can partly tell scan eras apart.

## Features

- **X-ray model**: DenseNet-121 (ImageNet-pretrained) fine-tuned for 13 findings on NIH ChestX-ray14 images.
- **Symptom fusion**: per-disease logistic regression on the X-ray outputs plus 17 symptom answers (yes / no / unknown).
- **Explainability**: Grad-CAM (where the X-ray model looked), LIME (which image regions support or contradict a disease, with R² fidelity) and exact SHAP values of the fusion model (how much the X-ray and each symptom contributed); plus X-ray-only vs final score for every disease.
- **Next best question**: the unanswered question with the highest expected information gain about the leading diagnosis; answering it updates the result instantly.
- **Urgency indicator**: rule-based URGENT / PRIORITY / ROUTINE from disease danger, probability and red-flag symptoms, with reasons.
- **Suggested tests**: when the top suspects are within 10 percentage points, tests that tell those diseases apart; otherwise first-line workup.
- Pneumonia, consolidation and infiltration are shown as one "infection-type opacity" group because they look alike on X-ray.
- Case history with clinician review, stored locally in SQLite.
- **Accounts and roles**: login with hashed passwords, doctor / radiologist / admin roles, doctors see only their own
  cases, radiologists review every case, admins manage accounts without seeing patient data, the reviewer of every
  case is recorded, account lockout, session timeout and an audit log (see below).

## Run it on another laptop (no dataset or GPU needed)

```bash
git clone <this repository> && cd Clinical-Decision-Support-System-with-AI
python -m venv .venv
source .venv/bin/activate          # Windows: .venv\Scripts\activate
pip install -r requirements-ml.txt # CPU is fine; first install downloads PyTorch (~1 GB)
python run.py                      # opens http://localhost:8001
```

The trained model (`models/image_model.pth`, 28 MB) and 14 example X-rays (`samples/`) are in the repository, so
everything works right after cloning: upload your own frontal chest X-ray or pick an example. On a CPU, reading an X-ray
takes a second or two and LIME about 10–20 seconds. Saved cases go to `database/cases.db` on that laptop only.
Frontend-only work needs no Python packages at all: see `frontend/README.md` (mock mode).

## Run the app

```bash
pip install -r requirements-ml.txt
python run.py            # opens http://localhost:8001
```

Needs `models/image_model.pth`, `models/fusion_model.json` and `models/metrics.json` (produced by the pipeline below).
Test-set examples in the app come from `Dataset/cache<size>/` (size of the X-ray model, see `models/image_training.json`).
To work on the UI only, without models or a GPU, see `frontend/README.md` (mock mode).

## Accounts and login

The first time the app starts with no accounts, the login page asks you to create the **administrator** account.
The admin then adds the other users on the **Admin** page; each gets a temporary password (shown once) and must choose
their own at first login.

| Role | Can do |
|---|---|
| Doctor (clinician) | create cases, answer the questions, see and review their own cases |
| Radiologist / senior | see all cases; confirm, correct or escalate them (read-only report; cannot create cases or change answers) |
| Admin | create and disable accounts, reset passwords, read the audit log; **no access to patient cases** |

Each role lands on its own page after login (doctor: New case, radiologist: Worklist, admin: Admin) and only sees
its own menu items. The rules are one table, `PERMISSIONS` in `backend/auth.py`, checked by every API route; pages
a role does not use redirect to its start page. Because admins see no patient data, someone who both administers
and treats patients uses two accounts.

- Passwords are hashed (scrypt with a random salt, Python standard library: no extra package).
- 5 wrong passwords lock the account for 15 minutes.
- A session ends after 30 minutes without activity or 12 hours in total.
- The session cookie is HttpOnly and SameSite=Strict; the database keeps only a hash of each session token.
- The audit log records logins, failed logins, case creation, opening, answer changes, reviews and account changes,
  without patient names or passwords.
- Cases saved before accounts existed have no owner: only radiologists see them.
- The login check costs about 0.5 ms per request; reading an X-ray is unchanged.
- Tests: `python tests/test_auth.py` (uses a temporary database, never `database/cases.db`).
- Behind HTTPS, set `CDSS_SECURE_COOKIE=1`. Forgotten passwords are reset by an admin; if the only admin forgets
  theirs, delete the `users` and `sessions` tables from `database/cases.db` to run the first-time set-up again.

## The AI and the roles

| Role | How they use the AI |
|---|---|
| Doctor | runs it: each new case runs the X-ray models and the symptom fusion; each answer re-runs the fusion; opens Grad-CAM, LIME and SHAP |
| Radiologist | checks it: sees the AI's result read-only, with a "where the symptoms changed the ranking" card, and confirms, corrects or escalates it |
| Admin | never runs it; watches how it performs on the **AI monitoring** page (counts only, no patient data) |

- **Which model**: every case stores the model version (first 8 characters of a SHA-256 over the model files) and the
  AI's top 3 at creation. The report says "AI result by model … run by Dr …"; the audit log records it.
- **Structured review**: *confirmed* = the AI's first finding is right; *corrected* = the reviewer ticks the right
  finding(s) (any of the 13, or Normal alone); *escalated* = a reason is required. The AI's answer at review time
  (after the doctor's answers) is stored next to the reviewer's label.
- **AI monitoring** (radiologists and admins): agreement rate, live Top-1 / Top-3 against reviewers' labels compared
  with the test set (38.2% / 66.6%), per finding, most corrected, most missed, by week and by model version.
  By default only radiologists' reviews count; "All reviews" adds doctors' reviews of their own cases.
- **Rate limit**: at most 10 new assessments per user per minute (each one runs the GPU); explanations are not limited.
- Code: `backend/ai_tracking.py`; the models themselves are unchanged.

## Reproduce the pipeline

The dataset is the Kaggle copy of NIH ChestX-ray14 with `XRays/train/<Disease>/` and `XRays/test/<Disease>/` folders.

```bash
python scripts/preprocess_cache.py /path/to/XRays     # 1. resize to 224px + multi-label manifest (~1 min)
python ml/train_image.py --arch densenet121 --epochs 8 --lr 1e-4 \
       --weight-decay 1e-2 --dropout 0.3 --batch-size 32 --tag densenet121_v1   # 2. X-ray model (~8 min on an RTX 2050)
cp models/image_model_densenet121_v1.pth models/image_model.pth
cp models/image_training_densenet121_v1.json models/image_training.json
python ml/extract_image_outputs.py                     # 3. X-ray outputs for the fusion and test splits
python ml/train_fusion.py                              # 4. fusion model, chosen by 5-fold cross-validation
python ml/evaluate.py                                  # 5. test-set evaluation -> models/metrics.json, docs/
```

Splits are by patient (seed 42): 60% X-ray model training, 10% X-ray model validation, 30% fusion training; the Kaggle
test split is used only in step 5.

## Project structure

```
ml/
  image_model.py         X-ray model definitions and shared preprocessing
  train_image.py         Stage 1: train the X-ray model
  symptoms.py            Stage 2: simulated symptom cohort (noisy-OR), see docs/symptom_table.md
  extract_image_outputs.py, train_fusion.py   Stage 3: fusion model
  evaluate.py            Stage 4: test-set evaluation, bootstrap CIs, charts
  fusion_runtime.py      run the fusion model and compute per-answer effects
  next_question.py       next best question (expected information gain)
  triage.py              urgency indicator
  workup.py              test recommendations
  xai.py                 Grad-CAM
  explain.py             SHAP (exact, fusion model) and LIME (X-ray model)
  cdss.py                joins everything into one assessment
backend/                 FastAPI JSON API (docs/API.md), SQLite case store, accounts (auth.py) and AI tracking
                         (ai_tracking.py: model version, review labels, monitoring); also serves frontend/
tests/test_auth.py       login, roles, case ownership, lockout, timeout and audit-log tests
frontend/                static HTML/CSS/JS, one file per UI component, mock data for working
                         without the backend (see frontend/README.md)
models/                  trained models, splits and metrics
docs/                    results, symptom table, figures
scripts/preprocess_cache.py
```

## X-ray model experiments

| X-ray model | Validation macro AUROC |
|---|---|
| DenseNet-121, ImageNet start (main model) | 0.745 |
| ResNet-18, ImageNet start | 0.728 |
| DenseNet-121, CheXpert-pretrained (TorchXRayVision) | 0.706 |
| DenseNet-121, MIMIC-CXR-pretrained (TorchXRayVision) | 0.636 |
| DenseNet-121 at 320×320 instead of 224×224 | 0.748 (alone: +0.002 over 224×224) |
| **Average of DenseNet-121 224×224 + 320×320 (used)** | **0.758** |
| Average of DenseNet-121 224 + 320 + ResNet-18 | 0.760 (+0.002 more for a third model: not worth it) |
| Average of all four (adds CheXpert DenseNet) | 0.762 (needs the optional TorchXRayVision package) |

The app averages the 13 disease scores of the two DenseNets (each reads the X-ray at its own training size). Grad-CAM,
LIME and the normal check use the 224×224 model. On the test set this ensemble raised X-ray only from 0.741 to 0.757 and
X-ray + symptoms from 0.779 to 0.790, improving all 13 findings; reading an X-ray takes about 20 ms on the GPU and 0.1 s on a CPU.

Chest-X-ray pre-training from other hospitals transferred worse than ImageNet pre-training on this data, consistent
with published work on cross-dataset generalisation of chest X-ray models.

## Limitations

- Symptoms are **simulated** from the true labels, so the size of the symptom gain depends on the symptom model;
  evaluation with a ±30% perturbed table gave the same result (0.779). Real paired data (e.g. MIMIC-CXR with emergency
  department notes) is future work.
- The Kaggle copy contains **no normal X-rays**, so the system cannot say a chest is normal.
- NIH labels were text-mined from reports and are noisy; pneumonia, consolidation and infiltration overlap heavily.
- Grad-CAM shows that for some findings (notably pneumonia) the X-ray model also uses non-anatomical cues such as image
  borders and markers (shortcut learning). Treat such heatmaps, and those scores, with caution.
- Expect lower performance on images from other hospitals, phone photos and children.
