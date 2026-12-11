// Authenticator-app codes (TOTP, RFC 6238: 6 digits, 30 s, SHA-1) — the
// standard that Google Authenticator, Microsoft Authenticator, 1Password and
// the iPhone's own Passwords app use. Server-side only.
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from 'crypto'

const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'

export function base32Encode(buf: Buffer): string {
  let bits = 0, value = 0, out = ''
  for (let k = 0; k < buf.length; k++) {
    const byte = buf[k]
    value = (value << 8) | byte
    bits += 8
    while (bits >= 5) { out += B32[(value >>> (bits - 5)) & 31]; bits -= 5 }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31]
  return out
}

export function base32Decode(s: string): Buffer {
  const clean = s.replace(/=+$/, '').replace(/\s+/g, '').toUpperCase()
  let bits = 0, value = 0
  const out: number[] = []
  for (let k = 0; k < clean.length; k++) {
    const ch = clean[k]
    const i = B32.indexOf(ch)
    if (i < 0) continue
    value = (value << 5) | i
    bits += 5
    if (bits >= 8) { out.push((value >>> (bits - 8)) & 255); bits -= 8 }
  }
  return Buffer.from(out)
}

export function newSecret(): string {
  return base32Encode(randomBytes(20))
}

function codeAt(secret: string, step: number): string {
  const key = base32Decode(secret)
  const msg = Buffer.alloc(8)
  msg.writeBigUInt64BE(BigInt(step))
  const h = createHmac('sha1', key).update(msg).digest()
  const off = h[h.length - 1] & 15
  const n = ((h[off] & 127) << 24) | (h[off + 1] << 16) | (h[off + 2] << 8) | h[off + 3]
  return String(n % 1_000_000).padStart(6, '0')
}

/** Returns the matching time step (to refuse re-use), or null. ±30 s allowed. */
export function verifyCode(secret: string, code: string, lastUsedStep?: number | null): number | null {
  const c = (code ?? '').replace(/\D/g, '')
  if (c.length !== 6) return null
  const now = Math.floor(Date.now() / 30000)
  for (const step of [now, now - 1, now + 1]) {
    if (lastUsedStep != null && step <= lastUsedStep) continue
    const a = Buffer.from(codeAt(secret, step)), b = Buffer.from(c)
    if (a.length === b.length && timingSafeEqual(a, b)) return step
  }
  return null
}

export function otpauthUri(secret: string, account: string): string {
  const label = encodeURIComponent(`Orbit Constructions:${account}`)
  return `otpauth://totp/${label}?secret=${secret}&issuer=${encodeURIComponent('Orbit Constructions')}&algorithm=SHA1&digits=6&period=30`
}

// Secret encrypted at rest (AES-256-GCM, key derived from AUTH_SECRET).
function key(): Buffer {
  const s = process.env.AUTH_SECRET
  if (!s) throw new Error('AUTH_SECRET missing')
  return createHash('sha256').update('orbit-owner-mfa:' + s).digest()
}

export function encryptSecret(secret: string): string {
  const iv = randomBytes(12)
  const c = createCipheriv('aes-256-gcm', key(), iv)
  const enc = Buffer.concat([c.update(secret, 'utf8'), c.final()])
  return [iv.toString('base64'), c.getAuthTag().toString('base64'), enc.toString('base64')].join('.')
}

export function decryptSecret(blob: string): string {
  const [iv, tag, enc] = blob.split('.')
  const d = createDecipheriv('aes-256-gcm', key(), Buffer.from(iv, 'base64'))
  d.setAuthTag(Buffer.from(tag, 'base64'))
  return Buffer.concat([d.update(Buffer.from(enc, 'base64')), d.final()]).toString('utf8')
}

// Short-lived "password was right, now the code" ticket (5 minutes).
export function makeTicket(profileId: string): string {
  const payload = Buffer.from(JSON.stringify({ p: profileId, e: Date.now() + 5 * 60_000 })).toString('base64url')
  const sig = createHmac('sha256', key()).update('ticket.' + payload).digest('base64url')
  return `${payload}.${sig}`
}

export function readTicket(ticket: string): string | null {
  try {
    const [payload, sig] = (ticket ?? '').split('.')
    if (!payload || !sig) return null
    const exp = Buffer.from(createHmac('sha256', key()).update('ticket.' + payload).digest('base64url'))
    const got = Buffer.from(sig)
    if (exp.length !== got.length || !timingSafeEqual(exp, got)) return null
    const { p, e } = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'))
    if (!p || !e || Date.now() > e) return null
    return String(p)
  } catch {
    return null
  }
}
