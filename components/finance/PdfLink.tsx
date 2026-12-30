'use client'

import { useState } from 'react'
import { isIOSApp, saveFile } from '@/lib/save-file'
import { ft, type FinLocale } from '@/lib/i18n/dict/finance'

/** A normal download link. Inside the iPhone app downloads do nothing, so there the file goes to the share sheet. */
export function PdfLink({ href, fileName, locale }: { href: string; fileName: string; locale: FinLocale }) {
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  return (
    <div>
      <a
        href={href}
        data-testid="invoice-pdf"
        className="flex items-center justify-center h-12 rounded-button border border-[var(--border)] bg-surface text-sm font-medium text-primary"
        onClick={async e => {
          if (!isIOSApp()) return
          e.preventDefault()
          if (busy) return
          setBusy(true)
          setFailed(false)
          try {
            const res = await fetch(href)
            if (!res.ok) throw new Error(String(res.status))
            await saveFile(await res.blob(), fileName, 'application/pdf')
          } catch {
            setFailed(true)
          } finally {
            setBusy(false)
          }
        }}
      >
        {busy ? '…' : ft(locale, 'docDownload')}
      </a>
      {failed && <p className="text-sm text-danger text-center mt-2">{ft(locale, 'errGeneric')}</p>}
    </div>
  )
}
