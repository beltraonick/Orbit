'use client'

import { useEffect, useRef } from 'react'

// Wraps the clock card on Home. Opened from a reminder (/home?clock=in or
// ?clock=out), it scrolls the clock button into view. Nothing pops up and
// nothing is pressed.
export function ClockFocus({ children }: { children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const p = new URLSearchParams(window.location.search).get('clock')
    if (p !== 'in' && p !== 'out') return
    ref.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    // Clean the address so a reload doesn't scroll again.
    window.history.replaceState(null, '', window.location.pathname)
  }, [])

  return <div id="clock" ref={ref}>{children}</div>
}
