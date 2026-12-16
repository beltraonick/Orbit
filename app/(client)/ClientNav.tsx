'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useTranslation } from '@/lib/i18n/LocaleContext'
import { useFt } from '@/lib/i18n/use-ft'

export function ClientNav({ financeEnabled = false }: { financeEnabled?: boolean }) {
  const pathname = usePathname()
  const { t } = useTranslation()
  const { t: ftx } = useFt()

  const TABS = [
    { label: t('common.nav.overview'), href: '/client' },
    { label: t('common.nav.changeOrders'), href: '/client/change-orders' },
    // Finance only shows when it is turned on for this company (ORBIT_PAYMENTS).
    ...(financeEnabled ? [{ label: ftx('clientNav'), href: '/client/finance' }] : []),
  ]

  return (
    <nav className={`flex gap-1 px-4 border-b border-[var(--border)] bg-surface${financeEnabled ? ' overflow-x-auto whitespace-nowrap' : ''}`}>
      {TABS.map(tab => {
        const active = pathname === tab.href
        return (
          <Link
            key={tab.href}
            href={tab.href}
            className={[
              'px-3 py-3 text-sm font-medium border-b-2 transition-colors duration-150',
              active
                ? 'border-brand text-primary'
                : 'border-transparent text-secondary hover:text-primary',
            ].join(' ')}
          >
            {tab.label}
          </Link>
        )
      })}
    </nav>
  )
}
