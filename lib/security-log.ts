import 'server-only'
import { headers } from 'next/headers'
import { createServiceRoleClient } from '@/lib/supabase/service-role'
import { clientIp } from '@/lib/auth/rate-limit'

// Security log (migration 062): owner sign-ins, wrong codes, owner actions.
// Best-effort — never blocks what the person is doing.
export async function logSecurityEvent(
  kind: string,
  info: { profileId?: string | null; email?: string | null; detail?: Record<string, unknown> } = {},
): Promise<void> {
  try {
    let ua: string | null = null
    try { ua = headers().get('user-agent')?.slice(0, 300) ?? null } catch { /* no request */ }
    await createServiceRoleClient().from('security_events').insert({
      kind,
      profile_id: info.profileId ?? null,
      email: info.email ?? null,
      ip: clientIp(),
      user_agent: ua,
      detail: info.detail ?? null,
    })
  } catch {
    // table missing (migration not run) or database down — ignore
  }
}
