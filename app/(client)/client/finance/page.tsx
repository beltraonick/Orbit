import Link from 'next/link'
import { redirect } from 'next/navigation'
import { getCurrentUser } from '@/lib/auth/session'
import { paymentsEnabledFor } from '@/lib/payments/config'
import { getClientFinance } from '@/app/actions/finance'
import { ft, money, fmtDate, finLocale } from '@/lib/i18n/dict/finance'
import { Card } from '@/components/ui/Card'
import { Badge } from '@/components/ui/Badge'

export const dynamic = 'force-dynamic'

export default async function ClientFinancePage() {
  const user = getCurrentUser()
  if (!user) redirect('/login')
  if (!paymentsEnabledFor(user.company_id)) redirect('/client')
  const L = finLocale(user.language)
  const t = (k: Parameters<typeof ft>[1], v?: Record<string, string | number>) => ft(L, k, v)
  const data = await getClientFinance()
  const contracts = data?.contracts ?? []
  const invoices = data?.invoices ?? []
  const open = invoices.filter(i => i.status === 'sent')

  const badge = (s: string) =>
    s === 'paid' || s === 'signed' ? <Badge variant="green">{t(s === 'paid' ? 'stPaid' : 'stSigned')}</Badge>
      : s === 'processing' ? <Badge variant="amber">{t('stProcessing')}</Badge>
      : <Badge variant="blue">{t('stSent')}</Badge>

  return (
    <div className="max-w-2xl mx-auto px-4 py-6 space-y-5">
      <h1 className="text-xl font-bold text-primary">{t('clientNav')}</h1>

      {open.length > 0 && (
        <Card className="border-brand/30">
          <p className="text-sm text-secondary">{t('toPay')}</p>
          <p className="text-3xl font-bold text-primary mt-1">{money(open.reduce((s, i) => s + Number(i.amount_cents), 0))}</p>
        </Card>
      )}

      <Card padding="none">
        <div className="px-5 py-4 border-b border-[var(--border)]"><h2 className="text-sm font-semibold text-primary">{t('tabInvoices')}</h2></div>
        {invoices.length === 0 ? <p className="px-5 py-8 text-sm text-secondary text-center">{t('noInvoices')}</p> : (
          <div className="divide-y divide-[var(--border)]">
            {invoices.map(i => (
              <Link key={i.id} href={`/pay/${i.public_token}`} className="flex items-center gap-3 px-5 py-4 hover:bg-surface-elevated transition-colors" data-testid="client-invoice">
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-primary truncate">{i.title}</p>
                  <p className="text-xs text-secondary mt-0.5">
                    {t('invoiceN', { n: i.number })}{i.project?.name ? ` · ${i.project.name}` : ''}
                    {i.status === 'paid' ? ` · ${t('invoicePaidOn', { date: fmtDate(i.paid_at, L) })}` : i.due_date ? ` · ${t('due', { date: fmtDate(i.due_date, L) })}` : ''}
                  </p>
                </div>
                <div className="flex flex-col items-end gap-1">
                  <span className="text-sm font-semibold text-primary">{money(Number(i.amount_cents))}</span>
                  {badge(i.status)}
                </div>
              </Link>
            ))}
          </div>
        )}
      </Card>

      <Card padding="none">
        <div className="px-5 py-4 border-b border-[var(--border)]"><h2 className="text-sm font-semibold text-primary">{t('tabContracts')}</h2></div>
        {contracts.length === 0 ? <p className="px-5 py-8 text-sm text-secondary text-center">{t('noContracts')}</p> : (
          <div className="divide-y divide-[var(--border)]">
            {contracts.map(c => (
              <Link key={c.id} href={`/sign/${c.public_token}`} className="flex items-center gap-3 px-5 py-4 hover:bg-surface-elevated transition-colors" data-testid="client-contract">
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-primary truncate">{c.title}</p>
                  <p className="text-xs text-secondary mt-0.5">
                    {t('contractN', { n: c.number })}{(c.project as unknown as { name: string } | null)?.name ? ` · ${(c.project as unknown as { name: string }).name}` : ''}
                  </p>
                </div>
                <div className="flex flex-col items-end gap-1">
                  <span className="text-sm font-semibold text-primary">{money(Number(c.total_cents))}</span>
                  {badge(c.status)}
                </div>
              </Link>
            ))}
          </div>
        )}
      </Card>
    </div>
  )
}
