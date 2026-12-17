"""FastAPI web app for the chest X-ray + symptom decision-support system.

Pages:  the static frontend in frontend/ (index.html, cases.html, evaluation.html, method.html)
        is served at /. It talks to the API below only; see docs/API.md.
API:    POST /api/assess                 X-ray + patient + answers -> full assessment (saved as a case)
        POST /api/cases/{id}/answers     change answers -> instant re-assessment (no X-ray re-run)
        GET  /api/cases/{id}/heatmap     Grad-CAM for any disease
        GET  /api/cases/{id}/lime        LIME region map for any disease (on demand, ~1-3 s)
        GET  /api/cases/{id}/shap        exact SHAP values of the fusion model for any disease
        GET  /api/cases, /api/cases/{id}, POST /api/cases/{id}/review
        GET  /api/symptoms, /api/samples, /api/metrics, /api/health
"""

import csv
import json
import sys
from io import BytesIO
from pathlib import Path

from fastapi import FastAPI, File, Form, HTTPException, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from PIL import Image, UnidentifiedImageError

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "ml"))
sys.path.insert(0, str(ROOT / "backend"))

import database as db  # noqa: E402
from chatbot import ProjectGuide  # noqa: E402
from cdss import CDSS, DISPLAY  # noqa: E402
from image_model import CLASSES  # noqa: E402
from symptoms import SYMPTOMS  # noqa: E402

MAX_UPLOAD_BYTES = 15 * 1024 * 1024

db.init_db()
engine = CDSS()
guide = ProjectGuide(engine, db.get_case)  # offline project chatbot (backend/chatbot.py)
# Test-set examples at the model's input size. A fresh clone has no Dataset/ folder, so it falls back to
# the small samples/ folder in the repository (one example per disease plus one normal; scripts/export_samples.py).
CACHE = ROOT / "Dataset" / f"cache{engine.image_size}"
if not (CACHE / "manifest.csv").exists():
    CACHE = ROOT / "samples"
app = FastAPI(title="Chest X-ray + Symptom Clinical Decision Support")
# Lets the frontend run on a separate local dev server (e.g. port 5500) against this API.
app.add_middleware(CORSMiddleware, allow_origin_regex=r"https?://(localhost|127\.0\.0\.1)(:\d+)?",
                   allow_methods=["*"], allow_headers=["*"])
(ROOT / "docs" / "figures").mkdir(parents=True, exist_ok=True)
app.mount("/figures", StaticFiles(directory=ROOT / "docs" / "figures"), name="figures")


def _load_samples():
    """One clear test-set example per disease (an image with only that label)."""
    manifest = CACHE / "manifest.csv"
    if not manifest.exists():
        return []
    picked = {}
    with open(manifest, newline="") as f:
        for r in csv.DictReader(f):
            if r["split"] != "test":
                continue
            labels = [c for c in CLASSES if r[c] == "1"]
            if len(labels) == 1 and labels[0] not in picked:
                picked[labels[0]] = r["file"]
    out = [{"disease": c, "label": DISPLAY[c], "file": picked[c]} for c in CLASSES if c in picked]
    normals = CACHE / "normals.csv"
    if normals.exists():  # one normal ("No Finding") test X-ray from the same era as the test set
        test_ids = [int(Path(f).name.split("_")[0]) for f in picked.values()]
        with open(normals, newline="") as f:
            rows = [r for r in csv.DictReader(f) if r["split"] == "test" and test_ids
                    and min(test_ids) - 2000 <= int(r["patient"]) <= max(test_ids) + 2000]
        if rows:
            out.insert(0, {"disease": "No_Finding", "label": "Normal (no finding)", "file": rows[0]["file"]})
    return out


SAMPLES = _load_samples()
SAMPLE_FILES = {s["file"] for s in SAMPLES}


# ------------------------------------------------------------------ API
@app.get("/api/health")
def health():
    return {"ok": True, "device": str(engine.device), "classes": len(CLASSES)}


@app.get("/api/symptoms")
def symptoms():
    return {"symptoms": [{"id": k, "label": v[0], "detail": v[1]} for k, v in SYMPTOMS.items()]}


@app.get("/api/samples")
def samples():
    return {"samples": SAMPLES}


@app.get("/api/samples/{split}/{name}")
def sample_image(split: str, name: str):
    rel = f"{split}/{name}"
    if rel not in SAMPLE_FILES:
        raise HTTPException(404, "Unknown sample")
    return FileResponse(CACHE / rel)


def _parse_answers(raw: str) -> dict:
    try:
        data = json.loads(raw or "{}")
    except json.JSONDecodeError:
        raise HTTPException(400, "answers must be JSON")
    if not isinstance(data, dict):
        raise HTTPException(400, "answers must be an object")
    return {k: v for k, v in data.items() if k in SYMPTOMS and v in (True, False, None)}


@app.post("/api/assess")
async def assess(
    image: UploadFile | None = File(None),
    sample: str = Form(""),
    answers: str = Form("{}"),
    patient_name: str = Form(""),
    patient_age: str = Form(""),
    patient_sex: str = Form(""),
    history: str = Form(""),
):
    if image is not None and image.filename:
        content = await image.read()
        if not content:
            raise HTTPException(400, "The uploaded file is empty.")
        if len(content) > MAX_UPLOAD_BYTES:
            raise HTTPException(413, "Image is larger than 15 MB.")
        try:
            pil = Image.open(BytesIO(content))
            pil.load()
        except (UnidentifiedImageError, OSError):
            raise HTTPException(400, "That file is not an image the server can read (use PNG or JPEG).")
        image_name = Path(image.filename).name[:200]
    elif sample in SAMPLE_FILES:
        pil = Image.open(CACHE / sample)
        image_name = f"sample:{sample}"
    else:
        raise HTTPException(400, "Upload a chest X-ray or choose a sample.")

    try:
        age = int(float(patient_age)) if patient_age.strip() else None
        age = age if age is None or 0 < age < 120 else None
    except ValueError:
        age = None
    patient = {"name": patient_name.strip()[:120] or None, "age": age,
               "sex": patient_sex if patient_sex in ("M", "F") else None, "history": history.strip()[:2000] or None}
    parsed = _parse_answers(answers)

    result, gray, logits = engine.full_assessment(pil, parsed, age)
    stored = {k: v for k, v in result.items() if k not in ("image", "heatmap")}
    case_id, case_ref = db.save_case(patient, image_name, gray, logits, result["answers"], stored)
    return {"case_id": case_id, "case_ref": case_ref, "patient": patient, **result}


@app.post("/api/cases/{case_id}/answers")
async def change_answers(case_id: int, request: Request):
    case = db.get_case(case_id)
    if case is None:
        raise HTTPException(404, "Case not found")
    body = await request.json()
    answers = {**case["answers"], **_parse_answers(json.dumps(body.get("answers", {})))}
    result = engine.assess(case["image_logits"], answers)
    db.update_assessment(case_id, result["answers"], result)
    return {"case_id": case_id, **result}


@app.get("/api/cases/{case_id}/heatmap")
def heatmap(case_id: int, disease: str):
    if disease not in CLASSES:
        raise HTTPException(400, "Unknown disease")
    case = db.get_case(case_id)
    if case is None:
        raise HTTPException(404, "Case not found")
    return engine.heatmap(case["gray"], disease)


@app.get("/api/cases/{case_id}/lime")
def lime(case_id: int, disease: str):
    if disease not in CLASSES:
        raise HTTPException(400, "Unknown disease")
    case = db.get_case(case_id)
    if case is None:
        raise HTTPException(404, "Case not found")
    return engine.lime(case["gray"], disease)


@app.get("/api/cases/{case_id}/shap")
def shap(case_id: int, disease: str):
    if disease not in CLASSES:
        raise HTTPException(400, "Unknown disease")
    case = db.get_case(case_id)
    if case is None:
        raise HTTPException(404, "Case not found")
    return engine.shap(case["image_logits"], case["answers"], disease)


@app.get("/api/cases")
def cases():
    return {"cases": db.list_cases()}


@app.get("/api/cases/{case_id}")
def case_detail(case_id: int):
    from xai import gray_png_b64
    case = db.get_case(case_id)
    if case is None:
        raise HTTPException(404, "Case not found")
    # Recompute from the stored X-ray outputs and answers, so older cases also get
    # every current explanation (SHAP etc.). Fast: the X-ray model is not re-run.
    result = engine.assess(case["image_logits"], case["answers"])
    return {
        "case_id": case["id"], "case_ref": case["case_ref"], "created_at": case["created_at"],
        "patient": {"name": case["patient_name"], "age": case["patient_age"], "sex": case["patient_sex"],
                    "history": case["history"]},
        "image_name": case["image_name"], "review_status": case["review_status"],
        "clinician_notes": case["clinician_notes"], "image": gray_png_b64(case["gray"]),
        "heatmap": engine.heatmap(case["gray"], result["lead"]["disease"]),
        "warnings": [], **result,
    }


@app.post("/api/cases/{case_id}/review")
async def review(case_id: int, request: Request):
    body = await request.json()
    status = str(body.get("status", "")).lower()
    if status not in db.REVIEW_STATUSES:
        raise HTTPException(400, f"status must be one of {sorted(db.REVIEW_STATUSES)}")
    if not db.update_review(case_id, status, str(body.get("notes", ""))[:2000]):
        raise HTTPException(404, "Case not found")
    return {"ok": True, "status": status}


@app.get("/api/metrics")
def metrics():
    models = ROOT / "models"
    out = {}
    for key, name in (("test", "metrics.json"), ("image_training", "image_training.json"), ("fusion", "fusion_model.json"),
                      ("normal", "normal_metrics.json")):
        f = models / name
        if f.exists():
            data = json.loads(f.read_text())
            out[key] = {"cv_macro_auroc": data.get("cv_macro_auroc"), "train_images": data.get("train_images")} if key == "fusion" else data
    if not out:
        return JSONResponse({"error": "No evaluation found. Run python ml/evaluate.py"}, status_code=404)
    return out


@app.get("/api/chat/suggestions")
def chat_suggestions(on_case: bool = False):
    return {"suggestions": guide.suggestions(on_case)}


@app.post("/api/chat")
async def chat(request: Request):
    body = await request.json()
    case_id = body.get("case_id")
    case_id = int(case_id) if isinstance(case_id, (int, str)) and str(case_id).isdigit() else None
    return guide.reply(str(body.get("message", "")), case_id)


# The frontend is mounted last so that /api/... and /figures/... take priority.
app.mount("/", StaticFiles(directory=ROOT / "frontend", html=True), name="frontend")
