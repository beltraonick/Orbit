'use client'

import { useEffect, useRef } from 'react'
import { usePathname } from 'next/navigation'

// Tells the server which screen was opened (screen name only, ids replaced
// by ":id"), for the owner's "most used screens" view. Fire-and-forget.
export function PageTracker() {
  const pathname = usePathname()
  const last = useRef('')
  useEffect(() => {
    const path = (pathname || '/').replace(/\/[0-9a-f]{8}-[0-9a-f-]{27,}/gi, '/:id').replace(/\/\d+(?=\/|$)/g, '/:id')
    if (path === last.current) return
    last.current = path
    fetch('/api/track', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path }),
      keepalive: true,
    }).catch(() => {})
  }, [pathname])
  return null
}
