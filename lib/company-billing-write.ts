import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'

// Columns added by migrations 055 (billing_interval, extra_seats,
// current_period_end) and 056 (billing_provider, apple_*). A database that
// doesn't have them yet must still get the status/plan update, so a write
// that fails on an unknown column is retried without these.
const NEWER_COLUMNS = [
  'billing_interval', 'extra_seats', 'current_period_end',
  'billing_provider', 'apple_product_id', 'apple_expires_at',
]

export async function writeCompanyBilling(
  supabase: SupabaseClient,
  companyId: string,
  updates: Record<string, unknown>,
): Promise<{ error: string | null }> {
  const first = await supabase.from('companies').update(updates).eq('id', companyId)
  if (!first.error) return { error: null }

  const legacy = Object.fromEntries(Object.entries(updates).filter(([k]) => !NEWER_COLUMNS.includes(k)))
  if (Object.keys(legacy).length === Object.keys(updates).length) return { error: first.error.message }
  const second = await supabase.from('companies').update(legacy).eq('id', companyId)
  return { error: second.error ? second.error.message : null }
}
