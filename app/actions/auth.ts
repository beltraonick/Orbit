'use server'

import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { findUserByEmail, createEmployeeWithInvite, findActiveInviteCode, toSessionUser } from '@/lib/auth/store'
import { verifyPassword, hashPassword, isLegacyHash } from '@/lib/auth/crypto'
import { setSessionCookie, clearSessionCookie, createToken, verifyToken } from '@/lib/auth/session'
import { createClient } from '@/lib/supabase/server'
import { isSessionRevoked } from '@/lib/auth/revocation'
import { checkRoleLimit } from '@/lib/plan-limits'
import { createServiceRoleClient } from '@/lib/supabase/service-role'
import { isLoginRateLimited, recordFailedLogin, clearFailedLogins, LOGIN_RATE_LIMITED_MESSAGE } from '@/lib/auth/rate-limit'
import {
  AuthInfrastructureError,
  LOGIN_UNAVAILABLE_MESSAGE,
  REQUEST_UNAVAILABLE_MESSAGE,
  logAuthInfraFailure,
} from '@/lib/auth/infra-error'
import type { AuthUser, Language, SessionUser, UserRole, UserStatus } from '@/lib/auth/types'
import { hasAcceptedCurrentTerms, recordConsentForProfile } from './consent'
import { makeTicket, readTicket, verifyCode, decryptSecret } from '@/lib/auth/totp'
import { logSecurityEvent } from '@/lib/security-log'

// Best-effort — lets the owner panel show when each account last got in,
// and how many times, without ever blocking a login over it. Counts as
// an "access" both for a real login and a silent iOS session restore,
// since the latter also represents someone genuinely opening the app.
async function recordAccess(profileId: string, companyId: string | null): Promise<void> {
  try {
    const supabase = createClient()
    const now = new Date().toISOString()
    await Promise.all([
      supabase.from('profiles').update({ last_login_at: now }).eq('id', profileId),
      supabase.from('login_events').insert({ profile_id: profileId, company_id: companyId }),
    ])
  } catch {
    // never block login over this
  }
}

export async function login(
  email: string,
  password: string,
  locale?: Language
): Promise<LoginResult> {

  if (!email?.trim() || !password) {
    return { error: 'Email and password are required.' }
  }

  const normalizedEmail = email.trim().toLowerCase()
  if (await isLoginRateLimited(normalizedEmail)) {
    return { error: LOGIN_RATE_LIMITED_MESSAGE }
  }

  // A lookup that FAILED (database down, SUPABASE_SERVICE_ROLE_KEY missing
  // or wrong, ...) must never be reported as bad credentials — that's what
  // made a config problem look like "wrong password" for every user.
  let user
  try {
    user = await findUserByEmail(email.trim())
  } catch (err) {
    if (!(err instanceof AuthInfrastructureError)) logAuthInfraFailure('login.lookup', err)
    return { error: LOGIN_UNAVAILABLE_MESSAGE }
  }

  if (!user) {
    await recordFailedLogin(normalizedEmail)
    return { error: 'Invalid email or password.' }
  }

  // Account exists but has no password — client not yet activated.
  if (!user.password_hash) {
    return { error: 'Your account has not been activated yet. Use the activation link sent by your administrator.' }
  }

  if (!verifyPassword(password, user.password_hash)) {
    await recordFailedLogin(normalizedEmail)
    return { error: 'Invalid email or password.' }
  }
  await clearFailedLogins(normalizedEmail)

  // Silently migrate legacy SHA-256 hashes to bcrypt on first successful login.
  if (isLegacyHash(user.password_hash)) {
    try {
      const supabase = createClient()
      await supabase
        .from('profiles')
        .update({ password_hash: hashPassword(password) })
        .eq('id', user.id)
    } catch {
      // best-effort — login still succeeds; next login migrates again
    }
  }

  if (user.status === 'suspended') {
    return { error: 'Your account has been suspended. Contact your administrator.' }
  }

  if (user.status === 'pending') {
    return { status: 'pending' }
  }

  // Removed from the company (archived) or deleted their own account.
  if (await isSessionRevoked(toSessionUser(user))) {
    return { error: 'This account is no longer active. Contact your administrator.' }
  }

  // Keep the account's saved language in sync with whatever was picked
  // on the login screen, so it persists everywhere from here on —
  // not just for this one session.
  if (locale && locale !== user.language) {
    user.language = locale
    try {
      // No session exists yet at this point, so the normal client runs as
      // anon and RLS silently dropped this write — the pick only lasted one
      // session. The password was just verified for this exact id, and only
      // the language column is touched.
      await createServiceRoleClient().from('profiles').update({ language: locale }).eq('id', user.id)
    } catch {
      // best-effort — the session below still reflects the chosen locale
    }
  }

  // Platform owner: two-step verification (authenticator-app code) when
  // turned on in Owner › Security. The password alone never opens the panel.
  if (user.role === 'owner') {
    const mfa = await ownerMfaState(user.id)
    if (mfa?.enabled) {
      await logSecurityEvent('owner_password_ok_code_asked', { profileId: user.id, email: user.email })
      return { mfa: true, ticket: makeTicket(user.id) }
    }
  }

  return completeLogin(user)
}

async function ownerMfaState(profileId: string): Promise<{ enabled: boolean; secret_enc: string; last_used_step: number | null } | null> {
  try {
    const { data } = await createServiceRoleClient()
      .from('owner_mfa').select('enabled, secret_enc, last_used_step').eq('profile_id', profileId).maybeSingle()
    return data ?? null
  } catch {
    return null
  }
}

type LoginResult = { error?: string; role?: UserRole; status?: UserStatus; token?: string; needs_consent?: boolean; name?: string; mfa?: boolean; ticket?: string }

// Second step of the owner login: the 6-digit code from the authenticator app.
export async function verifyOwnerCode(ticket: string, code: string): Promise<LoginResult> {
  const profileId = readTicket(ticket)
  if (!profileId) return { error: 'Session expired.' }
  let row
  try {
    const { data } = await createServiceRoleClient()
      .from('profiles').select('id, email, full_name, phone, role, auth_status, language, password_hash, company_id, created_at')
      .eq('id', profileId).maybeSingle()
    row = data
  } catch {
    return { error: LOGIN_UNAVAILABLE_MESSAGE }
  }
  if (!row || row.role !== 'owner') return { error: 'Session expired.' }
  if (await isLoginRateLimited(row.email)) return { error: LOGIN_RATE_LIMITED_MESSAGE }
  const mfa = await ownerMfaState(row.id)
  if (!mfa?.enabled) return { error: 'Session expired.' }
  let step: number | null = null
  try { step = verifyCode(decryptSecret(mfa.secret_enc), code, mfa.last_used_step) } catch { step = null }
  if (step == null) {
    await recordFailedLogin(row.email)
    await logSecurityEvent('owner_code_wrong', { profileId: row.id, email: row.email })
    return { error: 'Invalid code.' }
  }
  await createServiceRoleClient().from('owner_mfa').update({ last_used_step: step }).eq('profile_id', row.id)
  await clearFailedLogins(row.email)
  const user: AuthUser = {
    id: row.id, email: row.email, full_name: row.full_name, phone: row.phone, role: row.role,
    status: row.auth_status, language: row.language ?? 'en', password_hash: '', company_id: row.company_id, created_at: row.created_at,
  }
  return completeLogin(user)
}

async function completeLogin(user: AuthUser): Promise<LoginResult> {
  await recordAccess(user.id, user.company_id)

  const sessionUser = toSessionUser(user)
  setSessionCookie(sessionUser)

  if (user.role === 'owner') {
    await logSecurityEvent('owner_login', { profileId: user.id, email: user.email })
    // Phone alert to the owners on every owner sign-in.
    try {
      const { notifyOwners } = await import('@/lib/push')
      await notifyOwners({ title: 'Admin master: login', body: `${user.email} entrou no painel do dono.`, url: '/owner/security' })
    } catch { /* push not set up */ }
  }

  // Also handed back to the client to keep in localStorage as a fallback —
  // iOS can wipe cookies for home-screen-installed apps when they're fully
  // closed and reopened, even well within the cookie's real expiry. If that
  // happens, the app can silently restore the session from this copy
  // instead of forcing a fresh login. See restoreSession() below.
  const token = createToken(sessionUser)

  const needsConsent = !(await hasAcceptedCurrentTerms(user.id))
  return { role: user.role, status: user.status, token, needs_consent: needsConsent, name: user.full_name }
}

// Re-issues the session cookie from a token the client saved as a backup
// (see login() above). Used when the cookie itself is missing — typically
// because iOS cleared it for a home-screen-installed app — but the client
// still has a valid saved copy.
export async function restoreSession(token: string, locale?: Language): Promise<{ error?: string; role?: UserRole; status?: UserStatus; token?: string }> {
  const user: SessionUser | null = verifyToken(token)
  if (!user) return { error: 'Session expired.' }
  // The saved copy is as old as the login: refuse it if the account was
  // removed since (see lib/auth/revocation.ts).
  if (await isSessionRevoked(user)) return { error: 'Session expired.' }

  // The saved copy also carries the language from that old login. Use the
  // flag picked on the login screen ("Continue" on a saved account), else
  // the language saved on the account now (changed later in Settings/Profile).
  let language = user.language
  try {
    const admin = createServiceRoleClient()
    if (locale && (locale === 'en' || locale === 'pt' || locale === 'es')) {
      language = locale
      if (locale !== user.language) await admin.from('profiles').update({ language: locale }).eq('id', user.id)
    } else {
      const { data } = await admin.from('profiles').select('language').eq('id', user.id).maybeSingle()
      if (data?.language) language = data.language as Language
    }
  } catch {
    // best-effort — keep the language from the saved copy
  }
  const fresh: SessionUser = { ...user, language }

  setSessionCookie(fresh)
  await recordAccess(user.id, user.company_id)
  return { role: user.role, status: user.status, token: language !== user.language ? createToken(fresh) : undefined }
}

export async function register(data: {
  email: string
  full_name: string
  phone: string | null
  password: string
  confirm_password: string
  language: Language
  invite_code: string
  terms_accepted?: boolean
}): Promise<{ error?: string; success?: boolean }> {

  if (!data.email?.trim() || !data.full_name?.trim() || !data.password) {
    return { error: 'Please fill in all required fields.' }
  }

  if (!data.invite_code?.trim()) {
    return { error: 'An invite code is required to register.' }
  }

  if (!data.terms_accepted) {
    return { error: 'You must accept the Terms of Use and Privacy Policy to continue.' }
  }

  if (data.password !== data.confirm_password) {
    return { error: 'Passwords do not match.' }
  }

  if (data.password.length < 8) {
    return { error: 'Password must be at least 8 characters.' }
  }

  // Infrastructure failures below are reported as a temporary system error,
  // never as an invalid invite code or a duplicate email.
  try {
    const invite = await findActiveInviteCode(data.invite_code.trim())
    if (!invite) {
      return { error: 'Invalid or expired invite code. Please ask your administrator for a valid code.' }
    }

    const existing = await findUserByEmail(data.email.trim())
    if (existing) {
      return { error: 'An account with this email already exists.' }
    }

    // The company's plan caps its field team (employees + workers).
    const { allowed } = await checkRoleLimit(createServiceRoleClient(), invite.company_id, 'employee')
    if (!allowed) {
      return { error: 'This company has reached the team limit of its plan. Please ask your administrator.' }
    }

    const newUser = await createEmployeeWithInvite(
      {
        email: data.email.trim(),
        full_name: data.full_name.trim(),
        phone: data.phone?.trim() || null,
        password_hash: hashPassword(data.password),
        language: data.language,
      },
      invite.company_id,
      invite.id
    )
    setSessionCookie(toSessionUser(newUser))

    // Record consent — non-fatal
    const hdrs = await headers()
    const ip = hdrs.get('x-forwarded-for')?.split(',')[0]?.trim() ?? hdrs.get('x-real-ip') ?? null
    const ua = hdrs.get('user-agent') ?? null
    await recordConsentForProfile(newUser.id, invite.company_id, ip, ua)
  } catch (err) {
    if (!(err instanceof AuthInfrastructureError)) logAuthInfraFailure('register', err)
    return { error: REQUEST_UNAVAILABLE_MESSAGE }
  }

  return { success: true }
}

export async function logout(): Promise<void> {
  clearSessionCookie()
  redirect('/login')
}
