import { getCurrentUser, getImpersonatorToken } from '@/lib/auth/session'
import { createServiceRoleClient } from '@/lib/supabase/service-role'

// Counts which screens are opened (screen name only), for the owner panel.
// Never blocks anything: failures are ignored.
export async function POST(req: Request) {
  const user = getCurrentUser()
  if (!user || user.role === 'owner' || getImpersonatorToken()) return new Response(null, { status: 204 })
  const body = await req.json().catch(() => null) as { path?: string } | null
  const path = (body?.path ?? '').slice(0, 200)
  if (!path.startsWith('/')) return new Response(null, { status: 204 })
  // Device checks (e.g. shake sensor status) go to the server log only.
  if (path.startsWith('/__diag/')) {
    console.log('[diag]', user.role, path)
    return new Response(null, { status: 204 })
  }
  try {
    await createServiceRoleClient().from('page_views').insert({ company_id: user.company_id ?? null, role: user.role, path })
  } catch {
    // ignore
  }
  return new Response(null, { status: 204 })
}
