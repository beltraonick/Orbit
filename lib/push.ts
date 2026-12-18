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

// One person, with the outcome — used by the clock reminders to record what
// happened (and retry only real failures).
//   sent      → reached at least one device
//   no_device → the person has no device with notifications turned on
//   failed    → every send failed for a reason other than an expired device
export async function pushToProfile(
  profileId: string,
  payload: { title: string; body: string; url?: string },
): Promise<{ status: 'sent' | 'no_device' | 'failed'; error?: string }> {
  const pub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY
  const priv = process.env.VAPID_PRIVATE_KEY
  if (!pub || !priv) return { status: 'no_device', error: 'push keys not set' }
  webpush.setVapidDetails(process.env.VAPID_SUBJECT || 'https://app.orbitconstructions.com', pub, priv)
  const supabase = createServiceRoleClient()
  const { data, error } = await supabase.from('push_subscriptions').select('id, endpoint, p256dh, auth').eq('profile_id', profileId)
  if (error) return { status: 'failed', error: `lookup: ${error.message}` }
  if (!data || data.length === 0) return { status: 'no_device' }
  let sent = 0
  let alive = 0
  let lastError = ''
  for (const s of data) {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint as string, keys: { p256dh: s.p256dh as string, auth: s.auth as string } }, JSON.stringify(payload))
      sent++
      alive++
    } catch (err) {
      const code = (err as { statusCode?: number }).statusCode
      if (code === 404 || code === 410) {
        await supabase.from('push_subscriptions').delete().eq('id', s.id)
      } else {
        alive++
        lastError = `${code ?? ''} ${(err as Error).message ?? ''}`.trim().slice(0, 300)
      }
    }
  }
  if (sent > 0) return { status: 'sent' }
  if (alive === 0) return { status: 'no_device' }
  return { status: 'failed', error: lastError || 'send failed' }
}

// Sends to every device of the given people (any role), each in its own
// language: payload(lang) builds the text.
export async function notifyProfiles(
  people: { id: string; language: string | null }[],
  payload: (lang: 'en' | 'pt' | 'es') => { title: string; body: string; url?: string },
): Promise<number> {
  const pub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY
  const priv = process.env.VAPID_PRIVATE_KEY
  if (!pub || !priv || people.length === 0) return 0
  webpush.setVapidDetails(process.env.VAPID_SUBJECT || 'https://app.orbitconstructions.com', pub, priv)
  const supabase = createServiceRoleClient()
  const langOf = new Map(people.map(p => [p.id, (['en', 'pt', 'es'].includes(p.language ?? '') ? p.language : 'en') as 'en' | 'pt' | 'es']))
  const { data } = await supabase.from('push_subscriptions').select('id, endpoint, p256dh, auth, profile_id').in('profile_id', people.map(p => p.id))
  let sent = 0
  await Promise.all((data ?? []).map(async s => {
    try {
      await webpush.sendNotification(
        { endpoint: s.endpoint as string, keys: { p256dh: s.p256dh as string, auth: s.auth as string } },
        JSON.stringify(payload(langOf.get(s.profile_id as string) ?? 'en')),
      )
      sent++
    } catch (err) {
      const code = (err as { statusCode?: number }).statusCode
      if (code === 404 || code === 410) await supabase.from('push_subscriptions').delete().eq('id', s.id)
    }
  }))
  return sent
}
