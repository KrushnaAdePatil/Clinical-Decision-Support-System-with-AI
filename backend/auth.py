"""Accounts, sessions, roles and the audit log. Stored in the same SQLite file as the cases.

Passwords   scrypt from Python's standard library (no extra package), a random 16-byte salt per password,
            stored as "scrypt$n$r$p$salt$hash". Plain-text passwords are never stored or logged.
Sessions    a random 32-byte token in an HttpOnly, SameSite=Strict cookie. The database keeps only the token's
            SHA-256, so a copied database file cannot be used to log in. A session ends after IDLE_MINUTES
            without activity or MAX_HOURS in total, on logout, on a password change and when the account is
            disabled.
Roles       doctor       creates cases, answers the questions, sees and reviews only their own cases
            radiologist  sees every case and reviews it (confirm, correct, escalate); does not create or edit cases
            admin        creates and disables accounts, resets passwords, reads the audit log; no patient data
            The PERMISSIONS table below is the single source of these rules; every route checks it.
Lockout     MAX_FAILED wrong passwords in a row lock the account for LOCK_MINUTES.
First run   while there are no accounts, the login page offers to create the first admin (setup_first_admin).
Profile     hospital, age, gender, years of experience, email, phone, medical registration number and department
            (PROFILE_FIELDS). The admin edits every field; staff edit their own except name and registration
            number (SELF_EDITABLE), which identify them professionally.
"""

import re

import base64
import hashlib
import hmac
import secrets
from datetime import datetime, timedelta, timezone

from database import _connect

ROLES = ("doctor", "radiologist", "admin")
# Where each role lands after login, and the pages it may open (evaluation and method pages hold no patient data).
HOME_PAGE = {"doctor": "index.html", "radiologist": "worklist.html", "admin": "admin.html"}
PAGES = {
    "doctor": {"index.html", "worklist.html", "method.html", "profile.html"},
    "radiologist": {"index.html", "worklist.html", "monitoring.html", "method.html", "profile.html"},  # index: open a case
    "admin": {"admin.html", "monitoring.html", "method.html", "profile.html"},
}
PERMISSIONS = {
    "doctor": {"case.create", "case.answer", "case.review", "case.read_own"},
    "radiologist": {"case.read_all", "case.review", "ai.monitor"},
    "admin": {"users.manage", "audit.read", "ai.monitor"},  # AI monitoring shows counts only, no patient data
}
# Profile fields: column -> (label, SQL type). Name (full_name) and username are separate columns.
PROFILE_FIELDS = {
    "hospital": ("Hospital", "TEXT"),
    "department": ("Department", "TEXT"),
    "registration_no": ("Medical registration number", "TEXT"),
    "experience_years": ("Years of experience", "INTEGER"),
    "age": ("Age", "INTEGER"),
    "gender": ("Gender", "TEXT"),
    "email": ("Email", "TEXT"),
    "phone": ("Phone", "TEXT"),
}
SELF_EDITABLE = {"hospital", "department", "experience_years", "age", "gender", "email", "phone"}
GENDERS = ("female", "male", "other")
SESSION_COOKIE = "cdss_session"
IDLE_MINUTES = 30
MAX_HOURS = 12
MAX_FAILED = 5
LOCK_MINUTES = 15
MIN_PASSWORD = 8
SCRYPT = {"n": 2 ** 14, "r": 8, "p": 1}  # about 50 ms and 16 MB per hash: slow for guessing, fine for logins
TOUCH_SECONDS = 60  # update a session's last_seen at most once a minute (fewer database writes)


class AuthError(ValueError):
    """A request that breaks an account rule; the message is safe to show to the user."""


# ------------------------------------------------------------------ helpers
def _now():
    return datetime.now(timezone.utc)


def _iso(t):
    return t.isoformat(timespec="seconds")


def _parse(s):
    return datetime.fromisoformat(s) if s else None


def _token_hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    digest = hashlib.scrypt(password.encode(), salt=salt, dklen=32, **SCRYPT)
    b64 = lambda b: base64.b64encode(b).decode()  # noqa: E731
    return f"scrypt${SCRYPT['n']}${SCRYPT['r']}${SCRYPT['p']}${b64(salt)}${b64(digest)}"


def verify_password(password: str, stored: str) -> bool:
    try:
        _, n, r, p, salt, digest = stored.split("$")
        expected = base64.b64decode(digest)
        got = hashlib.scrypt(password.encode(), salt=base64.b64decode(salt), dklen=len(expected),
                             n=int(n), r=int(r), p=int(p))
    except (ValueError, TypeError):
        return False
    return hmac.compare_digest(got, expected)  # constant-time comparison


# Checked when the username does not exist, so a wrong username takes as long as a wrong password
# (an attacker cannot learn which usernames exist from the response time).
_DUMMY_HASH = hash_password(secrets.token_hex(16))


def public(user: dict | None) -> dict | None:
    """The account fields that may be sent to the browser (never the password hash)."""
    if user is None:
        return None
    return {"id": user["id"], "username": user["username"], "full_name": user["full_name"], "role": user["role"],
            "active": bool(user["active"]), "must_change_password": bool(user["must_change"]),
            "created_at": user["created_at"], "last_login": user["last_login"],
            "permissions": sorted(PERMISSIONS.get(user["role"], ())), "home": HOME_PAGE.get(user["role"], "index.html"),
            "profile": {k: user.get(k) for k in PROFILE_FIELDS}}


def _clean_profile(fields: dict) -> dict:
    """Check and normalise profile values; empty means "not given" (stored as NULL). Unknown keys are refused."""
    out = {}
    for key, raw in fields.items():
        if key not in PROFILE_FIELDS:
            raise AuthError(f"Unknown profile field: {key}.")
        label = PROFILE_FIELDS[key][0]
        value = " ".join(str(raw).split()) if raw is not None else ""
        if value == "":
            out[key] = None
            continue
        if key in ("age", "experience_years"):
            lo, hi = (18, 100) if key == "age" else (0, 70)
            if not value.isdigit() or not lo <= int(value) <= hi:
                raise AuthError(f"{label} must be a whole number from {lo} to {hi}.")
            value = int(value)
        elif key == "gender":
            value = value.lower()
            if value not in GENDERS:
                raise AuthError("Gender must be female, male or other.")
        elif key == "email":
            value = value.lower()
            if len(value) > 120 or not re.fullmatch(r"[^@\s]+@[^@\s]+\.[a-z]{2,}", value):
                raise AuthError("Email address is not valid.")
        elif key == "phone":
            if not re.fullmatch(r"\+?[0-9][0-9 ()-]{6,19}", value) or sum(c.isdigit() for c in value) < 7:
                raise AuthError("Phone number must have 7 to 15 digits (a leading + and spaces or dashes are fine).")
        elif key == "registration_no":
            if len(value) > 40 or not re.fullmatch(r"[A-Za-z0-9/ .-]+", value):
                raise AuthError("Medical registration number: up to 40 letters, digits, / . or -.")
        elif len(value) > 120:
            raise AuthError(f"{label} is too long (at most 120 characters).")
        out[key] = value
    return out


def _save_profile(conn, user_id: int, fields: dict):
    for key, value in fields.items():  # keys are checked against PROFILE_FIELDS, so they are safe column names
        conn.execute(f"UPDATE users SET {key} = ? WHERE id = ?", (value, user_id))


def update_profile(user_id: int, fields: dict) -> dict:
    """A doctor or radiologist (or admin) edits their own profile; name and registration number are admin-only."""
    locked = set(fields) - SELF_EDITABLE
    if locked:
        raise AuthError("Only an administrator can change: " + ", ".join(PROFILE_FIELDS.get(k, (k,))[0] for k in sorted(locked)) + ".")
    clean = _clean_profile(fields)
    with _connect() as conn:
        _save_profile(conn, user_id, clean)
    return public(get_user(user_id))


def _clean_username(username) -> str:
    u = str(username or "").strip().lower()
    if not (3 <= len(u) <= 32) or not all(c.isalnum() or c in "._-" for c in u):
        raise AuthError("Username must be 3-32 characters: letters, digits, dot, dash or underscore.")
    return u


def _clean_name(full_name) -> str:
    name = " ".join(str(full_name or "").split())
    if not (1 <= len(name) <= 80):
        raise AuthError("Full name is required (at most 80 characters).")
    return name


def check_password_rules(password, username="") -> None:
    password = str(password or "")
    if len(password) < MIN_PASSWORD:
        raise AuthError(f"Password must be at least {MIN_PASSWORD} characters.")
    if len(password) > 128:
        raise AuthError("Password must be at most 128 characters.")
    if username and password.lower() == username.lower():
        raise AuthError("Password must not be the same as the username.")


def temporary_password() -> str:
    """A random password an admin hands over; the user must change it at first login."""
    return secrets.token_urlsafe(9)  # 12 characters


# ------------------------------------------------------------------ schema
def init_db():
    with _connect() as conn:
        conn.execute("""
        CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            username TEXT UNIQUE NOT NULL,
            full_name TEXT NOT NULL,
            role TEXT NOT NULL CHECK (role IN ('doctor', 'radiologist', 'admin')),
            password_hash TEXT NOT NULL,
            active INTEGER NOT NULL DEFAULT 1,
            must_change INTEGER NOT NULL DEFAULT 0,
            failed_logins INTEGER NOT NULL DEFAULT 0,
            locked_until TEXT,
            created_at TEXT NOT NULL,
            last_login TEXT
        )""")
        conn.execute("""
        CREATE TABLE IF NOT EXISTS sessions (
            token_hash TEXT PRIMARY KEY,
            user_id INTEGER NOT NULL REFERENCES users(id),
            created_at TEXT NOT NULL,
            last_seen TEXT NOT NULL,
            ip TEXT
        )""")
        conn.execute("""
        CREATE TABLE IF NOT EXISTS audit_log (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            at TEXT NOT NULL,
            user_id INTEGER,
            username TEXT,
            action TEXT NOT NULL,
            case_id INTEGER,
            detail TEXT,
            ip TEXT
        )""")
        have = {r[1] for r in conn.execute("PRAGMA table_info(users)")}
        for col, (_, kind) in PROFILE_FIELDS.items():  # added to existing databases; old accounts keep working
            if col not in have:
                conn.execute(f"ALTER TABLE users ADD COLUMN {col} {kind}")
        conn.execute("CREATE INDEX IF NOT EXISTS idx_audit_at ON audit_log(at)")
        conn.execute("CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id)")


# ------------------------------------------------------------------ users
def user_count() -> int:
    with _connect() as conn:
        return conn.execute("SELECT COUNT(*) FROM users").fetchone()[0]


def get_user(user_id: int) -> dict | None:
    with _connect() as conn:
        row = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
    return dict(row) if row else None


def list_users() -> list:
    with _connect() as conn:
        rows = conn.execute("SELECT * FROM users ORDER BY active DESC, role, username").fetchall()
    return [public(dict(r)) for r in rows]


def _insert_user(conn, username, full_name, role, password, must_change):
    if role not in ROLES:
        raise AuthError(f"Role must be one of: {', '.join(ROLES)}.")
    if conn.execute("SELECT 1 FROM users WHERE username = ?", (username,)).fetchone():
        raise AuthError("That username is already taken.")
    cur = conn.execute(
        "INSERT INTO users (username, full_name, role, password_hash, must_change, created_at) VALUES (?, ?, ?, ?, ?, ?)",
        (username, full_name, role, hash_password(password), int(must_change), _iso(_now())))
    return cur.lastrowid


def create_user(username, full_name, role, password=None) -> tuple:
    """Admin creates an account. Without a password a temporary one is generated; the user must change it.
    Returns (public user, temporary password or None)."""
    username, full_name = _clean_username(username), _clean_name(full_name)
    temp = None
    if password is None:
        password = temp = temporary_password()
    else:
        check_password_rules(password, username)
    with _connect() as conn:
        user_id = _insert_user(conn, username, full_name, role, password, must_change=True)
    return public(get_user(user_id)), temp


def setup_first_admin(username, full_name, password) -> dict:
    """Creates the first account (an admin). Only works while there are no accounts at all."""
    username, full_name = _clean_username(username), _clean_name(full_name)
    check_password_rules(password, username)
    with _connect() as conn:
        conn.execute("BEGIN IMMEDIATE")  # lock: two simultaneous set-ups cannot both succeed
        if conn.execute("SELECT COUNT(*) FROM users").fetchone()[0] > 0:
            raise AuthError("Set-up is already done. Log in instead.")
        user_id = _insert_user(conn, username, full_name, "admin", password, must_change=False)
    return get_user(user_id)


def _active_admins(conn, excluding=None) -> int:
    return conn.execute("SELECT COUNT(*) FROM users WHERE role = 'admin' AND active = 1 AND id != ?",
                        (excluding or -1,)).fetchone()[0]


def update_user(user_id: int, by_user_id: int, role=None, active=None, full_name=None, profile=None) -> dict:
    """Admin changes an account's role, name, active flag or any profile field."""
    user = get_user(user_id)
    if user is None:
        raise AuthError("No such user.")
    profile = _clean_profile(profile or {})
    with _connect() as conn:
        removes_admin = user["role"] == "admin" and user["active"] and (
            (role is not None and role != "admin") or active is False)
        if removes_admin and _active_admins(conn, excluding=user_id) == 0:
            raise AuthError("This is the last active admin; make another admin first.")
        if user_id == by_user_id and active is False:
            raise AuthError("You cannot disable your own account.")
        if role is not None:
            if role not in ROLES:
                raise AuthError(f"Role must be one of: {', '.join(ROLES)}.")
            conn.execute("UPDATE users SET role = ? WHERE id = ?", (role, user_id))
        if full_name is not None:
            conn.execute("UPDATE users SET full_name = ? WHERE id = ?", (_clean_name(full_name), user_id))
        if active is not None:
            conn.execute("UPDATE users SET active = ? WHERE id = ?", (int(bool(active)), user_id))
            if not active:
                conn.execute("DELETE FROM sessions WHERE user_id = ?", (user_id,))
        _save_profile(conn, user_id, profile)
    return public(get_user(user_id))


def reset_password(user_id: int) -> str:
    """Admin resets a password: returns a temporary one, unlocks the account and ends its sessions."""
    if get_user(user_id) is None:
        raise AuthError("No such user.")
    temp = temporary_password()
    with _connect() as conn:
        conn.execute("UPDATE users SET password_hash = ?, must_change = 1, failed_logins = 0, locked_until = NULL "
                     "WHERE id = ?", (hash_password(temp), user_id))
        conn.execute("DELETE FROM sessions WHERE user_id = ?", (user_id,))
    return temp


def change_password(user_id: int, old_password, new_password, keep_token=None) -> None:
    user = get_user(user_id)
    if user is None or not verify_password(str(old_password or ""), user["password_hash"]):
        raise AuthError("The current password is wrong.")
    check_password_rules(new_password, user["username"])
    if verify_password(str(new_password), user["password_hash"]):
        raise AuthError("Choose a password different from the current one.")
    with _connect() as conn:
        conn.execute("UPDATE users SET password_hash = ?, must_change = 0 WHERE id = ?",
                     (hash_password(str(new_password)), user_id))
        # Sign out everywhere else (e.g. a stolen session), keep this browser signed in.
        conn.execute("DELETE FROM sessions WHERE user_id = ? AND token_hash != ?",
                     (user_id, _token_hash(keep_token) if keep_token else ""))


# ------------------------------------------------------------------ login and sessions
def authenticate(username, password) -> dict:
    """Returns the user or raises AuthError with a message that does not reveal whether the username exists."""
    wrong = AuthError("Wrong username or password.")
    try:
        username = _clean_username(username)
    except AuthError:
        verify_password(str(password or ""), _DUMMY_HASH)
        raise wrong
    with _connect() as conn:
        row = conn.execute("SELECT * FROM users WHERE username = ?", (username,)).fetchone()
    if row is None:
        verify_password(str(password or ""), _DUMMY_HASH)
        raise wrong
    user = dict(row)
    locked = _parse(user["locked_until"])
    if locked and locked > _now():
        minutes = max(1, round((locked - _now()).total_seconds() / 60))
        raise AuthError(f"Too many wrong passwords. Try again in {minutes} minute{'s' if minutes > 1 else ''}.")
    if not verify_password(str(password or ""), user["password_hash"]):
        failed = user["failed_logins"] + 1
        with _connect() as conn:
            if failed >= MAX_FAILED:
                conn.execute("UPDATE users SET failed_logins = 0, locked_until = ? WHERE id = ?",
                             (_iso(_now() + timedelta(minutes=LOCK_MINUTES)), user["id"]))
            else:
                conn.execute("UPDATE users SET failed_logins = ? WHERE id = ?", (failed, user["id"]))
        raise wrong
    if not user["active"]:
        raise AuthError("This account is disabled. Ask an administrator.")
    with _connect() as conn:
        conn.execute("UPDATE users SET failed_logins = 0, locked_until = NULL, last_login = ? WHERE id = ?",
                     (_iso(_now()), user["id"]))
    return get_user(user["id"])


def create_session(user_id: int, ip=None) -> str:
    token = secrets.token_urlsafe(32)
    now = _iso(_now())
    with _connect() as conn:
        conn.execute("INSERT INTO sessions (token_hash, user_id, created_at, last_seen, ip) VALUES (?, ?, ?, ?, ?)",
                     (_token_hash(token), user_id, now, now, ip))
    return token


def session_user(token) -> dict | None:
    """The logged-in user for a session cookie, or None if missing, expired, or the account is disabled."""
    if not token or len(token) > 200:
        return None
    th = _token_hash(token)
    with _connect() as conn:
        row = conn.execute("""SELECT s.created_at AS s_created, s.last_seen AS s_seen, u.* FROM sessions s
                              JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?""", (th,)).fetchone()
        if row is None:
            return None
        now = _now()
        expired = (now - _parse(row["s_seen"]) > timedelta(minutes=IDLE_MINUTES)
                   or now - _parse(row["s_created"]) > timedelta(hours=MAX_HOURS))
        if expired or not row["active"]:
            conn.execute("DELETE FROM sessions WHERE token_hash = ?", (th,))
            return None
        if (now - _parse(row["s_seen"])).total_seconds() > TOUCH_SECONDS:
            conn.execute("UPDATE sessions SET last_seen = ? WHERE token_hash = ?", (_iso(now), th))
    user = dict(row)
    user.pop("s_created"), user.pop("s_seen")
    return user


def end_session(token) -> None:
    if token:
        with _connect() as conn:
            conn.execute("DELETE FROM sessions WHERE token_hash = ?", (_token_hash(token),))


def purge_expired_sessions() -> None:
    cutoff_idle = _iso(_now() - timedelta(minutes=IDLE_MINUTES))
    cutoff_total = _iso(_now() - timedelta(hours=MAX_HOURS))
    with _connect() as conn:
        conn.execute("DELETE FROM sessions WHERE last_seen < ? OR created_at < ?", (cutoff_idle, cutoff_total))


# ------------------------------------------------------------------ access rules
def can(user: dict, permission: str) -> bool:
    return permission in PERMISSIONS.get(user["role"], ())


def reads_cases(user: dict) -> bool:
    return can(user, "case.read_all") or can(user, "case.read_own")


def sees_all_cases(user: dict) -> bool:
    return can(user, "case.read_all")


def can_access_case(user: dict, case: dict) -> bool:
    """Radiologists: every case. Doctors: only cases they created. Admins: none (no patient data)."""
    if can(user, "case.read_all"):
        return True
    return can(user, "case.read_own") and case.get("created_by") is not None and case["created_by"] == user["id"]


# ------------------------------------------------------------------ audit log
def audit(user: dict | None, action: str, case_id=None, detail="", ip=None, username=None) -> None:
    """Record who did what. Never put patient names or passwords in `detail`."""
    with _connect() as conn:
        conn.execute("INSERT INTO audit_log (at, user_id, username, action, case_id, detail, ip) VALUES (?, ?, ?, ?, ?, ?, ?)",
                     (_iso(_now()), user["id"] if user else None, user["username"] if user else username,
                      action, case_id, str(detail)[:300], ip))


def list_audit(limit=200, action=None, username=None) -> list:
    where, args = [], []
    if action:
        where.append("action = ?"), args.append(action)
    if username:
        where.append("username = ?"), args.append(str(username).lower())
    sql = "SELECT * FROM audit_log" + (" WHERE " + " AND ".join(where) if where else "") + " ORDER BY id DESC LIMIT ?"
    with _connect() as conn:
        rows = conn.execute(sql, (*args, max(1, min(int(limit), 1000)))).fetchall()
    return [dict(r) for r in rows]
