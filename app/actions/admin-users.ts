'use server'

import { createClient } from '@/lib/supabase/server'
import { createServiceRoleClient } from '@/lib/supabase/service-role'
import { getCurrentUser } from '@/lib/auth/session'
import { hashPassword } from '@/lib/auth/crypto'
import { checkRoleLimit } from '@/lib/plan-limits'
import { generateClientActivation } from './client-activation'
import type { EmployeePermissions } from '@/lib/permissions'

export async function createProfileWithPassword(data: {
  full_name: string
  email: string
  role: string
  position: string | null
  company_name: string | null
  hourly_rate: number
  daily_rate?: number | null
  phone: string | null
  password: string
  permissions?: EmployeePermissions
}): Promise<{ error?: string; activationUrl?: string }> {
  if (!data.full_name.trim() || !data.email.trim()) {
    return { error: 'Name and email are required.' }
  }

  const user = getCurrentUser()
  if (!user || user.role !== 'admin') {
    return { error: 'Not authorized.' }
  }
  // A company admin may only create admins, employees and clients — never
  // a platform-owner login (the database refuses it too; this is the app's
  // own check, so a crafted request can't even try).
  if (data.role !== 'admin' && data.role !== 'employee' && data.role !== 'client') {
    return { error: 'Not authorized.' }
  }

  const supabase = createClient()

  // Client-role logins are unlimited on every plan — only admin/employee count.
  if (data.role === 'admin' || data.role === 'employee') {
    const { allowed, limit } = await checkRoleLimit(supabase, user.company_id as string, data.role)
    if (!allowed) {
      return {
        error: data.role === 'admin'
          ? `Your plan allows up to ${limit} admins. Upgrade in Settings > Plan & Billing to add more.`
          : `Your plan includes up to ${limit} people on the field team (employees and workers). Upgrade or add extra people in Settings > Plan & Billing.`,
      }
    }
  }

  if (data.role === 'client') {
    // Clients are created without a password; they activate via a one-time link.
    const { error, data: profile } = await supabase.from('profiles').insert({
      company_id: user.company_id,
      full_name: data.full_name.trim(),
      email: data.email.trim().toLowerCase(),
      role: 'client',
      position: data.position || null,
      company_name: data.company_name || null,
      hourly_rate: data.hourly_rate,
      daily_rate: data.daily_rate ?? null,
      phone: data.phone || null,
      status: 'active',
      auth_status: 'pending',
      permissions: {},
    }).select('id').single()

    if (error) return { error: error.message }
    if (!profile) return { error: 'Could not create client profile.' }

    // Generate the activation link.
    const { activationUrl, error: activationErr } = await generateClientActivation(profile.id)
    if (activationErr) return { error: activationErr }

    return { activationUrl }
  }

  if (!data.password || data.password.length < 8) {
    return { error: 'Password must be at least 8 characters.' }
  }

  const { error } = await supabase.from('profiles').insert({
    company_id: user.company_id,
    full_name: data.full_name.trim(),
    email: data.email.trim().toLowerCase(),
    role: data.role,
    position: data.position || null,
    company_name: data.company_name || null,
    hourly_rate: data.hourly_rate,
    daily_rate: data.daily_rate ?? null,
    phone: data.phone || null,
    status: 'active',
    auth_status: 'approved',
    password_hash: hashPassword(data.password),
    permissions: data.role === 'employee' ? (data.permissions ?? {}) : {},
  })

  if (error) return { error: error.message }
  return {}
}

export async function adminSetPassword(
  profileId: string,
  password: string
): Promise<{ error?: string }> {
  if (!password || password.length < 8) {
    return { error: 'Password must be at least 8 characters.' }
  }

  const user = getCurrentUser()
  if (!user || user.role !== 'admin') {
    return { error: 'Not authorized.' }
  }

  const supabase = createClient()

  // Scope the update to this admin's own company so one admin can't
  // reset a password on another company's profile by guessing an id.
  const { error, count } = await supabase
    .from('profiles')
    .update({ password_hash: hashPassword(password), auth_status: 'approved' }, { count: 'exact' })
    .eq('id', profileId)
    .eq('company_id', user.company_id)

  if (error) return { error: error.message }
  if (!count) return { error: 'Employee not found.' }
  return {}
}

// ─── Delete a person (Employees screen → trash button) ─────────────────────
//
// Two outcomes, decided here on the server:
//   * 'deleted'  — the person has NO work records (never clocked in, no pay,
//                  expenses, mileage, receipts, approvals): the profile is
//                  removed for good.
//   * 'hidden'   — the person HAS work records: the login is closed exactly
//                  like "Delete my account" (email/phone/photo/password wiped,
//                  archived, suspended) and the person disappears from the
//                  Employees list, but every hour and payment stays in
//                  Payroll and Reports under their name. Deleting the row
//                  would cascade-delete those records (time_entries etc.),
//                  which an employer has to keep.
// Uses the service role after checking the caller is an admin of the same
// company (the browser token can't delete profiles with history safely).


const DELETED_EMAIL_DOMAIN = '@deleted.invalid'

export async function deletePerson(profileId: string): Promise<{ error?: string; result?: 'deleted' | 'hidden' }> {
  const user = getCurrentUser()
  if (!user || user.role !== 'admin' || !user.company_id) return { error: 'Not authorized.' }
  if (profileId === user.id) return { error: 'You can’t delete your own account here. Use Profile > Delete my account.' }

  let db
  try {
    db = createServiceRoleClient()
  } catch {
    return { error: 'Something went wrong. Please try again.' }
  }

  const { data: person, error: readErr } = await db
    .from('profiles')
    .select('id, company_id, role')
    .eq('id', profileId)
    .maybeSingle()
  if (readErr) return { error: 'Something went wrong. Please try again.' }
  if (!person || person.company_id !== user.company_id || person.role === 'owner') return { error: 'Not found.' }

  // Any work record → keep the row (records reference it).
  const checks = await Promise.all([
    db.from('time_entries').select('id', { count: 'exact', head: true }).eq('employee_id', profileId),
    db.from('payroll_period_entries').select('id', { count: 'exact', head: true }).eq('person_id', profileId),
    db.from('manual_compensations').select('id', { count: 'exact', head: true }).eq('person_id', profileId),
    db.from('pay_approvals').select('id', { count: 'exact', head: true }).eq('employee_id', profileId),
    db.from('payroll_records').select('id', { count: 'exact', head: true }).eq('employee_id', profileId),
    db.from('expenses').select('id', { count: 'exact', head: true }).or(`submitted_by.eq.${profileId},submitted_by_profile_id.eq.${profileId}`),
    db.from('mileage_trips').select('id', { count: 'exact', head: true }).or(`employee_id.eq.${profileId},employee_profile_id.eq.${profileId}`),
    db.from('receipts').select('id', { count: 'exact', head: true }).eq('uploaded_by', profileId),
  ])
  // A failed check (e.g. a table that doesn't exist yet) must never lead to a
  // hard delete: treat it as "has records".
  const hasRecords = checks.some(c => c.error || (c.count ?? 0) > 0)

  if (!hasRecords) {
    const { error } = await db.from('profiles').delete().eq('id', profileId).eq('company_id', user.company_id)
    if (!error) return { result: 'deleted' }
    // Still referenced somewhere → fall back to hiding.
  }

  const { error: hideErr } = await db
    .from('profiles')
    .update({
      email: `deleted-${profileId}${DELETED_EMAIL_DOMAIN}`,
      phone: null,
      avatar_url: null,
      password_hash: null,
      email_notifications: false,
      status: 'archived',
      auth_status: 'suspended',
    })
    .eq('id', profileId)
    .eq('company_id', user.company_id)
  if (hideErr) return { error: 'Something went wrong. Please try again.' }
  return { result: 'hidden' }
}
