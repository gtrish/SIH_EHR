// Client-side Fernet decrypt — the piece that makes QR reading actually
// "offline-first" the way the project spec describes: once a provider's
// phone has cached the Fernet key (fetched once via api.getQrKey() while
// online), every future scan decrypts entirely in the browser with the
// Web Crypto API. No server round-trip, no signal required.
//
// This mirrors Backend/app.py exactly:
//   - generate_qr() does: FERNET.encrypt(json) -> base64.urlsafe_b64encode(...)
//     i.e. the QR text is a base64url wrapper AROUND a standard Fernet
//     token (which is itself base64url text). Two layers.
//   - The Fernet token format (RFC-ish, from the `cryptography` package):
//       byte 0        version (0x80)
//       bytes 1-8     timestamp (unused here, informational)
//       bytes 9-24    AES IV (16 bytes)
//       bytes 25..-32 ciphertext (AES-128-CBC, PKCS7 padded)
//       last 32 bytes HMAC-SHA256 signature over everything before it
//   - The 32-byte Fernet key splits into signing_key (first 16) +
//     encryption_key (last 16).
//
// If any of this drifts out of sync with app.py's FERNET usage, this file
// is the one to update.

import type { QRSnapshot } from '../types'

const CACHE_KEY = 'dhp_fernet_key'

export function getCachedFernetKey(): string | null {
  return localStorage.getItem(CACHE_KEY)
}

export function cacheFernetKey(base64Key: string) {
  localStorage.setItem(CACHE_KEY, base64Key)
}

export function clearCachedFernetKey() {
  localStorage.removeItem(CACHE_KEY)
}

function base64UrlToBytes(b64url: string): Uint8Array {
  let b64 = b64url.trim().replace(/-/g, '+').replace(/_/g, '/')
  while (b64.length % 4) b64 += '='
  const bin = atob(b64)
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  return bytes
}

async function verifyAndDecryptFernetToken(tokenBytes: Uint8Array, keyBytes: Uint8Array): Promise<string> {
  if (keyBytes.length !== 32) {
    throw new Error('Invalid Fernet key length — expected 32 bytes')
  }
  const signingKey = keyBytes.slice(0, 16)
  const encryptionKey = keyBytes.slice(16, 32)

  if (tokenBytes.length < 1 + 8 + 16 + 32) {
    throw new Error('QR payload too short to be a valid Fernet token')
  }
  const version = tokenBytes[0]
  if (version !== 0x80) {
    throw new Error(`Unsupported Fernet version byte: ${version}`)
  }

  const iv = tokenBytes.slice(9, 25)
  const ciphertext = tokenBytes.slice(25, tokenBytes.length - 32)
  const hmac = tokenBytes.slice(tokenBytes.length - 32)
  const signedData = tokenBytes.slice(0, tokenBytes.length - 32)

  const hmacKey = await crypto.subtle.importKey(
    'raw',
    signingKey,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['verify'],
  )
  const validSignature = await crypto.subtle.verify('HMAC', hmacKey, hmac, signedData)
  if (!validSignature) {
    throw new Error('QR data failed integrity check — it may be tampered, corrupted, or scanned with the wrong key')
  }

  const aesKey = await crypto.subtle.importKey('raw', encryptionKey, { name: 'AES-CBC' }, false, ['decrypt'])
  const plaintext = await crypto.subtle.decrypt({ name: 'AES-CBC', iv }, aesKey, ciphertext)
  return new TextDecoder().decode(plaintext)
}

/**
 * Decrypts a scanned QR string entirely client-side. Works with the
 * device fully offline as long as `fernetKeyBase64` was cached earlier
 * (see api.getQrKey / cacheFernetKey).
 */
export async function decryptQrOffline(qrText: string, fernetKeyBase64: string): Promise<QRSnapshot> {
  // Outer layer: app.py base64.urlsafe_b64encode()'s the Fernet token.
  const outerBytes = base64UrlToBytes(qrText)
  const innerTokenText = new TextDecoder().decode(outerBytes)
  // Inner layer: the standard Fernet token, itself base64url text.
  const tokenBytes = base64UrlToBytes(innerTokenText)
  const keyBytes = base64UrlToBytes(fernetKeyBase64)

  const json = await verifyAndDecryptFernetToken(tokenBytes, keyBytes)
  return JSON.parse(json) as QRSnapshot
}
