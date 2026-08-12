// Central API client. Every component talks to the backend through `api`,
// never with raw fetch() calls — this is the one place that knows the
// base URL, the auth header, and how errors are shaped.

import type {
  AuditEntry,
  AuthSession,
  DashboardData,
  Patient,
  PatientUpdate,
  ProviderRole,
  QRSnapshot,
  VisitLogEntry,
} from '../types'

// Set VITE_API_URL in a .env file if the backend isn't on localhost:5000.
const BASE_URL = import.meta.env.VITE_API_URL || 'https://sih-ehr.onrender.com'

const TOKEN_KEY = 'dhp_token'

export class ApiError extends Error {
  status: number
  constructor(message: string, status: number) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY)
}

function setToken(token: string | null) {
  if (token) localStorage.setItem(TOKEN_KEY, token)
  else localStorage.removeItem(TOKEN_KEY)
}

async function readErrorMessage(res: Response, fallback: string): Promise<string> {
  try {
    const body = await res.json()
    if (body?.error) return body.error
  } catch {
    // response wasn't JSON — fall through to the generic message
  }
  return fallback
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getToken()
  const headers: Record<string, string> = {
    ...(options.body ? { 'Content-Type': 'application/json' } : {}),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...((options.headers as Record<string, string>) || {}),
  }

  const res = await fetch(`${BASE_URL}${path}`, { ...options, headers })

  if (!res.ok) {
    // A 401 almost always means the token expired or was never set —
    // clear it so the app falls back to the login screen next render.
    if (res.status === 401) setToken(null)
    throw new ApiError(await readErrorMessage(res, `Request failed (${res.status})`), res.status)
  }

  const text = await res.text()
  return (text ? JSON.parse(text) : undefined) as T
}

export const api = {
  async login(provider_id: string, ima_id: string, password: string): Promise<AuthSession> {
    const res = await request<{ token: string; role: ProviderRole }>('/login', {
      method: 'POST',
      body: JSON.stringify({ provider_id, ima_id, password }),
    })
    setToken(res.token)
    return { token: res.token, role: res.role, provider_id }
  },

  logout() {
    setToken(null)
  },

  restoreSession(): AuthSession | null {
    // The token is opaque to the frontend — role/provider_id are cached
    // separately in localStorage at login time so we can rehydrate the
    // session on page reload without decoding the JWT client-side.
    const token = getToken()
    const cached = localStorage.getItem('dhp_session')
    if (!token || !cached) return null
    try {
      const parsed = JSON.parse(cached) as { role: ProviderRole; provider_id: string }
      return { token, role: parsed.role, provider_id: parsed.provider_id }
    } catch {
      return null
    }
  },

  cacheSession(session: AuthSession) {
    localStorage.setItem('dhp_session', JSON.stringify({ role: session.role, provider_id: session.provider_id }))
  },

  clearCachedSession() {
    localStorage.removeItem('dhp_session')
  },

  async getDashboard(): Promise<DashboardData> {
    return request<DashboardData>('/dashboard')
  },

  async searchPatients(query: string): Promise<Patient[]> {
    const qs = query.trim() ? `?q=${encodeURIComponent(query.trim())}` : ''
    return request<Patient[]>(`/patients${qs}`)
  },

  async createPatient(data: {
    patient_id: string
    name: string
    aadhaar_last4?: string
    blood_group?: string
  }): Promise<Patient> {
    return request<Patient>('/patients', { method: 'POST', body: JSON.stringify(data) })
  },

  async getPatient(patientId: string): Promise<Patient> {
    return request<Patient>(`/patients/${encodeURIComponent(patientId)}`)
  },

  async updatePatient(patientId: string, update: PatientUpdate): Promise<{ patient: Patient }> {
    return request<{ patient: Patient }>(`/patients/${encodeURIComponent(patientId)}`, {
      method: 'PATCH',
      body: JSON.stringify(update),
    })
  },

  async getAuditLog(patientId: string): Promise<AuditEntry[]> {
    return request<AuditEntry[]>(`/audit/${encodeURIComponent(patientId)}`)
  },

  async getQRImageUrl(patientId: string): Promise<string> {
    const token = getToken()
    const res = await fetch(`${BASE_URL}/qr/${encodeURIComponent(patientId)}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    })
    if (!res.ok) {
      throw new ApiError(await readErrorMessage(res, `Could not load QR (${res.status})`), res.status)
    }
    const blob = await res.blob()
    return URL.createObjectURL(blob)
  },

  // --- Visit log (append-only, hash-chained — see /visits/<id> in app.py) ---

  async getVisits(patientId: string): Promise<{ visits: VisitLogEntry[]; chain_verified: boolean }> {
    return request(`/visits/${encodeURIComponent(patientId)}`)
  },

  async addVisit(patientId: string, notes: string): Promise<{ message: string; record_hash: string }> {
    return request('/visits', {
      method: 'POST',
      body: JSON.stringify({ patient_id: patientId, notes }),
    })
  },

  // --- QR scanning: online decrypt via the backend (used when the
  // provider's device has a signal) ---

  async decryptQrOnline(qrData: string): Promise<QRSnapshot> {
    return request<QRSnapshot>('/qr/decrypt', {
      method: 'POST',
      body: JSON.stringify({ qr_data: qrData }),
    })
  },

  // --- QR scanning: fetch the Fernet key once (while online) so it can
  // be cached and used for TRUE offline decrypt via lib/fernet.ts ---

  async getQrKey(): Promise<string> {
    const res = await request<{ key: string }>('/qr/key')
    return res.key
  },
}

export { getToken }
