import { useEffect, useState } from 'react'
import type { AuthSession, Patient } from '../types'
import { api, ApiError } from '../lib/api'
import BloodGroupBadge from './ui/BloodGroupBadge'
import QRScanner from './QRScanner'

const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-']

interface Props {
  session: AuthSession
  onSelectPatient: (patientId: string) => void
  onLogout: () => void
}

export default function Dashboard({ session, onSelectPatient, onLogout }: Props) {
  const [search, setSearch] = useState('')
  const [patients, setPatients] = useState<Patient[]>([])
  const [loading, setLoading] = useState(true)
  const [listError, setListError] = useState('')

  const [form, setForm] = useState({
    patient_id: '',
    name: '',
    aadhaar_last4: '',
    blood_group: 'O+',
  })
  const [formError, setFormError] = useState('')
  const [formSuccess, setFormSuccess] = useState('')
  const [creating, setCreating] = useState(false)
  const [showScanner, setShowScanner] = useState(false)

  const canCreatePatients = session.role !== 'asha'

  // Load the recent/searchable patient list. Re-fetches whenever the
  // search box changes, debounced so we're not hitting the API on every
  // keystroke.
  useEffect(() => {
    setLoading(true)
    setListError('')
    const timer = setTimeout(() => {
      api
        .searchPatients(search)
        .then(setPatients)
        .catch((err) => setListError(err instanceof ApiError ? err.message : 'Could not load patients.'))
        .finally(() => setLoading(false))
    }, 250)
    return () => clearTimeout(timer)
  }, [search])

  const refreshList = () => {
    api.searchPatients(search).then(setPatients).catch(() => {})
  }

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!form.patient_id.trim() || !form.name.trim()) {
      setFormError('Patient ID and Full Name are required.')
      setFormSuccess('')
      return
    }
    setFormError('')
    setCreating(true)
    try {
      const created = await api.createPatient({
        patient_id: form.patient_id.trim(),
        name: form.name.trim(),
        aadhaar_last4: form.aadhaar_last4.trim(),
        blood_group: form.blood_group,
      })
      setFormSuccess(`Profile created for ${created.name}. Access granted.`)
      setForm({ patient_id: '', name: '', aadhaar_last4: '', blood_group: 'O+' })
      refreshList()
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Could not create patient.')
    } finally {
      setCreating(false)
    }
  }

  return (
    <div className="min-h-screen flex flex-col" style={{ backgroundColor: '#F8FAFC', fontFamily: 'Inter, sans-serif' }}>

      {/* ── Header ── */}
      <header
        className="px-8 py-4 flex items-center justify-between"
        style={{ background: 'linear-gradient(135deg, #46A2FE 0%, #B6E7FF 100%)' }}
      >
        <div className="flex items-center gap-3">
          <div
            className="w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0"
            style={{ background: 'rgba(255,255,255,0.25)' }}
          >
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path d="M8 2v12M2 8h12" stroke="white" strokeWidth="2.2" strokeLinecap="round" />
            </svg>
          </div>
          <div>
            <span className="text-white font-semibold text-base leading-none tracking-tight">Digital Health Passport</span>
            <span className="text-white/65 text-sm ml-2 hidden sm:inline">— Provider Dashboard</span>
          </div>
        </div>
        <div className="flex items-center gap-4">
          <button
            onClick={() => setShowScanner(true)}
            className="flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg transition-all duration-150 cursor-pointer"
            style={{ background: 'rgba(255,255,255,0.22)', color: 'white', border: '1px solid rgba(255,255,255,0.4)' }}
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
            Scan QR
          </button>
          <div className="hidden sm:flex items-center gap-2">
            <div
              className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold"
              style={{ background: 'rgba(255,255,255,0.3)', color: 'white' }}
            >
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
            onMouseEnter={(e) => (e.currentTarget.style.background = 'rgba(255,255,255,0.32)')}
            onMouseLeave={(e) => (e.currentTarget.style.background = 'rgba(255,255,255,0.2)')}
          >
            Logout
          </button>
        </div>
      </header>

      {/* ── Main two-column workspace ── */}
      <main className="flex-1 p-6 grid gap-6 max-w-7xl mx-auto w-full" style={{ gridTemplateColumns: canCreatePatients ? '1fr 1fr' : '1fr', alignItems: 'start' }}>

        {/* Left — Search & Selection */}
        <section className="flex flex-col gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest mb-3" style={{ color: '#64748B' }}>
              Patients
            </p>
            <div className="relative mb-3">
              <svg className="absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" width="15" height="15" viewBox="0 0 15 15" fill="none" aria-hidden="true">
                <circle cx="6.5" cy="6.5" r="4.5" stroke="#94A3B8" strokeWidth="1.4" />
                <path d="M9.5 9.5L12.5 12.5" stroke="#94A3B8" strokeWidth="1.4" strokeLinecap="round" />
              </svg>
              <input
                type="text"
                placeholder="Search Patient by ID, name, or Aadhaar last 4..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full pl-9 pr-4 py-2.5 text-sm outline-none transition-all"
                style={{
                  fontFamily: 'Inter, sans-serif',
                  backgroundColor: '#FFFFFF',
                  border: '1px solid #E2E8F0',
                  borderRadius: '8px',
                  color: '#0F172A',
                  boxShadow: '0 1px 2px rgba(15,23,42,0.04)',
                }}
                onFocus={(e) => {
                  e.currentTarget.style.borderColor = '#46A2FE'
                  e.currentTarget.style.boxShadow = '0 0 0 3px rgba(70,162,254,0.12)'
                }}
                onBlur={(e) => {
                  e.currentTarget.style.borderColor = '#E2E8F0'
                  e.currentTarget.style.boxShadow = '0 1px 2px rgba(15,23,42,0.04)'
                }}
              />
            </div>
          </div>

          <div className="flex flex-col gap-2 overflow-y-auto" style={{ maxHeight: 'calc(100vh - 230px)' }}>
            {loading && (
              <p className="text-sm py-6 text-center" style={{ color: '#94A3B8' }}>Loading patients…</p>
            )}
            {!loading && listError && (
              <p className="text-sm py-6 text-center" style={{ color: '#DC2626' }}>{listError}</p>
            )}
            {!loading && !listError && patients.length === 0 && (
              <div className="py-12 flex flex-col items-center gap-2">
                <div className="w-10 h-10 rounded-full flex items-center justify-center" style={{ backgroundColor: '#F1F5F9' }}>
                  <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
                    <circle cx="8" cy="8" r="6.5" stroke="#CBD5E1" strokeWidth="1.4" />
                    <path d="M8 5v3M8 10v.5" stroke="#CBD5E1" strokeWidth="1.5" strokeLinecap="round" />
                  </svg>
                </div>
                <p className="text-sm" style={{ color: '#94A3B8' }}>
                  {search ? 'No patients match your search.' : 'No patients registered yet.'}
                </p>
              </div>
            )}
            {!loading && !listError && patients.map((p) => (
              <PatientRow key={p.patient_id} patient={p} onSelect={() => onSelectPatient(p.patient_id)} />
            ))}
          </div>
        </section>

        {/* Right — Register New Patient (hidden for ASHA workers, who can't create records) */}
        {canCreatePatients && (
          <section>
            <p className="text-xs font-semibold uppercase tracking-widest mb-3" style={{ color: '#64748B' }}>
              Register New Patient
            </p>
            <div style={{ backgroundColor: '#FFFFFF', border: '1px solid #E2E8F0', borderRadius: '8px', boxShadow: '0 1px 6px rgba(15,23,42,0.07)' }}>
              <div className="h-1 w-full" style={{ background: 'linear-gradient(90deg, #46A2FE 0%, #B6E7FF 100%)', borderRadius: '8px 8px 0 0' }} />
              <div className="p-6">
                <h2 className="font-semibold text-base mb-5" style={{ color: '#0F172A' }}>Register New Patient</h2>
                <form onSubmit={handleCreate} className="flex flex-col gap-4">
                  <FormField label="Patient ID" placeholder="e.g. PAT-2026-0142" value={form.patient_id} onChange={(v) => setForm({ ...form, patient_id: v })} mono />
                  <FormField label="Full Name" placeholder="e.g. Sunita Rao" value={form.name} onChange={(v) => setForm({ ...form, name: v })} />
                  <FormField label="Aadhaar Last 4" placeholder="e.g. 5521" value={form.aadhaar_last4} onChange={(v) => setForm({ ...form, aadhaar_last4: v })} mono />
                  <div className="flex flex-col gap-1.5">
                    <label className="text-xs font-medium" style={{ color: '#475569' }}>Blood Group</label>
                    <select
                      value={form.blood_group}
                      onChange={(e) => setForm({ ...form, blood_group: e.target.value })}
                      className="w-full px-3 py-2.5 text-sm outline-none cursor-pointer transition-all"
                      style={{ fontFamily: 'Inter, sans-serif', backgroundColor: '#FFFFFF', border: '1px solid #E2E8F0', borderRadius: '8px', color: '#0F172A', boxShadow: '0 1px 2px rgba(15,23,42,0.04)' }}
                    >
                      {BLOOD_GROUPS.map((bg) => (
                        <option key={bg} value={bg}>{bg}</option>
                      ))}
                    </select>
                  </div>

                  {formError && (
                    <div className="flex items-center gap-2 px-3 py-2 rounded-lg text-xs" style={{ backgroundColor: '#FEF2F2', color: '#DC2626', border: '1px solid #FECACA' }}>
                      {formError}
                    </div>
                  )}
                  {formSuccess && (
                    <div className="flex items-center gap-2 px-3 py-2 rounded-lg text-xs" style={{ backgroundColor: '#F0FDF4', color: '#16A34A', border: '1px solid #BBF7D0' }}>
                      {formSuccess}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={creating}
                    className="mt-1 w-full py-2.5 font-semibold text-sm text-white transition-all duration-150 cursor-pointer"
                    style={{ background: creating ? '#93C5FD' : '#46A2FE', borderRadius: '8px', boxShadow: '0 2px 8px rgba(70,162,254,0.35)' }}
                  >
                    {creating ? 'Creating…' : 'Create Profile & Grant Access'}
                  </button>
                </form>
              </div>
            </div>
          </section>
        )}
      </main>

      {showScanner && (
        <QRScanner
          onClose={() => setShowScanner(false)}
          onOpenFullRecord={(patientId) => {
            setShowScanner(false)
            onSelectPatient(patientId)
          }}
        />
      )}
    </div>
  )
}

function PatientRow({ patient, onSelect }: { patient: Patient; onSelect: () => void }) {
  const [hovered, setHovered] = useState(false)
  return (
    <div
      className="flex items-center gap-3 px-4 py-3 transition-all duration-150 cursor-default"
      style={{
        backgroundColor: hovered ? '#F0F7FF' : '#FFFFFF',
        border: `1px solid ${hovered ? '#BAD9FE' : '#E2E8F0'}`,
        borderRadius: '8px',
        boxShadow: hovered ? '0 2px 8px rgba(70,162,254,0.1)' : '0 1px 3px rgba(15,23,42,0.04)',
      }}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      <div
        className="w-10 h-10 rounded-full flex items-center justify-center text-sm font-bold flex-shrink-0"
        style={{ background: 'linear-gradient(135deg, #46A2FE 0%, #B6E7FF 100%)', color: 'white' }}
      >
        {patient.name.split(' ').map((n) => n[0]).join('').slice(0, 2)}
      </div>

      <div className="flex-1 min-w-0">
        <p className="font-semibold text-sm truncate" style={{ color: '#0F172A' }}>{patient.name}</p>
        <p className="text-xs mt-0.5 truncate" style={{ color: '#94A3B8', fontFamily: 'JetBrains Mono, monospace' }}>
          {patient.patient_id}
        </p>
      </div>

      <div className="flex items-center gap-2 flex-shrink-0">
        <BloodGroupBadge group={patient.blood_group} />
        <button
          onClick={onSelect}
          className="text-xs font-semibold px-3 py-1.5 text-white transition-all duration-150 cursor-pointer whitespace-nowrap"
          style={{ background: 'linear-gradient(135deg, #46A2FE 0%, #7CC5FF 100%)', borderRadius: '8px', boxShadow: '0 1px 4px rgba(70,162,254,0.3)' }}
          onMouseEnter={(e) => (e.currentTarget.style.opacity = '0.85')}
          onMouseLeave={(e) => (e.currentTarget.style.opacity = '1')}
        >
          Select & View Record
        </button>
      </div>
    </div>
  )
}

function FormField({
  label, placeholder, value, onChange, mono,
}: {
  label: string
  placeholder: string
  value: string
  onChange: (v: string) => void
  mono?: boolean
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label className="text-xs font-medium" style={{ color: '#475569' }}>{label}</label>
      <input
        type="text"
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full px-3 py-2.5 text-sm outline-none transition-all"
        style={{
          fontFamily: mono ? 'JetBrains Mono, monospace' : 'Inter, sans-serif',
          backgroundColor: '#FFFFFF',
          border: '1px solid #E2E8F0',
          borderRadius: '8px',
          color: '#0F172A',
          boxShadow: '0 1px 2px rgba(15,23,42,0.04)',
        }}
        onFocus={(e) => {
          e.currentTarget.style.borderColor = '#46A2FE'
          e.currentTarget.style.boxShadow = '0 0 0 3px rgba(70,162,254,0.12)'
        }}
        onBlur={(e) => {
          e.currentTarget.style.borderColor = '#E2E8F0'
          e.currentTarget.style.boxShadow = '0 1px 2px rgba(15,23,42,0.04)'
        }}
      />
    </div>
  )
}
