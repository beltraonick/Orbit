'use server'

import { headers } from 'next/headers'
import { createServiceRoleClient } from '@/lib/supabase/service-role'
import { getCurrentUser } from '@/lib/auth/session'
import { TERMS_VERSION } from '@/lib/consent'
import { logAuthInfraFailure } from '@/lib/auth/infra-error'

export async function recordConsent(locationConsent: boolean): Promise<{ error?: string }> {
  if (!locationConsent) {
    return { error: 'Location consent is required to use GPS clock-in.' }
  }

  const user = getCurrentUser()
  if (!user) return { error: 'Not authenticated.' }

  const hdrs = await headers()
  const ip =
    hdrs.get('x-forwarded-for')?.split(',')[0]?.trim() ??
    hdrs.get('x-real-ip') ??
    null
  const userAgent = hdrs.get('user-agent') ?? null

  try {
    const supabase = createServiceRoleClient()
    const { error } = await supabase.from('consent_logs').insert({
      profile_id: user.id,
      company_id: user.company_id ?? null,
      terms_version: TERMS_VERSION,
      ip_address: ip,
      user_agent: userAgent,
    })
    if (error) {
      logAuthInfraFailure('consent.insert', error)
      return { error: 'Could not save consent. Please try again.' }
    }
    return {}
  } catch (err) {
    logAuthInfraFailure('consent.insert', err)
    return { error: 'Could not save consent. Please try again.' }
  }
}

/** Called at signup/register time before a session exists. */
export async function recordConsentForProfile(
  profileId: string,
  companyId: string | null,
  ip: string | null,
  userAgent: string | null,
): Promise<void> {
  try {
    const supabase = createServiceRoleClient()
    await supabase.from('consent_logs').insert({
      profile_id: profileId,
      company_id: companyId,
      terms_version: TERMS_VERSION,
      ip_address: ip,
      user_agent: userAgent,
    })
  } catch (err) {
    logAuthInfraFailure('consent.insert_at_signup', err)
    // non-fatal — account is already created
  }
}

/** Returns true if the user has already accepted the current terms version. */
export async function hasAcceptedCurrentTerms(profileId: string): Promise<boolean> {
  try {
    const supabase = createServiceRoleClient()
    const { data, error } = await supabase
      .from('consent_logs')
      .select('id')
      .eq('profile_id', profileId)
      .eq('terms_version', TERMS_VERSION)
      .limit(1)
    // A database error (e.g. table missing) must never lock people out:
    // treat it as accepted and log it.
    if (error) {
      logAuthInfraFailure('consent.check', error)
      return true
    }
    return (data?.length ?? 0) > 0
  } catch {
    // On infra failure, don't block login — consent gate is best-effort at login time.
    return true
  }
}
