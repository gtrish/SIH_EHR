import { useState } from 'react'
import Login from './components/Login'
import Dashboard from './components/Dashboard'
import PatientRecord from './components/PatientRecord'
import { api } from './lib/api'
import type { AuthSession } from './types'

type Screen = 'dashboard' | 'record'

export default function App() {
  // Rehydrate from localStorage on first load so a page refresh doesn't
  // force a re-login — api.restoreSession() returns null if there's no
  // cached token, which sends us straight to the login screen.
  const [session, setSession] = useState<AuthSession | null>(() => api.restoreSession())
  const [screen, setScreen] = useState<Screen>('dashboard')
  const [selectedPatientId, setSelectedPatientId] = useState<string | null>(null)

  const handleLoggedIn = (newSession: AuthSession) => {
    setSession(newSession)
    setScreen('dashboard')
  }

  const handleLogout = () => {
    api.logout()
    api.clearCachedSession()
    setSession(null)
    setSelectedPatientId(null)
    setScreen('dashboard')
  }

  const openRecord = (patientId: string) => {
    setSelectedPatientId(patientId)
    setScreen('record')
  }

  if (!session) {
    return <Login onLoggedIn={handleLoggedIn} />
  }

  return (
    <div className="min-h-screen" style={{ backgroundColor: '#F8FAFC' }}>
      {screen === 'dashboard' && (
        <Dashboard session={session} onSelectPatient={openRecord} onLogout={handleLogout} />
      )}
      {screen === 'record' && selectedPatientId && (
        <PatientRecord
          session={session}
          patientId={selectedPatientId}
          onBack={() => setScreen('dashboard')}
          onLogout={handleLogout}
        />
      )}
    </div>
  )
}
