import 'server-only'
import { headers } from 'next/headers'
import { getCurrentUser } from '@/lib/auth/session'
import { pickLocale, type FinLocale } from '@/lib/i18n/dict/finance'

/** Language of a page opened from a link. */
export function publicLocale(query: string | string[] | undefined): FinLocale {
  let al: string | null = null
  try { al = headers().get('accept-language') } catch { /* none */ }
  let session: string | null = null
  try { session = getCurrentUser()?.language ?? null } catch { /* none */ }
  return pickLocale({ query: typeof query === 'string' ? query : null, session, acceptLanguage: al })
}

/** Where the "Back" link goes for someone logged in (client → portal, admin → Finance). */
export function backFor(): string | null {
  try {
    const u = getCurrentUser()
    if (u?.role === 'client') return '/client/finance'
    if (u?.role === 'admin') return '/admin/finance'
    if (u?.role === 'employee') return '/pagamento'
  } catch { /* logged out */ }
  return null
}
