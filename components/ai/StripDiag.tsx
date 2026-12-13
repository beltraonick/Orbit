'use client'

import { useEffect } from 'react'

// Invisible recorder for the Orbit AI screen in the iPhone app, only for the
// owner's test account (flag set by components/admin/Sidebar.tsx). It changes
// nothing on screen: it only writes the phone's screen measurements to the
// server log (/api/track → "[diag]") when the AI screen opens, when the text
// box gets the cursor, when the chat scrolls, and after leaving the screen,
// to find out why the bottom strip turns dark around this screen.
const MAX_EVENTS = 60

export function measure(event: string) {
  try {
    const w = window as unknown as { __orbitDiag?: boolean; __orbitDiagN?: number }
    if (!w.__orbitDiag) return
    const d = document.documentElement
    if (!d.classList.contains('cap-inset') && !d.classList.contains('cap-full')) return
    w.__orbitDiagN = (w.__orbitDiagN ?? 0) + 1
    if (w.__orbitDiagN > MAX_EVENTS) return
    const probe = document.createElement('div')
    probe.style.cssText = 'position:fixed;top:0;left:0;width:1px;visibility:hidden;pointer-events:none;padding-top:env(safe-area-inset-top);padding-bottom:env(safe-area-inset-bottom)'
    document.body.appendChild(probe)
    const cs = getComputedStyle(probe)
    const root = getComputedStyle(d)
    const vv = window.visualViewport
    const ae = document.activeElement as HTMLElement | null
    const q = [
      'e=' + event,
      'p=' + location.pathname.replace('/admin/', ''),
      'ih=' + window.innerHeight,
      'vvh=' + Math.round(vv?.height ?? -1),
      'vvt=' + Math.round(vv?.offsetTop ?? -1),
      'et=' + parseFloat(cs.paddingTop),
      'eb=' + parseFloat(cs.paddingBottom),
      'sat=' + (root.getPropertyValue('--sat').trim() || '-'),
      'sab=' + (root.getPropertyValue('--sab').trim() || '-'),
      'sy=' + Math.round(window.scrollY),
      'ae=' + (ae?.tagName ?? '-').toLowerCase(),
      'th=' + (d.classList.contains('dark') ? 'd' : 'l'),
    ].join('&')
    probe.remove()
    void fetch('/api/track', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ path: '/__diag/ai?' + q }), keepalive: true })
  } catch { /* never affects the app */ }
}

export function StripDiag() {
  useEffect(() => {
    measure('open')
    const timers = [300, 1200, 3000].map(ms => window.setTimeout(() => measure('open+' + ms), ms))
    const onFocusIn = () => { measure('focusin'); window.setTimeout(() => measure('focusin+800'), 800) }
    const onFocusOut = () => { window.setTimeout(() => measure('focusout+800'), 800) }
    const onResize = () => measure('resize')
    document.addEventListener('focusin', onFocusIn)
    document.addEventListener('focusout', onFocusOut)
    window.addEventListener('resize', onResize)
    return () => {
      timers.forEach(clearTimeout)
      document.removeEventListener('focusin', onFocusIn)
      document.removeEventListener('focusout', onFocusOut)
      window.removeEventListener('resize', onResize)
      // After leaving the AI screen: how the next screen ends up.
      measure('leave')
      ;[500, 1500, 4000].forEach(ms => window.setTimeout(() => measure('leave+' + ms), ms))
    }
  }, [])
  return null
}
