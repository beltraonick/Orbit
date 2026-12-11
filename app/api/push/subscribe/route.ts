import { getCurrentUser } from '@/lib/auth/session'
import { createServiceRoleClient } from '@/lib/supabase/service-role'

// Saves this device for notifications (platform owners only for now).
export async function POST(req: Request) {
  const user = getCurrentUser()
  if (!user || user.role !== 'owner') return Response.json({ error: 'Not authorized' }, { status: 403 })
  const sub = await req.json().catch(() => null) as { endpoint?: string; keys?: { p256dh?: string; auth?: string } } | null
  if (!sub?.endpoint || !sub.keys?.p256dh || !sub.keys?.auth) return Response.json({ error: 'Invalid subscription' }, { status: 400 })
  const { error } = await createServiceRoleClient().from('push_subscriptions').upsert({
    endpoint: sub.endpoint,
    p256dh: sub.keys.p256dh,
    auth: sub.keys.auth,
    profile_id: user.id,
    role: user.role,
    user_agent: (req.headers.get('user-agent') ?? '').slice(0, 300),
  }, { onConflict: 'endpoint' })
  if (error) return Response.json({ error: 'Could not save. Run migration 060.' }, { status: 500 })
  return Response.json({ ok: true })
}

export async function DELETE(req: Request) {
  const user = getCurrentUser()
  if (!user || user.role !== 'owner') return Response.json({ error: 'Not authorized' }, { status: 403 })
  const { endpoint } = await req.json().catch(() => ({})) as { endpoint?: string }
  if (endpoint) await createServiceRoleClient().from('push_subscriptions').delete().eq('endpoint', endpoint)
  return Response.json({ ok: true })
}
