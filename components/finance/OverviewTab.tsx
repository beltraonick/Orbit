'use client'

import { useEffect, useState } from 'react'
import { Card } from '@/components/ui/Card'
import { SkeletonRows } from '@/components/ui/Skeleton'
import { useFt } from '@/lib/i18n/use-ft'
import { money } from '@/lib/i18n/dict/finance'
import { getFinanceOverview } from '@/app/actions/finance'
import { Stat } from './shared'

type Overview = NonNullable<Awaited<ReturnType<typeof getFinanceOverview>>>

export function OverviewTab({ go }: { go: (tab: string) => void }) {
  const { t } = useFt()
  const [data, setData] = useState<Overview | null>(null)
  useEffect(() => { getFinanceOverview().then(setData) }, [])

  if (!data) return <Card padding="none"><SkeletonRows /></Card>

  return (
    <div className="space-y-5">
      {!data.stripeReady && (
        <button onClick={() => go('setup')} className="w-full text-left bg-amber/5 border border-amber/20 rounded-card px-4 py-3 text-sm text-amber">
          {t('setupFirst')}
        </button>
      )}

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Stat label={t('toReceive')} value={money(data.toReceiveCents)} sub={`${data.openInvoices} ${t('openInvoices')}`} />
        <Stat label={t('received')} value={money(data.receivedCents)} sub={`${money(data.receivedMonthCents)} ${t('receivedThisMonth')}`} tone="green" />
        <Stat label={t('paidToCrew')} value={money(data.paidCrewCents)} />
        <Stat label={t('feesPaid')} value={money(data.feesCents)} />
      </div>

      <Card padding="none">
        <div className="px-5 py-4 border-b border-[var(--border)]">
          <h2 className="text-sm font-semibold text-primary">{t('profitByJob')}</h2>
          <p className="text-xs text-tertiary mt-0.5">{t('profitHint')}</p>
        </div>
        {data.projects.length === 0 ? (
          <p className="px-5 py-10 text-sm text-secondary text-center">{t('noJobsYet')}</p>
        ) : (
          <>
            {/* phone: one card per job */}
            <div className="md:hidden divide-y divide-[var(--border)]">
              {data.projects.map(p => (
                <div key={p.projectId} className="px-5 py-4">
                  <div className="flex items-baseline justify-between gap-3">
                    <p className="text-sm font-semibold text-primary truncate">{p.name}</p>
                    <p className={`text-sm font-bold ${p.profitCents >= 0 ? 'text-green' : 'text-danger'}`}>{money(p.profitCents)}</p>
                  </div>
                  <div className="grid grid-cols-2 gap-x-4 gap-y-1 mt-2 text-xs">
                    <span className="text-secondary">{t('contracted')}</span><span className="text-right text-primary">{money(p.contractedCents)}</span>
                    <span className="text-secondary">{t('received')}</span><span className="text-right text-primary">{money(p.receivedCents)}</span>
                    <span className="text-secondary">{t('toReceive')}</span><span className="text-right text-primary">{money(p.toReceiveCents)}</span>
                    <span className="text-secondary">{t('labor')}</span><span className="text-right text-primary">− {money(p.laborCents)}</span>
                    <span className="text-secondary">{t('expenses')}</span><span className="text-right text-primary">− {money(p.expensesCents)}</span>
                  </div>
                </div>
              ))}
            </div>
            {/* desktop: table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-xs text-secondary border-b border-[var(--border)]">
                    <th className="text-left font-medium px-5 py-2.5">{t('job')}</th>
                    <th className="text-right font-medium px-3 py-2.5">{t('contracted')}</th>
                    <th className="text-right font-medium px-3 py-2.5">{t('received')}</th>
                    <th className="text-right font-medium px-3 py-2.5">{t('toReceive')}</th>
                    <th className="text-right font-medium px-3 py-2.5">{t('labor')}</th>
                    <th className="text-right font-medium px-3 py-2.5">{t('expenses')}</th>
                    <th className="text-right font-medium px-5 py-2.5">{t('profit')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {data.projects.map(p => (
                    <tr key={p.projectId}>
                      <td className="px-5 py-3 text-primary font-medium">{p.name}</td>
                      <td className="px-3 py-3 text-right text-primary">{money(p.contractedCents)}</td>
                      <td className="px-3 py-3 text-right text-primary">{money(p.receivedCents)}</td>
                      <td className="px-3 py-3 text-right text-primary">{money(p.toReceiveCents)}</td>
                      <td className="px-3 py-3 text-right text-secondary">− {money(p.laborCents)}</td>
                      <td className="px-3 py-3 text-right text-secondary">− {money(p.expensesCents)}</td>
                      <td className={`px-5 py-3 text-right font-bold ${p.profitCents >= 0 ? 'text-green' : 'text-danger'}`}>{money(p.profitCents)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </Card>
    </div>
  )
}
