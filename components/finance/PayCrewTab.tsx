'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { Card } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { Select } from '@/components/ui/Select'
import { Badge } from '@/components/ui/Badge'
import { SkeletonRows } from '@/components/ui/Skeleton'
import { askConfirm } from '@/lib/confirm'
import { copyText } from '@/lib/copy-text'
import { useFt } from '@/lib/i18n/use-ft'
import { money, fmtDate } from '@/lib/i18n/dict/finance'
import {
  listPayPeriods, previewPayout, createPayout, cancelPayout, retryPayout, continuePayoutUrl, personBankLink, payoutFee,
  type PayoutPerson,
} from '@/app/actions/finance'
import { StatusBadge } from './shared'

type Periods = NonNullable<Awaited<ReturnType<typeof listPayPeriods>>>

export function PayCrewTab() {
  const { t, locale } = useFt()
  const [data, setData] = useState<Periods | null>(null)
  const [periodId, setPeriodId] = useState('')
  const [people, setPeople] = useState<PayoutPerson[] | null>(null)
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [fee, setFee] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [copiedKey, setCopiedKey] = useState('')

  const load = useCallback(() => listPayPeriods().then(d => {
    setData(d)
    if (d && d.periods.length && !periodId) setPeriodId(d.periods[0].id as string)
  }), [periodId])
  useEffect(() => { load() }, [load])

  const loadPeople = useCallback(() => {
    if (!periodId) return
    setPeople(null)
    previewPayout(periodId).then(r => {
      const list = r?.people ?? []
      setPeople(list)
      setPicked(new Set(list.filter(p => p.bank === 'ready' && p.state === 'open').map(p => p.key)))
    })
  }, [periodId])
  useEffect(() => { loadPeople() }, [loadPeople])

  const chosen = useMemo(() => (people ?? []).filter(p => picked.has(p.key)), [people, picked])
  const total = chosen.reduce((s, p) => s + p.amountCents, 0)
  useEffect(() => { payoutFee(total, chosen.length).then(setFee) }, [total, chosen.length])

  if (!data) return <Card padding="none"><SkeletonRows /></Card>

  const fmtPeriod = (s: string, e: string) => `${fmtDate(s, locale)} – ${fmtDate(e, locale)}`

  async function pay() {
    setError('')
    setBusy(true)
    const res = await createPayout(periodId, chosen.map(p => p.key))
    if ('error' in res) { setBusy(false); return setError(t(res.error)) }
    window.location.href = res.url
  }

  async function bankLink(p: PayoutPerson) {
    const res = await personBankLink(p.personType, p.personId, p.name)
    if ('error' in res) return setError(t(res.error))
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      navigator.share({ title: t('getPaidTitle'), url: res.url }).catch(() => {})
    } else if (await copyText(res.url)) {
      setCopiedKey(p.key)
      setTimeout(() => setCopiedKey(''), 1800)
    }
    loadPeople()
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-secondary">{t('payCrewIntro')}</p>
      {data.periods.length === 0 ? (
        <Card><p className="text-sm text-secondary text-center py-6">{t('noPeriods')}</p></Card>
      ) : (
        <>
          <div className="max-w-sm">
            <Select
              label={t('choosePeriod')}
              options={data.periods.map(p => ({ value: p.id as string, label: fmtPeriod(p.period_start as string, p.period_end as string) }))}
              value={periodId}
              onChange={e => setPeriodId(e.target.value)}
            />
          </div>
          <Card padding="none">
            {!people ? <SkeletonRows /> : people.length === 0 ? (
              <p className="px-5 py-10 text-sm text-secondary text-center">{t('nothingToPay')}</p>
            ) : (
              <div className="divide-y divide-[var(--border)]">
                {people.map(p => {
                  const can = p.bank === 'ready' && p.state === 'open'
                  return (
                    <label key={p.key} className={`flex items-center gap-3 px-5 py-3.5 ${can ? 'cursor-pointer' : ''}`} data-testid="payout-person">
                      <input
                        type="checkbox"
                        className="w-5 h-5 accent-[rgb(var(--color-brand))]"
                        disabled={!can}
                        checked={picked.has(p.key)}
                        onChange={e => setPicked(s => { const n = new Set(s); if (e.target.checked) n.add(p.key); else n.delete(p.key); return n })}
                      />
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-primary truncate">{p.name}</p>
                        <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                          {p.state === 'paid' ? <Badge variant="green">{t('alreadyPaid')}</Badge>
                            : p.state === 'in_progress' ? <Badge variant="amber">{t('inProgress')}</Badge>
                            : p.bank === 'ready' ? <Badge variant="green">{t('bankReady')}</Badge>
                            : p.bank === 'pending' ? <Badge variant="amber">{t('bankChecking').split('.')[0]}</Badge>
                            : <Badge variant="gray">{t('bankMissing')}</Badge>}
                          {p.bank !== 'ready' && p.state === 'open' && (
                            <button type="button" className="text-xs text-brand font-medium" onClick={e => { e.preventDefault(); bankLink(p) }} data-testid="bank-link">
                              {copiedKey === p.key ? t('linkCopied') : t('sendBankLink')}
                            </button>
                          )}
                        </div>
                      </div>
                      <span className="text-sm font-semibold text-primary">{money(p.amountCents)}</span>
                    </label>
                  )
                })}
              </div>
            )}
          </Card>
          {people && people.some(p => p.state === 'open') && (
            <Card>
              <p className="text-xs text-tertiary mb-3">{t('payCrewOnlyReady')}</p>
              {chosen.length > 0 && <p className="text-sm text-secondary mb-3">{t('feeLine', { fee: money(fee), total: money(total + fee) })}</p>}
              {people.some(p => p.state === 'open' && p.bank === 'ready') && (
                <>
                  <Button className="w-full" size="lg" disabled={chosen.length === 0 || !data.configured} loading={busy} onClick={pay} data-testid="pay-crew">
                    {chosen.length === 1 ? t('payOnePerson', { total: money(total) }) : t('payNPeople', { n: chosen.length, total: money(total) })}
                  </Button>
                  <p className="text-xs text-tertiary mt-3">{t('bankDebitNote')}</p>
                </>
              )}
              {!data.configured && <p className="text-xs text-danger mt-2">{t('notConfigured')}</p>}
              {error && <p className="text-sm text-danger mt-2">{error}</p>}
            </Card>
          )}
        </>
      )}

      {data.batches.length > 0 && (
        <Card padding="none">
          <div className="px-5 py-4 border-b border-[var(--border)]"><h2 className="text-sm font-semibold text-primary">{t('history')}</h2></div>
          <div className="divide-y divide-[var(--border)]">
            {data.batches.map(b => {
              const items = (b.items as { id: string; person_name: string; amount_cents: number; status: string; error: string | null }[]) ?? []
              const paid = items.filter(i => i.status === 'paid').length
              const failed = items.some(i => i.status === 'failed')
              return (
                <div key={b.id as string} className="px-5 py-4" data-testid="batch-row">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="text-sm font-medium text-primary">{b.period_start ? fmtPeriod(b.period_start as string, b.period_end as string) : '—'}</p>
                        <StatusBadge status={b.status as string} />
                      </div>
                      <p className="text-xs text-secondary mt-0.5">{t('peoplePaid', { paid, n: items.length })} · {t('feesPaid')} {money(Number(b.fee_cents))}</p>
                    </div>
                    <p className="text-sm font-semibold text-primary">{money(Number(b.total_cents))}</p>
                  </div>
                  <div className="mt-2 space-y-1">
                    {items.map(i => (
                      <div key={i.id} className="flex items-center justify-between text-xs">
                        <span className="text-secondary truncate">{i.person_name}</span>
                        <span className="flex items-center gap-2"><span className="text-primary">{money(Number(i.amount_cents))}</span><StatusBadge status={i.status} /></span>
                      </div>
                    ))}
                  </div>
                  <div className="flex gap-4 mt-3">
                    {b.status === 'funding' && (
                      <>
                        <button className="text-xs text-brand font-medium" onClick={async () => { const r = await continuePayoutUrl(b.id as string); if ('url' in r) window.location.href = r.url; else setError(t(r.error)) }}>{t('continuePay')}</button>
                        <button className="text-xs text-tertiary hover:text-danger" onClick={async () => { if (!(await askConfirm(t('confirmCancelPayout'), { danger: true }))) return; await cancelPayout(b.id as string); load(); loadPeople() }}>{t('cancelPayment')}</button>
                      </>
                    )}
                    {b.status === 'paid' && failed && (
                      <button className="text-xs text-brand font-medium" onClick={async () => { await retryPayout(b.id as string); load() }}>{t('retryTransfers')}</button>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        </Card>
      )}
    </div>
  )
}
