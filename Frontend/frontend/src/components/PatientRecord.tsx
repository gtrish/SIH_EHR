import { useEffect, useState, type ReactNode } from 'react'
import type { AuditEntry, AuthSession, Patient, PatientUpdate, VisitLogEntry } from '../types'
import { api, ApiError } from '../lib/api'
import BloodGroupBadge from './ui/BloodGroupBadge'

type Tab = 'diagnosis' | 'allergies' | 'prescriptions' | 'implant' | 'visits' | 'audit'

const TABS: { id: Tab; label: string; icon: ReactNode }[] = [
  {
    id: 'diagnosis',
    label: 'Latest Diagnosis',
    icon: (
      <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
        <circle cx="10.5" cy="10" r="2" stroke="currentColor" strokeWidth="1.3" />
        <path d="M3 2.5C3 2.5 2 2.5 2 4c0 3 2.5 5 5 5h1.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
        <path d="M5 2h2M4 2.5V5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
      </svg>
    ),
  },
  {
    id: 'allergies',
    label: 'Active Allergies',
    icon: (
      <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
        <path d="M7 2L1.5 11.5h11L7 2z" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
        <path d="M7 6v2.5M7 10v.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
      </svg>
    ),
  },
  {
    id: 'prescriptions',
    label: 'Current Prescriptions',
    icon: (
      <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
        <rect x="2" y="5" width="10" height="4" rx="2" stroke="currentColor" strokeWidth="1.3" />
        <path d="M7 5v4" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
      </svg>
    ),
  },
  {
    id: 'implant',
    label: 'Implant & Conditions',
    icon: (
      <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
        <path d="M7 11.5C7 11.5 2 8 2 5a2.5 2.5 0 015 0 2.5 2.5 0 015 0c0 3-5 6.5-5 6.5z" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
      </svg>
    ),
  },
  {
    id: 'visits',
    label: 'Visit Log',
    icon: (
      <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
        <rect x="2" y="1.5" width="10" height="11" rx="1" stroke="currentColor" strokeWidth="1.3" />
        <path d="M4.5 5h5M4.5 7.5h5M4.5 10h3" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
      </svg>
    ),
  },
  {
    id: 'audit',
    label: 'Audit & Security',
    icon: (
      <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
        <path d="M7 1.5L2 4v3.5C2 10 4.5 12 7 12.5c2.5-.5 5-2.5 5-5V4L7 1.5z" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
        <path d="M4.5 7l2 2 3-3" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    ),
  },
]

// Static demo content — there's no vaccinations endpoint on the backend,
// so this stays as illustrative placeholder content, not real patient data.
const RECENT_VACCINES = [
  { name: 'COVID-19 Booster (Corbevax)', date: 'Jan 2026' },
  { name: 'Hepatitis B Booster', date: 'Aug 2025' },
  { name: 'Tdap (Tetanus, Diphtheria)', date: 'Mar 2025' },
]

const AUDIT_ROLES: AuthSession['role'][] = ['doctor', 'admin']

interface Props {
  session: AuthSession
  patientId: string
  onBack: () => void
  onLogout: () => void
}

export default function PatientRecord({ session, patientId, onBack, onLogout }: Props) {
  const [patient, setPatient] = useState<Patient | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [activeTab, setActiveTab] = useState<Tab>('diagnosis')
  const [showQR, setShowQR] = useState(false)

  useEffect(() => {
    setLoading(true)
    setLoadError('')
    api
      .getPatient(patientId)
      .then(setPatient)
      .catch((err) => setLoadError(err instanceof ApiError ? err.message : 'Could not load this patient.'))
      .finally(() => setLoading(false))
  }, [patientId])

  if (loading) {
    return <ScreenMessage onBack={onBack}>Loading patient record…</ScreenMessage>
  }

  if (loadError || !patient) {
    return (
      <ScreenMessage onBack={onBack} isError>
        {loadError || 'Patient not found.'}
      </ScreenMessage>
    )
  }

  return (
    <div className="min-h-screen flex flex-col" style={{ backgroundColor: '#F8FAFC', fontFamily: 'Inter, sans-serif' }}>
      {/* ── Header ── */}
      <header
        className="px-8 py-4 flex items-center justify-between"
        style={{ background: 'linear-gradient(135deg, #46A2FE 0%, #B6E7FF 100%)' }}
      >
        <div className="flex items-center gap-2 text-sm">
          <button
            onClick={onBack}
            className="flex items-center gap-1 font-medium transition-all duration-150 cursor-pointer"
            style={{ color: 'rgba(255,255,255,0.8)' }}
            onMouseEnter={(e) => (e.currentTarget.style.color = 'white')}
            onMouseLeave={(e) => (e.currentTarget.style.color = 'rgba(255,255,255,0.8)')}
          >
            <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
              <path d="M9 2.5L4.5 7 9 11.5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            Dashboard
          </button>
          <span style={{ color: 'rgba(255,255,255,0.45)' }}>›</span>
          <span className="font-semibold" style={{ color: 'white' }}>Patient Record</span>
        </div>
        <div className="flex items-center gap-4">
          <div className="hidden sm:flex items-center gap-2">
            <div className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold" style={{ background: 'rgba(255,255,255,0.3)', color: 'white' }}>
              {session.provider_id.slice(0, 2).toUpperCase()}
            </div>
            <div className="text-right">
              <p className="text-white font-medium text-sm leading-none">{session.provider_id}</p>
              <p className="text-white/65 text-xs mt-0.5 capitalize">Role: {session.role}</p>
            </div>
          </div>
          <button
            onClick={onLogout}
            className="text-xs font-medium px-3 py-1.5 rounded-lg transition-all duration-150 cursor-pointer"
            style={{ background: 'rgba(255,255,255,0.2)', color: 'white', border: '1px solid rgba(255,255,255,0.4)' }}
          >
            Logout
          </button>
        </div>
      </header>

      <main className="flex-1 px-6 py-5 max-w-7xl mx-auto w-full flex flex-col gap-4">
        {/* ── Demographics Banner ── */}
        <div
          className="rounded-lg p-5 flex items-center gap-5 flex-wrap"
          style={{ backgroundColor: '#FFFFFF', border: '1px solid #E2E8F0', boxShadow: '0 1px 6px rgba(15,23,42,0.07)' }}
        >
          <div
            className="w-16 h-16 rounded-full flex items-center justify-center text-xl font-bold flex-shrink-0 select-none"
            style={{ background: 'linear-gradient(135deg, #46A2FE 0%, #B6E7FF 100%)', color: 'white' }}
          >
            {patient.name.split(' ').map((n) => n[0]).join('').slice(0, 2)}
          </div>

          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-3 flex-wrap">
              <h1 className="text-xl font-bold" style={{ color: '#0F172A' }}>{patient.name}</h1>
              <BloodGroupBadge group={patient.blood_group} />
            </div>
            <div className="flex items-center gap-4 mt-2 flex-wrap">
              <MetaTag label="ID" value={patient.patient_id} mono />
              <MetaTag label="Aadhaar" value={`···· ${patient.aadhaar_last4 || '----'}`} mono />
              <MetaTag label="Last updated" value={formatDate(patient.updated_at)} />
            </div>
          </div>

          <div className="flex items-center gap-3 flex-shrink-0 flex-wrap">
            <div
              className="flex items-center gap-1.5 px-3 py-1.5 font-medium text-xs"
              style={{
                borderRadius: '20px',
                ...(patient.access_chain_verified
                  ? { backgroundColor: '#DCFCE7', color: '#15803D', border: '1px solid #BBF7D0' }
                  : { backgroundColor: '#FEE2E2', color: '#B91C1C', border: '1px solid #FECACA' }),
              }}
            >
              {patient.access_chain_verified ? (
                <>
                  <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
                    <path d="M6 1L1.5 3.2v3C1.5 8.7 3.5 10.5 6 11c2.5-.5 4.5-2.3 4.5-4.8v-3L6 1z" stroke="#15803D" strokeWidth="1.3" strokeLinejoin="round" />
                    <path d="M3.5 6l2 2 3-3" stroke="#15803D" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                  Access Chain Verified ✓
                </>
              ) : (
                <>
                  <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
                    <path d="M6 2L1 10.5h10L6 2z" stroke="#B91C1C" strokeWidth="1.2" strokeLinejoin="round" />
                    <path d="M6 5.5v2M6 9v.4" stroke="#B91C1C" strokeWidth="1.2" strokeLinecap="round" />
                  </svg>
                  Access Chain Unverified
                </>
              )}
            </div>

            <button
              onClick={() => setShowQR(true)}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white transition-all duration-150 cursor-pointer"
              style={{ background: 'linear-gradient(135deg, #46A2FE 0%, #7CC5FF 100%)', borderRadius: '8px', boxShadow: '0 2px 6px rgba(70,162,254,0.35)' }}
            >
              <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
                <rect x="1" y="1" width="4.5" height="4.5" rx="0.8" stroke="white" strokeWidth="1.2" />
                <rect x="8.5" y="1" width="4.5" height="4.5" rx="0.8" stroke="white" strokeWidth="1.2" />
                <rect x="1" y="8.5" width="4.5" height="4.5" rx="0.8" stroke="white" strokeWidth="1.2" />
                <rect x="2.5" y="2.5" width="1.5" height="1.5" rx="0.2" fill="white" />
                <rect x="10" y="2.5" width="1.5" height="1.5" rx="0.2" fill="white" />
                <rect x="2.5" y="10" width="1.5" height="1.5" rx="0.2" fill="white" />
                <path d="M8.5 8.5h1.5M11.5 8.5v1.5M8.5 11.5h1.5M11.5 11.5v-1" stroke="white" strokeWidth="1.2" strokeLinecap="round" />
              </svg>
              Generate / View QR Code
            </button>
          </div>
        </div>

        {/* ── Vaccination Tracker (static demo content) ── */}
        <div className="rounded-lg px-5 py-4" style={{ backgroundColor: '#FFFFFF', border: '1px solid #E2E8F0' }}>
          <p className="text-xs font-semibold uppercase tracking-widest mb-3" style={{ color: '#64748B' }}>
            Vaccinations (Last 365 Days)
          </p>
          <div className="flex items-center gap-2 flex-wrap">
            {RECENT_VACCINES.map((v) => (
              <span
                key={v.name}
                className="text-xs font-medium px-3 py-1.5"
                style={{ backgroundColor: '#EFF6FF', color: '#1D4ED8', border: '1px solid #BFDBFE', borderRadius: '20px' }}
              >
                {v.name}
                <span className="ml-1.5 font-normal" style={{ color: '#60A5FA' }}>· {v.date}</span>
              </span>
            ))}
          </div>
        </div>

        {/* ── Tabs ── */}
        <div
          className="rounded-lg flex-1 flex flex-col overflow-hidden"
          style={{ backgroundColor: '#FFFFFF', border: '1px solid #E2E8F0', boxShadow: '0 1px 6px rgba(15,23,42,0.07)' }}
        >
          <div className="flex overflow-x-auto" style={{ borderBottom: '1px solid #E2E8F0', backgroundColor: '#F8FAFC' }}>
            {TABS.map((tab) => {
              const active = tab.id === activeTab
              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className="flex items-center gap-1.5 px-4 py-3 text-xs font-semibold whitespace-nowrap transition-all duration-150 cursor-pointer relative"
                  style={{
                    color: active ? '#2563EB' : '#64748B',
                    backgroundColor: active ? '#FFFFFF' : 'transparent',
                    borderBottom: active ? '2px solid #46A2FE' : '2px solid transparent',
                    marginBottom: '-1px',
                  }}
                >
                  {tab.icon}
                  {tab.label}
                </button>
              )
            })}
          </div>

          <div className="p-5 flex-1">
            {activeTab === 'diagnosis' && (
              <EditableTextField
                label="Latest Diagnosis"
                value={patient.diagnosis}
                emptyMessage="No diagnosis recorded yet."
                patientId={patient.patient_id}
                field="diagnosis"
                onSaved={setPatient}
              />
            )}
            {activeTab === 'allergies' && (
              <EditableListField
                label="Allergies"
                items={patient.allergies}
                emptyMessage="No known allergies recorded."
                patientId={patient.patient_id}
                field="allergies"
                onSaved={setPatient}
              />
            )}
            {activeTab === 'prescriptions' && (
              <EditableListField
                label="Current Prescriptions"
                items={patient.medications || []}
                emptyMessage="No active prescriptions."
                patientId={patient.patient_id}
                field="medications"
                onSaved={setPatient}
              />
            )}
            {activeTab === 'implant' && (
              <div className="flex flex-col gap-6">
                <EditableTextField
                  label="Implant"
                  value={patient.implant}
                  emptyMessage="No implant recorded."
                  patientId={patient.patient_id}
                  field="implant"
                  onSaved={setPatient}
                />
              <div style={{ borderTop: '1px solid #E2E8F0' }} className="pt-5">
                  <EditableListField
                    label="Conditions"
                    items={patient.chronic_conditions || []}
                    emptyMessage="No chronic conditions or surgical history recorded."
                    patientId={patient.patient_id}
                    field="chronic_conditions"
                    onSaved={setPatient}
                  />
                </div>
              </div>
            )}
            {activeTab === 'visits' && (
              <VisitLogTab patientId={patient.patient_id} role={session.role} providerId={session.provider_id} />
            )}
            {activeTab === 'audit' && <AuditTab patientId={patient.patient_id} role={session.role} />}
          </div>
        </div>
      </main>

      {showQR && <QRModal patient={patient} onClose={() => setShowQR(false)} />}
    </div>
  )
}

/* ── Shared small components ── */

function ScreenMessage({ children, onBack, isError }: { children: ReactNode; onBack: () => void; isError?: boolean }) {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center gap-4" style={{ backgroundColor: '#F8FAFC', fontFamily: 'Inter, sans-serif' }}>
      <p className="text-sm" style={{ color: isError ? '#DC2626' : '#64748B' }}>{children}</p>
      <button
        onClick={onBack}
        className="text-xs font-semibold px-4 py-2"
        style={{ color: '#2563EB', backgroundColor: '#EFF6FF', borderRadius: '8px', border: '1px solid #BFDBFE' }}
      >
        Back to Dashboard
      </button>
    </div>
  )
}

function MetaTag({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <span className="flex items-center gap-1 text-xs" style={{ color: '#64748B' }}>
      {label}
      <span className="font-semibold" style={{ color: '#334155', fontFamily: mono ? 'JetBrains Mono, monospace' : 'Inter, sans-serif' }}>
        {value}
      </span>
    </span>
  )
}

function EmptyState({ message }: { message: string }) {
  return (
    <div className="py-12 flex flex-col items-center gap-2">
      <div className="w-10 h-10 rounded-full flex items-center justify-center" style={{ backgroundColor: '#F1F5F9' }}>
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
          <circle cx="8" cy="8" r="6.5" stroke="#CBD5E1" strokeWidth="1.4" />
          <path d="M8 5v3M8 10v.4" stroke="#CBD5E1" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      </div>
      <p className="text-sm" style={{ color: '#94A3B8' }}>{message}</p>
    </div>
  )
}

function formatDate(iso: string) {
  if (!iso) return '—'
  try {
    return new Date(iso).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
  } catch {
    return iso
  }
}

/* ── Editable single-value field (diagnosis, implant) ── */

function EditableTextField({
  label,
  value,
  emptyMessage,
  patientId,
  field,
  onSaved,
}: {
  label: string
  value: string
  emptyMessage: string
  patientId: string
  field: 'diagnosis' | 'implant'
  onSaved: (updated: Patient) => void
}) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(value)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const startEditing = () => {
    setDraft(value)
    setError('')
    setEditing(true)
  }

  const save = async () => {
    setSaving(true)
    setError('')
    try {
      const update: PatientUpdate = { [field]: draft }
      const res = await api.updatePatient(patientId, update)
      onSaved(res.patient)
      setEditing(false)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not save.')
    } finally {
      setSaving(false)
    }
  }

  if (!editing) {
    return (
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest mb-1" style={{ color: '#64748B' }}>{label}</p>
          <p className="text-sm" style={{ color: value ? '#0F172A' : '#94A3B8' }}>{value || emptyMessage}</p>
        </div>
        <button
          onClick={startEditing}
          className="text-xs font-semibold px-3 py-1.5 flex-shrink-0"
          style={{ color: '#2563EB', backgroundColor: '#EFF6FF', borderRadius: '8px', border: '1px solid #BFDBFE' }}
        >
          Edit
        </button>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-2">
      <p className="text-xs font-semibold uppercase tracking-widest" style={{ color: '#64748B' }}>{label}</p>
      <textarea
        rows={2}
        autoFocus
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        className="w-full px-3 py-2.5 text-sm outline-none resize-none"
        style={{ border: '1px solid #E2E8F0', borderRadius: '8px', color: '#0F172A' }}
      />
      {error && <p className="text-xs" style={{ color: '#DC2626' }}>{error}</p>}
      <div className="flex gap-2">
        <button
          onClick={save}
          disabled={saving}
          className="text-xs font-semibold px-4 py-2 text-white"
          style={{ background: saving ? '#93C5FD' : '#46A2FE', borderRadius: '8px' }}
        >
          {saving ? 'Saving…' : 'Save'}
        </button>
        <button onClick={() => setEditing(false)} className="text-xs font-semibold px-4 py-2" style={{ color: '#64748B' }}>
          Cancel
        </button>
      </div>
    </div>
  )
}

/* ── Editable list field (allergies, prescriptions, conditions) ── */

function EditableListField({
  label,
  items,
  emptyMessage,
  patientId,
  field,
  onSaved,
}: {
  label: string
  items: string[]
  emptyMessage: string
  patientId: string
  field: 'allergies' | 'medications' | 'chronic_conditions'
  onSaved: (updated: Patient) => void
}) {
  const [draft, setDraft] = useState<string[]>(items)
  const [newItem, setNewItem] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [dirty, setDirty] = useState(false)

  // Keep local draft in sync if the parent's patient data refreshes
  // (e.g. after saving a different tab) while this one isn't mid-edit.
  useEffect(() => {
    if (!dirty) setDraft(items)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items])

  const addItem = () => {
    if (!newItem.trim()) return
    setDraft([...draft, newItem.trim()])
    setNewItem('')
    setDirty(true)
  }

  const removeItem = (index: number) => {
    setDraft(draft.filter((_, i) => i !== index))
    setDirty(true)
  }

  const save = async () => {
    setSaving(true)
    setError('')
    try {
      const update: PatientUpdate = { [field]: draft }
      const res = await api.updatePatient(patientId, update)
      onSaved(res.patient)
      setDirty(false)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not save.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="flex flex-col gap-3 pt-1">
      <p className="text-xs font-semibold uppercase tracking-widest" style={{ color: '#64748B' }}>{label}</p>

      {draft.length === 0 && <EmptyState message={emptyMessage} />}

      <div className="flex flex-wrap gap-2">
        {draft.map((item, i) => (
          <span
            key={`${item}-${i}`}
            className="flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium"
            style={{ backgroundColor: '#FEF3C7', color: '#92400E', border: '1px solid #FDE68A', borderRadius: '20px' }}
          >
            {item}
            <button onClick={() => removeItem(i)} style={{ color: '#B45309', lineHeight: 1 }} aria-label={`Remove ${item}`}>
              ✕
            </button>
          </span>
        ))}
      </div>

      <div className="flex gap-2">
        <input
          type="text"
          value={newItem}
          onChange={(e) => setNewItem(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              addItem()
            }
          }}
          placeholder={`Add to ${label.toLowerCase()}…`}
          className="flex-1 px-3 py-2 text-sm outline-none"
          style={{ border: '1px solid #E2E8F0', borderRadius: '8px', color: '#0F172A' }}
        />
        <button
          onClick={addItem}
          className="text-xs font-semibold px-3 py-2"
          style={{ color: '#2563EB', backgroundColor: '#EFF6FF', borderRadius: '8px', border: '1px solid #BFDBFE' }}
        >
          Add
        </button>
      </div>

      {error && <p className="text-xs" style={{ color: '#DC2626' }}>{error}</p>}

      {dirty && (
        <div className="flex gap-2">
          <button
            onClick={save}
            disabled={saving}
            className="text-xs font-semibold px-4 py-2 text-white"
            style={{ background: saving ? '#93C5FD' : '#46A2FE', borderRadius: '8px' }}
          >
            {saving ? 'Saving…' : 'Save Changes'}
          </button>
          <button
            onClick={() => {
              setDraft(items)
              setDirty(false)
              setError('')
            }}
            className="text-xs font-semibold px-4 py-2"
            style={{ color: '#64748B' }}
          >
            Discard
          </button>
        </div>
      )}
    </div>
  )
}

/* ── Visit Log tab — the append-only, hash-chained history behind the
   editable fields above. Adding a note here is step 1 of "how a
   consecutive doctor visit updates the record"; editing the tabs above
   (which PATCHes /patients/<id>) is step 2. See the chat walkthrough. ── */

function VisitLogTab({ patientId, role, providerId }: { patientId: string; role: AuthSession['role']; providerId: string }) {
  const [visits, setVisits] = useState<VisitLogEntry[] | null>(null)
  const [chainVerified, setChainVerified] = useState(true)
  const [error, setError] = useState('')
  const [notes, setNotes] = useState('')
  const [adding, setAdding] = useState(false)
  const canAddVisit = role !== 'asha'

  const load = () => {
    api
      .getVisits(patientId)
      .then((res) => {
        setVisits(res.visits)
        setChainVerified(res.chain_verified)
      })
      .catch((err) => setError(err instanceof ApiError ? err.message : 'Could not load visit log.'))
  }

  useEffect(load, [patientId])

  const handleAddVisit = async () => {
    if (!notes.trim()) return
    setAdding(true)
    setError('')
    try {
      await api.addVisit(patientId, notes.trim())
      setNotes('')
      load()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not add visit note.')
    } finally {
      setAdding(false)
    }
  }

  return (
    <div className="flex flex-col gap-4 pt-1">
      <div
        className="flex items-center gap-1.5 px-3 py-1.5 font-medium text-xs self-start"
        style={{
          borderRadius: '20px',
          ...(chainVerified
            ? { backgroundColor: '#DCFCE7', color: '#15803D', border: '1px solid #BBF7D0' }
            : { backgroundColor: '#FEE2E2', color: '#B91C1C', border: '1px solid #FECACA' }),
        }}
      >
        {chainVerified ? 'Hash chain intact — no visit has been tampered with' : 'Hash chain broken — a visit entry may have been altered'}
      </div>

      {canAddVisit && (
        <div className="flex flex-col gap-2 p-3" style={{ backgroundColor: '#F8FAFC', border: '1px solid #E2E8F0', borderRadius: '8px' }}>
          <p className="text-xs font-semibold uppercase tracking-widest" style={{ color: '#64748B' }}>Log this visit</p>
          <textarea
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="e.g. Follow-up: BP 138/86, adjusted Amlodipine to 10mg. Remember to also update the Diagnosis / Prescriptions tabs above if this changes the current-state summary."
            className="w-full px-3 py-2 text-sm outline-none resize-none"
            style={{ border: '1px solid #E2E8F0', borderRadius: '8px', color: '#0F172A', backgroundColor: '#FFFFFF' }}
          />
          <button
            onClick={handleAddVisit}
            disabled={adding || !notes.trim()}
            className="text-xs font-semibold px-4 py-2 text-white self-start"
            style={{ background: adding || !notes.trim() ? '#93C5FD' : '#46A2FE', borderRadius: '8px' }}
          >
            {adding ? 'Saving…' : 'Add Visit Note'}
          </button>
        </div>
      )}

      {error && <p className="text-xs" style={{ color: '#DC2626' }}>{error}</p>}

      {visits === null && <EmptyState message="Loading visit log…" />}
      {visits !== null && visits.length === 0 && <EmptyState message="No visits logged yet for this patient." />}

      <div className="flex flex-col gap-2">
        {visits?.slice().reverse().map((v) => (
          <div key={v.id} className="p-3" style={{ backgroundColor: '#F8FAFC', border: '1px solid #E2E8F0', borderRadius: '8px' }}>
            <div className="flex items-center justify-between mb-1">
              <span style={{ color: '#334155', fontFamily: 'JetBrains Mono, monospace', fontSize: '11px' }}>
                {v.provider_id}{v.provider_id === providerId ? ' (you)' : ''}
              </span>
              <span style={{ color: '#94A3B8', fontFamily: 'JetBrains Mono, monospace', fontSize: '11px' }}>
                {formatDate(v.timestamp)}
              </span>
            </div>
            <p className="text-sm" style={{ color: '#0F172A' }}>{v.notes}</p>
            <p className="mt-1 truncate" style={{ color: '#CBD5E1', fontFamily: 'JetBrains Mono, monospace', fontSize: '10px' }} title={v.record_hash}>
              hash: {v.record_hash.slice(0, 16)}… (chained to previous entry)
            </p>
          </div>
        ))}
      </div>
    </div>
  )
}

/* ── Audit tab (real data, role-gated to match the backend) ── */

function AuditTab({ patientId, role }: { patientId: string; role: AuthSession['role'] }) {
  const [entries, setEntries] = useState<AuditEntry[] | null>(null)
  const [error, setError] = useState('')
  const allowed = AUDIT_ROLES.includes(role)

  useEffect(() => {
    if (!allowed) return
    api
      .getAuditLog(patientId)
      .then(setEntries)
      .catch((err) => setError(err instanceof ApiError ? err.message : 'Could not load audit log.'))
  }, [patientId, allowed])

  if (!allowed) {
    return <EmptyState message="Audit log access is restricted to doctors and admins." />
  }
  if (error) {
    return <EmptyState message={error} />
  }
  if (entries === null) {
    return <EmptyState message="Loading audit log…" />
  }
  if (entries.length === 0) {
    return <EmptyState message="No audit activity recorded yet for this patient." />
  }

  const actionColors: Record<string, { bg: string; text: string }> = {
    READ_RECORD: { bg: '#DBEAFE', text: '#1E40AF' },
    CREATE_PATIENT: { bg: '#DCFCE7', text: '#15803D' },
    UPDATE_PATIENT: { bg: '#DCFCE7', text: '#15803D' },
    GRANT_ACCESS: { bg: '#EDE9FE', text: '#6D28D9' },
    REVOKE_ACCESS: { bg: '#FEE2E2', text: '#B91C1C' },
  }

  return (
    <div className="flex flex-col gap-1 pt-1">
      <div
        className="grid px-4 py-2 text-xs font-semibold uppercase tracking-wider mb-1 rounded-lg"
        style={{ gridTemplateColumns: '1.4fr 1.4fr 1.2fr 0.8fr 0.4fr', color: '#94A3B8', backgroundColor: '#F8FAFC' }}
      >
        <span>Provider</span>
        <span>Action</span>
        <span>Timestamp</span>
        <span>Status</span>
        <span>ID</span>
      </div>

      {entries.map((entry) => {
        const colors = actionColors[entry.action] ?? { bg: '#F1F5F9', text: '#475569' }
        return (
          <div
            key={entry.id}
            className="grid items-center px-4 py-2.5 rounded-lg"
            style={{ gridTemplateColumns: '1.4fr 1.4fr 1.2fr 0.8fr 0.4fr', backgroundColor: '#F8FAFC', border: '1px solid #E2E8F0' }}
          >
            <span style={{ color: '#334155', fontFamily: 'JetBrains Mono, monospace', fontSize: '11px' }}>{entry.provider_id}</span>
            <span>
              <span className="text-xs font-semibold px-2.5 py-1" style={{ backgroundColor: colors.bg, color: colors.text, borderRadius: '20px' }}>
                {entry.action}
              </span>
            </span>
            <span style={{ color: '#64748B', fontFamily: 'JetBrains Mono, monospace', fontSize: '11px' }}>
              {formatDate(entry.timestamp)}
            </span>
            <span>
              <span
                className="text-xs font-semibold px-2.5 py-1"
                style={{ borderRadius: '20px', ...(entry.allowed ? { backgroundColor: '#DCFCE7', color: '#15803D' } : { backgroundColor: '#FEE2E2', color: '#B91C1C' }) }}
              >
                {entry.allowed ? 'Allowed' : 'Denied'}
              </span>
            </span>
            <span style={{ color: '#CBD5E1', fontFamily: 'JetBrains Mono, monospace', fontSize: '11px' }}>#{entry.id}</span>
          </div>
        )
      })}
    </div>
  )
}

/* ── QR Modal (real image from the backend) ── */

function QRModal({ patient, onClose }: { patient: Patient; onClose: () => void }) {
  const [imgUrl, setImgUrl] = useState<string | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    let objectUrl: string | null = null

    api
      .getQRImageUrl(patient.patient_id)
      .then((url) => {
        if (!active) {
          URL.revokeObjectURL(url)
          return
        }
        objectUrl = url
        setImgUrl(url)
      })
      .catch((err) => {
        if (active) setError(err instanceof ApiError ? err.message : 'Could not load QR code.')
      })

    return () => {
      active = false
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [patient.patient_id])

  return (
    <div
      className="fixed inset-0 flex items-center justify-center z-50"
      style={{ backgroundColor: 'rgba(15,23,42,0.4)', backdropFilter: 'blur(4px)' }}
      onClick={onClose}
    >
      <div
        className="flex flex-col items-center gap-4 max-w-xs w-full mx-4"
        style={{ backgroundColor: '#FFFFFF', borderRadius: '16px', padding: '24px', boxShadow: '0 24px 64px rgba(15,23,42,0.18)' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-full flex items-center justify-between">
          <div className="flex items-center gap-2">
            <svg width="16" height="16" viewBox="0 0 14 14" fill="none">
              <rect x="1" y="1" width="4.5" height="4.5" rx="0.8" stroke="#46A2FE" strokeWidth="1.2" />
              <rect x="8.5" y="1" width="4.5" height="4.5" rx="0.8" stroke="#46A2FE" strokeWidth="1.2" />
              <rect x="1" y="8.5" width="4.5" height="4.5" rx="0.8" stroke="#46A2FE" strokeWidth="1.2" />
              <rect x="2.5" y="2.5" width="1.5" height="1.5" rx="0.2" fill="#46A2FE" />
              <rect x="10" y="2.5" width="1.5" height="1.5" rx="0.2" fill="#46A2FE" />
              <rect x="2.5" y="10" width="1.5" height="1.5" rx="0.2" fill="#46A2FE" />
            </svg>
            <p className="font-semibold text-sm" style={{ color: '#0F172A' }}>Critical Info QR Code</p>
          </div>
          <button
            onClick={onClose}
            className="w-7 h-7 rounded-full flex items-center justify-center text-xs cursor-pointer transition-all"
            style={{ backgroundColor: '#F1F5F9', color: '#64748B' }}
          >
            ✕
          </button>
        </div>

        <div
          className="p-3 flex items-center justify-center"
          style={{ backgroundColor: '#F8FAFC', border: '1px solid #E2E8F0', borderRadius: '8px', width: 174, height: 174 }}
        >
          {!imgUrl && !error && <p className="text-xs" style={{ color: '#94A3B8' }}>Generating…</p>}
          {error && <p className="text-xs text-center px-2" style={{ color: '#DC2626' }}>{error}</p>}
          {imgUrl && <img src={imgUrl} alt={`QR code for ${patient.name}`} width={168} height={168} />}
        </div>

        <div className="text-center">
          <p className="font-bold text-sm" style={{ color: '#0F172A' }}>{patient.name}</p>
          <p className="text-xs mt-0.5" style={{ color: '#94A3B8', fontFamily: 'JetBrains Mono, monospace' }}>{patient.patient_id}</p>
        </div>

        <div className="w-full grid grid-cols-3 gap-2">
          {[
            { label: 'Blood Group', value: patient.blood_group || '—' },
            { label: 'Allergies', value: String((patient.allergies || []).length) },
            { label: 'Prescriptions', value: String((patient.medications || []).length) },
          ].map(({ label, value }) => (
            <div key={label} className="rounded-lg px-2 py-2 text-center" style={{ backgroundColor: '#F8FAFC', border: '1px solid #E2E8F0' }}>
              <p className="text-xs" style={{ color: '#94A3B8' }}>{label}</p>
              <p className="font-bold text-sm mt-0.5" style={{ color: '#0F172A', fontFamily: 'JetBrains Mono, monospace' }}>{value}</p>
            </div>
          ))}
        </div>

        <p className="text-xs text-center leading-relaxed" style={{ color: '#94A3B8' }}>
          Encodes blood group, diagnosis, allergies, prescriptions, implant & conditions — readable offline, no server round-trip needed.
        </p>
      </div>
    </div>
  )
}