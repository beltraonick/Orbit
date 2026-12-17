'use client'

import { useEffect } from 'react'
import { getMyReminderPlan } from '@/app/actions/notifications'
import { noticeText } from '@/lib/notifications/text'

// Phone apps only (App Store / Google Play builds that include the
// LocalNotifications plugin): schedules this week's clock-in / clock-out
// reminders on the device, so they ring at the right time even with the app
// closed. Re-done every time the app opens (days off, an entry already
// clocked today). A tap opens the clock button. Does nothing on the website
// or in app versions without the plugin.

interface LocalNotificationsPlugin {
  requestPermissions(): Promise<{ display: string }>
  getPending(): Promise<{ notifications: { id: number }[] }>
  cancel(opts: { notifications: { id: number }[] }): Promise<void>
  schedule(opts: { notifications: { id: number; title: string; body: string; schedule: { at: Date; allowWhileIdle?: boolean }; extra?: Record<string, string> }[] }): Promise<unknown>
  addListener(event: string, cb: (e: { notification: { extra?: { url?: string } } }) => void): Promise<{ remove: () => void }>
}

const BASE_ID = 7100 // our reminders use ids 7100–7199

function plugin(): LocalNotificationsPlugin | null {
  const cap = (window as unknown as { Capacitor?: { isPluginAvailable?: (n: string) => boolean; Plugins?: Record<string, unknown> } }).Capacitor
  if (!cap?.isPluginAvailable?.('LocalNotifications')) return null
  return (cap.Plugins?.LocalNotifications as LocalNotificationsPlugin | undefined) ?? null
}

export function NativeReminders() {
  useEffect(() => {
    const ln = plugin()
    if (!ln) return
    let listener: { remove: () => void } | null = null
    ;(async () => {
      try {
        listener = await ln.addListener('localNotificationActionPerformed', e => {
          const url = e.notification.extra?.url
          if (url && url.startsWith('/')) window.location.href = url
        })
        const plan = await getMyReminderPlan()
        const pending = await ln.getPending()
        const ours = pending.notifications.filter(n => n.id >= BASE_ID && n.id < BASE_ID + 100)
        if (ours.length) await ln.cancel({ notifications: ours.map(n => ({ id: n.id })) })
        if (!plan || plan.slots.length === 0) return
        const perm = await ln.requestPermissions()
        if (perm.display !== 'granted') return
        const lang = (plan.lang === 'pt' || plan.lang === 'es' ? plan.lang : 'en') as 'en' | 'pt' | 'es'
        const now = Date.now()
        const list = plan.slots
          .filter(s => new Date(s.at).getTime() > now + 30_000)
          .map((s, i) => {
            const txt = noticeText(s.kind === 'in' ? 'clock_in_reminder' : 'clock_out_reminder', { time: s.time }, lang)
            return { id: BASE_ID + i, title: txt.title, body: txt.body, schedule: { at: new Date(s.at), allowWhileIdle: true }, extra: { url: s.url } }
          })
        if (list.length) await ln.schedule({ notifications: list })
      } catch { /* never blocks the app */ }
    })()
    return () => { listener?.remove() }
  }, [])
  return null
}
