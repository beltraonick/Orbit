'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { usePathname } from 'next/navigation'
import { useTranslation } from '@/lib/i18n/LocaleContext'

// "Report a problem" for every panel (company, employee, client, owner).
// Opens by shaking the phone twice (like Instagram), the floating button on
// computers, or anything that fires window event 'orbit:report-bug' (menus,
// Profile). Takes a screenshot of the screen first, then the person writes
// what happened. Sends to /api/bug-report. Changes no company data.

export const REPORT_BUG_EVENT = 'orbit:report-bug'
export function openBugReport() {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(REPORT_BUG_EVENT))
}

type MotionPermission = { requestPermission?: () => Promise<'granted' | 'denied'> }

export function BugReporter() {
  const { t } = useTranslation()
  const pathname = usePathname()
  const [open, setOpen] = useState(false)
  const [shot, setShot] = useState<string | null>(null)
  const [message, setMessage] = useState('')
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle')
  const busy = useRef(false)
  // iPhone keyboard: the visible area above it (null = no keyboard).
  const [kb, setKb] = useState<{ top: number; height: number } | null>(null)

  useEffect(() => {
    const vv = window.visualViewport
    if (!open || !vv) { setKb(null); return }
    const update = () => {
      const keyboardUp = window.innerHeight - vv.height > 120
      setKb(keyboardUp ? { top: vv.offsetTop, height: vv.height } : null)
    }
    update()
    vv.addEventListener('resize', update)
    vv.addEventListener('scroll', update)
    return () => { vv.removeEventListener('resize', update); vv.removeEventListener('scroll', update) }
  }, [open])

  const start = useCallback(async () => {
    if (busy.current || open) return
    busy.current = true
    // Close the keyboard first, so the report and its picture show the screen.
    try { (document.activeElement as HTMLElement | null)?.blur?.() } catch { /* ignore */ }
    let img: string | null = null
    try {
      const html2canvas = (await import('html2canvas')).default
      // Never keep the person waiting on the picture: after 2.5 s the
      // report opens without it.
      const canvas = await Promise.race([html2canvas(document.body, {
        logging: false,
        useCORS: true,
        scale: Math.min(1, 900 / Math.max(window.innerWidth, 1)),
        x: window.scrollX,
        y: window.scrollY,
        width: window.innerWidth,
        height: window.innerHeight,
        // The picture tool can't draw gradient text (the name in the top
        // bar came out as a coloured box): in the copy it draws, the name
        // gets a plain colour. The real screen is not touched.
        onclone: (doc: Document) => {
          const dark = doc.documentElement.classList.contains('dark')
          doc.querySelectorAll<HTMLElement>('.name-gradient').forEach(el => {
            el.style.backgroundImage = 'none'
            el.style.color = dark ? '#ffffff' : '#111113'
            el.style.setProperty('-webkit-text-fill-color', dark ? '#ffffff' : '#111113')
          })
        },
      }), new Promise<null>(r => setTimeout(() => r(null), 2500))])
      img = canvas ? canvas.toDataURL('image/jpeg', 0.6) : null
    } catch {
      img = null // the report still goes without a picture
    }
    setShot(img)
    setMessage('')
    setState('idle')
    setOpen(true)
    busy.current = false
  }, [open])

  // Menus / Profile open it through a window event.
  useEffect(() => {
    const h = () => { void start() }
    window.addEventListener(REPORT_BUG_EVENT, h)
    return () => window.removeEventListener(REPORT_BUG_EVENT, h)
  }, [start])

  // Shake the phone (two shakes within ~2 s): how much stronger than
  // gravity the phone is being moved.
  useEffect(() => {
    if (typeof window === 'undefined' || !('ontouchstart' in window)) return
    const G = 9.81
    let peaks: number[] = []
    let lastPeak = 0
    let listening = false
    let maxForce = 0
    let events = 0
    let reported = false
    const diag = (what: string) => {
      try { void fetch('/api/track', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ path: '/__diag/shake-' + what }), keepalive: true }) } catch { /* ignore */ }
    }
    function onMotion(e: DeviceMotionEvent) {
      const a = e.accelerationIncludingGravity
      if (!a || a.x == null || a.y == null || a.z == null) return
      events++
      const force = Math.abs(Math.sqrt(a.x * a.x + a.y * a.y + a.z * a.z) - G)
      if (force > maxForce) maxForce = force
      const now = Date.now()
      // Two real shakes ("1, 2"): one shake's back-and-forth happens within
      // ~0.4 s and counts once, so a single shake or a normal move never opens
      // it. Normal handling stays under ~6; a shake reaches 20+.
      if (force > 9 && now - lastPeak > 400) {
        lastPeak = now
        peaks = [...peaks.filter(t => now - t < 2000), now]
        if (peaks.length >= 2) { peaks = []; diag('opened-' + Math.round(maxForce)); void start() }
      }
    }
    function listen() {
      if (listening) return
      listening = true
      window.addEventListener('devicemotion', onMotion)
    }
    // One line in the server log per app open, so a phone where shaking
    // doesn't work can be diagnosed: sensor on? events arriving? how strong?
    const t = window.setTimeout(() => {
      if (reported) return
      reported = true
      diag(`status-listening:${listening}-events:${events}-max:${Math.round(maxForce)}`)
    }, 20000)
    const DM = window.DeviceMotionEvent as unknown as MotionPermission | undefined
    const needsAsk = !!DM && typeof DM.requestPermission === 'function'
    // iPhone: motion needs permission, asked once per app open. The Orbit
    // app grants it by itself; Safari shows a prompt. Asking needs a tap.
    function ask() {
      DM?.requestPermission?.()
        .then(r => { if (r === 'granted') listen(); else diag('perm-' + r) })
        .catch(err => diag('perm-error-' + String((err as Error)?.name ?? err).slice(0, 40)))
    }
    let asks = 0
    function onTap() {
      if (listening || asks >= 3) return
      asks++
      ask()
    }
    if (needsAsk) {
      window.addEventListener('touchend', onTap)
      window.addEventListener('click', onTap)
    } else {
      listen()
    }
    return () => {
      window.clearTimeout(t)
      window.removeEventListener('devicemotion', onMotion)
      window.removeEventListener('touchend', onTap)
      window.removeEventListener('click', onTap)
    }
  }, [start])

  async function send() {
    if (!message.trim() || state === 'sending') return
    setState('sending')
    try {
      const res = await fetch('/api/bug-report', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message,
          screenshot: shot,
          path: pathname,
          version: (process.env.NEXT_PUBLIC_BUILD_ID ?? 'dev').slice(0, 7),
        }),
      })
      setState(res.ok ? 'sent' : 'error')
    } catch {
      setState('error')
    }
  }

  return (
    <>
      {/* Computers: small button in the corner. Phones: shake twice. */}
      <button
        type="button"
        onClick={() => void start()}
        data-html2canvas-ignore
        className="hidden md:flex fixed bottom-4 right-4 z-30 items-center gap-1.5 px-3 py-2 rounded-full bg-surface border border-[var(--border)] shadow-sm text-xs font-medium text-secondary hover:text-primary transition-colors print:hidden"
      >
        <svg viewBox="0 0 20 20" fill="currentColor" className="w-4 h-4">
          <path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-8-5a.75.75 0 01.75.75v4.5a.75.75 0 01-1.5 0v-4.5A.75.75 0 0110 5zm0 10a1 1 0 100-2 1 1 0 000 2z" clipRule="evenodd" />
        </svg>
        {t('common.report.button')}
      </button>

      {open && (
        <div
          data-html2canvas-ignore
          className="fixed inset-x-0 z-[130] flex items-end md:items-center justify-center p-4 bg-black/50"
          style={kb
            // Keyboard open: sit right above it, inside what is visible.
            ? { top: kb.top, height: kb.height, paddingTop: 12, paddingBottom: 12 }
            : { top: 0, bottom: 0, paddingTop: 'calc(16px + var(--sat))', paddingBottom: 'calc(16px + var(--sab))' }}
          // Tap outside the window closes it (Cancel still works too).
          onClick={() => { if (state !== 'sending') setOpen(false) }}
        >
          <div className="bg-[var(--surface)] rounded-card w-full max-w-md shadow-xl p-5 space-y-4 max-h-full overflow-y-auto" onClick={e => e.stopPropagation()}>
            {state === 'sent' ? (
              <>
                <h2 className="text-base font-semibold text-primary">{t('common.report.thanksTitle')}</h2>
                <p className="text-sm text-secondary">{t('common.report.thanksBody')}</p>
                <button onClick={() => setOpen(false)} className="w-full px-4 py-2.5 text-sm rounded-button bg-brand text-white font-medium">OK</button>
              </>
            ) : (
              <>
                <div>
                  <h2 className="text-base font-semibold text-primary">{t('common.report.title')}</h2>
                  <p className="text-xs text-secondary mt-1">{t('common.report.subtitle')}</p>
                </div>
                {shot && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={shot} alt="" className={['w-full object-contain rounded-input border border-[var(--border)] bg-surface-elevated', kb ? 'max-h-24' : 'max-h-56'].join(' ')} />
                )}
                <textarea
                  value={message}
                  onChange={e => setMessage(e.target.value)}
                  placeholder={t('common.report.placeholder')}
                  rows={4}
                  maxLength={4000}
                  className="w-full px-3 py-2 text-sm rounded-button border border-[var(--border)] bg-[var(--surface)] text-primary focus:outline-none focus:ring-2 focus:ring-brand/40"
                />
                {state === 'error' && <p className="text-xs text-danger">{t('common.report.error')}</p>}
                <div className="flex gap-3">
                  <button onClick={() => setOpen(false)} className="flex-1 px-4 py-2.5 text-sm rounded-button border border-[var(--border)] text-secondary">
                    {t('common.cancel')}
                  </button>
                  <button
                    onClick={send}
                    disabled={!message.trim() || state === 'sending'}
                    className={['flex-1 px-4 py-2.5 text-sm rounded-button font-medium', message.trim()
                      ? 'bg-brand text-white disabled:opacity-60'
                      // Nothing written yet: neutral grey, not a faded red.
                      : 'bg-surface-elevated text-tertiary border border-[var(--border)]'].join(' ')}
                  >
                    {state === 'sending' ? t('common.report.sending') : t('common.report.send')}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </>
  )
}
