import { db, accountReady, findAccount } from '@/lib/payments/service'
import { paymentsEnabledFor } from '@/lib/payments/config'
import { connectConfigured } from '@/lib/payments/stripe-connect'
import { publicLocale, backFor } from '@/lib/payments/public'
import { ft, money, fmtDate } from '@/lib/i18n/dict/finance'
import { PublicShell, PublicMessage } from '@/components/finance/PublicShell'
import { PayButtons } from '@/components/finance/PublicParts'

export const dynamic = 'force-dynamic'
export const metadata = { robots: { index: false, follow: false } }

export default async function PayPage({ params, searchParams }: { params: { token: string }; searchParams: { lang?: string; done?: string } }) {
  const L = publicLocale(searchParams.lang)
  const t = (k: Parameters<typeof ft>[1], v?: Record<string, string | number>) => ft(L, k, v)
  const back = backFor()
  const valid = /^[A-Za-z0-9_-]{20,64}$/.test(params.token)
  const { data: inv } = valid
    ? await db().from('invoices').select('*, company:company_id(name), project:project_id(name, address)').eq('public_token', params.token).maybeSingle()
    : { data: null }
  if (!inv || !paymentsEnabledFor(inv.company_id as string)) {
    return <PublicShell company="Orbit Constructions"><PublicMessage title={t('notFound')} sub={t('notFoundSub')} /></PublicShell>
  }
  const company = (inv.company as { name: string } | null)?.name ?? ''
  const project = inv.project as { name: string; address: string | null } | null
  const amount = money(Number(inv.amount_cents))
  const shell = (body: React.ReactNode) => (
    <PublicShell company={company} back={back ? { href: back, label: t('back') } : undefined}>{body}</PublicShell>
  )
  if (inv.status === 'draft') return shell(<PublicMessage title={t('invoiceNotSent')} />)
  if (inv.status === 'void') return shell(<PublicMessage title={t('invoiceVoid')} />)

  const ready = connectConfigured() && accountReady(await findAccount(inv.company_id as string, 'company', inv.company_id as string))

  let action: React.ReactNode
  if (inv.status === 'paid') {
    action = (
      <div className="rounded-card border border-green/30 bg-green/10 p-4 text-center">
        <p className="text-base font-semibold text-primary">{t('paidThanks')}</p>
        <p className="text-sm text-secondary mt-1">{t('invoicePaidOn', { date: fmtDate(inv.paid_at as string, L) })}</p>
      </div>
    )
  } else if (inv.status === 'processing' || searchParams.done === '1') {
    action = (
      <div className="rounded-card border border-blue/30 bg-blue/10 p-4 text-center">
        <p className="text-base font-semibold text-primary">{t('stProcessing')}</p>
        <p className="text-sm text-secondary mt-1">{t('processingThanks')}</p>
      </div>
    )
  } else if (!ready) {
    action = <p className="text-sm text-secondary text-center">{t('onlineNotReady')}</p>
  } else {
    action = (
      <>
        {inv.last_error && <p className="text-sm text-danger text-center mb-3">{t('lastError')}</p>}
        <PayButtons token={params.token} locale={L} amount={amount} />
      </>
    )
  }

  return shell(
    <div className="space-y-4">
      <div className="bg-surface rounded-card border border-[var(--border)] shadow-sm p-5 sm:p-6">
        <p className="text-xs font-medium text-tertiary uppercase tracking-wide">{t('invoiceFrom', { company })} · {t('invoiceN', { n: inv.number as number })}</p>
        <h1 className="text-xl font-bold text-primary mt-1">{inv.title as string}</h1>
        {project && <p className="text-sm text-secondary mt-1">{project.name}{project.address ? ` · ${project.address}` : ''}</p>}
        {inv.client_name && <p className="text-sm text-secondary">{inv.client_name as string}</p>}
        {inv.notes && <p className="text-sm text-primary whitespace-pre-wrap mt-4">{inv.notes as string}</p>}
        <div className="mt-6 border-t border-[var(--border)] pt-4 text-center">
          <p className="text-sm text-secondary">{t(inv.status === 'paid' ? 'amountPaid' : 'amountDue')}</p>
          <p className="text-4xl font-bold text-primary mt-1" data-testid="pay-amount">{amount}</p>
          {inv.due_date && inv.status !== 'paid' && <p className="text-sm text-secondary mt-1">{t('due', { date: fmtDate(inv.due_date as string, L) })}</p>}
        </div>
      </div>
      <div className="bg-surface rounded-card border border-[var(--border)] shadow-sm p-5 sm:p-6">
        {action}
      </div>
      <p className="text-xs text-tertiary text-center">{t('securePay')}</p>
    </div>,
  )
}
