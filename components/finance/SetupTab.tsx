'use client'

import { useCallback, useEffect, useState } from 'react'
import { Card } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { Badge } from '@/components/ui/Badge'
import { SkeletonRows } from '@/components/ui/Skeleton'
import { useFt } from '@/lib/i18n/use-ft'
import { getSetup, startCompanyOnboarding, companyDashboardUrl } from '@/app/actions/finance'

export function SetupTab() {
  const { t } = useFt()
  const [s, setS] = useState<Awaited<ReturnType<typeof getSetup>>>(null)
  const [loaded, setLoaded] = useState(false)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const load = useCallback(() => getSetup().then(r => { setS(r); setLoaded(true) }), [])
  useEffect(() => { load() }, [load])

  if (!loaded || !s) return <Card padding="none"><SkeletonRows /></Card>

  async function go(kind: 'onboard' | 'dash') {
    setError('')
    setBusy(kind)
    const res = kind === 'onboard' ? await startCompanyOnboarding() : await companyDashboardUrl()
    if ('error' in res) { setBusy(''); return setError(t(res.error)) }
    window.location.href = res.url
  }

  return (
    <div className="grid md:grid-cols-2 gap-4 items-start">
      <Card>
        <div className="flex items-center justify-between gap-3 mb-3">
          <h2 className="text-base font-semibold text-primary">{t('setupTitle')}</h2>
          {s.ready ? <Badge variant="green">{t('stripeReady')}</Badge> : s.started ? <Badge variant="amber">{t('stripePending')}</Badge> : <Badge variant="gray">{t('stripeNotStarted')}</Badge>}
        </div>
        <p className="text-sm text-secondary mb-5">{t('setupIntro')}</p>
        {!s.configured ? (
          <p className="text-sm text-danger">{t('notConfigured')}</p>
        ) : s.ready ? (
          <div className="flex flex-col sm:flex-row gap-3">
            <Button variant="secondary" loading={busy === 'dash'} onClick={() => go('dash')}>{t('openStripeDashboard')}</Button>
          </div>
        ) : (
          <div className="flex flex-col sm:flex-row gap-3">
            <Button loading={busy === 'onboard'} onClick={() => go('onboard')} data-testid="connect-stripe">{s.started ? t('continueSetup') : t('connectStripe')}</Button>
            {s.started && <Button variant="ghost" onClick={load}>{t('refreshStatus')}</Button>}
          </div>
        )}
        {error && <p className="text-sm text-danger mt-3">{error}</p>}
      </Card>
      <Card>
        <h2 className="text-base font-semibold text-primary mb-3">{t('feesTitle')}</h2>
        <ul className="space-y-2 text-sm text-primary">
          <li>{t('feesBank')}</li>
          <li>{t('feesCard')}</li>
          <li>{t('feesCrew')}</li>
        </ul>
        <p className="text-xs text-tertiary mt-4">{t('feesNote')}</p>
      </Card>
    </div>
  )
}
