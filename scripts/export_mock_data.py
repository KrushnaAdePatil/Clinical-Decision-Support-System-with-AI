"""Save one real example of every API response into frontend/mock/, so the frontend
can be developed without the backend, models, dataset or GPU (open any page with ?mock=1).

Start the backend first (python run.py), then log in as any account:
    python scripts/export_mock_data.py --username admin [--base http://localhost:8001]
The password is asked for (or set CDSS_PASSWORD). Creates one case owned by that account.
"""

import argparse
import getpass
import os
import json
import shutil
import uuid
from pathlib import Path
from urllib.parse import quote
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "frontend" / "mock"
HEADERS = {}  # the session cookie, after login()


def login(base, username, password):
    req = Request(base + "/api/auth/login", data=json.dumps({"username": username, "password": password}).encode(),
                  headers={"Content-Type": "application/json"})
    with urlopen(req, timeout=30) as r:
        HEADERS["Cookie"] = r.headers["set-cookie"].split(";")[0]


def get(base, path):
    with urlopen(Request(base + path, headers=HEADERS), timeout=120) as r:
        return r.read()


def post_json(base, path, data):
    req = Request(base + path, data=json.dumps(data).encode(), headers={"Content-Type": "application/json", **HEADERS})
    with urlopen(req, timeout=120) as r:
        return json.loads(r.read())


def post_form(base, path, fields):
    boundary = uuid.uuid4().hex
    body = b"".join(
        f'--{boundary}\r\nContent-Disposition: form-data; name="{k}"\r\n\r\n{v}\r\n'.encode() for k, v in fields.items())
    body += f"--{boundary}--\r\n".encode()
    req = Request(base + path, data=body, headers={"Content-Type": f"multipart/form-data; boundary={boundary}", **HEADERS})
    with urlopen(req, timeout=120) as r:
        return json.loads(r.read())


def save(name, data):
    (OUT / f"{name}.json").write_text(json.dumps(data, indent=1))
    print(f"  mock/{name}.json")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--base", default="http://localhost:8001")
    ap.add_argument("--username", required=True)
    args = ap.parse_args()
    base = args.base.rstrip("/")
    login(base, args.username, os.environ.get("CDSS_PASSWORD") or getpass.getpass(f"Password for {args.username}: "))
    OUT.mkdir(parents=True, exist_ok=True)

    save("symptoms", json.loads(get(base, "/api/symptoms")))
    samples = json.loads(get(base, "/api/samples"))
    save("samples", samples)
    pneumonia = next(s["file"] for s in samples["samples"] if s["disease"] == "Pneumonia")
    (OUT / "sample.jpg").write_bytes(get(base, f"/api/samples/{pneumonia}"))
    print("  mock/sample.jpg")

    # Scenario A from the project brief: X-ray + pneumonia-like symptoms
    answers = {"fever": True, "productive_cough": True, "acute_dyspnea": True, "sudden_chest_pain": False}
    result = post_form(base, "/api/assess", {"sample": pneumonia, "answers": json.dumps(answers),
                                             "patient_name": "Mock patient", "patient_age": "54", "patient_sex": "F"})
    save("assess", result)
    case_id, lead = result["case_id"], result["lead"]["disease"]
    save("answers", post_json(base, f"/api/cases/{case_id}/answers", {"answers": {"weight_loss": False}}))
    save("heatmap", json.loads(get(base, f"/api/cases/{case_id}/heatmap?disease={quote(lead)}")))
    save("lime", json.loads(get(base, f"/api/cases/{case_id}/lime?disease={quote(lead)}")))
    save("shap", json.loads(get(base, f"/api/cases/{case_id}/shap?disease=Edema")))
    save("case", json.loads(get(base, f"/api/cases/{case_id}")))
    save("cases", json.loads(get(base, "/api/cases")))
    save("metrics", json.loads(get(base, "/api/metrics")))

    figures = ROOT / "docs" / "figures"
    (OUT / "figures").mkdir(exist_ok=True)
    for f in figures.glob("*.png"):
        shutil.copy(f, OUT / "figures" / f.name)
        print(f"  mock/figures/{f.name}")


if __name__ == "__main__":
    main()
