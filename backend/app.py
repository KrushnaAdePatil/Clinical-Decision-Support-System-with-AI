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
Login:  POST /api/auth/login, /api/auth/logout, /api/auth/setup (first admin), /api/auth/password
        GET  /api/auth/status, /api/auth/me
AI:     GET  /api/ai/monitoring        live AI performance against reviewers' labels (radiologist, admin)
Profile: PATCH /api/auth/profile       your own profile (not name, role or registration number)
Admin:  GET/POST /api/admin/users, PATCH /api/admin/users/{id}, POST /api/admin/users/{id}/reset-password,
        GET  /api/admin/audit
Every /api route except health, auth/status, auth/login and auth/setup needs a logged-in session (backend/auth.py).
Doctors create and answer their own cases; radiologists see and review all cases; admins manage accounts only.
"""

import csv
import threading
import time
from collections import defaultdict, deque
import json
import os
import sys
from io import BytesIO
from pathlib import Path
from urllib.parse import quote

from fastapi import FastAPI, File, Form, HTTPException, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, Response, RedirectResponse
from fastapi.staticfiles import StaticFiles
from PIL import Image, UnidentifiedImageError

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "ml"))
sys.path.insert(0, str(ROOT / "backend"))

import ai_tracking  # noqa: E402
import auth  # noqa: E402
import database as db  # noqa: E402
from chatbot import ProjectGuide  # noqa: E402
from cdss import CDSS, DISPLAY  # noqa: E402
from image_model import CLASSES  # noqa: E402
from symptoms import SYMPTOMS  # noqa: E402

MAX_UPLOAD_BYTES = 15 * 1024 * 1024
STATIC_MAX_AGE = int(os.environ.get("CDSS_STATIC_MAX_AGE", "0"))  # seconds; 0 = always revalidate

db.init_db()
auth.init_db()
auth.purge_expired_sessions()
engine = CDSS()
MODEL = ai_tracking.model_info(ROOT / "models", engine)  # version fingerprint of the loaded models
guide = ProjectGuide(engine, db.get_case)  # offline project chatbot (backend/chatbot.py)
# Test-set examples at the model's input size. A fresh clone has no Dataset/ folder, so it falls back to
# the small samples/ folder in the repository (one example per disease plus one normal; scripts/export_samples.py).
CACHE = ROOT / "Dataset" / f"cache{engine.image_size}"
if not (CACHE / "manifest.csv").exists():
    CACHE = ROOT / "samples"
app = FastAPI(title="Chest X-ray + Symptom Clinical Decision Support")
# Lets the frontend run on a separate local dev server (e.g. port 5500) against this API.
app.add_middleware(CORSMiddleware, allow_origin_regex=r"https?://(localhost|127\.0\.0\.1)(:\d+)?",
                   allow_methods=["*"], allow_headers=["*"], allow_credentials=True)

# ------------------------------------------------------------------ login check
# /api routes that work without logging in. Everything else under /api needs a valid session cookie.
PUBLIC_API = {"/api/health", "/api/auth/status", "/api/auth/login", "/api/auth/setup"}
# While an account must change its (temporary) password, only these work.
PASSWORD_CHANGE_API = {"/api/auth/me", "/api/auth/password", "/api/auth/logout"}
# Set CDSS_SECURE_COOKIE=1 when the app is served over HTTPS, so the cookie is never sent over plain HTTP.
SECURE_COOKIE = os.environ.get("CDSS_SECURE_COOKIE") == "1"


def _ip(request: Request):
    return request.client.host if request.client else None


# Pages that open without logging in. Every other page sends a visitor without a session to the login page.
PUBLIC_PAGES = {"/login.html"}


def _is_page(path: str) -> bool:
    return path == "/" or path.endswith(".html")


@app.middleware("http")
async def require_login(request: Request, call_next):
    path = request.url.path
    if not path.startswith("/api/"):
        if _is_page(path) and path not in PUBLIC_PAGES and request.method == "GET":
            user = auth.session_user(request.cookies.get(auth.SESSION_COOKIE))
            if user is None or user["must_change"]:
                target = (path.lstrip("/") or "index.html") + (f"?{request.url.query}" if request.url.query else "")
                change = "&change=1" if user is not None else ""
                return RedirectResponse(f"/login.html?next={quote(target, safe='')}{change}", status_code=302)
            page = path.lstrip("/") or "index.html"
            # A page this role does not use (e.g. an admin on the worklist) goes to the role's own start page.
            # Radiologists open index.html only to look at a case (?case=...), not to start a new one.
            no_new_case = page == "index.html" and not auth.can(user, "case.create") and "case" not in request.query_params
            if page not in auth.PAGES.get(user["role"], ()) or no_new_case:
                return RedirectResponse("/" + auth.HOME_PAGE[user["role"]], status_code=302)
        response = await call_next(request)
        # Always ask the server whether a page, script or style changed (a quick 304 if not), so browsers
        # never run an old copy after an update. The public demo (CDSS_STATIC_MAX_AGE, set by scripts/go_live.sh)
        # lets browsers keep scripts, styles, fonts and images for a few minutes instead: over a slow tunnel
        # every check is a long round trip. HTML pages are always checked.
        if STATIC_MAX_AGE and path.startswith(("/js/", "/css/", "/fonts/", "/img/")):
            response.headers.setdefault("Cache-Control", f"private, max-age={STATIC_MAX_AGE}")
        response.headers.setdefault("Cache-Control", "no-cache")
        return response
    if path in PUBLIC_API or request.method == "OPTIONS":
        return await call_next(request)
    user = auth.session_user(request.cookies.get(auth.SESSION_COOKIE))
    if user is None:
        return JSONResponse({"detail": "Please log in.", "code": "login_required"}, status_code=401)
    if user["must_change"] and path not in PASSWORD_CHANGE_API:
        return JSONResponse({"detail": "Change your temporary password first.", "code": "password_change_required"},
                            status_code=403)
    request.state.user = user
    return await call_next(request)


def _user(request: Request) -> dict:
    return request.state.user


FORBIDDEN = {
    "case.create": "Only doctors create cases.",
    "case.answer": "Only the treating doctor changes the answers; radiologists review the result.",
    "case.review": "Your role cannot review cases.",
    "ai.monitor": "Only radiologists and administrators see AI monitoring.",
    "users.manage": "Only administrators manage accounts.",
    "audit.read": "Only administrators read the audit log.",
}


def _require(request: Request, permission: str) -> dict:
    user = _user(request)
    if not auth.can(user, permission):
        raise HTTPException(403, FORBIDDEN.get(permission, "Your role does not allow this."))
    return user


# New assessments per user per minute. Each one runs the X-ray models on the GPU; a stuck button or a script
# must not starve the other users. Explanations and answer changes are not limited.
ASSESS_PER_MINUTE = 10
_recent_assess = defaultdict(deque)
_rate_lock = threading.Lock()


def _check_rate(user: dict):
    now = time.monotonic()
    with _rate_lock:
        q = _recent_assess[user["id"]]
        while q and now - q[0] > 60:
            q.popleft()
        if len(q) >= ASSESS_PER_MINUTE:
            wait = int(60 - (now - q[0])) + 1
            raise HTTPException(429, f"Too many new cases in one minute ({ASSESS_PER_MINUTE}). Try again in {wait} s.")
        q.append(now)


def _case_for(request: Request, case_id: int) -> dict:
    """The case if this user may open it. A case of another doctor answers 404, so its existence is not revealed.
    Admins have no access to patient data at all (403)."""
    if not auth.reads_cases(_user(request)):
        raise HTTPException(403, "Administrators do not have access to patient cases.")
    case = db.get_case(case_id)
    if case is None or not auth.can_access_case(_user(request), case):
        raise HTTPException(404, "Case not found")
    return case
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
    return {"ok": True, "device": str(engine.device), "classes": len(CLASSES), "model_version": MODEL["version"]}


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
    request: Request,
    image: UploadFile | None = File(None),
    sample: str = Form(""),
    answers: str = Form("{}"),
    patient_name: str = Form(""),
    patient_age: str = Form(""),
    patient_sex: str = Form(""),
    history: str = Form(""),
):
    _check_rate(_require(request, "case.create"))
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
    user = _user(request)
    snap = ai_tracking.snapshot(result)
    case_id, case_ref = db.save_case(patient, image_name, gray, logits, result["answers"], stored, created_by=user["id"],
                                     model_version=MODEL["version"], ai_snapshot=snap)
    auth.audit(user, "case_create", case_id,
               f"{case_ref}; AI model {MODEL['version']}: {', '.join(snap['ranking'])}", _ip(request))
    ai = {"model_version": MODEL["version"], "model": MODEL["description"], "run_by": user["full_name"],
          "snapshot": snap, "review_labels": None, "review_reason": None}
    return {"case_id": case_id, "case_ref": case_ref, "patient": patient, "created_by": user["full_name"], "ai": ai, **result}


@app.post("/api/cases/{case_id}/answers")
async def change_answers(case_id: int, request: Request):
    _require(request, "case.answer")
    case = _case_for(request, case_id)
    body = await request.json()
    answers = {**case["answers"], **_parse_answers(json.dumps(body.get("answers", {})))}
    result = engine.assess(case["image_logits"], answers)
    db.update_assessment(case_id, result["answers"], result)
    changed = sorted(k for k in answers if answers[k] != case["answers"].get(k))
    auth.audit(_user(request), "case_answers", case_id, "changed: " + ", ".join(changed), _ip(request))
    return {"case_id": case_id, **result}


@app.get("/api/cases/{case_id}/heatmap")
def heatmap(case_id: int, disease: str, request: Request):
    if disease not in CLASSES:
        raise HTTPException(400, "Unknown disease")
    case = _case_for(request, case_id)
    return engine.heatmap(case["gray"], disease)


@app.get("/api/cases/{case_id}/lime")
def lime(case_id: int, disease: str, request: Request):
    if disease not in CLASSES:
        raise HTTPException(400, "Unknown disease")
    case = _case_for(request, case_id)
    return engine.lime(case["gray"], disease)


@app.get("/api/cases/{case_id}/shap")
def shap(case_id: int, disease: str, request: Request):
    if disease not in CLASSES:
        raise HTTPException(400, "Unknown disease")
    case = _case_for(request, case_id)
    return engine.shap(case["image_logits"], case["answers"], disease)


@app.get("/api/cases")
def cases(request: Request):
    user = _user(request)
    if not auth.reads_cases(user):
        raise HTTPException(403, "Administrators do not have access to patient cases.")
    return {"cases": db.list_cases(owner_id=None if auth.sees_all_cases(user) else user["id"]),
            "scope": "all" if auth.sees_all_cases(user) else "mine"}


def _name_of(user_id):
    u = auth.get_user(user_id) if user_id else None
    return u["full_name"] if u else None


def _ai_block(case: dict) -> dict:
    """Which model produced the case, who ran it, what it said, and the reviewer's labels."""
    version = case.get("model_version")
    return {
        "model_version": version,
        "model": MODEL["description"] if version == MODEL["version"] else
                 ("an earlier model version" if version else "recorded before model tracking"),
        "current_model": version == MODEL["version"],
        "run_by": _name_of(case.get("created_by")),
        "snapshot": case.get("ai_snapshot"),
        "review_labels": case.get("review_labels"),
        "review_reason": case.get("review_reason"),
    }


@app.get("/api/cases/{case_id}")
def case_detail(case_id: int, request: Request):
    from xai import gray_png_b64
    case = _case_for(request, case_id)
    auth.audit(_user(request), "case_view", case_id, case["case_ref"], _ip(request))
    # Recompute from the stored X-ray outputs and answers, so older cases also get
    # every current explanation (SHAP etc.). Fast: the X-ray model is not re-run.
    result = engine.assess(case["image_logits"], case["answers"])
    return {
        "case_id": case["id"], "case_ref": case["case_ref"], "created_at": case["created_at"],
        "patient": {"name": case["patient_name"], "age": case["patient_age"], "sex": case["patient_sex"],
                    "history": case["history"]},
        "image_name": case["image_name"], "review_status": case["review_status"],
        "clinician_notes": case["clinician_notes"], "image": gray_png_b64(case["gray"]),
        "created_by": _name_of(case.get("created_by")), "reviewed_by": _name_of(case.get("reviewed_by")),
        "reviewed_at": case.get("reviewed_at"), "ai": _ai_block(case),
        "heatmap": engine.heatmap(case["gray"], result["lead"]["disease"]),
        "warnings": [], **result,
    }


@app.post("/api/cases/{case_id}/review")
async def review(case_id: int, request: Request):
    body = await request.json()
    status = str(body.get("status", "")).lower()
    if status not in db.REVIEW_STATUSES:
        raise HTTPException(400, f"status must be one of {sorted(db.REVIEW_STATUSES)}")
    user = _require(request, "case.review")
    case = _case_for(request, case_id)
    # What the AI says now (after the answers) is what the reviewer judged.
    current = ai_tracking.snapshot(engine.assess(case["image_logits"], case["answers"]))
    labels, reason = None, str(body.get("reason") or "").strip()[:300]
    if status == "confirmed":
        labels = [current["ranking"][0]]  # the AI's first finding is right
    elif status == "corrected":
        try:
            labels = ai_tracking.clean_labels(body.get("labels"))
        except ValueError as e:
            raise HTTPException(400, str(e))
    elif status == "escalated" and not reason:
        raise HTTPException(400, "Give a short reason for escalating.")
    if status != "escalated":
        reason = ""
    db.update_review(case_id, status, str(body.get("notes", ""))[:2000], reviewer_id=user["id"], reviewer_role=user["role"],
                     labels=labels, reason=reason, ai_at_review=current if status != "pending" else None)
    detail = f"{case['review_status']} -> {status}; AI: {', '.join(current['ranking'])}"
    if labels:
        detail += f"; correct: {', '.join(labels)}"
    auth.audit(user, "case_review", case_id, detail, _ip(request))
    return {"ok": True, "status": status, "reviewed_by": user["full_name"], "labels": labels, "reason": reason or None}


@app.get("/api/ai/monitoring")
def ai_monitoring(request: Request, reviewers: str = "radiologist"):
    """How the AI does in real use, measured against reviewers' labels. Counts only: no patient data."""
    _require(request, "ai.monitor")
    role = None if reviewers == "all" else "radiologist"
    out = ai_tracking.monitoring(db.review_rows(), role)
    out["model"] = MODEL
    test = ROOT / "models" / "metrics.json"
    if test.exists():
        cond = json.loads(test.read_text()).get("conditions", {}).get("xray_symptoms", {})
        if cond:
            out["test_set"] = {"top1": round(100 * cond["top1_hit"], 1), "top3": round(100 * cond["top3_hit"], 1)}
    return out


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
    if case_id is not None:
        case = db.get_case(case_id)
        if case is None or not auth.can_access_case(_user(request), case):
            case_id = None  # answer generally rather than reveal another doctor's case
    return guide.reply(str(body.get("message", "")), case_id)


# ------------------------------------------------------------------ login, logout, password
async def _body(request: Request) -> dict:
    try:
        body = await request.json()
    except ValueError:
        raise HTTPException(400, "Expected a JSON body.")
    if not isinstance(body, dict):
        raise HTTPException(400, "Expected a JSON object.")
    return body


def _set_session(response: Response, token: str):
    response.set_cookie(auth.SESSION_COOKIE, token, httponly=True, samesite="strict", secure=SECURE_COOKIE,
                        max_age=auth.MAX_HOURS * 3600, path="/")


@app.get("/api/auth/status")
def auth_status(request: Request):
    """Public: whether first-time set-up is needed and who is logged in (if anyone)."""
    user = auth.session_user(request.cookies.get(auth.SESSION_COOKIE))
    return {"setup_required": auth.user_count() == 0, "user": auth.public(user),
            "idle_minutes": auth.IDLE_MINUTES, "min_password": auth.MIN_PASSWORD}


@app.post("/api/auth/setup")
async def auth_setup(request: Request, response: Response):
    """Creates the first admin account. Refused once any account exists."""
    body = await _body(request)
    try:
        user = auth.setup_first_admin(body.get("username"), body.get("full_name"), body.get("password"))
    except auth.AuthError as e:
        raise HTTPException(400, str(e))
    auth.audit(user, "setup_first_admin", ip=_ip(request))
    _set_session(response, auth.create_session(user["id"], _ip(request)))
    return {"user": auth.public(user)}


@app.post("/api/auth/login")
async def login(request: Request, response: Response):
    body = await _body(request)
    try:
        user = auth.authenticate(body.get("username"), body.get("password"))
    except auth.AuthError as e:
        auth.audit(None, "login_failed", detail=str(e), ip=_ip(request),
                   username=str(body.get("username", ""))[:40].strip().lower())
        raise HTTPException(401, str(e))
    auth.end_session(request.cookies.get(auth.SESSION_COOKIE))  # a new session id at every login
    _set_session(response, auth.create_session(user["id"], _ip(request)))
    auth.audit(user, "login", ip=_ip(request))
    return {"user": auth.public(user)}


@app.post("/api/auth/logout")
def logout(request: Request, response: Response):
    auth.end_session(request.cookies.get(auth.SESSION_COOKIE))
    response.delete_cookie(auth.SESSION_COOKIE, path="/")
    auth.audit(_user(request), "logout", ip=_ip(request))
    return {"ok": True}


@app.get("/api/auth/me")
def me(request: Request):
    return {"user": auth.public(_user(request))}


@app.patch("/api/auth/profile")
async def update_my_profile(request: Request):
    """Every logged-in user edits their own profile (not name, role or registration number)."""
    user = _user(request)
    body = await _body(request)
    if not isinstance(body, dict) or not body:
        raise HTTPException(400, "Nothing to change.")
    try:
        updated = auth.update_profile(user["id"], body)
    except auth.AuthError as e:
        raise HTTPException(400, str(e))
    auth.audit(user, "profile_update", detail="fields: " + ", ".join(sorted(body)), ip=_ip(request))
    return {"user": updated}


@app.post("/api/auth/password")
async def change_password(request: Request):
    body = await _body(request)
    user = _user(request)
    try:
        auth.change_password(user["id"], body.get("old_password"), body.get("new_password"),
                             keep_token=request.cookies.get(auth.SESSION_COOKIE))
    except auth.AuthError as e:
        auth.audit(user, "password_change_failed", detail=str(e), ip=_ip(request))
        raise HTTPException(400, str(e))
    auth.audit(user, "password_change", ip=_ip(request))
    return {"user": auth.public(auth.get_user(user["id"]))}


# ------------------------------------------------------------------ admin: accounts and audit log
@app.get("/api/admin/users")
def admin_users(request: Request):
    _require(request, "users.manage")
    return {"users": auth.list_users(), "roles": list(auth.ROLES)}


@app.post("/api/admin/users")
async def admin_create_user(request: Request):
    admin = _require(request, "users.manage")
    body = await _body(request)
    try:
        user, temp = auth.create_user(body.get("username"), body.get("full_name"), body.get("role"))
    except auth.AuthError as e:
        raise HTTPException(400, str(e))
    auth.audit(admin, "user_create", detail=f"{user['username']} as {user['role']}", ip=_ip(request))
    return {"user": user, "temporary_password": temp}


@app.patch("/api/admin/users/{user_id}")
async def admin_update_user(user_id: int, request: Request):
    admin = _require(request, "users.manage")
    body = await _body(request)
    active = body.get("active")
    profile = body.get("profile") or {}
    if not isinstance(profile, dict):
        raise HTTPException(400, "profile must be an object.")
    try:
        user = auth.update_user(user_id, admin["id"], role=body.get("role"), full_name=body.get("full_name"),
                                active=None if active is None else bool(active), profile=profile)
    except auth.AuthError as e:
        raise HTTPException(400, str(e))
    # Role, active and name are written in full; for personal details only which fields changed.
    changes = [f"{k}={body[k]}" for k in ("role", "active", "full_name") if k in body]
    if profile:
        changes.append("profile: " + ", ".join(sorted(profile)))
    auth.audit(admin, "user_update", detail=f"{user['username']}: {'; '.join(changes)}", ip=_ip(request))
    return {"user": user}


@app.post("/api/admin/users/{user_id}/reset-password")
def admin_reset_password(user_id: int, request: Request):
    admin = _require(request, "users.manage")
    try:
        temp = auth.reset_password(user_id)
    except auth.AuthError as e:
        raise HTTPException(404, str(e))
    auth.audit(admin, "password_reset", detail=auth.get_user(user_id)["username"], ip=_ip(request))
    return {"temporary_password": temp}


@app.get("/api/admin/audit")
def admin_audit(request: Request, limit: int = 200, action: str = "", username: str = ""):
    _require(request, "audit.read")
    return {"entries": auth.list_audit(limit, action or None, username or None)}


# The frontend is mounted last so that /api/... and /figures/... take priority.
app.mount("/", StaticFiles(directory=ROOT / "frontend", html=True), name="frontend")
