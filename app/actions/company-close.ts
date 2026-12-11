'use server'

import { getCurrentUser, getImpersonatorToken, clearSessionCookie } from '@/lib/auth/session'
import { createServiceRoleClient } from '@/lib/supabase/service-role'
import { verifyPassword } from '@/lib/auth/crypto'
import { logSecurityEvent } from '@/lib/security-log'

// A company admin closes the company's account (Settings › Close company
// account). Nothing is erased: every login of the company is suspended and
// the company is marked closed; all records stay for the company's history
// and the owner panel, which can reopen it.
export async function closeMyCompany(password: string, confirmName: string): Promise<{ error?: string }> {
  const user = getCurrentUser()
  if (!user || user.role !== 'admin' || !user.company_id) return { error: 'Not authorized.' }
  if (getImpersonatorToken()) return { error: 'Not authorized.' }
  let db
  try { db = createServiceRoleClient() } catch { return { error: 'failed' } }

  const { data: me } = await db.from('profiles').select('password_hash').eq('id', user.id).maybeSingle()
  if (!me?.password_hash || !verifyPassword(password ?? '', me.password_hash)) return { error: 'wrongPassword' }
  const { data: company } = await db.from('companies').select('id, name').eq('id', user.company_id).maybeSingle()
  if (!company) return { error: 'failed' }
  if ((confirmName ?? '').trim().toLowerCase() !== String(company.name).trim().toLowerCase()) return { error: 'wrongName' }

  const { error: cErr } = await db.from('companies').update({ closed_at: new Date().toISOString(), closed_by: user.id }).eq('id', company.id)
  if (cErr) return { error: 'failed' }
  const { error: pErr } = await db.from('profiles').update({ auth_status: 'suspended' }).eq('company_id', company.id).neq('role', 'owner')
  if (pErr) return { error: 'failed' }
  await logSecurityEvent('company_closed', { profileId: user.id, email: user.email, detail: { company_id: company.id, name: company.name } })
  clearSessionCookie()
  return {}
}
