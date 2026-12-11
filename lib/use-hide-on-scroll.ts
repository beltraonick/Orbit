'use client'

import { useEffect, useState } from 'react'

// Bottom bar like Instagram: scrolling down hides it, a small scroll up (or
// reaching the top) brings it back. Works for the page itself and for the
// company panel's inner scroll area.
export function useHideOnScroll(): boolean {
  const [hidden, setHidden] = useState(false)
  useEffect(() => {
    const last = new WeakMap<EventTarget, number>()
    let lastDoc = 0
    function onScroll(e: Event) {
      const t = e.target as (HTMLElement | Document)
      const el = t instanceof Document ? (t.scrollingElement as HTMLElement | null) : (t as HTMLElement)
      if (!el) return
      // Only the main vertical scroll areas, not sideways tab strips or sheets.
      if (!(t instanceof Document) && el.tagName !== 'MAIN' && el.tagName !== 'BODY') return
      const y = el.scrollTop
      const prev = t instanceof Document ? lastDoc : (last.get(el) ?? 0)
      const dy = y - prev
      if (y < 40) setHidden(false)
      else if (dy > 8) setHidden(true)
      else if (dy < -6) setHidden(false)
      if (Math.abs(dy) > 6 || y < 40) {
        if (t instanceof Document) lastDoc = y
        else last.set(el, y)
      }
    }
    document.addEventListener('scroll', onScroll, { capture: true, passive: true })
    return () => document.removeEventListener('scroll', onScroll, { capture: true })
  }, [])
  return hidden
}
