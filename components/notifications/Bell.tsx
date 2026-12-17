'use client'

import { useCallback, useContext, useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { LocaleCtx } from '@/lib/i18n/LocaleContext'
import { listMyNotifications, markNotificationsRead, type BellNotice } from '@/app/actions/notifications'
import { noticeText, BELL_WORDS } from '@/lib/notifications/text'

// The bell (top bar). Shows the signed-in person's notices — clock-in /
// clock-out reminders, the "didn't clock in" alert — and a tap opens where
// the notice points (e.g. straight to the clock button).

// The red number on the app icon (phone home screen) = unread notices.
// Store apps: Badge plugin (from app version 1.2 / Android build 3).
// Installed web app (Home Screen / Chrome): the browser's own app badge.
function setIconBadge(count: number) {
  try {
    const cap = (window as unknown as { Capacitor?: { isPluginAvailable?: (n: string) => boolean; Plugins?: Record<string, { set?: (o: { count: number }) => Promise<void>; clear?: () => Promise<void> }> } }).Capacitor
    if (cap?.isPluginAvailable?.('Badge')) {
      const badge = cap.Plugins?.Badge
      if (count > 0) badge?.set?.({ count }).catch(() => {})
      else badge?.clear?.().catch(() => {})
      return
    }
    const nav = navigator as Navigator & { setAppBadge?: (n?: number) => Promise<void>; clearAppBadge?: () => Promise<void> }
    if (count > 0) nav.setAppBadge?.(count).catch(() => {})
    else nav.clearAppBadge?.().catch(() => {})
  } catch { /* no badge on this device */ }
}

function ago(iso: string, lang: 'en' | 'pt' | 'es', now: string): string {
  const min = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000))
  if (min < 1) return now
  if (min < 60) return `${min} min`
  const h = Math.round(min / 60)
  if (h < 24) return `${h} h`
  return new Date(iso).toLocaleDateString(lang === 'pt' ? 'pt-BR' : lang === 'es' ? 'es-ES' : 'en-US', { month: 'short', day: 'numeric' })
}

export function Bell({ className = '', alignLeft = false }: { className?: string; alignLeft?: boolean }) {
  const lang = (useContext(LocaleCtx) ?? 'en') as 'en' | 'pt' | 'es'
  const w = BELL_WORDS[lang]
  const router = useRouter()
  const [items, setItems] = useState<BellNotice[] | null>(null)
  const [unread, setUnread] = useState(0)
  const [open, setOpen] = useState(false)
  const [enabled, setEnabled] = useState(true)
  const box = useRef<HTMLDivElement>(null)

  const load = useCallback(async () => {
    try {
      const res = await listMyNotifications()
      if (!res) { setEnabled(false); return }
      setItems(res.items)
      setUnread(res.unread)
      setIconBadge(res.unread)
    } catch { /* offline: keep what we have */ }
  }, [])

  useEffect(() => {
    load()
    const t = setInterval(load, 60_000)
    const onVis = () => { if (document.visibilityState === 'visible') load() }
    document.addEventListener('visibilitychange', onVis)
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', onVis) }
  }, [load])

  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent | TouchEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('mousedown', close)
    document.addEventListener('touchstart', close)
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('touchstart', close) }
  }, [open])

  if (!enabled) return null

  async function tap(n: BellNotice) {
    setOpen(false)
    if (!n.read) {
      setItems(list => list?.map(i => (i.id === n.id ? { ...i, read: true } : i)) ?? null)
      setUnread(u => { const next = Math.max(0, u - 1); setIconBadge(next); return next })
      markNotificationsRead(n.id).catch(() => {})
    }
    if (n.url) router.push(n.url)
  }

  async function readAll() {
    setItems(list => list?.map(i => ({ ...i, read: true })) ?? null)
    setUnread(0)
    setIconBadge(0)
    markNotificationsRead('all').catch(() => {})
  }

  return (
    <div ref={box} className={`relative ${className}`}>
      <button
        type="button"
        aria-label={w.open}
        onClick={() => { setOpen(o => !o); if (!open) load() }}
        className="relative p-2 rounded-button text-secondary hover:text-primary hover:bg-surface-elevated transition-colors"
      >
        <svg viewBox="0 0 20 20" fill="currentColor" className="w-5 h-5">
          <path d="M10 2a6 6 0 00-6 6v3.586l-.707.707A1 1 0 004 14h12a1 1 0 00.707-1.707L16 11.586V8a6 6 0 00-6-6zM10 18a3 3 0 01-3-3h6a3 3 0 01-3 3z" />
        </svg>
        {unread > 0 && (
          <span className="absolute top-1 right-1 min-w-[16px] h-[16px] rounded-full bg-brand text-white text-[10px] font-bold flex items-center justify-center px-1 leading-none">
            {unread > 9 ? '9+' : unread}
          </span>
        )}
      </button>

      {open && (
        <div className={`fixed md:absolute left-3 right-3 ${alignLeft ? 'md:left-0 md:right-auto' : 'md:left-auto md:right-0'} top-[calc(3.75rem+var(--sat,0px))] md:top-full md:mt-2 md:w-[360px] z-[60] bg-surface border border-[var(--border)] rounded-card shadow-xl overflow-hidden`}>
          <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--border)]">
            <p className="text-sm font-semibold text-primary">{w.title}</p>
            {unread > 0 && (
              <button type="button" onClick={readAll} className="text-xs font-medium text-brand">{w.markAll}</button>
            )}
          </div>
          <div className="max-h-[60vh] overflow-y-auto divide-y divide-[var(--border)]">
            {(items ?? []).length === 0 ? (
              <p className="px-4 py-8 text-center text-sm text-secondary">{w.empty}</p>
            ) : (
              (items ?? []).map(n => {
                const txt = noticeText(n.kind, n.params, lang)
                return (
                  <button
                    key={n.id}
                    type="button"
                    onClick={() => tap(n)}
                    className={`w-full text-left px-4 py-3 flex gap-3 hover:bg-surface-elevated transition-colors ${n.read ? '' : 'bg-brand/5'}`}
                  >
                    <span className={`mt-1.5 w-2 h-2 rounded-full flex-shrink-0 ${n.read ? 'bg-transparent' : 'bg-brand'}`} />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-baseline justify-between gap-2">
                        <span className="text-sm font-semibold text-primary">{txt.title}</span>
                        <span className="text-[11px] text-tertiary flex-shrink-0">{ago(n.createdAt, lang, w.now)}</span>
                      </span>
                      <span className="block text-xs text-secondary mt-0.5">{txt.body}</span>
                    </span>
                  </button>
                )
              })
            )}
          </div>
        </div>
      )}
    </div>
  )
}
