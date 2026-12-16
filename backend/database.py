"""
SQLite Database Layer for AI-Powered Chest Disease Assessment CDSS
Provides persistent case storage, audit trails, and clinician sign-off workflows
without requiring external database servers or Docker.
"""

import json
import sqlite3
import uuid
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
DB_PATH = ROOT_DIR / "database" / "cdss.db"


def get_connection():
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(DB_PATH))
    conn.row_factory = sqlite3.Row
    return conn


def init_db():
    conn = get_connection()
    cursor = conn.cursor()
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS cases (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        case_ref TEXT UNIQUE NOT NULL,
        patient_name TEXT,
        patient_age INTEGER,
        patient_sex TEXT,
        clinical_history TEXT,
        symptoms TEXT,
        image_filename TEXT,
        top_diagnosis TEXT,
        confidence REAL,
        vision_confidence REAL,
        alignment_score REAL,
        predictions_json TEXT,
        gradcam_b64 TEXT,
        lime_b64 TEXT,
        shap_json TEXT,
        recommendations_json TEXT,
        counterfactuals_json TEXT,
        review_status TEXT DEFAULT 'pending',
        clinician_notes TEXT DEFAULT '',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
    """)
    conn.commit()
    conn.close()


def generate_unique_case_ref(conn) -> str:
    """Generates a collision-free sequential case reference like CX-1006."""
    cursor = conn.cursor()
    cursor.execute("SELECT COALESCE(MAX(id), 0) + 1 FROM cases")
    next_id = cursor.fetchone()[0]
    candidate = f"CX-{1000 + next_id}"
    cursor.execute("SELECT 1 FROM cases WHERE case_ref = ?", (candidate,))
    if cursor.fetchone() is None:
        return candidate
    return f"CX-{1000 + next_id}-{uuid.uuid4().hex[:4].upper()}"


def save_case(data: dict) -> tuple[int, str]:
    conn = get_connection()
    try:
        cursor = conn.cursor()
        case_ref = data.get("case_ref") or generate_unique_case_ref(conn)
        cursor.execute("""
        INSERT INTO cases (
            case_ref, patient_name, patient_age, patient_sex, clinical_history,
            symptoms, image_filename, top_diagnosis, confidence, vision_confidence,
            alignment_score, predictions_json, gradcam_b64, lime_b64, shap_json,
            recommendations_json, counterfactuals_json, review_status, clinician_notes
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """, (
            case_ref,
            data.get("patient_name", "Anonymous Patient"),
            data.get("patient_age", 55),
            data.get("patient_sex", "M"),
            data.get("clinical_history", ""),
            json.dumps(data.get("symptoms", [])),
            data.get("image_filename", ""),
            data.get("top_diagnosis"),
            data.get("confidence"),
            data.get("vision_confidence"),
            data.get("alignment_score"),
            json.dumps(data.get("predictions", {})),
            data.get("gradcam_b64", ""),
            data.get("lime_b64", ""),
            json.dumps(data.get("shap_features", [])),
            json.dumps(data.get("recommendations", [])),
            json.dumps(data.get("counterfactuals", [])),
            data.get("review_status", "pending"),
            data.get("clinician_notes", ""),
        ))
        case_id = cursor.lastrowid
        conn.commit()
        return case_id, case_ref
    finally:
        conn.close()


def get_all_cases():
    conn = get_connection()
    try:
        cursor = conn.cursor()
        cursor.execute(
            "SELECT id, case_ref, patient_name, patient_age, patient_sex, "
            "top_diagnosis, confidence, review_status, created_at "
            "FROM cases ORDER BY id DESC"
        )
        rows = cursor.fetchall()
        return [dict(r) for r in rows]
    finally:
        conn.close()


def get_case_by_id(case_id: int):
    conn = get_connection()
    try:
        cursor = conn.cursor()
        cursor.execute("SELECT * FROM cases WHERE id = ?", (case_id,))
        row = cursor.fetchone()
        if not row:
            return None
        d = dict(row)
        d["symptoms"] = json.loads(d["symptoms"] or "[]")
        d["predictions"] = json.loads(d["predictions_json"] or "{}")
        d["shap_features"] = json.loads(d["shap_json"] or "[]")
        d["recommendations"] = json.loads(d["recommendations_json"] or "[]")
        d["counterfactuals"] = json.loads(d["counterfactuals_json"] or "[]")
        return d
    finally:
        conn.close()


def update_review(case_id: int, status: str, notes: str) -> bool:
    conn = get_connection()
    try:
        cursor = conn.cursor()
        cursor.execute(
            "UPDATE cases SET review_status = ?, clinician_notes = ? WHERE id = ?",
            (status, notes, case_id),
        )
        affected = cursor.rowcount
        conn.commit()
        return affected > 0
    finally:
        conn.close()
