'use client'

import { useSearchParams, useRouter } from 'next/navigation'
import { useFt } from '@/lib/i18n/use-ft'
import type { FinKey } from '@/lib/i18n/dict/finance'
import { OverviewTab } from './OverviewTab'
import { ContractsTab } from './ContractsTab'
import { InvoicesTab } from './InvoicesTab'
import { PayCrewTab } from './PayCrewTab'
import { SetupTab } from './SetupTab'

const TABS: { id: string; key: FinKey }[] = [
  { id: 'overview', key: 'tabOverview' },
  { id: 'contracts', key: 'tabContracts' },
  { id: 'invoices', key: 'tabInvoices' },
  { id: 'pay', key: 'tabPayCrew' },
  { id: 'setup', key: 'tabSetup' },
]

export function FinanceApp() {
  const { t } = useFt()
  const params = useSearchParams()
  const router = useRouter()
  const tab = TABS.some(x => x.id === params.get('tab')) ? (params.get('tab') as string) : 'overview'
  const go = (id: string) => router.replace(`/admin/finance?tab=${id}`, { scroll: false })

  return (
    <div className="p-4 md:p-8 max-w-[1200px]">
      <div className="mb-5">
        <h1 className="text-xl md:text-2xl font-bold text-primary tracking-tight">{t('title')}</h1>
        <p className="text-sm text-secondary mt-1">{t('subtitle')}</p>
      </div>

      <div className="-mx-4 px-4 md:mx-0 md:px-0 mb-5 overflow-x-auto">
        <div className="inline-flex gap-1 p-1 rounded-button bg-surface-elevated border border-[var(--border)]">
          {TABS.map(x => (
            <button
              key={x.id}
              onClick={() => go(x.id)}
              className={[
                'px-2.5 md:px-4 h-9 rounded-button text-[13px] md:text-sm font-medium whitespace-nowrap transition-colors',
                tab === x.id ? 'bg-surface text-primary shadow-sm' : 'text-secondary hover:text-primary',
              ].join(' ')}
              data-testid={`tab-${x.id}`}
            >
              {t(x.key)}
            </button>
          ))}
        </div>
      </div>

      {tab === 'overview' && <OverviewTab go={go} />}
      {tab === 'contracts' && <ContractsTab />}
      {tab === 'invoices' && <InvoicesTab />}
      {tab === 'pay' && <PayCrewTab />}
      {tab === 'setup' && <SetupTab />}
    </div>
  )
}
