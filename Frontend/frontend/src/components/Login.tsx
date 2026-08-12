import { useState } from 'react'
import { api, ApiError } from '../lib/api'
import type { AuthSession } from '../types'

interface Props {
  onLoggedIn: (session: AuthSession) => void
}

export default function Login({ onLoggedIn }: Props) {
  const [providerId, setProviderId] = useState('')
  const [imaId, setImaId] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!providerId.trim() || !imaId.trim() || !password) {
      setError('Enter your provider ID, IMA ID, and password.')
      return
    }
    setLoading(true)
    setError('')
    try {
      const session = await api.login(providerId.trim(), imaId.trim(), password)
      api.cacheSession(session)
      onLoggedIn(session)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not reach the server.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div
      className="min-h-screen flex items-center justify-center px-4"
      style={{ backgroundColor: '#F8FAFC', fontFamily: 'Inter, sans-serif' }}
    >
      <div
        className="w-full max-w-sm"
        style={{ backgroundColor: '#FFFFFF', border: '1px solid #E2E8F0', borderRadius: '12px', boxShadow: '0 4px 24px rgba(15,23,42,0.08)' }}
      >
        <div className="h-1.5 w-full" style={{ background: 'linear-gradient(90deg, #46A2FE 0%, #B6E7FF 100%)', borderRadius: '12px 12px 0 0' }} />
        <div className="p-8">
          <div className="flex items-center gap-2.5 mb-6">
            <div
              className="w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0"
              style={{ background: 'linear-gradient(135deg, #46A2FE 0%, #B6E7FF 100%)' }}
            >
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                <path d="M8 2v12M2 8h12" stroke="white" strokeWidth="2.2" strokeLinecap="round" />
              </svg>
            </div>
            <div>
              <p className="font-semibold text-sm leading-none" style={{ color: '#0F172A' }}>Digital Health Passport</p>
              <p className="text-xs mt-1" style={{ color: '#64748B' }}>Provider sign in</p>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="flex flex-col gap-4">
            <Field label="Provider ID" placeholder="e.g. doctor1" value={providerId} onChange={setProviderId} mono />
            <Field label="IMA ID" placeholder="e.g. IMA-2024-10432" value={imaId} onChange={setImaId} mono />
            <Field label="Password" placeholder="••••••••" value={password} onChange={setPassword} type="password" />

            {error && (
              <div
                className="flex items-center gap-2 px-3 py-2 rounded-lg text-xs"
                style={{ backgroundColor: '#FEF2F2', color: '#DC2626', border: '1px solid #FECACA' }}
              >
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="mt-1 w-full py-2.5 font-semibold text-sm text-white transition-all duration-150 cursor-pointer"
              style={{
                background: loading ? '#93C5FD' : '#46A2FE',
                borderRadius: '8px',
                boxShadow: '0 2px 8px rgba(70,162,254,0.35)',
              }}
            >
              {loading ? 'Signing in…' : 'Sign In'}
            </button>
          </form>

          <div
            className="mt-6 pt-5 text-xs leading-relaxed"
            style={{ borderTop: '1px solid #E2E8F0', color: '#94A3B8', fontFamily: 'JetBrains Mono, monospace' }}
          >
            Demo accounts (ID / IMA ID / password):<br />
            doctor1 / IMA-2024-10432 / doctor123<br />
            nurse1 / IMA-2024-20981 / nurse123<br />
            asha1 / IMA-2024-30456 / asha123<br />
            admin1 / IMA-2024-99999 / admin123
          </div>
        </div>
      </div>
    </div>
  )
}

function Field({
  label, placeholder, value, onChange, mono, type = 'text',
}: {
  label: string
  placeholder: string
  value: string
  onChange: (v: string) => void
  mono?: boolean
  type?: string
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label className="text-xs font-medium" style={{ color: '#475569' }}>{label}</label>
      <input
        type={type}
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
