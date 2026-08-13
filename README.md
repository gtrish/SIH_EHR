# Digital Health Passport
 
A patient-owned, QR-linked health record system built for populations that move between healthcare providers — migrant workers, rural patients, and anyone whose medical history currently lives on a loose paper prescription instead of a system any provider can read.
 
## The Problem
 
India's rural and migrant populations frequently move between healthcare providers — a village PHC, a district hospital, a migrant labor site clinic, an emergency room in an unfamiliar city — and their medical history doesn't move with them. Government digital health initiatives require connectivity and app access that isn't always available at the point of care. Most patient history still lives on paper, and gets lost, damaged, or left behind.
 
## The Approach
 
A central patient record, keyed by a QR-coded patient ID, that any authorized health worker can look up in seconds:
 
- **Current-state record** — blood group, active diagnosis, allergies, current prescriptions, conditions, and any implants, always showing the latest known state rather than a long history a provider has to page through
- **QR-linked lookup** — each patient's card encodes an encrypted snapshot of their record; scanning it gives a provider the critical picture immediately
- **Full accountability** — every read and write is tied to an authenticated, role-checked provider and logged
- **Tamper-evident access log** — access history is hash-chained (the same technique blockchains use internally), so any attempt to quietly alter who accessed a record after the fact is detectable
## Features
 
- **Role-based accounts** — `asha`, `nurse`, `doctor`, `admin`, each with different permissions (e.g. ASHA workers can view records but not create or edit them)
- **JWT authentication** — every API call beyond login requires a valid, signed token
- **Editable patient record** — diagnosis, allergies, prescriptions, conditions, and implant info are all individually editable with an audit trail of who changed what and when
- **QR code generation** — encrypted, scannable snapshot of a patient's critical info
- **Audit log** — full history of every access attempt per patient, visible to doctors/admins
- **Access-chain verification** — a visible "Access Chain Verified" badge that reflects whether the tamper-evidence hash chain for a patient is intact
- **Search & dashboard** — quick patient lookup by ID, name, or Aadhaar last 4 digits, plus a summary view of recent activity
## Tech Stack
 
| Layer | Technology |
|---|---|
| Frontend | React + TypeScript, Vite, Tailwind CSS v4 |
| Backend | Python, Flask, Flask-CORS |
| Database | SQLite |
| Auth | JWT (PyJWT), SHA-256 password hashing |
| Encryption | Fernet (symmetric encryption for QR payloads) |
| QR generation | `qrcode` + Pillow |
 
## Project Structure
 
```
digital-health-passport/
├── backend/
│   ├── app.py              # Flask API — all routes, auth, DB access
│   ├── seed.py              # Populates the DB with realistic mock patients
│   ├── requirements.txt
│   └── health_passport.db   # Created automatically on first run
│
├── frontend/
│   ├── src/
│   │   ├── App.tsx                    # Session state, screen routing
│   │   ├── main.tsx
│   │   ├── index.css
│   │   ├── types.ts                   # Shared TypeScript types — matches backend response shapes
│   │   ├── lib/
│   │   │   └── api.ts                 # All network calls go through here
│   │   └── components/
│   │       ├── Login.tsx
│   │       ├── Dashboard.tsx          # Search, patient list, registration form
│   │       ├── PatientRecord.tsx      # Full record view/edit, QR modal, audit tab
│   │       └── ui/
│   │           └── BloodGroupBadge.tsx
│   ├── index.html
│   ├── package.json
│   ├── vite.config.ts
│   └── tsconfig.json
│
├── README.md
└── EXPLANATION.md          # Full walkthrough of the code and design decisions
```
 
## Getting Started
 
### 1. Backend
 
```bash
cd backend
pip install -r requirements.txt --break-system-packages   # drop the flag if not needed on your machine
python app.py
```
 
Starts on `http://localhost:5000`. On first run it creates `health_passport.db` and seeds four demo provider accounts:
 
| Provider ID | Password | Role |
|---|---|---|
| `doctor1` | `doctor123` | doctor |
| `nurse1` | `nurse123` | nurse |
| `asha1` | `asha123` | asha |
| `admin1` | `admin123` | admin |
 
Optionally, populate mock patients:
 
```bash
python seed.py
```
 
### 2. Frontend
 
```bash
cd frontend
npm install
npm run dev
```
 
Opens on `http://localhost:5173`. Log in with any account above.
 
If your backend isn't running on `localhost:5000`, copy `.env.example` to `.env` and set `VITE_API_URL`.
 
## API Reference
 
All routes except `/login` require `Authorization: Bearer <token>`.
 
| Method & Path | Role required | Description |
|---|---|---|
| `POST /login` | — | Returns `{token, role}` |
| `GET /dashboard` | any | Summary counts, recent patients, recent activity |
| `GET /patients?q=` | any | Search/list patients |
| `POST /patients` | nurse, doctor, admin | Create a patient |
| `GET /patients/<id>` | any | Full patient record |
| `PATCH /patients/<id>` | nurse, doctor, admin | Update one or more fields |
| `GET /audit/<id>` | doctor, admin | Full audit trail for a patient |
| `GET /qr/<id>` | any | Encrypted QR code image (PNG) |
| `POST /access/grant` | doctor, admin | Explicitly grant a provider access |
| `POST /access/revoke` | doctor, admin | Revoke a provider's access |
| `GET /verify/<id>` | any | Whether the access-chain hash chain is intact |
 
## Security Design
 
- **Passwords** are SHA-256 hashed before storage (never stored in plaintext)
- **JWTs** expire after 8 hours and are required on every protected route
- **QR payloads** are encrypted with Fernet before being encoded — scanning the code alone doesn't reveal the data without the key
- **Access log hash-chaining** — every access-grant record includes a hash of itself plus the previous record's hash. Editing an old row directly in the database breaks the chain, which `access_chain_verified` will surface. This borrows the tamper-evidence *technique* from blockchains without the overhead of an actual distributed ledger, which isn't a fit here since medical records need to remain correctable
- **Role-based access control** — write actions (create, edit, view audit logs, grant/revoke access) are restricted by provider role at the API layer, not just hidden in the UI
## Future Scope
 
- Aadhaar eKYC integration for verified patient identity at registration (simulated in this build)
- Field-level encryption for the most sensitive record fields
- Patient-facing portal to view who has accessed their record and when
- Migration of the access-log layer to a permissioned blockchain shared across participating hospitals/PHCs, so no single institution can unilaterally alter access history
- SMS notifications to patients when their record is updated
