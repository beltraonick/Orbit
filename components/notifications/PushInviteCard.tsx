'use client'

import { useEffect, useState } from 'react'
import { pushState, turnPushOn } from '@/lib/push-client'

// Employee home, browser or Home Screen icon only (never inside the store
// apps): offers to turn the notices on for this device. The browser's own
// question only appears after the person taps the button. Hidden when the
// notices are already on, blocked, or this browser can't receive them.

const WORDS = {
  en: { title: 'Get your reminders on this device', body: 'Clock-in, clock-out, pay and documents, even with Orbit closed.', on: 'Turn on', later: 'Not now', done: 'Done. Notices are on for this device.', denied: 'Blocked. Allow notifications for Orbit in the device settings.', failed: 'It did not work. Please try again.' },
  pt: { title: 'Receba os lembretes neste aparelho', body: 'Entrada, saída, pagamento e documentos, mesmo com o Orbit fechado.', on: 'Ligar', later: 'Agora não', done: 'Tudo certo. Avisos ligados neste aparelho.', denied: 'Bloqueado. Permita as notificações do Orbit nos ajustes do aparelho.', failed: 'Não deu certo. Tente de novo.' },
  es: { title: 'Recibe los recordatorios en este dispositivo', body: 'Entrada, salida, pago y documentos, incluso con Orbit cerrado.', on: 'Activar', later: 'Ahora no', done: 'Listo. Avisos activados en este dispositivo.', denied: 'Bloqueado. Permite las notificaciones de Orbit en los ajustes del dispositivo.', failed: 'No funcionó. Inténtalo de nuevo.' },
}
const LATER_KEY = 'orbit-push-invite-later'

export function PushInviteCard({ lang }: { lang: 'en' | 'pt' | 'es' }) {
  const [state, setState] = useState<'hidden' | 'ask' | 'busy' | 'done' | 'denied' | 'failed'>('hidden')
  useEffect(() => {
    if (!process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY) return
    const cap = (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor
    if (cap?.isNativePlatform?.()) return
    let later = 0
    try { later = Number(localStorage.getItem(LATER_KEY) ?? 0) } catch { /* ignore */ }
    if (Date.now() - later < 7 * 24 * 3600_000) return // asks again after a week
    let alive = true
    pushState().then(s => { if (alive && s === 'off') setState('ask') }).catch(() => {})
    return () => { alive = false }
  }, [])
  if (state === 'hidden') return null
  const w = WORDS[lang] ?? WORDS.en
  if (state === 'done' || state === 'denied') {
    return (
      <div role="status" className="mb-4 rounded-2xl border border-[var(--border)] bg-surface p-4 text-sm text-primary">
        {state === 'done' ? `✓ ${w.done}` : `🔕 ${w.denied}`}
      </div>
    )
  }
  return (
    <div className="mb-4 rounded-2xl border border-[var(--border)] bg-surface p-4 shadow-sm">
      <p className="font-semibold text-primary">⏰ {w.title}</p>
      <p className="mt-1 text-sm text-secondary">{w.body}</p>
      {state === 'failed' && <p role="status" className="mt-2 text-sm text-danger">{w.failed}</p>}
      <div className="mt-3 flex gap-2">
        <button
          type="button"
          disabled={state === 'busy'}
          className="flex-1 rounded-xl bg-brand px-4 py-2.5 text-sm font-semibold text-white active:opacity-80 disabled:opacity-60"
          onClick={async () => {
            setState('busy')
            const s = await turnPushOn().catch(() => 'off' as const)
            setState(s === 'on' ? 'done' : s === 'denied' ? 'denied' : 'failed')
          }}
        >{w.on}</button>
        <button
          type="button"
          className="rounded-xl px-4 py-2.5 text-sm font-medium text-secondary active:opacity-80"
          onClick={() => { try { localStorage.setItem(LATER_KEY, String(Date.now())) } catch { /* ignore */ } setState('hidden') }}
        >{w.later}</button>
      </div>
    </div>
  )
}
