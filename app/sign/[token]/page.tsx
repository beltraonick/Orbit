import Link from 'next/link'
import { db, accountReady, findAccount } from '@/lib/payments/service'
import { paymentsEnabledFor } from '@/lib/payments/config'
import { publicLocale, backFor } from '@/lib/payments/public'
import { ft, money, fmtDate } from '@/lib/i18n/dict/finance'
import { PublicShell, PublicMessage } from '@/components/finance/PublicShell'
import { SignForm } from '@/components/finance/PublicParts'

export const dynamic = 'force-dynamic'
export const metadata = { robots: { index: false, follow: false } }

export default async function SignPage({ params, searchParams }: { params: { token: string }; searchParams: { lang?: string; signed?: string } }) {
  const L = publicLocale(searchParams.lang)
  const t = (k: Parameters<typeof ft>[1], v?: Record<string, string | number>) => ft(L, k, v)
  const back = backFor()
  const valid = /^[A-Za-z0-9_-]{20,64}$/.test(params.token)
  const { data: c } = valid
    ? await db().from('contracts').select('*, company:company_id(name), project:project_id(name, address)').eq('public_token', params.token).maybeSingle()
    : { data: null }
  if (!c || !paymentsEnabledFor(c.company_id as string)) {
    return <PublicShell company="Orbit Constructions"><PublicMessage title={t('notFound')} sub={t('notFoundSub')} /></PublicShell>
  }
  const company = (c.company as { name: string } | null)?.name ?? ''
  const project = c.project as { name: string; address: string | null } | null
  const stages = (c.milestones as { label: string; percent: number; amount_cents: number }[]) ?? []
  const shell = (body: React.ReactNode) => (
    <PublicShell company={company} back={back ? { href: back, label: t('back') } : undefined}>{body}</PublicShell>
  )
  if (c.status === 'draft') return shell(<PublicMessage title={t('contractNotSent')} />)
  if (c.status === 'void') return shell(<PublicMessage title={t('contractVoid')} />)

  let firstInvoice: string | null = null
  if (c.status === 'signed') {
    const { data: inv } = await db().from('invoices').select('public_token, status').eq('contract_id', c.id).in('status', ['sent', 'processing'])
      .order('milestone_index', { ascending: true }).limit(1).maybeSingle()
    if (inv && inv.status === 'sent' && accountReady(await findAccount(c.company_id as string, 'company', c.company_id as string))) firstInvoice = inv.public_token as string
  }

  return shell(
    <div className="space-y-4">
      {c.status === 'signed' && searchParams.signed === '1' && (
        <div className="rounded-card border border-green/30 bg-green/10 p-4">
          <p className="text-base font-semibold text-primary">{t('signedThanks')}</p>
          <p className="text-sm text-secondary mt-1">{t('signedThanksSub', { company })}</p>
        </div>
      )}
      <div className="bg-surface rounded-card border border-[var(--border)] shadow-sm p-5 sm:p-6">
        <p className="text-xs font-medium text-tertiary uppercase tracking-wide">{t('contractFrom', { company })} · {t('contractN', { n: c.number as number })}</p>
        <h1 className="text-xl font-bold text-primary mt-1">{c.title as string}</h1>
        {project && <p className="text-sm text-secondary mt-1">{project.name}{project.address ? ` · ${project.address}` : ''}</p>}
        {c.client_name && <p className="text-sm text-secondary">{c.client_name as string}</p>}

        {(c.body as string)?.trim() && (
          <div className="mt-5 text-sm text-primary whitespace-pre-wrap leading-relaxed">{c.body as string}</div>
        )}

        <div className="mt-6 flex items-baseline justify-between border-t border-[var(--border)] pt-4">
          <span className="text-sm text-secondary">{t('totalValue')}</span>
          <span className="text-2xl font-bold text-primary">{money(Number(c.total_cents))}</span>
        </div>

        <p className="text-sm font-semibold text-primary mt-5 mb-2">{t('paymentSchedule')}</p>
        <div className="divide-y divide-[var(--border)] rounded-input border border-[var(--border)]">
          {stages.map((s, i) => (
            <div key={i} className="flex items-center justify-between gap-3 px-4 py-3">
              <div className="min-w-0">
                <p className="text-sm text-primary">{s.label}</p>
                <p className="text-xs text-tertiary">{s.percent}%</p>
              </div>
              <span className="text-sm font-semibold text-primary">{money(Number(s.amount_cents))}</span>
            </div>
          ))}
        </div>

        {c.company_signer_name && (
          <p className="text-xs text-tertiary mt-4">{company} — {c.company_signer_name as string} · {fmtDate(c.company_signed_at as string, L)}</p>
        )}
      </div>

      <div className="bg-surface rounded-card border border-[var(--border)] shadow-sm p-5 sm:p-6">
        {c.status === 'signed' ? (
          <div className="space-y-4">
            <p className="text-sm text-primary">{t('alreadySigned', { name: c.client_signed_name as string, date: fmtDate(c.client_signed_at as string, L) })}</p>
            <p className="text-2xl text-primary" style={{ fontFamily: '"Brush Script MT", "Segoe Script", cursive' }}>{c.client_signed_name as string}</p>
            {firstInvoice && (
              <Link href={`/pay/${firstInvoice}?lang=${L}`} className="flex items-center justify-center h-12 rounded-button bg-brand text-white font-medium" data-testid="pay-first">
                {t('payFirstStage')}
              </Link>
            )}
          </div>
        ) : (
          <>
            <p className="text-base font-semibold text-primary mb-4">{t('signHere')}</p>
            <SignForm token={params.token} locale={L} />
          </>
        )}
      </div>
    </div>,
  )
}
