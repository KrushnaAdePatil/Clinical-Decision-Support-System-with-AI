"""SQLite case store (database/cases.db). No server or Docker needed.

Each case keeps the grayscale X-ray (at the model's input size) and the X-ray model's 13 logits, so
answers can be changed and heatmaps regenerated without the original upload.

Accounts, sessions and the audit log live in the same file (backend/auth.py). Each case records who
created it (created_by) and who last reviewed it (reviewed_by, reviewed_at, reviewed_role).
AI tracking (backend/ai_tracking.py): model_version and ai_snapshot (what the AI said when the case was created),
review_labels (the reviewer's correct findings), review_reason (why it was escalated) and ai_at_review (what the
AI said when it was reviewed, after the answers).
Set CDSS_DB to use another database file (the tests do).
"""

import json
import os
import sqlite3
from datetime import datetime
from pathlib import Path

import numpy as np

DB_PATH = Path(os.environ.get("CDSS_DB") or Path(__file__).resolve().parent.parent / "database" / "cases.db")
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
        # Columns added with accounts; older databases get them here (existing cases keep NULL = no owner).
        have = {r["name"] for r in conn.execute("PRAGMA table_info(cases)")}
        for col, kind in (("created_by", "INTEGER"), ("reviewed_by", "INTEGER"), ("reviewed_at", "TEXT"),
                          ("reviewed_role", "TEXT"), ("model_version", "TEXT"), ("ai_snapshot", "TEXT"),
                          ("review_labels", "TEXT"), ("review_reason", "TEXT"), ("ai_at_review", "TEXT")):
            if col not in have:
                conn.execute(f"ALTER TABLE cases ADD COLUMN {col} {kind}")


def save_case(patient: dict, image_name: str, gray: np.ndarray, logits, answers: dict, result: dict,
              created_by: int | None = None, model_version: str | None = None, ai_snapshot: dict | None = None) -> tuple:
    with _connect() as conn:
        cur = conn.execute(
            """INSERT INTO cases (created_at, patient_name, patient_age, patient_sex, history, image_name,
                                  gray, image_logits, answers, result, lead, lead_final, triage, created_by,
                                  model_version, ai_snapshot)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            (datetime.now().isoformat(timespec="seconds"), patient.get("name"), patient.get("age"),
             patient.get("sex"), patient.get("history"), image_name, gray.astype(np.uint8).tobytes(),
             json.dumps([float(v) for v in logits]), json.dumps(answers), json.dumps(result),
             _lead(result)["key"], _lead(result)["final"], result["triage"]["level"], created_by,
             model_version, json.dumps(ai_snapshot) if ai_snapshot else None))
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
    for col in ("ai_snapshot", "review_labels", "ai_at_review"):
        case[col] = json.loads(row[col]) if row[col] else None
    return case


def list_cases(limit=200, owner_id: int | None = None):
    """Newest first. owner_id: only that user's cases (doctors); None: all cases."""
    where, args = ("WHERE c.created_by = ?", (owner_id,)) if owner_id is not None else ("", ())
    with _connect() as conn:
        rows = conn.execute(
            f"""SELECT c.id, c.case_ref, c.created_at, c.patient_name, c.patient_age, c.patient_sex, c.image_name,
                       c.lead, c.lead_final, c.triage, c.review_status, c.created_by, u.full_name AS created_by_name
                FROM cases c LEFT JOIN users u ON u.id = c.created_by {where}
                ORDER BY c.id DESC LIMIT ?""", (*args, limit)).fetchall()
    return [dict(r) for r in rows]


def update_review(case_id: int, status: str, notes: str, reviewer_id: int | None = None, reviewer_role=None,
                  labels: list | None = None, reason: str = "", ai_at_review: dict | None = None) -> bool:
    with _connect() as conn:
        cur = conn.execute(
            """UPDATE cases SET review_status = ?, clinician_notes = ?, reviewed_by = ?, reviewed_at = ?, reviewed_role = ?,
                                review_labels = ?, review_reason = ?, ai_at_review = ? WHERE id = ?""",
            (status, notes, reviewer_id, datetime.now().isoformat(timespec="seconds"), reviewer_role,
             json.dumps(labels) if labels else None, reason or None,
             json.dumps(ai_at_review) if ai_at_review else None, case_id))
    return cur.rowcount > 0


def review_rows() -> list:
    """Review outcomes for AI monitoring: no patient fields, no images."""
    with _connect() as conn:
        rows = conn.execute("""SELECT review_status, review_labels, ai_at_review, reviewed_at, reviewed_role, model_version
                               FROM cases""").fetchall()
    out = []
    for r in rows:
        d = dict(r)
        d["review_labels"] = json.loads(d["review_labels"]) if d["review_labels"] else None
        d["ai_at_review"] = json.loads(d["ai_at_review"]) if d["ai_at_review"] else None
        out.append(d)
    return out
