'use client'

import { useEffect, useState } from 'react'
import { getMyReminderPlan, type ReminderPlan } from '@/app/actions/notifications'
import { noticeText } from '@/lib/notifications/text'

// Phone apps only (App Store / Google Play builds that include the
// LocalNotifications plugin): schedules this week's clock-in / clock-out
// reminders on the device, so they ring at the right time even with the app
// closed and no internet. Re-planned every time the app opens and right
// after clocking in or out (event "orbit:clock-changed", which also covers
// an offline clock-in the server doesn't know about yet). A tap opens the
// clock button. Does nothing on the website or in app versions without the
// plugin. Never asks for permission by itself: ReminderPermissionCard
// explains first and asks only when the person taps "Turn on".

interface LocalNotificationsPlugin {
  checkPermissions(): Promise<{ display: string }>
  requestPermissions(): Promise<{ display: string }>
  getPending(): Promise<{ notifications: { id: number }[] }>
  cancel(opts: { notifications: { id: number }[] }): Promise<void>
  schedule(opts: { notifications: { id: number; title: string; body: string; sound?: string; schedule: { at: Date; allowWhileIdle?: boolean }; extra?: Record<string, string> }[] }): Promise<unknown>
  addListener(event: string, cb: (e: { notification: { extra?: { url?: string } } }) => void): Promise<{ remove: () => void }>
}

const BASE_ID = 7100 // our reminders use ids 7100–7199

function plugin(): LocalNotificationsPlugin | null {
  if (typeof window === 'undefined') return null
  const cap = (window as unknown as { Capacitor?: { isPluginAvailable?: (n: string) => boolean; Plugins?: Record<string, unknown> } }).Capacitor
  if (!cap?.isPluginAvailable?.('LocalNotifications')) return null
  return (cap.Plugins?.LocalNotifications as LocalNotificationsPlugin | undefined) ?? null
}

const PLAN_KEY = 'orbit-reminder-plan' // last plan from the server, for clocking in or out with no signal

function savePlan(plan: ReminderPlan | null) {
  try {
    if (plan) localStorage.setItem(PLAN_KEY, JSON.stringify(plan))
    else localStorage.removeItem(PLAN_KEY)
  } catch { /* storage blocked: works as long as there is signal */ }
}
function savedPlan(): ReminderPlan | null {
  try { return JSON.parse(localStorage.getItem(PLAN_KEY) ?? 'null') } catch { return null }
}

/** The reminders that still make sense from now on. */
function slotsToRing(plan: ReminderPlan, now: number, justClocked?: 'in' | 'out') {
  const endOfToday = new Date(now); endOfToday.setHours(23, 59, 59, 999)
  return plan.slots.filter(s => {
    const at = new Date(s.at).getTime()
    if (at <= now + 30_000) return false
    const today = at <= endOfToday.getTime()
    // "Still working?" only on a day this phone knows the person clocked in.
    if (s.kind === 'out' && s.again) return today && (justClocked === 'in' || (!justClocked && plan.openToday))
    if (!today) return true
    if (justClocked === 'in' && s.kind === 'in') return false          // already clocked in
    if (justClocked === 'out') return false                            // day is done
    return true
  })
}

/** Replaces our reminders with the current plan. `justClocked` skips today's reminders that no longer apply. */
async function replan(ln: LocalNotificationsPlugin, justClocked?: 'in' | 'out') {
  const perm = await ln.checkPermissions()
  if (perm.display !== 'granted') return
  let plan: ReminderPlan | null
  try {
    plan = await getMyReminderPlan()
    savePlan(plan)
  } catch {
    // No signal. Just opened: what is scheduled stays. Just clocked: use the
    // last plan, so the week's reminders are kept and today's are right.
    if (!justClocked) return
    plan = savedPlan()
    if (!plan) return
  }
  const pending = await ln.getPending()
  const ours = pending.notifications.filter(n => n.id >= BASE_ID && n.id < BASE_ID + 100)
  if (ours.length) await ln.cancel({ notifications: ours.map(n => ({ id: n.id })) })
  if (!plan) return
  const lang = (plan.lang === 'pt' || plan.lang === 'es' ? plan.lang : 'en') as 'en' | 'pt' | 'es'
  const list = slotsToRing(plan, Date.now(), justClocked).map((s, i) => {
    const txt = noticeText(s.kind === 'in' ? 'clock_in_reminder' : 'clock_out_reminder', { time: s.time, again: s.again === true }, lang)
    // iPhone: with no sound name the reminder arrives silent. This file isn't
    // in the app on purpose, and then the phone plays its standard sound.
    return { id: BASE_ID + i, title: txt.title, body: txt.body, sound: 'default.wav', schedule: { at: new Date(s.at), allowWhileIdle: true }, extra: { url: s.url } }
  })
  if (list.length) await ln.schedule({ notifications: list })
}

// One at a time: opening the app and clocking in right away must not mix.
let last: Promise<void> = Promise.resolve()
function replanNext(ln: LocalNotificationsPlugin, justClocked?: 'in' | 'out') {
  last = last.then(() => replan(ln, justClocked)).catch(() => {})
  return last
}

export function NativeReminders() {
  useEffect(() => {
    const ln = plugin()
    if (!ln) return
    let listener: { remove: () => void } | null = null
    const onClock = (e: Event) => {
      const d = (e as CustomEvent).detail
      void replanNext(ln, d === 'in' || d === 'out' ? d : undefined)
    }
    const onReplan = () => { void replanNext(ln) }
    window.addEventListener('orbit:clock-changed', onClock)
    window.addEventListener('orbit:reminders-replan', onReplan)
    ;(async () => {
      try {
        listener = await ln.addListener('localNotificationActionPerformed', e => {
          const url = e.notification.extra?.url
          if (url && url.startsWith('/')) window.location.href = url
        })
        await replanNext(ln)
      } catch { /* never blocks the app */ }
    })()
    return () => {
      listener?.remove()
      window.removeEventListener('orbit:clock-changed', onClock)
      window.removeEventListener('orbit:reminders-replan', onReplan)
    }
  }, [])
  return null
}

const CARD_WORDS = {
  en: {
    title: 'Never forget to clock in',
    body: 'Turn on reminders: your phone will alert you when it’s time to clock in, and 15 minutes before the end of the day to clock out — even with the app closed.',
    on: 'Turn on reminders', later: 'Not now',
    deniedTitle: 'Reminders are off',
    deniedBody: 'To get clock-in and clock-out reminders, open your phone Settings › Orbit › Notifications and allow them.',
  },
  pt: {
    title: 'Nunca mais esqueça o ponto',
    body: 'Ative os lembretes: o celular avisa na hora de bater a entrada e 15 minutos antes do fim do dia para bater a saída — mesmo com o app fechado.',
    on: 'Ativar lembretes', later: 'Agora não',
    deniedTitle: 'Lembretes desligados',
    deniedBody: 'Para receber os lembretes de entrada e saída, abra Ajustes do celular › Orbit › Notificações e permita.',
  },
  es: {
    title: 'Nunca olvides marcar',
    body: 'Activa los recordatorios: el teléfono te avisa a la hora de marcar entrada y 15 minutos antes del fin del día para marcar salida — incluso con la app cerrada.',
    on: 'Activar recordatorios', later: 'Ahora no',
    deniedTitle: 'Recordatorios desactivados',
    deniedBody: 'Para recibir los recordatorios de entrada y salida, abre Ajustes del teléfono › Orbit › Notificaciones y permítelos.',
  },
}

const LATER_KEY = 'orbit-reminders-later'

/** Employee home, phone app only: explains the reminders before the system permission pop-up. */
export function ReminderPermissionCard({ lang }: { lang: 'en' | 'pt' | 'es' }) {
  const [state, setState] = useState<'hidden' | 'ask' | 'denied'>('hidden')
  useEffect(() => {
    const ln = plugin()
    if (!ln) return
    ln.checkPermissions().then(p => {
      if (p.display === 'granted') return
      if (p.display === 'denied') { setState('denied'); return }
      let later = 0
      try { later = Number(localStorage.getItem(LATER_KEY) ?? 0) } catch { /* ignore */ }
      if (Date.now() - later > 3 * 24 * 3600_000) setState('ask') // asks again after 3 days
    }).catch(() => {})
  }, [])
  if (state === 'hidden') return null
  const w = CARD_WORDS[lang] ?? CARD_WORDS.en
  if (state === 'denied') {
    return (
      <div className="mb-4 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-100">
        <p className="font-semibold">🔕 {w.deniedTitle}</p>
        <p className="mt-1">{w.deniedBody}</p>
      </div>
    )
  }
  return (
    <div className="mb-4 rounded-2xl border border-red-200 bg-white p-4 shadow-sm dark:border-red-900/50 dark:bg-neutral-900">
      <p className="font-semibold text-neutral-900 dark:text-white">⏰ {w.title}</p>
      <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-300">{w.body}</p>
      <div className="mt-3 flex gap-2">
        <button
          type="button"
          className="flex-1 rounded-xl bg-[#E5322D] px-4 py-2.5 text-sm font-semibold text-white active:opacity-80"
          onClick={async () => {
            const ln = plugin()
            if (!ln) return
            try {
              const p = await ln.requestPermissions()
              if (p.display === 'granted') { setState('hidden'); window.dispatchEvent(new Event('orbit:reminders-replan')) }
              else setState('denied')
            } catch { setState('hidden') }
          }}
        >{w.on}</button>
        <button
          type="button"
          className="rounded-xl px-4 py-2.5 text-sm font-medium text-neutral-500 active:opacity-80"
          onClick={() => { try { localStorage.setItem(LATER_KEY, String(Date.now())) } catch { /* ignore */ } setState('hidden') }}
        >{w.later}</button>
      </div>
    </div>
  )
}
