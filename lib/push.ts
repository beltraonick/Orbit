import webpush from 'web-push'
import { createServiceRoleClient } from '@/lib/supabase/service-role'

// Sends a phone/computer notification to every device where a platform owner
// turned notifications on. Needs NEXT_PUBLIC_VAPID_PUBLIC_KEY and
// VAPID_PRIVATE_KEY in Vercel; without them it quietly does nothing.

export async function notifyOwners(payload: { title: string; body: string; url?: string }) {
  const pub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY
  const priv = process.env.VAPID_PRIVATE_KEY
  if (!pub || !priv) return
  webpush.setVapidDetails(process.env.VAPID_SUBJECT || 'https://app.orbitconstructions.com', pub, priv)
  const supabase = createServiceRoleClient()
  const { data } = await supabase.from('push_subscriptions').select('id, endpoint, p256dh, auth').eq('role', 'owner')
  const body = JSON.stringify(payload)
  await Promise.all((data ?? []).map(async s => {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint as string, keys: { p256dh: s.p256dh as string, auth: s.auth as string } }, body)
    } catch (err) {
      const code = (err as { statusCode?: number }).statusCode
      // The device turned notifications off or the subscription expired.
      if (code === 404 || code === 410) await supabase.from('push_subscriptions').delete().eq('id', s.id)
      else console.error('[push] send failed', code)
    }
  }))
}
