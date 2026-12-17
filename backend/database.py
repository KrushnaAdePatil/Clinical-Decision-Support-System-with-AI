"""SQLite case store (database/cases.db). No server or Docker needed.

Each case keeps the grayscale X-ray (at the model's input size) and the X-ray model's 13 logits, so
answers can be changed and heatmaps regenerated without the original upload.
"""

import json
import sqlite3
from datetime import datetime
from pathlib import Path

import numpy as np

DB_PATH = Path(__file__).resolve().parent.parent / "database" / "cases.db"
REVIEW_STATUSES = {"pending", "confirmed", "corrected", "escalated"}


def _connect():
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def _lead(result):
    """What the worklist shows: "No_Finding" when the X-ray looks normal, else the top disease."""
    return result.get("headline") or {"key": result["lead"]["disease"], "final": result["lead"]["final"]}


def init_db():
    with _connect() as conn:
        conn.execute("""
        CREATE TABLE IF NOT EXISTS cases (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            case_ref TEXT UNIQUE,
            created_at TEXT NOT NULL,
            patient_name TEXT, patient_age INTEGER, patient_sex TEXT, history TEXT,
            image_name TEXT,
            gray BLOB NOT NULL,
            image_logits TEXT NOT NULL,
            answers TEXT NOT NULL,
            result TEXT NOT NULL,
            lead TEXT, lead_final REAL, triage TEXT,
            review_status TEXT DEFAULT 'pending', clinician_notes TEXT DEFAULT ''
        )""")


def save_case(patient: dict, image_name: str, gray: np.ndarray, logits, answers: dict, result: dict) -> tuple:
    with _connect() as conn:
        cur = conn.execute(
            """INSERT INTO cases (created_at, patient_name, patient_age, patient_sex, history, image_name,
                                  gray, image_logits, answers, result, lead, lead_final, triage)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            (datetime.now().isoformat(timespec="seconds"), patient.get("name"), patient.get("age"),
             patient.get("sex"), patient.get("history"), image_name, gray.astype(np.uint8).tobytes(),
             json.dumps([float(v) for v in logits]), json.dumps(answers), json.dumps(result),
             _lead(result)["key"], _lead(result)["final"], result["triage"]["level"]))
        case_id = cur.lastrowid
        case_ref = f"CX-{1000 + case_id}"
        conn.execute("UPDATE cases SET case_ref = ? WHERE id = ?", (case_ref, case_id))
    return case_id, case_ref


def update_assessment(case_id: int, answers: dict, result: dict):
    with _connect() as conn:
        conn.execute("UPDATE cases SET answers = ?, result = ?, lead = ?, lead_final = ?, triage = ? WHERE id = ?",
                     (json.dumps(answers), json.dumps(result), _lead(result)["key"],
                      _lead(result)["final"], result["triage"]["level"], case_id))


def get_case(case_id: int):
    with _connect() as conn:
        row = conn.execute("SELECT * FROM cases WHERE id = ?", (case_id,)).fetchone()
    if row is None:
        return None
    case = dict(row)
    pixels = np.frombuffer(row["gray"], dtype=np.uint8)
    side = int(round(len(pixels) ** 0.5))  # square image at the model's input size
    case["gray"] = pixels.reshape(side, side)
    case["image_logits"] = json.loads(row["image_logits"])
    case["answers"] = json.loads(row["answers"])
    case["result"] = json.loads(row["result"])
    return case


def list_cases(limit=200):
    with _connect() as conn:
        rows = conn.execute(
            """SELECT id, case_ref, created_at, patient_name, patient_age, patient_sex, image_name,
                      lead, lead_final, triage, review_status FROM cases ORDER BY id DESC LIMIT ?""", (limit,)).fetchall()
    return [dict(r) for r in rows]


def update_review(case_id: int, status: str, notes: str) -> bool:
    with _connect() as conn:
        cur = conn.execute("UPDATE cases SET review_status = ?, clinician_notes = ? WHERE id = ?",
                           (status, notes, case_id))
    return cur.rowcount > 0
