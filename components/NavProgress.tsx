'use client'

import { useEffect, useRef, useState } from 'react'
import { usePathname } from 'next/navigation'

// Thin bar at the top that starts the instant a link is tapped and finishes
// when the new screen is in. Without it, a tap on a slow connection showed
// nothing for a second or two and the app felt frozen.
export function NavProgress() {
  const pathname = usePathname()
  const [width, setWidth] = useState(0)
  const [visible, setVisible] = useState(false)
  const timer = useRef<number | null>(null)
  const from = useRef<string>('')

  useEffect(() => {
    function onClick(e: MouseEvent) {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
      const a = (e.target as HTMLElement | null)?.closest?.('a') as HTMLAnchorElement | null
      if (!a || !a.href || a.target === '_blank' || a.hasAttribute('download')) return
      let url: URL
      try { url = new URL(a.href) } catch { return }
      if (url.origin !== window.location.origin || url.pathname.startsWith('/api/')) return
      if (url.pathname === window.location.pathname && url.search === window.location.search) return
      from.current = window.location.pathname + window.location.search
      setVisible(true)
      setWidth(12)
      if (timer.current) window.clearInterval(timer.current)
      // Creep towards 90% while waiting; never looks stuck.
      timer.current = window.setInterval(() => setWidth(w => (w < 90 ? w + (90 - w) * 0.12 : w)), 120)
    }
    document.addEventListener('click', onClick, true)
    return () => document.removeEventListener('click', onClick, true)
  }, [])

  useEffect(() => {
    if (!visible) return
    if (timer.current) window.clearInterval(timer.current)
    setWidth(100)
    const t = window.setTimeout(() => { setVisible(false); setWidth(0) }, 250)
    return () => window.clearTimeout(t)
    // Finish when the screen changed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname])

  // Safety: never leave the bar up.
  useEffect(() => {
    if (!visible) return
    const t = window.setTimeout(() => { setVisible(false); setWidth(0); if (timer.current) window.clearInterval(timer.current) }, 15000)
    return () => window.clearTimeout(t)
  }, [visible])

  if (!visible) return null
  return (
    <div
      aria-hidden
      className="fixed left-0 top-0 z-[200] h-[3px] bg-brand transition-[width] duration-150 ease-out pointer-events-none"
      style={{ width: `${width}%`, top: 'var(--sat)', boxShadow: '0 0 8px rgba(193,18,31,.6)' }}
    />
  )
}
