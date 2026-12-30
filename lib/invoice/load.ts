import 'server-only'
import { getCurrentUser } from '@/lib/auth/session'
import { db, companyTimeZone, type InvoiceRow } from '@/lib/payments/service'
import { paymentsEnabledFor } from '@/lib/payments/config'
import type { FinLocale } from '@/lib/i18n/dict/finance'
import { buildInvoiceDoc, type InvoiceDoc, type InvoiceSource } from './doc'

/** The invoice behind a client's link, or null when the token is wrong or Finance is off. */
export async function loadInvoiceByToken(token: string, locale: FinLocale): Promise<{ inv: InvoiceRow; doc: InvoiceDoc; canSee: boolean } | null> {
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) return null
  const { data } = await db().from('invoices')
    .select('*, company:company_id(name), project:project_id(name, address), contract:contract_id(number, total_cents, milestones), change_order:change_order_id(title, description)')
    .eq('public_token', token).maybeSingle()
  if (!data || !paymentsEnabledFor(data.company_id as string)) return null
  const inv = data as unknown as InvoiceRow & InvoiceSource
  const doc = buildInvoiceDoc(inv, locale, await companyTimeZone(inv.company_id))
  return { inv, doc, canSee: inv.status !== 'void' && (inv.status !== 'draft' || isCompanyAdmin(inv.company_id)) }
}

/** The company's own admin can look at a draft before sending it. */
function isCompanyAdmin(companyId: string): boolean {
  try {
    const u = getCurrentUser()
    return !!u && u.role === 'admin' && u.company_id === companyId
  } catch { return false }
}
