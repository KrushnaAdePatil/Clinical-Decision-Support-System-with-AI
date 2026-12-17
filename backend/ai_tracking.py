"""Links the AI's output to the people who use it: which model produced a case, what it said, and what the
reviewing clinician decided. Used for the report ("AI result by model …"), the structured review and the
AI monitoring page. Reads the model files only to fingerprint them; the models themselves are not changed.

Model version   the first 8 hex digits of a SHA-256 over every model file that shapes a result (the two X-ray
                models, the fusion model and the normal check). Retraining any of them gives a new version, so
                live accuracy can be compared per version.
AI ranking      what the AI put first, second, third: "No_Finding" first when the normal check calls the X-ray
                normal, then the diseases by final (X-ray + symptoms) probability.
Human label     confirmed: the AI's first finding was right. corrected: the reviewer picks the right finding(s)
                (any of the 13, or No_Finding alone). escalated: needs a senior opinion; no label (not counted).
"""

import hashlib
import json
from collections import Counter, defaultdict
from datetime import datetime
from pathlib import Path

from image_model import CLASSES

NORMAL = "No_Finding"
LABELS = (*CLASSES, NORMAL)
MODEL_FILES = ("image_model.pth", "image_model_320.pth", "fusion_model.json", "normal_gate.json")


def model_info(models_dir: Path, engine) -> dict:
    """Fingerprint of the models that are loaded. Computed once at start-up (about 0.1 s)."""
    h = hashlib.sha256()
    files = []
    for name in MODEL_FILES:
        f = models_dir / name
        if f.exists():
            h.update(name.encode())
            with f.open("rb") as fh:
                for chunk in iter(lambda: fh.read(1 << 20), b""):
                    h.update(chunk)
            files.append(name)
    members = 1 + len(getattr(engine, "extra_models", []))
    sizes = [engine.image_model.image_size] + [m.image_size for m in getattr(engine, "extra_models", [])]
    return {
        "version": h.hexdigest()[:8],
        "description": (f"{members} × DenseNet-121 ({' + '.join(f'{s} px' for s in sizes)}) + symptom fusion"
                        + (" + normal check" if getattr(engine, "normal", None) else "")),
        "files": files,
    }


def ai_ranking(result: dict, k: int = 3) -> list:
    """The AI's top-k answer as labels, e.g. ["No_Finding", "Effusion", "Edema"] or ["Pneumonia", ...]."""
    ranked = [d["disease"] for d in result["diseases"]]  # already sorted by final probability
    normal = result.get("normal") or {}
    if normal.get("likely_normal"):
        ranked = [NORMAL] + ranked
    return ranked[:k]


def snapshot(result: dict) -> dict:
    """What the AI said, kept with the case: its top 3 with probabilities and the normal check."""
    final = {d["disease"]: d["final"] for d in result["diseases"]}
    xray = {d["disease"]: d["xray"] for d in result["diseases"]}
    normal = result.get("normal") or {}
    return {
        "ranking": ai_ranking(result),
        "final": {d: final.get(d) for d in ai_ranking(result) if d != NORMAL},
        "xray_top": max(xray, key=xray.get),
        "normal": normal.get("final"),
        "likely_normal": bool(normal.get("likely_normal")),
        "answered": result.get("answered", 0),
    }


def clean_labels(labels) -> list:
    """Validate the reviewer's findings: known labels only, No_Finding only on its own. Raises ValueError."""
    if not isinstance(labels, list) or not labels:
        raise ValueError("Choose at least one correct finding (or Normal).")
    out = []
    for x in labels:
        if x not in LABELS:
            raise ValueError(f"Unknown finding: {x}")
        if x not in out:
            out.append(x)
    if NORMAL in out and len(out) > 1:
        raise ValueError("Normal cannot be combined with a finding.")
    return out


def _week(iso: str) -> str:
    y, w, _ = datetime.fromisoformat(iso).isocalendar()
    return f"{y}-W{w:02d}"


def monitoring(rows: list, reviewer_role: str | None = "radiologist") -> dict:
    """Live performance of the AI against clinicians' review labels. Counts only, no patient data.

    rows: cases with review_status, review_labels, ai_at_review, reviewed_at, reviewed_role, model_version.
    reviewer_role: count only reviews by this role (None = every reviewer)."""
    status_counts = Counter()
    used = []
    for r in rows:
        if reviewer_role and r.get("reviewed_role") != reviewer_role:
            continue
        status_counts[r["review_status"] or "pending"] += 1
        if r["review_status"] in ("confirmed", "corrected") and r.get("review_labels") and r.get("ai_at_review"):
            used.append(r)

    def rates(items):
        n = len(items)
        if not n:
            return {"n": 0, "agreement": None, "top1": None, "top3": None}
        top1 = sum(1 for r in items if r["ai_at_review"]["ranking"][0] in r["review_labels"])
        top3 = sum(1 for r in items if set(r["ai_at_review"]["ranking"][:3]) & set(r["review_labels"]))
        agree = sum(1 for r in items if r["review_status"] == "confirmed")
        return {"n": n, "agreement": round(100 * agree / n, 1), "top1": round(100 * top1 / n, 1),
                "top3": round(100 * top3 / n, 1)}

    # Per finding the AI put first: how often the reviewer kept it.
    per_finding = defaultdict(lambda: {"confirmed": 0, "corrected": 0})
    missed = Counter()   # findings the reviewer added that were not in the AI's top 3
    wrong_first = Counter()  # the AI's first finding on corrected cases where it was wrong
    for r in used:
        first = r["ai_at_review"]["ranking"][0]
        per_finding[first][r["review_status"]] += 1
        if r["review_status"] == "corrected":
            if first not in r["review_labels"]:
                wrong_first[first] += 1
            for lab in r["review_labels"]:
                if lab not in r["ai_at_review"]["ranking"][:3]:
                    missed[lab] += 1

    weeks = defaultdict(list)
    versions = defaultdict(list)
    for r in used:
        if r.get("reviewed_at"):
            weeks[_week(r["reviewed_at"])].append(r)
        versions[r.get("model_version") or "unknown"].append(r)

    return {
        "reviewer_role": reviewer_role or "all",
        "status_counts": dict(status_counts),
        "overall": rates(used),
        "per_finding": sorted(({"finding": f, **c, "kept": round(100 * c["confirmed"] / (c["confirmed"] + c["corrected"]), 1)}
                               for f, c in per_finding.items()), key=lambda x: -(x["confirmed"] + x["corrected"])),
        "most_corrected": [{"finding": f, "count": n} for f, n in wrong_first.most_common(5)],
        "most_missed": [{"finding": f, "count": n} for f, n in missed.most_common(5)],
        "weekly": [{"week": w, **rates(items)} for w, items in sorted(weeks.items())],
        "by_model": [{"version": v, **rates(items)} for v, items in sorted(versions.items())],
        "test_set": None,  # filled in by the API from models/metrics.json
    }


def dumps(x) -> str:
    return json.dumps(x, separators=(",", ":"))
