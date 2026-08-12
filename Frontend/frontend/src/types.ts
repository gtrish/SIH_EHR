// Matches the backend's patient_row_to_dict() shape exactly (app.py).
// The `patients` row is a CURRENT-STATE snapshot, kept up to date via
// PATCH /patients/<id> after each visit. The full append-only visit
// history (hash-chained) lives separately at GET /visits/<id> — see
// VisitLogEntry below.
export interface Patient {
  patient_id: string
  name: string
  aadhaar_last4: string
  blood_group: string
  diagnosis: string
  allergies: string[]
  medications: string[]
  implant: string
  chronic_conditions: string[]
  created_at: string
  updated_at: string
  // Only present on GET /patients/<id> and PATCH /patients/<id>, not on the list endpoint.
  access_chain_verified?: boolean
}

// Fields the frontend is allowed to send to PATCH /patients/<id>.
// A subset of Patient — updated_at/created_at are server-controlled.
export type PatientUpdate = Partial<
  Pick<
    Patient,
    | 'name'
    | 'aadhaar_last4'
    | 'blood_group'
    | 'diagnosis'
    | 'allergies'
    | 'medications'
    | 'implant'
    | 'chronic_conditions'
  >
>

// One entry from the append-only, hash-chained visit log
// (GET /visits/<patient_id>). Never edited after creation.
export interface VisitLogEntry {
  id: number
  patient_id: string
  provider_id: string
  notes: string
  timestamp: string
  prev_hash: string
  record_hash: string
}

// Decrypted contents of a scanned QR code (POST /qr/decrypt, or the
// offline client-side Fernet decrypt in lib/fernet.ts).
export interface QRSnapshot {
  patient_id: string
  name: string
  aadhaar_last4: string
  blood_group: string
  diagnosis: string
  allergies: string[]
  chronic_conditions: string[]
  medications: string[]
  implant: string
  generated_at: string
}

export interface AuditEntry {
  id: number
  patient_id: string
  provider_id: string
  action: 'READ_RECORD' | 'CREATE_PATIENT' | 'UPDATE_PATIENT' | 'GRANT_ACCESS' | 'REVOKE_ACCESS'
  allowed: number
  timestamp: string
}

export interface Provider {
  id: string
  name: string
  role: ProviderRole
}

export type ProviderRole = 'asha' | 'nurse' | 'doctor' | 'admin'

export interface AuthSession {
  token: string
  role: ProviderRole
  provider_id: string
}

export interface DashboardData {
  summary: {
    total_patients: number
    total_providers: number
  }
  recently_updated_patients: Patient[]
  recent_activity: AuditEntry[]
}