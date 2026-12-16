import { db } from '@/lib/payments/service'
import { paymentsEnabledFor } from '@/lib/payments/config'
import { publicLocale, backFor } from '@/lib/payments/public'
import { ft } from '@/lib/i18n/dict/finance'
import { PublicShell, PublicMessage } from '@/components/finance/PublicShell'
import { GetPaidButton } from '@/components/finance/PublicParts'
import { refreshGetPaid } from '@/app/actions/financePublic'

export const dynamic = 'force-dynamic'
export const metadata = { robots: { index: false, follow: false } }

export default async function GetPaidPage({ params, searchParams }: { params: { token: string }; searchParams: { lang?: string; done?: string } }) {
  const L = publicLocale(searchParams.lang)
  const t = (k: Parameters<typeof ft>[1], v?: Record<string, string | number>) => ft(L, k, v)
  const back = backFor()
  const valid = /^[A-Za-z0-9_-]{20,64}$/.test(params.token)
  const { data: row } = valid
    ? await db().from('payment_accounts').select('*, company:company_id(name)').eq('onboard_token', params.token).maybeSingle()
    : { data: null }
  if (!row || row.owner_type === 'company' || !paymentsEnabledFor(row.company_id as string)) {
    return <PublicShell company="Orbit Constructions"><PublicMessage title={t('notFound')} sub={t('notFoundSub')} /></PublicShell>
  }
  const company = (row.company as { name: string } | null)?.name ?? ''
  const state = (await refreshGetPaid(params.token)) ?? 'missing'

  return (
    <PublicShell company={company} back={back ? { href: back, label: t('back') } : undefined}>
      <div className="bg-surface rounded-card border border-[var(--border)] shadow-sm p-5 sm:p-6 space-y-4">
        <h1 className="text-xl font-bold text-primary">{t('getPaidTitle')}</h1>
        {row.owner_name && <p className="text-sm text-secondary -mt-2">{row.owner_name as string}</p>}
        <p className="text-sm text-primary">{t('getPaidIntro', { company })}</p>
        {state === 'ready' ? (
          <div className="rounded-card border border-green/30 bg-green/10 p-4 text-center">
            <p className="text-base font-semibold text-primary" data-testid="bank-ready">{t('bankConnected')}</p>
          </div>
        ) : state === 'pending' ? (
          <>
            <div className="rounded-card border border-amber/30 bg-amber/10 p-4 text-center">
              <p className="text-sm text-primary">{t('bankChecking')}</p>
            </div>
            <GetPaidButton token={params.token} locale={L} label={t('continueSetup')} />
          </>
        ) : (
          <GetPaidButton token={params.token} locale={L} label={t('addBank')} />
        )}
        <p className="text-xs text-tertiary text-center">{t('securePay')}</p>
      </div>
    </PublicShell>
  )
}
