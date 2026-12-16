'use client'

import { useEffect, useState } from 'react'
import { Card } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { Badge } from '@/components/ui/Badge'
import { useFt } from '@/lib/i18n/use-ft'
import { money, fmtDate } from '@/lib/i18n/dict/finance'
import { getMyPayouts, startMyOnboarding } from '@/app/actions/finance'

// Employee › Pay: add a bank account once and receive crew payments
// straight into it. Only shown when Finance is on for the company.
export function ReceiveCard() {
  const { t, locale } = useFt()
  const [data, setData] = useState<Awaited<ReturnType<typeof getMyPayouts>>>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => { getMyPayouts().then(setData) }, [])
  if (!data) return null

  async function go() {
    setError('')
    setBusy(true)
    const res = await startMyOnboarding()
    if ('error' in res) { setBusy(false); return setError(t(res.error)) }
    window.location.href = res.url
  }

  return (
    <Card padding="none" className="mb-6">
      <div className="px-5 py-4 border-b border-[var(--border)] flex items-center justify-between gap-3">
        <h2 className="text-sm font-semibold text-primary">{t('receiveCardTitle')}</h2>
        {data.bank === 'ready' ? <Badge variant="green">{t('bankReady')}</Badge> : data.bank === 'pending' ? <Badge variant="amber">{t('stPending')}</Badge> : <Badge variant="gray">{t('bankMissing')}</Badge>}
      </div>
      <div className="px-5 py-4 space-y-3">
        {data.bank === 'ready' ? (
          <p className="text-sm text-primary" data-testid="emp-bank-ready">{t('bankConnected')}</p>
        ) : (
          <>
            <p className="text-sm text-secondary">{data.bank === 'pending' ? t('bankChecking') : t('receiveIntro')}</p>
            {data.configured && (
              <Button className="w-full" loading={busy} onClick={go} data-testid="emp-add-bank">{data.bank === 'pending' ? t('continueSetup') : t('addBank')}</Button>
            )}
            {error && <p className="text-sm text-danger">{error}</p>}
          </>
        )}
      </div>
      {data.items.length > 0 && (
        <div className="border-t border-[var(--border)]">
          <p className="px-5 pt-3 text-xs font-medium text-secondary">{t('myPayments')}</p>
          <div className="divide-y divide-[var(--border)]">
            {data.items.map(i => {
              const b = i.batch as unknown as { period_start: string | null; period_end: string | null } | null
              return (
                <div key={i.id as string} className="px-5 py-3 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm text-primary">{b?.period_start ? `${fmtDate(b.period_start, locale)} – ${fmtDate(b.period_end, locale)}` : ''}</p>
                    <p className="text-xs text-secondary">{t('invoicePaidOn', { date: fmtDate(i.paid_at as string, locale) })}</p>
                  </div>
                  <span className="text-sm font-bold text-primary">{money(Number(i.amount_cents))}</span>
                </div>
              )
            })}
          </div>
        </div>
      )}
    </Card>
  )
}
