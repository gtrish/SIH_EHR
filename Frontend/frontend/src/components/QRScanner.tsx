import { useEffect, useRef, useState } from 'react'
import jsQR from 'jsqr'
import { api, ApiError } from '../lib/api'
import { cacheFernetKey, decryptQrOffline, getCachedFernetKey } from '../lib/fernet'
import type { QRSnapshot } from '../types'
import BloodGroupBadge from './ui/BloodGroupBadge'

interface Props {
  onClose: () => void
  // Called when the operator wants to jump into the full live record for
  // the scanned patient (requires being online + holding an access grant).
  // The QR snapshot itself never requires this — it's already decrypted.
  onOpenFullRecord: (patientId: string) => void
}

type Status = 'requesting-camera' | 'scanning' | 'decoding' | 'result' | 'camera-error' | 'decode-error'

export default function QRScanner({ onClose, onOpenFullRecord }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const rafRef = useRef<number | null>(null)

  const [status, setStatus] = useState<Status>('requesting-camera')
  const [errorMsg, setErrorMsg] = useState('')
  const [snapshot, setSnapshot] = useState<QRSnapshot | null>(null)
  const [decryptedOffline, setDecryptedOffline] = useState(false)
  const [manualInput, setManualInput] = useState('')

  useEffect(() => {
    let cancelled = false

    async function start() {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment' },
        })
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop())
          return
        }
        streamRef.current = stream
        if (videoRef.current) {
          videoRef.current.srcObject = stream
          await videoRef.current.play()
        }
        setStatus('scanning')
        tick()
      } catch {
        setStatus('camera-error')
        setErrorMsg('Could not access the camera. You can paste QR text manually below instead.')
      }
    }

    function tick() {
      const video = videoRef.current
      const canvas = canvasRef.current
      if (!video || !canvas || video.readyState !== video.HAVE_ENOUGH_DATA) {
        rafRef.current = requestAnimationFrame(tick)
        return
      }
      canvas.width = video.videoWidth
      canvas.height = video.videoHeight
      const ctx = canvas.getContext('2d', { willReadFrequently: true })
      if (!ctx) {
        rafRef.current = requestAnimationFrame(tick)
        return
      }
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height)
      const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height)
      const code = jsQR(imageData.data, imageData.width, imageData.height, { inversionAttempts: 'dontInvert' })
      if (code && code.data) {
        handleDecoded(code.data)
        return // stop the scan loop — handleDecoded takes over
      }
      rafRef.current = requestAnimationFrame(tick)
    }

    start()

    return () => {
      cancelled = true
      if (rafRef.current) cancelAnimationFrame(rafRef.current)
      streamRef.current?.getTracks().forEach((t) => t.stop())
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  async function handleDecoded(qrText: string) {
    if (rafRef.current) cancelAnimationFrame(rafRef.current)
    streamRef.current?.getTracks().forEach((t) => t.stop())
    setStatus('decoding')
    setErrorMsg('')

    // 1. Try fully offline first — this is the whole point of the design:
    //    if the key was cached on a previous online session, this works
    //    in airplane mode, in a basement ER, wherever.
    const cachedKey = getCachedFernetKey()
    if (cachedKey) {
      try {
        const result = await decryptQrOffline(qrText, cachedKey)
        setSnapshot(result)
        setDecryptedOffline(true)
        setStatus('result')
        return
      } catch {
        // Cached key might be stale (rotated server-side) — fall through
        // to the online path below instead of failing outright.
      }
    }

    // 2. No cached key, or it didn't work — try to fetch+cache the key
    //    (requires connectivity) so future scans are instant and offline.
    try {
      const key = await api.getQrKey()
      cacheFernetKey(key)
      const result = await decryptQrOffline(qrText, key)
      setSnapshot(result)
      setDecryptedOffline(true)
      setStatus('result')
      return
    } catch {
      // Not logged in with network, or key fetch failed — last resort:
      // ask the backend to decrypt it directly.
    }

    try {
      const result = await api.decryptQrOnline(qrText)
      setSnapshot(result)
      setDecryptedOffline(false)
      setStatus('result')
    } catch (err) {
      setStatus('decode-error')
      setErrorMsg(err instanceof ApiError ? err.message : 'Could not decrypt this QR code.')
    }
  }

  return (
    <div
      className="fixed inset-0 flex items-center justify-center z-50"
      style={{ backgroundColor: 'rgba(15,23,42,0.5)', backdropFilter: 'blur(4px)' }}
      onClick={onClose}
    >
      <div
        className="flex flex-col gap-4 max-w-sm w-full mx-4"
        style={{ backgroundColor: '#FFFFFF', borderRadius: '16px', padding: '24px', boxShadow: '0 24px 64px rgba(15,23,42,0.2)' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <p className="font-semibold text-sm" style={{ color: '#0F172A' }}>Scan Health Passport QR</p>
          <button
            onClick={onClose}
            className="w-7 h-7 rounded-full flex items-center justify-center text-xs cursor-pointer"
            style={{ backgroundColor: '#F1F5F9', color: '#64748B' }}
          >
            ✕
          </button>
        </div>

        {status !== 'result' && (
          <div
            className="relative overflow-hidden flex items-center justify-center"
            style={{ backgroundColor: '#0F172A', borderRadius: '10px', aspectRatio: '1 / 1' }}
          >
            <video ref={videoRef} muted playsInline className="w-full h-full object-cover" style={{ opacity: status === 'scanning' || status === 'decoding' ? 1 : 0 }} />
            <canvas ref={canvasRef} className="hidden" />
            {status === 'requesting-camera' && (
              <p className="absolute text-xs text-white/80">Requesting camera access…</p>
            )}
            {status === 'scanning' && (
              <div
                className="absolute inset-6 rounded-lg pointer-events-none"
                style={{ border: '2px solid rgba(70,162,254,0.8)' }}
              />
            )}
            {status === 'decoding' && <p className="absolute text-xs text-white/80">Decrypting…</p>}
            {status === 'camera-error' && (
              <p className="absolute px-6 text-center text-xs" style={{ color: '#FCA5A5' }}>{errorMsg}</p>
            )}
          </div>
        )}

        {status === 'decode-error' && (
          <p className="text-xs" style={{ color: '#DC2626' }}>{errorMsg}</p>
        )}

        {(status === 'camera-error' || status === 'decode-error') && (
          <ManualEntry value={manualInput} onChange={setManualInput} onSubmit={() => handleDecoded(manualInput.trim())} />
        )}

        {status === 'result' && snapshot && (
          <SnapshotResult
            snapshot={snapshot}
            offline={decryptedOffline}
            onOpenFullRecord={() => onOpenFullRecord(snapshot.patient_id)}
            onScanAnother={() => {
              setSnapshot(null)
              setStatus('requesting-camera')
              setManualInput('')
            }}
          />
        )}
      </div>
    </div>
  )
}

function ManualEntry({ value, onChange, onSubmit }: { value: string; onChange: (v: string) => void; onSubmit: () => void }) {
  return (
    <div className="flex flex-col gap-2">
      <p className="text-xs" style={{ color: '#64748B' }}>
        Or paste the raw QR text (e.g. copied from a scanner app) to decode it manually:
      </p>
      <textarea
        rows={3}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Paste QR payload here…"
        className="w-full px-3 py-2 text-xs outline-none resize-none"
        style={{ border: '1px solid #E2E8F0', borderRadius: '8px', color: '#0F172A', fontFamily: 'JetBrains Mono, monospace' }}
      />
      <button
        onClick={onSubmit}
        disabled={!value.trim()}
        className="text-xs font-semibold px-4 py-2 text-white self-start"
        style={{ background: value.trim() ? '#46A2FE' : '#93C5FD', borderRadius: '8px' }}
      >
        Decode
      </button>
    </div>
  )
}

function SnapshotResult({
  snapshot,
  offline,
  onOpenFullRecord,
  onScanAnother,
}: {
  snapshot: QRSnapshot
  offline: boolean
  onOpenFullRecord: () => void
  onScanAnother: () => void
}) {
  return (
    <div className="flex flex-col gap-3">
      <div
        className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold self-start"
        style={{
          borderRadius: '20px',
          ...(offline
            ? { backgroundColor: '#DCFCE7', color: '#15803D', border: '1px solid #BBF7D0' }
            : { backgroundColor: '#DBEAFE', color: '#1E40AF', border: '1px solid #BFDBFE' }),
        }}
      >
        {offline ? 'Decrypted offline — no network used' : 'Decrypted online'}
      </div>

      <div className="flex items-center justify-between">
        <div>
          <p className="font-bold text-base" style={{ color: '#0F172A' }}>{snapshot.name || 'Unknown'}</p>
          <p className="text-xs" style={{ color: '#94A3B8', fontFamily: 'JetBrains Mono, monospace' }}>{snapshot.patient_id}</p>
        </div>
        <BloodGroupBadge group={snapshot.blood_group} />
      </div>

      <SnapshotRow label="Diagnosis" value={snapshot.diagnosis || '—'} />
      <SnapshotRow label="Allergies" value={snapshot.allergies.length ? snapshot.allergies.join(', ') : 'None known'} />
      <SnapshotRow label="Chronic conditions" value={snapshot.chronic_conditions.length ? snapshot.chronic_conditions.join(', ') : 'None recorded'} />
      <SnapshotRow label="Medications" value={snapshot.medications.length ? snapshot.medications.join(', ') : 'None active'} />
      {snapshot.implant && <SnapshotRow label="Implant" value={snapshot.implant} />}

      <div className="flex gap-2 pt-1">
        <button
          onClick={onOpenFullRecord}
          className="flex-1 text-xs font-semibold px-4 py-2.5 text-white"
          style={{ background: '#46A2FE', borderRadius: '8px' }}
        >
          Open Full Record
        </button>
        <button
          onClick={onScanAnother}
          className="text-xs font-semibold px-4 py-2.5"
          style={{ color: '#64748B', backgroundColor: '#F1F5F9', borderRadius: '8px' }}
        >
          Scan Another
        </button>
      </div>
      <p className="text-[11px] leading-relaxed" style={{ color: '#94A3B8' }}>
        This snapshot came straight from the QR code. "Open Full Record" pulls the live, up-to-date
        chart from the server and requires connectivity plus an active access grant.
      </p>
    </div>
  )
}

function SnapshotRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col gap-0.5">
      <p className="text-[10px] font-semibold uppercase tracking-wider" style={{ color: '#94A3B8' }}>{label}</p>
      <p className="text-sm" style={{ color: '#0F172A' }}>{value}</p>
    </div>
  )
}
