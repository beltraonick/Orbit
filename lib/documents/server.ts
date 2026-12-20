import 'server-only'
import { createServiceRoleClient } from '@/lib/supabase/service-role'

// Documents for the crew to sign (migration 070).
//
// ORBIT_DOCUMENTS
//   unset / "off"   → hidden (default).
//   "on"            → every company.
//   "<id>,<id>,..." → only these companies (pilot).

export function documentsEnabledFor(companyId: string | null | undefined): boolean {
  const v = (process.env.ORBIT_DOCUMENTS ?? '').trim()
  if (!v || v === 'off') return false
  if (v === 'on') return true
  if (!companyId) return false
  return v.split(',').map(s => s.trim()).includes(companyId)
}

export const DOCS_BUCKET = 'employee-docs'
// The file is shown through our own route (works inside the phone apps,
// which only open our own domain); a server response tops out at ~4.5 MB.
export const MAX_FILE_BYTES = 4 * 1024 * 1024
export const ALLOWED_TYPES = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp']

export const db = () => createServiceRoleClient()

/** Pending documents for one employee (home card / bell). */
export async function pendingDocumentsCount(profileId: string, companyId: string | null): Promise<number> {
  if (!documentsEnabledFor(companyId)) return 0
  try {
    const { data } = await db()
      .from('employee_document_recipients')
      .select('id, document:document_id(archived_at)')
      .eq('profile_id', profileId)
      .is('done_at', null)
    return (data ?? []).filter(r => !(r.document as unknown as { archived_at: string | null } | null)?.archived_at).length
  } catch {
    return 0
  }
}
