'use client'

import { useEffect, useState } from 'react'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { copyText } from '@/lib/copy-text'
import { useFt } from '@/lib/i18n/use-ft'
import type { FinKey } from '@/lib/i18n/dict/finance'

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  useEffect(() => {
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = '' }
  }, [])
  return (
    <div className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-black/60 backdrop-blur-sm p-4" onClick={onClose}>
      <div
        className="bg-surface rounded-card border border-[var(--border)] w-full max-w-lg max-h-[85vh] overflow-y-auto overscroll-contain"
        style={{ marginBottom: 'var(--sab, 0px)' }}
        onClick={e => e.stopPropagation()}
      >
        <div className="p-6">
          <h2 className="text-base font-semibold text-primary mb-5">{title}</h2>
          {children}
        </div>
      </div>
    </div>
  )
}

const STATUS: Record<string, { key: FinKey; variant: 'gray' | 'blue' | 'green' | 'amber' | 'red' }> = {
  draft: { key: 'stDraft', variant: 'gray' },
  sent: { key: 'stSent', variant: 'blue' },
  signed: { key: 'stSigned', variant: 'green' },
  void: { key: 'stVoid', variant: 'gray' },
  processing: { key: 'stProcessing', variant: 'amber' },
  paid: { key: 'stPaid', variant: 'green' },
  failed: { key: 'stFailed', variant: 'red' },
  pending: { key: 'stPending', variant: 'amber' },
  funding: { key: 'stFunding', variant: 'amber' },
  canceled: { key: 'stCanceled', variant: 'gray' },
}

export function StatusBadge({ status }: { status: string }) {
  const { t } = useFt()
  const s = STATUS[status] ?? STATUS.draft
  return <Badge variant={s.variant}>{t(s.key)}</Badge>
}

/** Copy / share a link to send to a client or a worker. */
export function LinkActions({ url, title }: { url: string; title: string }) {
  const { t } = useFt()
  const [copied, setCopied] = useState(false)
  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function'
  return (
    <div className="flex items-center gap-3">
      <button
        type="button"
        className="text-xs font-medium text-brand hover:underline"
        onClick={async () => { if (await copyText(url)) { setCopied(true); setTimeout(() => setCopied(false), 1800) } }}
      >
        {copied ? t('linkCopied') : t('copyLink')}
      </button>
      {canShare && (
        <button type="button" className="text-xs font-medium text-brand hover:underline" onClick={() => navigator.share({ title, url }).catch(() => {})}>
          {t('share')}
        </button>
      )}
      <a href={url} target="_blank" rel="noreferrer" className="text-xs font-medium text-secondary hover:text-primary">{t('open')}</a>
    </div>
  )
}

/** Shown right after "Send to client": the ways to get the link to the client. */
export function SendLink({ url, title, text, email, onDone }: { url: string; title: string; text: string; email: string; onDone: () => void }) {
  const { t } = useFt()
  const [copied, setCopied] = useState(false)
  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function'
  const body = encodeURIComponent(`${text}\n${url}`)
  const way = 'flex items-center justify-center h-11 rounded-button border border-[var(--border)] bg-surface-elevated text-sm font-medium text-primary'
  return (
    <div className="space-y-4" data-testid="send-link">
      <p className="text-sm text-secondary">{t('linkReadySub')}</p>
      <p className="text-xs text-primary break-all rounded-input bg-surface-elevated border border-[var(--border)] px-4 py-3">{url}</p>
      {canShare ? (
        <Button className="w-full" onClick={() => navigator.share({ title, text, url }).catch(() => {})}>{t('share')}</Button>
      ) : (
        <Button className="w-full" onClick={async () => { if (await copyText(url)) setCopied(true) }}>{copied ? t('linkCopied') : t('copyLink')}</Button>
      )}
      <div className={`grid gap-3 ${canShare ? 'grid-cols-3' : 'grid-cols-2'}`}>
        {canShare && <button type="button" className={way} onClick={async () => { if (await copyText(url)) setCopied(true) }}>{copied ? t('linkCopied') : t('copyLink')}</button>}
        <a className={way} href={`sms:?&body=${body}`}>{t('byText')}</a>
        <a className={way} href={`mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(title)}&body=${body}`}>{t('byEmail')}</a>
      </div>
      <button type="button" className="w-full text-sm text-secondary" onClick={onDone}>{t('done')}</button>
    </div>
  )
}

export function Textarea(props: React.TextareaHTMLAttributes<HTMLTextAreaElement> & { label: string }) {
  const { label, ...rest } = props
  return (
    <div className="flex flex-col gap-1.5">
      <label className="text-sm font-medium text-secondary">{label}</label>
      <textarea
        className="w-full rounded-input bg-surface-elevated border border-[var(--border)] px-4 py-2.5 text-sm text-primary placeholder:text-tertiary focus:outline-none focus:ring-2 focus:ring-brand/40 focus:border-brand/60"
        rows={4}
        {...rest}
      />
    </div>
  )
}

export function Stat({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: 'green' | 'brand' }) {
  return (
    <div className="bg-surface rounded-card border border-[var(--border)] shadow-sm p-4">
      <p className="text-xs text-secondary">{label}</p>
      <p className={`text-xl md:text-2xl font-bold mt-1 ${tone === 'green' ? 'text-green' : 'text-primary'}`}>{value}</p>
      {sub && <p className="text-xs text-tertiary mt-0.5">{sub}</p>}
    </div>
  )
}
