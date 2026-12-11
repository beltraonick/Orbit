'use server'

import QRCode from 'qrcode'
import { getCurrentUser, getImpersonatorToken } from '@/lib/auth/session'
import { createServiceRoleClient } from '@/lib/supabase/service-role'
import { newSecret, otpauthUri, encryptSecret, decryptSecret, verifyCode } from '@/lib/auth/totp'
import { logSecurityEvent } from '@/lib/security-log'

function requireOwner() {
  const user = getCurrentUser()
  if (!user || user.role !== 'owner' || getImpersonatorToken()) return null
  return user
}

export interface SecurityEvent { id: number; kind: string; email: string | null; ip: string | null; user_agent: string | null; created_at: string }

export async function getOwnerSecurity(): Promise<{ error?: string; enabled?: boolean; events?: SecurityEvent[] }> {
  const user = requireOwner()
  if (!user) return { error: 'Not authorized.' }
  const db = createServiceRoleClient()
  const [{ data: mfa }, { data: events, error }] = await Promise.all([
    db.from('owner_mfa').select('enabled').eq('profile_id', user.id).maybeSingle(),
    db.from('security_events').select('id, kind, email, ip, user_agent, created_at').order('created_at', { ascending: false }).limit(60),
  ])
  if (error) return { error: 'setup' } // migration 062 not run yet
  return { enabled: !!mfa?.enabled, events: (events ?? []) as SecurityEvent[] }
}

// Step 1: a new secret + QR code to scan. Not active until a code is confirmed.
export async function startOwnerMfa(): Promise<{ error?: string; secret?: string; qr?: string }> {
  const user = requireOwner()
  if (!user) return { error: 'Not authorized.' }
  const db = createServiceRoleClient()
  const { data: existing } = await db.from('owner_mfa').select('enabled').eq('profile_id', user.id).maybeSingle()
  if (existing?.enabled) return { error: 'Already on.' }
  const secret = newSecret()
  const { error } = await db.from('owner_mfa').upsert({ profile_id: user.id, secret_enc: encryptSecret(secret), enabled: false })
  if (error) return { error: 'setup' }
  const qr = await QRCode.toDataURL(otpauthUri(secret, user.email), { margin: 1, width: 240 })
  return { secret, qr }
}

// Step 2: the first code from the app turns it on.
export async function confirmOwnerMfa(code: string): Promise<{ error?: string }> {
  const user = requireOwner()
  if (!user) return { error: 'Not authorized.' }
  const db = createServiceRoleClient()
  const { data } = await db.from('owner_mfa').select('secret_enc, enabled').eq('profile_id', user.id).maybeSingle()
  if (!data) return { error: 'Start again.' }
  const step = verifyCode(decryptSecret(data.secret_enc), code)
  if (step == null) return { error: 'Wrong code.' }
  await db.from('owner_mfa').update({ enabled: true, enabled_at: new Date().toISOString(), last_used_step: step }).eq('profile_id', user.id)
  await logSecurityEvent('owner_mfa_enabled', { profileId: user.id, email: user.email })
  return {}
}
