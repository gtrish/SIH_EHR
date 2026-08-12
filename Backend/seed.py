import sqlite3
import hashlib
import json
import datetime

DB_PATH = "health_passport.db"
GENESIS_HASH = "0" * 64

def compute_hash(prev_hash, content_dict):
    payload = prev_hash + json.dumps(content_dict, sort_keys=True)
    return hashlib.sha256(payload.encode("utf-8")).hexdigest()

def now_iso(offset_days=0):
    return (datetime.datetime.utcnow() - datetime.timedelta(days=offset_days)).isoformat()

def hash_password(password):
    return hashlib.sha256(password.encode("utf-8")).hexdigest()

def ensure_tables(cur):
    cur.execute("""
        CREATE TABLE IF NOT EXISTS providers (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            role TEXT NOT NULL CHECK(role IN ('asha', 'nurse', 'doctor', 'admin')),
            password_hash TEXT NOT NULL,
            ima_id TEXT
        )
    """)
    existing_provider_cols = {row[1] for row in cur.execute("PRAGMA table_info(providers)").fetchall()}
    if "ima_id" not in existing_provider_cols:
        cur.execute("ALTER TABLE providers ADD COLUMN ima_id TEXT")
    # UPDATED: Schema now perfectly matches app.py expectations
    cur.execute("""
        CREATE TABLE IF NOT EXISTS patients (
            patient_id TEXT PRIMARY KEY,
            aadhaar_last4 TEXT,
            name TEXT NOT NULL,
            blood_group TEXT,
            diagnosis TEXT DEFAULT '',
            allergies TEXT,
            chronic_conditions TEXT,
            medications TEXT,
            implant TEXT DEFAULT '',
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL DEFAULT ''
        )
    """)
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
    cur.execute("""
        CREATE TABLE IF NOT EXISTS audit_log (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            patient_id TEXT,
            provider_id TEXT,
            action TEXT NOT NULL,
            allowed INTEGER NOT NULL,
            timestamp TEXT NOT NULL
        )
    """)

SEED_PROVIDERS = [
    # provider_id, name, role, password, ima_id (IMA / council registration no.)
    ("doctor1", "Dr. Priya Menon", "doctor", "doctor123", "IMA-2024-10432"),
    ("nurse1", "Nurse Anjali Rao", "nurse", "nurse123", "IMA-2024-20981"),
    ("asha1", "ASHA Worker Lata", "asha", "asha123", "IMA-2024-30456"),
    ("admin1", "System Admin", "admin", "admin123", "IMA-2024-99999"),
]

# UPDATED: Mock data keys standardized to 'chronic_conditions' and 'medications'
MOCK_PATIENTS = [
    {
        "patient_id": "PAT-2026-0101",
        "aadhaar_last4": "[Aadhaar Redacted]",
        "name": "Sunita Rao",
        "blood_group": "O+",
        "diagnosis": "Routine diabetes follow-up — blood sugar stable on current regimen",
        "implant": "",
        "allergies": ["Penicillin"],
        "medications": ["Metformin 500mg — twice daily", "Amlodipine 5mg — once daily"],
        "chronic_conditions": ["Type 2 Diabetes", "Hypertension"],
        "days_ago": 2,
    },
    {
        "patient_id": "PAT-2026-0102",
        "aadhaar_last4": "[Aadhaar Redacted]",
        "name": "Ramesh Kumar",
        "blood_group": "B+",
        "allergies": [],
        "medications": ["Paracetamol 650mg — as needed", "Calcium + Vitamin D3 — once daily"],
        "chronic_conditions": ["Osteoarthritis"],
        "days_ago": 5,
    },
    {
        "patient_id": "PAT-2026-0103",
        "aadhaar_last4": "[Aadhaar Redacted]",
        "name": "Fatima Sheikh",
        "blood_group": "AB-",
        "allergies": ["Dust", "Pollen", "Sulfa drugs"],
        "medications": ["Salbutamol inhaler — as needed"],
        "chronic_conditions": ["Asthma"],
        "days_ago": 12,
    },
    {
        "patient_id": "PAT-2026-0104",
        "aadhaar_last4": "[Aadhaar Redacted]",
        "name": "Arjun Nair",
        "blood_group": "A+",
        "allergies": [],
        "medications": [],
        "chronic_conditions": [],
        "days_ago": 1,
    },
    {
        "patient_id": "PAT-2026-0105",
        "aadhaar_last4": "[Aadhaar Redacted]",
        "name": "Lakshmi Iyer",
        "blood_group": "O-",
        "allergies": ["Ibuprofen", "Contrast dye"],
        "medications": ["Losartan 50mg — once daily", "Sodium bicarbonate — twice daily"],
        "chronic_conditions": ["Chronic Kidney Disease", "Hypertension"],
        "days_ago": 20,
    },
    {
        "patient_id": "PAT-2026-0106",
        "aadhaar_last4": "[Aadhaar Redacted]",
        "name": "Vikram Singh",
        "blood_group": "B-",
        "allergies": [],
        "medications": ["Aspirin 75mg — once daily", "Atorvastatin 20mg — once daily"],
        "chronic_conditions": ["Arrhythmia"],
        "days_ago": 8,
    },
]

def main():
    conn = sqlite3.connect(DB_PATH)
    cur = conn.cursor()
    ensure_tables(cur)
    conn.commit()

    for provider_id, name, role, password, ima_id in SEED_PROVIDERS:
        cur.execute(
            "INSERT OR IGNORE INTO providers (id, name, role, password_hash, ima_id) VALUES (?, ?, ?, ?, ?)",
            (provider_id, name, role, hash_password(password), ima_id),
        )
        # Backfill ima_id for DBs that were seeded before this field existed.
        cur.execute(
            "UPDATE providers SET ima_id=? WHERE id=? AND (ima_id IS NULL OR ima_id='')",
            (ima_id, provider_id),
        )
    conn.commit()

    inserted = 0
    for p in MOCK_PATIENTS:
        exists = cur.execute("SELECT 1 FROM patients WHERE patient_id=?", (p["patient_id"],)).fetchone()
        if exists:
            continue

        created_at = now_iso(offset_days=p["days_ago"] + 3)
        updated_at = now_iso(offset_days=p["days_ago"])  # pretend the last visit was more recent than registration

        cur.execute(
            """INSERT INTO patients
               (patient_id, aadhaar_last4, name, blood_group, diagnosis, allergies,
                chronic_conditions, medications, implant, created_at, updated_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            (
                p["patient_id"], p["aadhaar_last4"], p["name"], p["blood_group"],
                p.get("diagnosis", ""),
                json.dumps(p["allergies"]),
                json.dumps(p["chronic_conditions"]),
                json.dumps(p["medications"]),
                p.get("implant", ""),
                created_at,
                updated_at,
            ),
        )

        prev_hash = GENESIS_HASH
        grant_content = {
            "patient_id": p["patient_id"],
            "provider_id": "doctor1",
            "granted_by": "doctor1",
            "timestamp": created_at,
            "action": "GRANT",
        }
        record_hash = compute_hash(prev_hash, grant_content)
        cur.execute(
            """INSERT INTO access_grants
               (patient_id, provider_id, granted_by, granted_at, revoked_at, prev_hash, record_hash)
               VALUES (?, ?, ?, ?, NULL, ?, ?)""",
            (p["patient_id"], "doctor1", "doctor1", created_at, prev_hash, record_hash),
        )

        cur.execute(
            "INSERT INTO audit_log (patient_id, provider_id, action, allowed, timestamp) VALUES (?, ?, ?, ?, ?)",
            (p["patient_id"], "doctor1", "CREATE_PATIENT", 1, created_at),
        )

        inserted += 1
        print(f"seeded: {p['patient_id']} — {p['name']}")

    conn.commit()
    conn.close()
    print(f"Done. {inserted} patient(s) added.")

if __name__ == "__main__":
    main()