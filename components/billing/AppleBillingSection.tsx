'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { ComparePlansButton } from '@/components/plans/PlanUpgrade'
import { Card } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { Badge } from '@/components/ui/Badge'
import { useTranslation } from '@/lib/i18n/LocaleContext'
import { PLANS, PLAN_ORDER, type BillingInterval, type PlanKey } from '@/lib/plans'
import { getBillingOverview, syncAppleSubscription, type BillingOverview } from '@/app/actions/billing'
import {
  manageSubscriptionsUrl, isAndroidApp, buyApplePlan, configurePurchases, loadApplePlans, restoreApplePurchases,
  isStoreCancelled, storeErrorCode, type ApplePlanOption,
} from '@/lib/apple-iap'

// Settings → Plan & Billing inside the iOS app: plans are bought with Apple
// In-App Purchase (App Store guideline 3.1.1). Prices shown are the App
// Store's own, in the person's currency. Apple handles renewals, receipts
// and cancelling; the server confirms every purchase with RevenueCat.

const fill = (s: string, vars: Record<string, string | number>) =>
  Object.entries(vars).reduce((acc, [k, v]) => acc.split(`{${k}}`).join(String(v)), s)

export function AppleBillingSection() {
  const { t } = useTranslation()
  // Same screen in the Android app, with Google Play's words where Apple's
  // would be wrong.
  const android = isAndroidApp()
  const GOOGLE_WORDS = ['applePending', 'appleRestored', 'appleNothingToRestore', 'appleLoadError', 'appleCancelled', 'applePastDue', 'appleDisclosure']
  const b = (key: string, vars: Record<string, string | number> = {}) =>
    fill(t(`admin.billing.${android && GOOGLE_WORDS.includes(key) ? key.replace('apple', 'google') : key}`), vars)

  // Error text plus the store's code, so a screenshot tells us what failed.
  const withCode = (key: string, err: unknown) => {
    const code = storeErrorCode(err)
    return code ? `${b(key)} ${b('storeErrorCode', { code })}` : b(key)
  }

  const [overview, setOverview] = useState<BillingOverview | null>(null)
  const [plans, setPlans] = useState<ApplePlanOption[] | null>(null)
  const [interval, setInterval_] = useState<BillingInterval>('month')
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const router = useRouter()
  const onScreen = useRef(true)
  useEffect(() => { onScreen.current = true; return () => { onScreen.current = false } }, [])

  const load = useCallback(async () => {
    const res = await getBillingOverview()
    if (res.error || !res.overview) { setError(res.error ?? ''); return }
    setOverview(res.overview)
    if (res.overview.access.interval) setInterval_(res.overview.access.interval)
    if (!res.overview.appleReady) return
    try {
      const timeout = new Promise<never>((_, reject) => setTimeout(() => reject(new Error('timeout')), 20000))
      await Promise.race([configurePurchases(res.overview.companyId), timeout])
      setPlans(await Promise.race([loadApplePlans(), timeout]))
    } catch (err) {
      setPlans([])
      setError(withCode('appleLoadError', err))
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => { load() }, [load])

  // The plan buttons sit below the message box: bring the answer into view
  // when a purchase or a restore ends.
  const messageRef = useRef<HTMLDivElement>(null)
  const wasBusy = useRef(false)
  useEffect(() => {
    if (wasBusy.current && !busy) messageRef.current?.scrollIntoView({ block: 'center' })
    wasBusy.current = !!busy
  }, [busy])

  if (!overview) {
    return <Card><div className="h-16 bg-surface-elevated rounded-input animate-pulse" /></Card>
  }

  const { access } = overview
  const live = access.subscribed && access.state !== 'canceled'
  const paysOnWebsite = live && access.provider === 'stripe'

  const statusBadge = {
    trial: <Badge variant="blue">{b('statusTrial')}</Badge>,
    active: <Badge variant="green">{b('statusActive')}</Badge>,
    past_due: <Badge variant="amber">{b('statusPastDue')}</Badge>,
    expired: <Badge variant="red">{b('statusExpired')}</Badge>,
    canceled: <Badge variant="red">{b('statusCanceled')}</Badge>,
  }[access.state]

  async function confirmWithServer(): Promise<boolean> {
    // RevenueCat can take a moment to see a brand-new purchase.
    for (let i = 0; i < 4; i++) {
      if (await checkOnce()) return true
      await new Promise(r => setTimeout(r, 2000))
    }
    return false
  }

  async function checkOnce(): Promise<boolean> {
    const res = await syncAppleSubscription()
    if (!res.overview) return false
    setOverview(res.overview)
    if (!res.overview.access.subscribed || res.overview.access.state === 'canceled') return false
    // The trial banner and the plan locks come from the admin layout.
    router.refresh()
    return true
  }

  // Still waiting for the store after a purchase: a few more checks, further
  // apart, while this screen is open.
  async function keepChecking() {
    for (const seconds of [10, 20, 40]) {
      await new Promise(r => setTimeout(r, seconds * 1000))
      if (!onScreen.current) return
      if (await checkOnce().catch(() => false)) { setNotice(b('appleThanks')); return }
    }
  }

  async function buy(option: ApplePlanOption) {
    setError(''); setNotice('')
    setBusy(`${option.plan}.${option.interval}`)
    try {
      const bought = await buyApplePlan(option)
      if (!bought) { setNotice(b('appleCancelled')); return }
      if (await confirmWithServer()) setNotice(b('appleThanks'))
      else { setNotice(b('applePending')); void keepChecking() }
    } catch (err) {
      setError(withCode('applePurchaseError', err))
    } finally {
      setBusy(null)
    }
  }

  async function restore() {
    setError(''); setNotice('')
    setBusy('restore')
    try {
      await restoreApplePurchases()
      setNotice((await confirmWithServer()) ? b('appleRestored') : b('appleNothingToRestore'))
    } catch (err) {
      if (isStoreCancelled(err)) setNotice(b('restoreCancelled'))
      else setError(withCode('applePurchaseError', err))
    } finally {
      setBusy(null)
    }
  }

  const forInterval = (plans ?? []).filter(p => p.interval === interval)
    .sort((x, y) => PLAN_ORDER.indexOf(x.plan) - PLAN_ORDER.indexOf(y.plan))

  const planFeatures = (key: PlanKey) =>
    key === 'crew' ? b('featuresCrew') : key === 'pro' ? b('featuresPro') : b('featuresBusiness')

  return (
    <Card>
      <div className="space-y-4">
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div>
            <p className="text-xs text-secondary uppercase tracking-wide mb-0.5">{b('currentPlan')}</p>
            <p className="text-base font-semibold text-primary">
              {access.state === 'trial' && !access.subscribed ? `${b('statusTrial')} · Pro` : PLANS[access.planKey].name}
              {live && access.interval && (
                <span className="text-secondary font-normal"> · {access.interval === 'year' ? b('annual') : b('monthly')}</span>
              )}
            </p>
          </div>
          {statusBadge}
        </div>

        {access.unlimited && <p className="text-xs text-secondary">{b('unlimited')}</p>}
        {access.state === 'trial' && access.trialDaysLeft != null && !access.subscribed && (
          <p className="text-sm text-secondary">
            {access.trialDaysLeft <= 1 ? b('trialLastDay') : b('trialDaysLeft', { n: access.trialDaysLeft })}
          </p>
        )}
        {access.state === 'past_due' && <p className="text-sm text-amber">{b(access.provider === 'apple' ? 'applePastDue' : 'bannerAttention')}</p>}
        {access.blocked && <p className="text-sm text-danger">{b('appleBlockedNote')}</p>}

        <p className="text-xs text-secondary">
          {overview.fieldTeamLimit != null
            ? b('teamUsage', { used: overview.fieldTeamUsed, limit: overview.fieldTeamLimit })
            : b('teamUsageUnlimited', { used: overview.fieldTeamUsed })}
          {overview.adminLimit != null && <> · {b('adminUsage', { used: overview.adminsUsed, limit: overview.adminLimit })}</>}
        </p>

        {notice && <div ref={messageRef} role="status" className="rounded-input bg-blue/10 border border-blue/20 px-3 py-2 text-sm text-primary">{notice}</div>}
        {error && <div ref={messageRef} role="alert" className="rounded-input bg-danger/10 border border-danger/20 px-3 py-2 text-sm text-danger">{error}</div>}

        {/* Paying through another channel, or nothing to sell here */}
        {paysOnWebsite || access.unlimited ? (
          <p className="text-sm text-secondary">{b('applePlanActive')}</p>
        ) : !overview.appleReady ? (
          <p className="text-sm text-secondary">{b('appleNotSetUp')}</p>
        ) : (
          <>
            <div className="inline-flex rounded-input border border-[var(--border)] p-0.5 bg-surface-elevated">
              {(['month', 'year'] as BillingInterval[]).map(iv => (
                <button
                  key={iv}
                  type="button"
                  onClick={() => setInterval_(iv)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-[6px] transition-colors ${interval === iv ? 'bg-surface text-primary shadow-sm' : 'text-secondary'}`}
                >
                  {iv === 'month' ? b('monthly') : <>{b('annual')} <span className="text-green">· {b('annualSave')}</span></>}
                </button>
              ))}
            </div>

            {plans == null ? (
              <div className="h-24 bg-surface-elevated rounded-input animate-pulse" />
            ) : (
              <div className="grid gap-3">
                {forInterval.map(option => {
                  const def = PLANS[option.plan]
                  const isCurrent = live && access.provider === 'apple' && access.planKey === option.plan && access.interval === option.interval
                  return (
                    <div
                      key={option.pkg.identifier}
                      className={`rounded-input border p-4 space-y-2 ${def.popular ? 'border-brand/50' : 'border-[var(--border)]'}`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-base font-semibold text-primary">
                          {def.name}
                          {def.popular && <span className="ml-2 text-xs font-semibold text-brand">{b('mostPopular')}</span>}
                        </p>
                        <p className="text-base font-semibold text-primary">
                          {option.price}
                          <span className="text-xs text-secondary font-normal">{option.interval === 'year' ? b('perYear') : b('perMonth')}</span>
                        </p>
                      </div>
                      <p className="text-xs text-secondary">
                        {b('fieldTeam', { n: def.fieldTeam })} · {def.admins == null ? b('adminsUnlimited') : def.admins === 1 ? b('adminsOne') : b('admins', { n: def.admins })}
                      </p>
                      <p className="text-xs text-secondary">{planFeatures(option.plan)}</p>
                      <Button
                        className="w-full"
                        variant={isCurrent ? 'secondary' : 'primary'}
                        onClick={() => buy(option)}
                        loading={busy === `${option.plan}.${option.interval}`}
                        disabled={isCurrent || !!busy}
                      >
                        {isCurrent ? b('current') : live ? b('switchTo', { plan: def.name }) : b('choose', { plan: def.name })}
                      </Button>
                    </div>
                  )
                })}
              </div>
            )}

            <div className="flex justify-center"><ComparePlansButton /></div>

            <div className="grid grid-cols-2 gap-2">
              <Button variant="secondary" onClick={restore} loading={busy === 'restore'} disabled={!!busy}>
                {b('appleRestore')}
              </Button>
              <a
                href={manageSubscriptionsUrl()}
                className="inline-flex items-center justify-center rounded-button border border-[var(--border)] bg-surface-elevated text-sm font-medium text-primary h-10 px-3"
              >
                {b('appleManage')}
              </a>
            </div>

            {/* Required subscription disclosure (App Store 3.1.2 / Google Play subscriptions policy) */}
            <p className="text-[11px] leading-relaxed text-tertiary">
              {b('appleDisclosure')}{' '}
              <a href="/terms" className="underline">{b('termsLink')}</a> · <a href="/privacy" className="underline">{b('privacyLink')}</a>
            </p>
          </>
        )}
      </div>
    </Card>
  )
}
