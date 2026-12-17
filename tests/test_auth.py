"""Tests for accounts, sessions, roles, case ownership, the audit log and AI tracking (model version,
structured reviews, AI monitoring, rate limit).

Uses a temporary database, never database/cases.db. Run:   python tests/test_auth.py
(also works with pytest). Loads the real models once, so it takes about 10-20 s.
"""

import os
import sys
import tempfile
from datetime import datetime, timedelta, timezone
from pathlib import Path

TMP = tempfile.mkdtemp(prefix="cdss-auth-test-")
os.environ["CDSS_DB"] = str(Path(TMP) / "test.db")  # before the app or database module is imported
ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "backend"))
sys.path.insert(0, str(ROOT))

from fastapi.testclient import TestClient  # noqa: E402

import backend.app as appmod  # noqa: E402
from backend.app import SAMPLE_FILES, app  # noqa: E402
import auth  # noqa: E402
import database as db  # noqa: E402

assert str(db.DB_PATH).startswith(TMP), "tests must not use the real database"

SAMPLE = sorted(SAMPLE_FILES)[0]
PW = "correct-horse-1"


def client():
    return TestClient(app)


def ok(r, code=200):
    assert r.status_code == code, f"{r.request.method} {r.request.url.path}: {r.status_code} {r.text[:300]}"
    return r.json()


def login(c, username, password):
    return ok(c.post("/api/auth/login", json={"username": username, "password": password}))


def new_case(c):
    return ok(c.post("/api/assess", data={"sample": SAMPLE, "answers": "{}", "patient_name": "Test Patient"}))


def make_user(admin, username, role):
    """Admin creates the account; the user logs in with the temporary password and sets their own."""
    temp = ok(admin.post("/api/admin/users", json={"username": username, "full_name": username.title(), "role": role}))
    c = client()
    assert login(c, username, temp["temporary_password"])["user"]["must_change_password"]
    ok(c.post("/api/auth/password", json={"old_password": temp["temporary_password"], "new_password": PW}))
    return c, temp["user"]["id"]


def run():
    admin = client()

    # --- first run: no accounts, everything locked except status/setup
    st = ok(admin.get("/api/auth/status"))
    assert st["setup_required"] and st["user"] is None
    assert ok(admin.get("/api/health"))
    assert admin.get("/api/cases").status_code == 401
    assert admin.get("/api/symptoms").status_code == 401
    assert admin.post("/api/assess", data={"sample": SAMPLE}).status_code == 401
    # pages: without a session the server sends you to the login page
    for page in ("/", "/index.html", "/worklist.html", "/admin.html", "/evaluation.html"):
        r = admin.get(page, follow_redirects=False)
        assert r.status_code == 302 and r.headers["location"].startswith("/login.html?next="), (page, r.status_code)
    r = admin.get("/worklist.html?x=1", follow_redirects=False)
    assert r.headers["location"] == "/login.html?next=worklist.html%3Fx%3D1"
    assert admin.get("/login.html").status_code == 200
    assert admin.get("/css/style.css").status_code == 200  # the login page's style and scripts load
    assert admin.get("/js/pages/login.js").headers["cache-control"] == "no-cache"

    ok(admin.post("/api/auth/setup", json={"username": "admin", "full_name": "Ward Admin", "password": "short"}), 400)
    me = ok(admin.post("/api/auth/setup", json={"username": "Admin", "full_name": "Ward Admin", "password": PW}))["user"]
    assert me["role"] == "admin" and me["username"] == "admin" and "password_hash" not in me
    assert not ok(client().get("/api/auth/status"))["setup_required"]
    # set-up can never run twice
    ok(client().post("/api/auth/setup", json={"username": "evil", "full_name": "Evil", "password": PW}), 400)

    # cookie flags
    c = client()
    r = c.post("/api/auth/login", json={"username": "admin", "password": PW})
    cookie = r.headers["set-cookie"].lower()
    assert "httponly" in cookie and "samesite=strict" in cookie, cookie

    # passwords are hashed, the session token is stored only as a hash
    with db._connect() as conn:
        stored = conn.execute("SELECT password_hash FROM users WHERE username='admin'").fetchone()[0]
        tokens = [row[0] for row in conn.execute("SELECT token_hash FROM sessions")]
    # logged in (as admin): the admin's pages open normally
    assert c.get("/admin.html", follow_redirects=False).status_code == 200
    assert c.get("/method.html", follow_redirects=False).status_code == 200
    assert stored.startswith("scrypt$") and PW not in stored
    assert c.cookies.get(auth.SESSION_COOKIE) not in tokens

    # --- accounts made by the admin
    doc_a, doc_a_id = make_user(admin, "dr.a", "doctor")
    doc_b, _ = make_user(admin, "dr.b", "doctor")
    rad, _ = make_user(admin, "rad", "radiologist")
    ok(admin.post("/api/admin/users", json={"username": "dr.a", "full_name": "Dup", "role": "doctor"}), 400)
    ok(admin.post("/api/admin/users", json={"username": "x y", "full_name": "Bad", "role": "doctor"}), 400)
    ok(admin.post("/api/admin/users", json={"username": "god", "full_name": "Bad", "role": "superuser"}), 400)

    # temporary password: nothing but the password change works
    temp = ok(admin.post("/api/admin/users", json={"username": "newbie", "full_name": "New", "role": "doctor"}))
    nb = client()
    login(nb, "newbie", temp["temporary_password"])
    assert nb.get("/api/cases").json()["code"] == "password_change_required"
    loc = nb.get("/index.html", follow_redirects=False).headers["location"]
    assert loc.endswith("&change=1"), loc
    assert ok(nb.get("/api/auth/me"))["user"]["must_change_password"]

    # --- roles
    for c in (doc_a, rad):
        assert c.get("/api/admin/users").status_code == 403
        assert c.get("/api/admin/audit").status_code == 403
        assert c.post("/api/admin/users", json={"username": "z1", "full_name": "Z", "role": "admin"}).status_code == 403

    # --- profiles: the admin edits everything, staff edit their own details except name and registration number
    full = {"hospital": "City Hospital", "department": "Radiology", "registration_no": "MMC 2014/05/1234",
            "experience_years": "12", "age": "41", "gender": "Female", "email": "Asha.Rao@City.org", "phone": "+91 98765 43210"}
    u = ok(admin.patch(f"/api/admin/users/{doc_a_id}", json={"full_name": "Dr Asha Rao", "profile": full}))["user"]
    assert u["full_name"] == "Dr Asha Rao" and u["profile"]["experience_years"] == 12 and u["profile"]["age"] == 41
    assert u["profile"]["gender"] == "female" and u["profile"]["email"] == "asha.rao@city.org"
    me_ = ok(doc_a.get("/api/auth/me"))["user"]
    assert me_["profile"]["registration_no"] == "MMC 2014/05/1234" and "password_hash" not in me_
    u = ok(doc_a.patch("/api/auth/profile", json={"phone": "022-2345-6789", "department": "Pulmonology", "email": ""}))["user"]
    assert u["profile"]["phone"] == "022-2345-6789" and u["profile"]["department"] == "Pulmonology" and u["profile"]["email"] is None
    for field in ("registration_no", "full_name", "role"):  # admin-only, or not a profile field at all
        assert doc_a.patch("/api/auth/profile", json={field: "x"}).status_code == 400, field
    for bad in ({"age": "12"}, {"age": "abc"}, {"experience_years": "90"}, {"gender": "robot"},
                {"email": "not-an-email"}, {"phone": "12"}, {"hospital": "x" * 200}):
        assert doc_a.patch("/api/auth/profile", json=bad).status_code == 400, bad
    assert admin.patch(f"/api/admin/users/{doc_a_id}", json={"profile": {"registration_no": "bad;drop"}}).status_code == 400
    assert rad.patch(f"/api/admin/users/{doc_a_id}", json={"profile": {"hospital": "x"}}).status_code == 403
    assert nb.patch("/api/auth/profile", json={"phone": "+91 98765 43210"}).json()["code"] == "password_change_required"
    for c, home_page in ((doc_a, "index.html"), (rad, "worklist.html"), (admin, "admin.html")):
        assert c.get("/profile.html", follow_redirects=False).status_code == 200, home_page
    names = {x["username"]: x for x in ok(admin.get("/api/admin/users"))["users"]}
    assert names["dr.a"]["profile"]["hospital"] == "City Hospital"
    log = " ".join(e["detail"] or "" for e in ok(admin.get("/api/admin/audit?limit=20"))["entries"])
    assert "profile: " in log and "fields: " in log and "98765" not in log and "city.org" not in log  # field names only
    ok(admin.patch(f"/api/admin/users/{doc_a_id}", json={"full_name": "Dr.A"}))  # later checks use the original name

    # --- case ownership
    case_a = new_case(doc_a)
    case_b = new_case(doc_b)
    ida, idb = case_a["case_id"], case_b["case_id"]
    disease = case_a["lead"]["disease"]
    assert [x["case_id"] if "case_id" in x else x["id"] for x in ok(doc_a.get("/api/cases"))["cases"]] == [ida]
    assert ok(doc_a.get("/api/cases"))["scope"] == "mine"
    assert {x["id"] for x in ok(rad.get("/api/cases"))["cases"]} == {ida, idb}
    assert ok(rad.get("/api/cases"))["cases"][0]["created_by_name"] == "Dr.B"
    # another doctor's case looks like it does not exist
    for method, path, kw in [
        ("get", f"/api/cases/{idb}", {}),
        ("get", f"/api/cases/{idb}/heatmap?disease={disease}", {}),
        ("get", f"/api/cases/{idb}/lime?disease={disease}", {}),
        ("get", f"/api/cases/{idb}/shap?disease={disease}", {}),
        ("post", f"/api/cases/{idb}/answers", {"json": {"answers": {"fever": 1}}}),
        ("post", f"/api/cases/{idb}/review", {"json": {"status": "confirmed", "notes": ""}}),
    ]:
        assert getattr(doc_a, method)(path, **kw).status_code == 404, path
    assert db.get_case(idb)["review_status"] == "pending"
    # own case works
    detail = ok(doc_a.get(f"/api/cases/{ida}"))
    assert detail["created_by"] == "Dr.A"
    ok(doc_a.post(f"/api/cases/{ida}/answers", json={"answers": {"fever": 1}}))
    ok(doc_a.get(f"/api/cases/{ida}/shap?disease={disease}"))
    # radiologist reviews any case; the reviewer is recorded
    assert ok(rad.post(f"/api/cases/{idb}/review", json={"status": "confirmed", "notes": "ok"}))["reviewed_by"] == "Rad"
    d = ok(rad.get(f"/api/cases/{idb}"))
    assert d["review_status"] == "confirmed" and d["reviewed_by"] == "Rad" and d["reviewed_at"]
    # --- the three roles, exactly
    # radiologist: sees all, reviews, but never creates a case or changes answers
    assert rad.post("/api/assess", data={"sample": SAMPLE, "answers": "{}"}).status_code == 403
    r = rad.post(f"/api/cases/{ida}/answers", json={"answers": {"cough": 1}})
    assert r.status_code == 403 and "treating doctor" in r.json()["detail"]
    ok(rad.get(f"/api/cases/{ida}/heatmap?disease={disease}"))
    r1 = ok(rad.post(f"/api/cases/{ida}/review", json={"status": "corrected", "notes": "x", "labels": ["Effusion", "Edema"]}))
    assert r1["labels"] == ["Effusion", "Edema"]
    assert ok(rad.post(f"/api/cases/{ida}/review", json={"status": "escalated", "reason": "needs CT"}))["reason"] == "needs CT"
    # admin: accounts and audit log only, no patient data
    assert admin.get("/api/cases").status_code == 403
    for path in (f"/api/cases/{ida}", f"/api/cases/{ida}/shap?disease={disease}"):
        assert admin.get(path).status_code == 403, path
    assert admin.post("/api/assess", data={"sample": SAMPLE, "answers": "{}"}).status_code == 403
    assert admin.post(f"/api/cases/{ida}/review", json={"status": "confirmed", "notes": ""}).status_code == 403
    assert case_a["case_ref"] not in ok(admin.post("/api/chat", json={"message": "explain this case", "case_id": ida}))["answer"]
    # doctor: no admin functions (checked above), reviews own case with any status
    ok(doc_a.post(f"/api/cases/{ida}/review", json={"status": "escalated", "notes": "please check", "reason": "unsure"}))

    # --- AI tracking: which model, what it said, the reviewer's labels
    version = ok(client().get("/api/health"))["model_version"]
    assert len(version) == 8 and case_a["ai"]["model_version"] == version
    assert len(case_a["ai"]["snapshot"]["ranking"]) == 3 and case_a["ai"]["run_by"] == "Dr.A"
    d = ok(rad.get(f"/api/cases/{ida}"))["ai"]
    assert d["current_model"] and d["run_by"] == "Dr.A" and d["snapshot"]["ranking"] == case_a["ai"]["snapshot"]["ranking"]
    assert d["review_reason"] == "unsure" and d["review_labels"] is None  # escalated: no label
    # structured review rules
    bad = [{"status": "corrected"}, {"status": "corrected", "labels": []}, {"status": "corrected", "labels": ["Flu"]},
           {"status": "corrected", "labels": ["No_Finding", "Edema"]}, {"status": "escalated", "reason": "  "}]
    for body in bad:
        assert rad.post(f"/api/cases/{ida}/review", json=body).status_code == 400, body
    conf = ok(rad.post(f"/api/cases/{idb}/review", json={"status": "confirmed"}))
    ai_first = ok(rad.get(f"/api/cases/{idb}"))["diseases"][0]["disease"]
    normal = ok(rad.get(f"/api/cases/{idb}"))["normal"]
    assert conf["labels"] == (["No_Finding"] if normal and normal["likely_normal"] else [ai_first])
    ok(rad.post(f"/api/cases/{ida}/review", json={"status": "corrected", "labels": ["No_Finding"]}))
    # monitoring: radiologists and admins, counts only
    assert doc_a.get("/api/ai/monitoring").status_code == 403
    m = ok(rad.get("/api/ai/monitoring"))
    assert m["overall"]["n"] == 2 and m["overall"]["agreement"] == 50.0, m["overall"]
    assert m["test_set"]["top1"] == 38.2 and m["model"]["version"] == version
    assert m["most_missed"][0]["finding"] == "No_Finding" or m["most_corrected"]
    m_all = ok(admin.get("/api/ai/monitoring?reviewers=all"))
    assert m_all["status_counts"] == m["status_counts"]  # every review so far was by the radiologist
    assert "Test Patient" not in str(m_all) and "Dr.A" not in str(m_all)
    ok(doc_a.post(f"/api/cases/{ida}/review", json={"status": "confirmed"}))
    assert ok(admin.get("/api/ai/monitoring?reviewers=all"))["overall"]["n"] == 2
    assert ok(admin.get("/api/ai/monitoring"))["overall"]["n"] == 1  # the doctor's own review is not a radiologist's
    # pages
    page = lambda c, path: c.get(path, follow_redirects=False)  # noqa: E731
    assert page(rad, "/monitoring.html").status_code == 200 and page(admin, "/monitoring.html").status_code == 200
    assert page(doc_a, "/monitoring.html").headers["location"] == "/index.html"
    # rate limit on new assessments
    old_limit, appmod.ASSESS_PER_MINUTE = appmod.ASSESS_PER_MINUTE, 2
    appmod._recent_assess.clear()
    new_case(doc_b); new_case(doc_b)
    r = doc_b.post("/api/assess", data={"sample": SAMPLE, "answers": "{}"})
    assert r.status_code == 429 and "Try again" in r.json()["detail"]
    ok(doc_b.get(f"/api/cases/{idb}/shap?disease={disease}"))  # explanations are not limited
    appmod.ASSESS_PER_MINUTE = old_limit
    # each role lands on its own page and is sent away from pages it does not use
    home = lambda c, page: c.get(page, follow_redirects=False)  # noqa: E731
    assert home(admin, "/worklist.html").headers["location"] == "/admin.html"
    assert home(admin, "/").headers["location"] == "/admin.html"
    assert home(admin, "/admin.html").status_code == 200
    assert home(rad, "/index.html").headers["location"] == "/worklist.html"
    assert home(rad, "/admin.html").headers["location"] == "/worklist.html"
    assert home(rad, f"/index.html?case={ida}&step=4").status_code == 200  # opening a case to review it
    assert home(doc_a, "/admin.html").headers["location"] == "/index.html"
    assert home(doc_a, "/").status_code == 200
    for c, page in ((admin, "/admin.html"), (rad, "/worklist.html"), (doc_a, "/index.html")):
        assert home(c, "/evaluation.html").headers["location"] == page  # the evaluation page is not offered to any role
    who = {u["username"]: u for u in (ok(c.get("/api/auth/me"))["user"] for c in (admin, rad, doc_a))}
    assert who["admin"]["home"] == "admin.html" and who["rad"]["home"] == "worklist.html" and who["dr.a"]["home"] == "index.html"
    assert who["rad"]["permissions"] == ["ai.monitor", "case.read_all", "case.review"]
    assert "case.create" in who["dr.a"]["permissions"] and "users.manage" in who["admin"]["permissions"]

    # chatbot does not explain another doctor's case
    general = ok(doc_a.post("/api/chat", json={"message": "explain this case", "case_id": idb}))
    own = ok(doc_a.post("/api/chat", json={"message": "explain this case", "case_id": ida}))
    assert case_b["case_ref"] not in general["answer"]
    assert own["source"] != general["source"] or own["answer"] != general["answer"]

    # --- wrong passwords lock the account
    att = client()
    for _ in range(auth.MAX_FAILED):
        assert att.post("/api/auth/login", json={"username": "dr.b", "password": "wrong-pass"}).status_code == 401
    r = att.post("/api/auth/login", json={"username": "dr.b", "password": PW})
    assert r.status_code == 401 and "Try again" in r.json()["detail"]
    # unknown and known usernames give the same message
    m1 = client().post("/api/auth/login", json={"username": "nobody", "password": "x" * 9}).json()["detail"]
    m2 = client().post("/api/auth/login", json={"username": "rad", "password": "x" * 9}).json()["detail"]
    assert m1 == m2 == "Wrong username or password."
    # admin reset unlocks it and forces a new password
    users = {u["username"]: u for u in ok(admin.get("/api/admin/users"))["users"]}
    temp = ok(admin.post(f"/api/admin/users/{users['dr.b']['id']}/reset-password"))["temporary_password"]
    assert doc_b.get("/api/cases").status_code == 401  # old session ended by the reset
    assert login(client(), "dr.b", temp)["user"]["must_change_password"]

    # --- disabling an account ends its sessions; the last admin is protected
    ok(admin.patch(f"/api/admin/users/{users['rad']['id']}", json={"active": False}))
    assert rad.get("/api/cases").status_code == 401
    assert "disabled" in client().post("/api/auth/login", json={"username": "rad", "password": PW}).json()["detail"]
    ok(admin.patch(f"/api/admin/users/{me['id']}", json={"role": "doctor"}), 400)
    ok(admin.patch(f"/api/admin/users/{me['id']}", json={"active": False}), 400)
    ok(admin.patch(f"/api/admin/users/{users['rad']['id']}", json={"active": True}))

    # --- password change: wrong old password, rules, other sessions end, this one stays
    other = client()
    login(other, "dr.a", PW)
    ok(doc_a.post("/api/auth/password", json={"old_password": "nope", "new_password": "another-pass-2"}), 400)
    ok(doc_a.post("/api/auth/password", json={"old_password": PW, "new_password": "dr.a"}), 400)
    ok(doc_a.post("/api/auth/password", json={"old_password": PW, "new_password": "another-pass-2"}))
    assert ok(doc_a.get("/api/cases"))
    assert other.get("/api/cases").status_code == 401

    # --- idle timeout
    idle = client()
    login(idle, "dr.a", "another-pass-2")
    old = (datetime.now(timezone.utc) - timedelta(minutes=auth.IDLE_MINUTES + 1)).isoformat(timespec="seconds")
    with db._connect() as conn:
        conn.execute("UPDATE sessions SET last_seen = ? WHERE user_id = ?", (old, doc_a_id))
    assert idle.get("/api/cases").status_code == 401

    # --- logout
    lo = client()
    login(lo, "admin", PW)
    ok(lo.post("/api/auth/logout"))
    assert lo.get("/api/cases").status_code == 401

    # --- audit log: who did what, no patient names or passwords
    entries = ok(admin.get("/api/admin/audit?limit=1000"))["entries"]
    actions = {e["action"] for e in entries}
    for a in ("setup_first_admin", "login", "login_failed", "logout", "user_create", "user_update", "password_reset",
              "password_change", "case_create", "case_view", "case_answers", "case_review"):
        assert a in actions, a
    text = str(entries)
    assert any(e["action"] == "case_create" and version in e["detail"] for e in entries)
    assert "Test Patient" not in text and PW not in text and "another-pass-2" not in text
    reviewers = {e["username"] for e in ok(admin.get("/api/admin/audit?action=case_review"))["entries"]}
    assert reviewers == {"rad", "dr.a"}, reviewers

    # --- an old database without the new columns is upgraded in place
    with db._connect() as conn:
        cols = {r["name"] for r in conn.execute("PRAGMA table_info(cases)")}
    assert {"created_by", "reviewed_by", "reviewed_at"} <= cols
    print("all auth tests passed")


def test_auth():
    run()


if __name__ == "__main__":
    run()
