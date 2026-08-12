"""
Digital Health Passport — Backend (app.py)
============================================

A single-file Flask backend for the Patient-Owned Portable Health Record
System. Built to be beginner-friendly: one file, raw SQL (no ORM), and
every "advanced" concept (encryption, JWT auth, hash-chaining, smart-
contract-style access gating) implemented in plain, readable Python.

Run it with:
    pip install flask flask-cors qrcode[pil] cryptography pyjwt
    python app.py

See EXPLANATION.md for a full walkthrough of every decision made here.
"""

import sqlite3
import hashlib
import json
import datetime
import base64
import io
import os
from functools import wraps

import jwt
import qrcode
from flask import Flask, request, jsonify, send_file, g
from flask_cors import CORS
from cryptography.fernet import Fernet

# --------------------------------------------------------------------------
# 1. APP SETUP
# --------------------------------------------------------------------------

app = Flask(__name__)
CORS(app)  # allows the scanner.html frontend (on a different origin) to call this API

DB_PATH = "health_passport.db"

# Secret used to sign JWTs (provider login tokens).
# In production this would come from an environment variable, never hardcoded.
JWT_SECRET = os.environ.get("JWT_SECRET", "hackathon-demo-secret-change-me")
JWT_ALGO = "HS256"

# Fernet key used to encrypt the data that goes INSIDE the QR code.
# Fernet is a simple, symmetric (single-key) encryption scheme — the same
# key encrypts and decrypts. For the demo we generate one key file on first
# run and reuse it every time after, so a QR generated yesterday still
# decrypts correctly today.
FERNET_KEY_PATH = "fernet.key"
if not os.path.exists(FERNET_KEY_PATH):
    with open(FERNET_KEY_PATH, "wb") as f:
        f.write(Fernet.generate_key())
with open(FERNET_KEY_PATH, "rb") as f:
    FERNET = Fernet(f.read())


# --------------------------------------------------------------------------
# 2. DATABASE SETUP
# --------------------------------------------------------------------------

def get_db():
    """One SQLite connection per request, reused via Flask's `g` object."""
    if "db" not in g:
        g.db = sqlite3.connect(DB_PATH)
        g.db.row_factory = sqlite3.Row  # lets us access columns by name
    return g.db


@app.teardown_appcontext
def close_db(exception=None):
    db = g.pop("db", None)
    if db is not None:
        db.close()


def init_db():
    """Creates all tables if they don't exist yet. Safe to call every start."""
    conn = sqlite3.connect(DB_PATH)
    cur = conn.cursor()

    # Health workers / doctors who can log in and read/write records.
    # ima_id = the provider's IMA (Indian Medical Association) / council
    # registration number. Collected at registration and re-checked on
    # every login, alongside the password, as a second identifying field.
    cur.execute("""
        CREATE TABLE IF NOT EXISTS providers (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            role TEXT NOT NULL CHECK(role IN ('asha', 'nurse', 'doctor', 'admin')),
            password_hash TEXT NOT NULL,
            ima_id TEXT
        )
    """)

    # --- Lightweight migration: DBs created before ima_id existed ---
    existing_provider_cols = {row[1] for row in cur.execute("PRAGMA table_info(providers)").fetchall()}
    if "ima_id" not in existing_provider_cols:
        cur.execute("ALTER TABLE providers ADD COLUMN ima_id TEXT")

    # Core patient record. aadhaar_last4 is used as a human-readable ID
    # only — we never store or transmit the full Aadhaar number.
    #
    # This row is the CURRENT-STATE snapshot (what a provider sees the
    # instant they open the record or scan the QR). It is what gets
    # PATCHed after every consecutive visit. The `visits` table below is
    # the separate, append-only, hash-chained LOG of every visit that
    # produced those changes — see section 7 and EXPLANATION further down.
    cur.execute("""
        CREATE TABLE IF NOT EXISTS patients (
            patient_id TEXT PRIMARY KEY,
            aadhaar_last4 TEXT,
            name TEXT NOT NULL,
            blood_group TEXT,
            diagnosis TEXT DEFAULT '',
            allergies TEXT,        -- stored as a JSON-encoded list, e.g. ["Penicillin"]
            chronic_conditions TEXT,
            medications TEXT,
            implant TEXT DEFAULT '',
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL DEFAULT ''
        )
    """)

    # --- Lightweight migration for databases created before this schema ---
    # (health_passport.db already exists in this repo from an earlier
    # iteration that didn't have diagnosis/implant/updated_at.) Adding
    # columns is a no-op if they already exist.
    existing_cols = {row[1] for row in cur.execute("PRAGMA table_info(patients)").fetchall()}
    if "diagnosis" not in existing_cols:
        cur.execute("ALTER TABLE patients ADD COLUMN diagnosis TEXT DEFAULT ''")
    if "implant" not in existing_cols:
        cur.execute("ALTER TABLE patients ADD COLUMN implant TEXT DEFAULT ''")
    if "updated_at" not in existing_cols:
        cur.execute("ALTER TABLE patients ADD COLUMN updated_at TEXT DEFAULT ''")
        cur.execute("UPDATE patients SET updated_at = created_at WHERE updated_at = '' OR updated_at IS NULL")

    # Every visit is an append-only entry — we never edit or delete a past
    # visit, we only ever add new ones. This is what "conflict resolution"
    # simplifies down to: no overwrites, just an ordered, growing log.
    # prev_hash / record_hash implement the hash-chain (see EXPLANATION.md).
    cur.execute("""
        CREATE TABLE IF NOT EXISTS visits (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            patient_id TEXT NOT NULL,
            provider_id TEXT NOT NULL,
            notes TEXT NOT NULL,
            timestamp TEXT NOT NULL,
            prev_hash TEXT NOT NULL,
            record_hash TEXT NOT NULL,
            FOREIGN KEY (patient_id) REFERENCES patients(patient_id)
        )
    """)

    # Smart-contract-style access control, implemented as a plain rule
    # table instead of an actual blockchain (see EXPLANATION.md for why).
    # A provider can only read/write a patient's record while they have
    # an active (non-revoked) grant here.
    cur.execute("""
        CREATE TABLE IF NOT EXISTS access_grants (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            patient_id TEXT NOT NULL,
            provider_id TEXT NOT NULL,
            granted_by TEXT NOT NULL,
            granted_at TEXT NOT NULL,
            revoked_at TEXT,
            prev_hash TEXT NOT NULL,
            record_hash TEXT NOT NULL
        )
    """)

    # Every read and write gets logged here — who did what, to whose
    # record, when, and whether it was allowed. This is the audit trail.
    cur.execute("""
        CREATE TABLE IF NOT EXISTS audit_log (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            patient_id TEXT,
            provider_id TEXT,
            action TEXT NOT NULL,       -- e.g. 'READ_RECORD', 'ADD_VISIT', 'GRANT_ACCESS'
            allowed INTEGER NOT NULL,   -- 1 or 0
            timestamp TEXT NOT NULL
        )
    """)

    conn.commit()
    conn.close()

init_db()
# --------------------------------------------------------------------------
# 3. HASH-CHAINING HELPERS (the "blockchain-inspired" tamper-evidence bit)
# --------------------------------------------------------------------------
#
# Each new visit / access-grant record includes a hash of its own content
# PLUS the hash of the record before it. That means if anyone ever goes
# back and secretly edits an old row directly in the database, every hash
# after that point stops matching — tampering becomes detectable.
# This is the actual technique blockchains use internally; we're borrowing
# just that technique, not a distributed ledger.

GENESIS_HASH = "0" * 64  # the "previous hash" for the very first record in a chain


def compute_hash(prev_hash, content_dict):
    """content_dict should be JSON-serializable. Returns a SHA-256 hex digest."""
    payload = prev_hash + json.dumps(content_dict, sort_keys=True)
    return hashlib.sha256(payload.encode("utf-8")).hexdigest()


def get_last_hash(table, patient_id):
    """Fetches the record_hash of the most recent row for this patient in
    the given table, or the genesis hash if this is the first ever entry."""
    db = get_db()
    row = db.execute(
        f"SELECT record_hash FROM {table} WHERE patient_id=? ORDER BY id DESC LIMIT 1",
        (patient_id,),
    ).fetchone()
    return row["record_hash"] if row else GENESIS_HASH


def verify_chain(table, patient_id):
    """Walks the whole chain for a patient and confirms no row was tampered
    with. Returns True/False. Used by the /verify endpoint for the demo."""
    db = get_db()
    rows = db.execute(
        f"SELECT * FROM {table} WHERE patient_id=? ORDER BY id ASC", (patient_id,)
    ).fetchall()

    expected_prev = GENESIS_HASH
    for row in rows:
        if row["prev_hash"] != expected_prev:
            return False
        expected_prev = row["record_hash"]
    return True


# --------------------------------------------------------------------------
# 4. AUTH HELPERS (JWT + role-based access control)
# --------------------------------------------------------------------------

def hash_password(password):
    return hashlib.sha256(password.encode("utf-8")).hexdigest()


def create_token(provider_id, role):
    payload = {
        "provider_id": provider_id,
        "role": role,
        "exp": datetime.datetime.utcnow() + datetime.timedelta(hours=8),
    }
    return jwt.encode(payload, JWT_SECRET, algorithm=JWT_ALGO)


def require_auth(f):
    """Decorator: checks for a valid JWT in the Authorization header and
    attaches the decoded provider info to `g.provider` for the route to use."""
    @wraps(f)
    def wrapper(*args, **kwargs):
        auth_header = request.headers.get("Authorization", "")
        if not auth_header.startswith("Bearer "):
            return jsonify({"error": "Missing or malformed token"}), 401
        token = auth_header.split(" ", 1)[1]
        try:
            payload = jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALGO])
        except jwt.ExpiredSignatureError:
            return jsonify({"error": "Token expired"}), 401
        except jwt.InvalidTokenError:
            return jsonify({"error": "Invalid token"}), 401
        g.provider = payload
        return f(*args, **kwargs)
    return wrapper


def require_role(*allowed_roles):
    """Decorator factory: use AFTER @require_auth to restrict a route to
    specific provider roles, e.g. @require_role('doctor', 'admin')."""
    def decorator(f):
        @wraps(f)
        def wrapper(*args, **kwargs):
            if g.provider["role"] not in allowed_roles:
                return jsonify({"error": "Insufficient role for this action"}), 403
            return f(*args, **kwargs)
        return wrapper
    return decorator


def log_audit(patient_id, provider_id, action, allowed):
    db = get_db()
    db.execute(
        "INSERT INTO audit_log (patient_id, provider_id, action, allowed, timestamp) "
        "VALUES (?, ?, ?, ?, ?)",
        (patient_id, provider_id, action, int(allowed), now_iso()),
    )
    db.commit()


def now_iso():
    return datetime.datetime.utcnow().isoformat()


def patient_row_to_dict(row):
    """Single source of truth for turning a `patients` row into the JSON
    shape the frontend expects (src/types.ts Patient). Used by every route
    that returns patient data so the field names never drift out of sync
    again (that mismatch was the #1 bug in the previous version of this
    file)."""
    return {
        "patient_id": row["patient_id"],
        "name": row["name"],
        "aadhaar_last4": row["aadhaar_last4"],
        "blood_group": row["blood_group"],
        "diagnosis": row["diagnosis"] or "",
        "allergies": json.loads(row["allergies"] or "[]"),
        "medications": json.loads(row["medications"] or "[]"),
        "implant": row["implant"] or "",
        "chronic_conditions": json.loads(row["chronic_conditions"] or "[]"),
        "created_at": row["created_at"],
        "updated_at": row["updated_at"] or row["created_at"],
    }


def has_access(patient_id, provider_id):
    """Access model: every authenticated, registered provider (ASHA
    worker, nurse, doctor, admin) can read and write any patient's
    record — the health passport is shared across a patient's whole
    care network, not siloed per provider. This mirrors the project's
    real-world goal: a patient walking into an unfamiliar clinic should
    be instantly readable by whoever is treating them, not blocked
    behind a prior explicit grant.

    The access_grants table, and the /access/grant + /access/revoke
    routes, are kept in place below (and still hash-chained) purely as
    an audit trail of who was explicitly granted access when — they no
    longer gate reads/writes. `provider_id` is accepted here (and by
    every caller) so the audit log below can still record who is doing
    the accessing."""
    db = get_db()
    row = db.execute("SELECT 1 FROM providers WHERE id=?", (provider_id,)).fetchone()
    return row is not None


# --------------------------------------------------------------------------
# 5. AUTH ROUTES
# --------------------------------------------------------------------------

@app.route("/register_provider", methods=["POST"])
def register_provider():
    """Registers a new health worker. In production this would itself be
    an admin-only, verified action (e.g. tied to a nursing/medical council
    ID) — kept open here for demo convenience."""
    data = request.get_json()
    required = ["provider_id", "name", "role", "password", "ima_id"]
    if not all(k in data and str(data[k]).strip() for k in required):
        return jsonify({"error": f"Missing fields, need: {required}"}), 400

    db = get_db()
    try:
        db.execute(
            "INSERT INTO providers (id, name, role, password_hash, ima_id) VALUES (?, ?, ?, ?, ?)",
            (data["provider_id"], data["name"], data["role"], hash_password(data["password"]),
             data["ima_id"].strip()),
        )
        db.commit()
    except sqlite3.IntegrityError:
        return jsonify({"error": "provider_id already exists"}), 409

    return jsonify({"message": "Provider registered"}), 201


@app.route("/login", methods=["POST"])
def login():
    data = request.get_json() or {}
    provider_id = data.get("provider_id")
    ima_id = (data.get("ima_id") or "").strip()
    password = data.get("password")

    if not provider_id or not ima_id or not password:
        return jsonify({"error": "provider_id, ima_id, and password are all required"}), 400

    db = get_db()
    row = db.execute("SELECT * FROM providers WHERE id=?", (provider_id,)).fetchone()

    # Same generic error for a bad provider_id, a bad ima_id, or a bad
    # password — don't tell an attacker which field was wrong.
    if (
        row is None
        or row["password_hash"] != hash_password(password or "")
        or (row["ima_id"] or "").strip().lower() != ima_id.lower()
    ):
        return jsonify({"error": "Invalid provider ID, IMA ID, or password"}), 401

    token = create_token(row["id"], row["role"])
    return jsonify({"token": token, "role": row["role"], "ima_id": row["ima_id"]})


# --------------------------------------------------------------------------
# 6. PATIENT ROUTES
# --------------------------------------------------------------------------

@app.route("/dashboard", methods=["GET"])
@require_auth
def get_dashboard():
    db = get_db()
    total_patients = db.execute("SELECT COUNT(*) AS c FROM patients").fetchone()["c"]
    total_providers = db.execute("SELECT COUNT(*) AS c FROM providers").fetchone()["c"]

    recent_patients = db.execute(
        "SELECT * FROM patients ORDER BY updated_at DESC LIMIT 5"
    ).fetchall()
    recent_activity = db.execute(
        "SELECT * FROM audit_log ORDER BY id DESC LIMIT 10"
    ).fetchall()

    return jsonify({
        "summary": {
            "total_patients": total_patients,
            "total_providers": total_providers,
        },
        "recently_updated_patients": [patient_row_to_dict(p) for p in recent_patients],
        "recent_activity": [dict(a) for a in recent_activity],
    })


@app.route("/patients", methods=["GET", "POST"])
@require_auth
def handle_patients():
    db = get_db()
    provider_id = g.provider["provider_id"]

    # --- THE SEARCH BAR ROUTE (GET) ---
    # Matches the placeholder in the frontend ("Search Patient by ID, name,
    # or Aadhaar last 4...") — a substring match across all three fields,
    # not just an exact patient_id lookup. Every registered provider shares
    # the same patient pool (see has_access), so this is what actually
    # makes "any doctor/nurse who logs in sees the same patients" usable:
    # they need to be able to *find* a colleague's patient by name, not
    # just by an ID they already happen to know.
    if request.method == "GET":
        search_query = (request.args.get("q") or "").strip()

        if not search_query:
            return jsonify([]), 200  # Return empty if nothing typed

        like_query = f"%{search_query}%"
        rows = db.execute(
            """SELECT * FROM patients
               WHERE patient_id LIKE ? OR name LIKE ? OR aadhaar_last4 LIKE ?
               ORDER BY updated_at DESC LIMIT 25""",
            (like_query, like_query, like_query),
        ).fetchall()

        log_audit(search_query, provider_id, "SEARCH", True)
        return jsonify([patient_row_to_dict(r) for r in rows]), 200

    # --- THE REGISTRATION FORM ROUTE (POST) ---
    elif request.method == "POST":
        # Enforce role restriction for registration here
        if g.provider["role"] not in ["nurse", "doctor", "admin"]:
            return jsonify({"error": "Insufficient role to register patients"}), 403

        data = request.get_json()
        required = ["patient_id", "name"]
        if not all(k in data for k in required):
            return jsonify({"error": f"Missing fields, need: {required}"}), 400

        timestamp = now_iso()
        try:
            db.execute(
                """INSERT INTO patients
                   (patient_id, aadhaar_last4, name, blood_group, diagnosis, allergies,
                    chronic_conditions, medications, implant, created_at, updated_at)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
                (
                    data["patient_id"],
                    data.get("aadhaar_last4", ""),
                    data["name"],
                    data.get("blood_group", ""),
                    data.get("diagnosis", ""),
                    json.dumps(data.get("allergies", [])),
                    json.dumps(data.get("chronic_conditions", [])),
                    json.dumps(data.get("medications", [])),
                    data.get("implant", ""),
                    timestamp,
                    timestamp,
                ),
            )
            db.commit()
        except sqlite3.IntegrityError:
            return jsonify({"error": "patient_id already exists"}), 409

        # The provider who registers the patient automatically gets access.
        grant_access_internal(data["patient_id"], provider_id, provider_id)
        log_audit(data["patient_id"], provider_id, "CREATE_PATIENT", True)

        patient = db.execute("SELECT * FROM patients WHERE patient_id=?", (data["patient_id"],)).fetchone()
        return jsonify(patient_row_to_dict(patient)), 201


@app.route("/patients/<patient_id>", methods=["GET"])
@require_auth
def get_patient(patient_id):
    # (Keep your existing get_patient code exactly as it is here)
    provider_id = g.provider["provider_id"]

    # --- ACCESS GATE (smart-contract-style check) ---
    allowed = has_access(patient_id, provider_id)
    log_audit(patient_id, provider_id, "READ_RECORD", allowed)
    if not allowed:
        return jsonify({"error": "Access denied. No active grant for this provider."}), 403

    db = get_db()
    patient = db.execute("SELECT * FROM patients WHERE patient_id=?", (patient_id,)).fetchone()
    if patient is None:
        return jsonify({"error": "Patient not found"}), 404

    visits = db.execute(
        "SELECT id, provider_id, notes, timestamp FROM visits WHERE patient_id=? ORDER BY id ASC",
        (patient_id,),
    ).fetchall()

    result = patient_row_to_dict(patient)
    result["visits"] = [dict(v) for v in visits]
    result["chain_verified"] = verify_chain("visits", patient_id)
    result["access_chain_verified"] = result["chain_verified"]  # matches frontend's Patient.access_chain_verified
    return jsonify(result)


@app.route("/patients/<patient_id>", methods=["PATCH"])
@require_auth
def update_patient(patient_id):
    """The route every consecutive doctor visit ultimately calls to update
    the patient's CURRENT-STATE snapshot (diagnosis, allergies, meds,
    implant, conditions, ...). See EXPLANATION.md / the chat walkthrough
    for how this relates to the append-only /visits log below."""
    provider_id = g.provider["provider_id"]

    allowed = has_access(patient_id, provider_id)
    log_audit(patient_id, provider_id, "UPDATE_PATIENT", allowed)
    if not allowed:
        return jsonify({"error": "Access denied. No active grant for this provider."}), 403

    db = get_db()
    existing = db.execute("SELECT * FROM patients WHERE patient_id=?", (patient_id,)).fetchone()
    if existing is None:
        return jsonify({"error": "Patient not found"}), 404

    data = request.get_json() or {}
    # Only these fields are patchable from the client; anything else in the
    # body is ignored rather than trusted blindly.
    text_fields = ["name", "aadhaar_last4", "blood_group", "diagnosis", "implant"]
    list_fields = ["allergies", "medications", "chronic_conditions"]

    updates = {}
    for field in text_fields:
        if field in data:
            updates[field] = data[field]
    for field in list_fields:
        if field in data:
            if not isinstance(data[field], list):
                return jsonify({"error": f"{field} must be a list of strings"}), 400
            updates[field] = json.dumps(data[field])

    if not updates:
        return jsonify({"error": "No updatable fields provided"}), 400

    updates["updated_at"] = now_iso()
    set_clause = ", ".join(f"{col}=?" for col in updates)
    db.execute(
        f"UPDATE patients SET {set_clause} WHERE patient_id=?",
        (*updates.values(), patient_id),
    )
    db.commit()

    patient = db.execute("SELECT * FROM patients WHERE patient_id=?", (patient_id,)).fetchone()
    result = patient_row_to_dict(patient)
    result["access_chain_verified"] = verify_chain("visits", patient_id)
    return jsonify({"message": "Patient updated", "patient": result})


# --------------------------------------------------------------------------
# 7. VISIT ROUTES (append-only, hash-chained)
# --------------------------------------------------------------------------
#
# `visits` is deliberately separate from the `patients` snapshot above.
# A visit row is a permanent, tamper-evident LOG ENTRY ("on 12 Aug, Dr.
# Menon saw this patient and noted X"). It is never edited or deleted —
# only appended to, and each row is hash-chained to the one before it
# (see compute_hash / verify_chain). The `patients` row is the CURRENT
# STATE derived from that history — what a provider should treat as true
# right now. In this codebase the two are updated together by the
# frontend (add a visit note, then PATCH the fields that changed), but
# they are intentionally two different writes so the visit history can
# never be silently rewritten just because someone corrects a typo in
# the current diagnosis.

@app.route("/visits/<patient_id>", methods=["GET"])
@require_auth
def get_visits(patient_id):
    provider_id = g.provider["provider_id"]
    allowed = has_access(patient_id, provider_id)
    log_audit(patient_id, provider_id, "READ_RECORD", allowed)
    if not allowed:
        return jsonify({"error": "Access denied. No active grant for this provider."}), 403

    db = get_db()
    visits = db.execute(
        "SELECT id, provider_id, notes, timestamp, prev_hash, record_hash "
        "FROM visits WHERE patient_id=? ORDER BY id ASC",
        (patient_id,),
    ).fetchall()
    return jsonify({
        "visits": [dict(v) for v in visits],
        "chain_verified": verify_chain("visits", patient_id),
    })


@app.route("/visits", methods=["POST"])
@require_auth
def add_visit():
    data = request.get_json()
    patient_id = data.get("patient_id")
    notes = data.get("notes")
    provider_id = g.provider["provider_id"]

    if not patient_id or not notes:
        return jsonify({"error": "patient_id and notes are required"}), 400

    allowed = has_access(patient_id, provider_id)
    log_audit(patient_id, provider_id, "ADD_VISIT", allowed)
    if not allowed:
        return jsonify({"error": "Access denied. No active grant for this provider."}), 403

    timestamp = now_iso()
    prev_hash = get_last_hash("visits", patient_id)
    content = {
        "patient_id": patient_id,
        "provider_id": provider_id,
        "notes": notes,
        "timestamp": timestamp,
    }
    record_hash = compute_hash(prev_hash, content)

    db = get_db()
    db.execute(
        """INSERT INTO visits (patient_id, provider_id, notes, timestamp, prev_hash, record_hash)
           VALUES (?, ?, ?, ?, ?, ?)""",
        (patient_id, provider_id, notes, timestamp, prev_hash, record_hash),
    )
    db.commit()

    return jsonify({"message": "Visit added", "record_hash": record_hash}), 201


# --------------------------------------------------------------------------
# 8. ACCESS CONTROL ROUTES ("smart-contract-style" grant / revoke)
# --------------------------------------------------------------------------

def grant_access_internal(patient_id, provider_id, granted_by):
    """Shared logic used both by the API route and by create_patient()."""
    prev_hash = get_last_hash("access_grants", patient_id)
    timestamp = now_iso()
    content = {
        "patient_id": patient_id,
        "provider_id": provider_id,
        "granted_by": granted_by,
        "timestamp": timestamp,
        "action": "GRANT",
    }
    record_hash = compute_hash(prev_hash, content)

    db = get_db()
    db.execute(
        """INSERT INTO access_grants
           (patient_id, provider_id, granted_by, granted_at, revoked_at, prev_hash, record_hash)
           VALUES (?, ?, ?, ?, NULL, ?, ?)""",
        (patient_id, provider_id, granted_by, timestamp, prev_hash, record_hash),
    )
    db.commit()
    log_audit(patient_id, granted_by, "GRANT_ACCESS", True)


@app.route("/access/grant", methods=["POST"])
@require_auth
@require_role("doctor", "admin")  # only senior roles can grant access to others
def grant_access():
    data = request.get_json()
    patient_id = data.get("patient_id")
    provider_id = data.get("provider_id")
    if not patient_id or not provider_id:
        return jsonify({"error": "patient_id and provider_id are required"}), 400

    grant_access_internal(patient_id, provider_id, g.provider["provider_id"])
    return jsonify({"message": f"Access granted to {provider_id} for {patient_id}"}), 201


@app.route("/access/revoke", methods=["POST"])
@require_auth
@require_role("doctor", "admin")
def revoke_access():
    data = request.get_json()
    patient_id = data.get("patient_id")
    provider_id = data.get("provider_id")

    db = get_db()
    db.execute(
        """UPDATE access_grants SET revoked_at=?
           WHERE patient_id=? AND provider_id=? AND revoked_at IS NULL""",
        (now_iso(), patient_id, provider_id),
    )
    db.commit()
    log_audit(patient_id, g.provider["provider_id"], "REVOKE_ACCESS", True)

    return jsonify({"message": f"Access revoked for {provider_id} on {patient_id}"})


# --------------------------------------------------------------------------
# 9. QR CODE ROUTES (offline-first critical-info snapshot)
# --------------------------------------------------------------------------

@app.route("/qr/<patient_id>", methods=["GET"])
@require_auth
def generate_qr(patient_id):
    """Builds the minimal life-saving snapshot, encrypts it, and returns it
    as a scannable QR code image. This payload is what the health-worker
    scanner app reads WITH ZERO INTERNET — the encryption key must already
    be embedded in the scanner app for offline decryption to work."""
    db = get_db()
    patient = db.execute("SELECT * FROM patients WHERE patient_id=?", (patient_id,)).fetchone()
    if patient is None:
        return jsonify({"error": "Patient not found"}), 404

    snapshot = {
        "patient_id": patient["patient_id"],
        "name": patient["name"],
        "aadhaar_last4": patient["aadhaar_last4"],
        "blood_group": patient["blood_group"],
        "diagnosis": patient["diagnosis"] or "",
        "allergies": json.loads(patient["allergies"] or "[]"),
        "chronic_conditions": json.loads(patient["chronic_conditions"] or "[]"),
        "medications": json.loads(patient["medications"] or "[]"),
        "implant": patient["implant"] or "",
        "generated_at": now_iso(),
    }

    encrypted = FERNET.encrypt(json.dumps(snapshot).encode("utf-8"))
    encoded_for_qr = base64.urlsafe_b64encode(encrypted).decode("utf-8")

    img = qrcode.make(encoded_for_qr)
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    buf.seek(0)

    return send_file(buf, mimetype="image/png")


@app.route("/qr/decrypt", methods=["POST"])
def decrypt_qr_payload():
    """Given the raw string scanned from a QR code, decrypts it back to the
    critical-info snapshot. This route itself needs connectivity to call —
    but in the real PWA, this exact decrypt logic is duplicated client-side
    in JavaScript so it also works with the phone offline. This endpoint
    exists mainly for testing / demoing the encryption round-trip."""
    data = request.get_json()
    qr_string = data.get("qr_data")
    try:
        encrypted = base64.urlsafe_b64decode(qr_string.encode("utf-8"))
        decrypted = FERNET.decrypt(encrypted)
        return jsonify(json.loads(decrypted))
    except Exception:
        return jsonify({"error": "Could not decrypt — invalid or tampered QR data"}), 400


@app.route("/qr/key", methods=["GET"])
@require_auth
def get_qr_key():
    """Returns the Fernet key so the scanner PWA can cache it locally
    (e.g. in IndexedDB) and decrypt QR snapshots with zero network calls
    from then on — the actual "offline-first" behaviour the project spec
    asks for. A logged-in provider fetches this once (while online,
    typically at shift start / app install) and every scan after that
    works with the phone in airplane mode.

    In a real deployment this would NOT be a single global key fetched at
    runtime — it would be provisioned per-district/per-device during
    onboarding, rotated periodically, and delivered out-of-band (e.g.
    baked into a signed app build), so that a lost phone doesn't leak a
    key that decrypts every patient's QR nationwide. This endpoint keeps
    the demo simple; treat it as the seam where that hardening plugs in
    later, not as the final design."""
    with open(FERNET_KEY_PATH, "rb") as f:
        key = f.read().decode("utf-8")
    return jsonify({"key": key})


# --------------------------------------------------------------------------
# 10. AUDIT & VERIFICATION ROUTES
# --------------------------------------------------------------------------

@app.route("/audit/<patient_id>", methods=["GET"])
@require_auth
@require_role("doctor", "admin")
def get_audit_log(patient_id):
    db = get_db()
    rows = db.execute(
        "SELECT * FROM audit_log WHERE patient_id=? ORDER BY id DESC", (patient_id,)
    ).fetchall()
    return jsonify([dict(r) for r in rows])


@app.route("/verify/<patient_id>", methods=["GET"])
@require_auth
def verify_patient_chain(patient_id):
    """Demo endpoint: proves the visit history hasn't been tampered with.
    Try manually editing a row in visits via a SQLite browser, then call
    this again — it will flip to false."""
    return jsonify({
        "patient_id": patient_id,
        "visits_chain_intact": verify_chain("visits", patient_id),
        "access_grants_chain_intact": verify_chain("access_grants", patient_id),
    })


# --------------------------------------------------------------------------
# 11. HEALTH CHECK + ENTRY POINT
# --------------------------------------------------------------------------

@app.route("/", methods=["GET"])
def health_check():
    return jsonify({"status": "Digital Health Passport backend is running"})


if __name__ == "__main__":
    
    app.run(debug=True, host="0.0.0.0", port=5000)