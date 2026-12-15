'use client'

import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { useTranslation } from '@/lib/i18n/LocaleContext'
import { PLANS, PLAN_ORDER, formatUsd, type Feature, type PlanKey } from '@/lib/plans'
import { supportMailto } from '@/lib/support'
import { useSalesChannel } from '@/lib/use-native-app'

// Plan limits on screen: who has what, the "upgrade" dialog (plans above the
// current one + the Custom plan, each with an email request), the "Compare
// plans" table and the "you are over your plan" banner. Purely what is shown
// and whether an action may start — no company data is changed here.

export interface PlanState {
  planKey: PlanKey
  unlimited: boolean
  features: Record<Feature, boolean>
  fieldTeamLimit: number | null
  adminLimit: number | null
  fieldTeamUsed: number
  adminsUsed: number
  companyName: string
  isAdmin: boolean
}

const PlanCtx = createContext<PlanState | null>(null)

export const UPGRADE_EVENT = 'orbit:upgrade'
export type UpgradeReason = Feature | 'fieldTeam' | 'admins' | 'compare'

export function openUpgrade(reason: UpgradeReason) {
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(UPGRADE_EVENT, { detail: reason }))
}

/** null outside a provider → treat everything as allowed. */
export function usePlan() {
  const plan = useContext(PlanCtx)
  const can = useCallback((f: Feature) => !plan || plan.unlimited || plan.features[f], [plan])
  return { plan, can }
}

const FEATURE_ROWS: { key: string; feature?: Feature; min: PlanKey | 'custom' }[] = [
  { key: 'f_core', min: 'crew' },
  { key: 'f_ai', feature: 'ai', min: 'pro' },
  { key: 'f_receiptAi', feature: 'receiptAi', min: 'pro' },
  { key: 'f_quickbooks', feature: 'quickbooks', min: 'pro' },
  { key: 'f_supervisors', feature: 'supervisors', min: 'pro' },
  { key: 'f_changeOrders', feature: 'changeOrders', min: 'pro' },
  { key: 'f_payApproval', feature: 'payApproval', min: 'pro' },
  { key: 'f_onboarding', min: 'business' },
  { key: 'f_dedicated', min: 'custom' },
]
const TIERS: (PlanKey | 'custom')[] = [...PLAN_ORDER, 'custom']
const tierIndex = (k: PlanKey | 'custom') => TIERS.indexOf(k)

function minPlanFor(feature: Feature): PlanKey {
  return (FEATURE_ROWS.find(r => r.feature === feature)?.min as PlanKey) ?? 'pro'
}

export function PlanProvider({ value, children }: { value: PlanState; children: React.ReactNode }) {
  return (
    <PlanCtx.Provider value={value}>
      {children}
      <UpgradeDialog />
    </PlanCtx.Provider>
  )
}

function fill(s: string, vars: Record<string, string | number>) {
  return Object.entries(vars).reduce((acc, [k, v]) => acc.replace(`{${k}}`, String(v)), s)
}

function CompareTable({ current }: { current?: PlanKey }) {
  const { t } = useTranslation()
  const p = (k: string) => t(`common.plans.${k}`)
  return (
    <div className="overflow-x-auto -mx-1">
      <table className="w-full text-xs min-w-[520px]">
        <thead>
          <tr>
            <th className="text-left p-2" />
            {TIERS.map(k => (
              <th key={k} className={`p-2 text-center font-semibold ${k === current ? 'text-brand' : 'text-primary'}`}>
                {k === 'custom' ? p('customName') : PLANS[k].name}
                {k === current && <div className="text-[10px] font-normal">{p('current')}</div>}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-[var(--border)]">
          <tr>
            <td className="p-2 text-secondary">{p('rowPrice')}</td>
            {TIERS.map(k => <td key={k} className="p-2 text-center text-primary font-medium">{k === 'custom' ? p('customPrice') : `${formatUsd(PLANS[k].monthlyCents)}${p('perMonth')}`}</td>)}
          </tr>
          <tr>
            <td className="p-2 text-secondary">{p('rowField')}</td>
            {TIERS.map(k => <td key={k} className="p-2 text-center">{k === 'custom' ? '75+' : PLANS[k].fieldTeam}</td>)}
          </tr>
          <tr>
            <td className="p-2 text-secondary">{p('rowAdmins')}</td>
            {TIERS.map(k => <td key={k} className="p-2 text-center">{k === 'custom' || PLANS[k].admins == null ? p('rowUnlimited') : PLANS[k].admins}</td>)}
          </tr>
          <tr>
            <td className="p-2 text-secondary">{p('rowExtra')}</td>
            {TIERS.map(k => <td key={k} className="p-2 text-center">{k === 'custom' ? '—' : `${formatUsd(PLANS[k].extraSeatCents)}${p('perMonth')}`}</td>)}
          </tr>
          {FEATURE_ROWS.map(r => (
            <tr key={r.key}>
              <td className="p-2 text-secondary">{p(r.key)}</td>
              {TIERS.map(k => (
                <td key={k} className="p-2 text-center">
                  {tierIndex(k) >= tierIndex(r.min) ? <span className="text-green font-bold">✓</span> : <span className="text-tertiary">{p('notIncluded')}</span>}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** "Compare plans" button for any place that shows plans. */
export function ComparePlansButton({ className = '' }: { className?: string }) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const { plan } = usePlan()
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={`text-xs font-medium text-brand hover:underline ${className}`}>
        {t('common.plans.compare')}
      </button>
      {open && (
        <div className="fixed inset-0 z-[70] flex items-end md:items-center justify-center p-4 bg-black/50" onClick={() => setOpen(false)}>
          <div className="bg-[var(--surface)] rounded-card w-full max-w-2xl shadow-xl p-5 max-h-[90dvh] overflow-y-auto" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-base font-semibold text-primary">{t('common.plans.compare')}</h2>
              <button onClick={() => setOpen(false)} className="text-sm text-secondary">{t('common.plans.close')}</button>
            </div>
            <CompareTable current={plan?.planKey} />
          </div>
        </div>
      )}
    </>
  )
}

function UpgradeDialog() {
  const { t } = useTranslation()
  const { plan } = usePlan()
  const channel = useSalesChannel()
  const [reason, setReason] = useState<UpgradeReason | null>(null)
  const [showCompare, setShowCompare] = useState(false)

  useEffect(() => {
    const h = (e: Event) => { setReason((e as CustomEvent<UpgradeReason>).detail); setShowCompare((e as CustomEvent).detail === 'compare') }
    window.addEventListener(UPGRADE_EVENT, h)
    return () => window.removeEventListener(UPGRADE_EVENT, h)
  }, [])

  if (!reason || !plan) return null
  const p = (k: string) => t(`common.plans.${k}`)
  const current = plan.planKey
  const above = PLAN_ORDER.filter(k => tierIndex(k) > tierIndex(current))

  let message = ''
  if (reason === 'fieldTeam') {
    message = plan.fieldTeamUsed > (plan.fieldTeamLimit ?? Infinity)
      ? fill(p('limitFieldTeam'), { limit: plan.fieldTeamLimit ?? '', used: plan.fieldTeamUsed })
      : fill(p('limitFieldTeamReached'), { limit: plan.fieldTeamLimit ?? '' })
  } else if (reason === 'admins') {
    message = fill(p('limitAdmins'), { limit: plan.adminLimit ?? '' })
  } else if (reason !== 'compare') {
    message = fill(p('featureLocked'), { feature: p(`f_${reason}`), plan: PLANS[minPlanFor(reason)].name })
  }

  // Emails only on the website; inside the iPhone app plans are changed in
  // Settings (App Store) — no outside purchase links there.
  const canEmail = channel === 'web' && plan.isAdmin
  // iPhone app 1.1+ (Apple In-App Purchase on): choosing a plan opens
  // Settings › Plan, where the App Store purchase happens. Older app (no
  // in-app purchase): every option stays visible and says "coming soon"
  // (no email, no outside link).
  const inAppBuy = channel === 'apple' && plan.isAdmin
  const comingSoon = channel === 'none' && plan.isAdmin
  const buyButton = (name: string, outline = false) => (
    <a
      href="/admin/settings#plan"
      onClick={() => setReason(null)}
      className={`mt-3 w-full inline-flex items-center justify-center h-10 rounded-button text-sm font-medium ${outline ? 'border border-brand text-brand' : 'bg-brand text-white'}`}
    >
      {fill(p('chooseInApp'), { plan: name })}
    </a>
  )
  const soonButton = (outline = false) => (
    <span aria-disabled="true" className={`mt-3 w-full inline-flex items-center justify-center h-10 rounded-button text-sm font-medium opacity-60 cursor-default ${outline ? 'border border-[var(--border)] text-secondary' : 'bg-surface text-secondary border border-[var(--border)]'}`}>
      {p('comingSoon')}
    </span>
  )
  const subject = (name: string) => `Orbit Constructions — ${name} plan${plan.companyName ? ` — ${plan.companyName}` : ''}`

  return (
    <div className="fixed inset-0 z-[70] flex items-end md:items-center justify-center p-4 bg-black/50" onClick={() => setReason(null)}>
      <div className="bg-[var(--surface)] rounded-card w-full max-w-lg shadow-xl p-5 space-y-4 max-h-[90dvh] overflow-y-auto" onClick={e => e.stopPropagation()}>
        <div>
          <h2 className="text-base font-semibold text-primary">{reason === 'compare' ? p('compare') : p('upgradeTitle')}</h2>
          {message && <p className="text-sm text-secondary mt-1">{message}</p>}
        </div>

        {showCompare ? (
          <CompareTable current={current} />
        ) : (
          <div className="space-y-3">
            {above.map(k => (
              <div key={k} className={`rounded-input border px-4 py-3 ${PLANS[k].popular ? 'border-brand/50 bg-brand/5' : 'border-[var(--border)] bg-surface-elevated'}`}>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-sm font-semibold text-primary">{PLANS[k].name}</span>
                  <span className="text-sm font-bold text-primary">{formatUsd(PLANS[k].monthlyCents)}<span className="text-[11px] font-normal text-secondary">{p('perMonth')}</span></span>
                </div>
                <p className="text-xs text-secondary mt-1">
                  {PLANS[k].fieldTeam} · {p('rowField').toLowerCase()} · {PLANS[k].admins == null ? p('rowUnlimited') : PLANS[k].admins} {p('rowAdmins').toLowerCase()}
                </p>
                {canEmail && (
                  <a href={supportMailto(subject(PLANS[k].name))} className="mt-3 w-full inline-flex items-center justify-center h-10 rounded-button bg-brand text-white text-sm font-medium">
                    {fill(p('choose'), { plan: PLANS[k].name })}
                  </a>
                )}
                {inAppBuy && buyButton(PLANS[k].name)}
                {comingSoon && soonButton()}
              </div>
            ))}
            <div className="rounded-input border border-[var(--border)] bg-surface-elevated px-4 py-3">
              <div className="flex items-center justify-between gap-3">
                <span className="text-sm font-semibold text-primary">{p('customName')}</span>
                <span className="text-xs font-medium text-secondary">{p('customPrice')}</span>
              </div>
              <p className="text-xs text-secondary mt-1">{p('customDesc')}</p>
              {canEmail && (
                <a href={supportMailto(subject('Custom'))} className="mt-3 w-full inline-flex items-center justify-center h-10 rounded-button border border-brand text-brand text-sm font-medium">
                  {p('customCta')}
                </a>
              )}
              {comingSoon && soonButton(true)}
            </div>
            <p className="text-[11px] text-tertiary">
              {!plan.isAdmin ? p('askAdmin') : canEmail ? p('emailNote') : comingSoon ? p('comingSoonNote') : p('inApp')}
            </p>
          </div>
        )}

        <div className="flex gap-3">
          <button onClick={() => setShowCompare(s => !s)} className="flex-1 px-4 py-2.5 text-sm rounded-button border border-[var(--border)] text-secondary">
            {showCompare ? p('upgradeTitle') : p('compare')}
          </button>
          <button onClick={() => setReason(null)} className="flex-1 px-4 py-2.5 text-sm rounded-button bg-surface-elevated text-primary">
            {p('close')}
          </button>
        </div>
      </div>
    </div>
  )
}

/** Banner for a company using more than its plan includes. Can be dismissed (comes back next day). */
export function OverPlanBanner() {
  const { t } = useTranslation()
  const { plan } = usePlan()
  const [hidden, setHidden] = useState(true)
  const key = 'orbit_overplan_dismissed'
  useEffect(() => {
    try { setHidden(localStorage.getItem(key) === new Date().toDateString()) } catch { setHidden(false) }
  }, [])
  if (!plan || !plan.isAdmin || plan.unlimited || plan.fieldTeamLimit == null || plan.fieldTeamUsed <= plan.fieldTeamLimit || hidden) return null
  return (
    <div className="mx-4 md:mx-8 mt-4 rounded-card border border-amber/30 bg-amber/10 px-4 py-3 flex flex-col sm:flex-row sm:items-center gap-2">
      <p className="text-sm text-primary flex-1">
        {fill(t('common.plans.overBanner'), { used: plan.fieldTeamUsed, limit: plan.fieldTeamLimit })}
      </p>
      <div className="flex gap-2">
        <button onClick={() => openUpgrade('fieldTeam')} className="text-xs px-3 py-1.5 rounded-button bg-brand text-white font-medium">{t('common.plans.upgrade')}</button>
        <button onClick={() => { try { localStorage.setItem(key, new Date().toDateString()) } catch { /* ignore */ } setHidden(true) }} className="text-xs px-3 py-1.5 rounded-button text-secondary">{t('common.plans.dismiss')}</button>
      </div>
    </div>
  )
}

/** Small lock card in place of a feature the plan doesn't include. */
export function PlanLockCard({ feature }: { feature: Feature }) {
  const { t } = useTranslation()
  const { plan } = usePlan()
  const name = PLANS[minPlanFor(feature)].name
  return (
    <div className="rounded-card border border-[var(--border)] bg-surface p-5 text-center">
      <p className="text-2xl mb-2">🔒</p>
      <p className="text-sm text-primary font-medium">{fill(t('common.plans.featureLocked'), { feature: t(`common.plans.f_${feature}`), plan: name })}</p>
      <div className="flex justify-center gap-3 mt-4">
        {plan?.isAdmin !== false && (
          <button onClick={() => openUpgrade(feature)} className="text-sm px-4 py-2 rounded-button bg-brand text-white font-medium">{t('common.plans.upgrade')}</button>
        )}
        <ComparePlansButton />
      </div>
      {plan?.isAdmin === false && <p className="text-xs text-tertiary mt-3">{t('common.plans.askAdmin')}</p>}
    </div>
  )
}
