import { canPayOnline } from '@/lib/payments/service'
import { publicLocale, backFor } from '@/lib/payments/public'
import { loadInvoiceByToken } from '@/lib/invoice/load'
import { invoiceFileName } from '@/lib/invoice/doc'
import { ft, money } from '@/lib/i18n/dict/finance'
import { PublicShell, PublicMessage } from '@/components/finance/PublicShell'
import { InvoiceDocument } from '@/components/finance/InvoiceDocument'
import { PdfLink } from '@/components/finance/PdfLink'
import { PayButtons } from '@/components/finance/PublicParts'

export const dynamic = 'force-dynamic'
export const metadata = { robots: { index: false, follow: false } }

export default async function PayPage({ params, searchParams }: { params: { token: string }; searchParams: { lang?: string; done?: string } }) {
  const L = publicLocale(searchParams.lang)
  const t = (k: Parameters<typeof ft>[1], v?: Record<string, string | number>) => ft(L, k, v)
  const back = backFor()
  const found = await loadInvoiceByToken(params.token, L)
  if (!found) {
    return <PublicShell company="Orbit Constructions"><PublicMessage title={t('notFound')} sub={t('notFoundSub')} /></PublicShell>
  }
  const { inv, doc, canSee } = found
  const company = doc.company.name
  const shell = (body: React.ReactNode) => (
    <PublicShell company={company} own back={back ? { href: back, label: t('back') } : undefined}>{body}</PublicShell>
  )
  if (!canSee) return shell(<PublicMessage title={t(inv.status === 'void' ? 'invoiceVoid' : 'invoiceNotSent')} />)

  const ready = await canPayOnline(inv.company_id)
  const box = 'rounded-card border p-4 text-center'
  let action: React.ReactNode
  if (inv.status === 'draft') {
    action = <div className={`${box} border-amber/30 bg-amber/10`}><p className="text-sm text-primary">{t('docDraftPreview')}</p></div>
  } else if (inv.status === 'paid') {
    action = (
      <div className={`${box} border-green/30 bg-green/10`}>
        <p className="text-base font-semibold text-primary">{t('paidThanks')}</p>
        <p className="text-sm text-secondary mt-1">{t('invoicePaidOn', { date: doc.paidOn })}</p>
      </div>
    )
  } else if (inv.status === 'processing' || (searchParams.done === '1' && !inv.last_error)) {
    action = (
      <div className={`${box} border-blue/30 bg-blue/10`}>
        <p className="text-base font-semibold text-primary">{t('stProcessing')}</p>
        <p className="text-sm text-secondary mt-1">{t('processingThanks')}</p>
      </div>
    )
  } else if (ready) {
    action = (
      <div className="bg-surface rounded-card border border-[var(--border)] shadow-sm p-5 sm:p-6">
        {inv.last_error && <p className="text-sm text-danger text-center mb-3">{t('lastError')}</p>}
        <PayButtons token={params.token} locale={L} amount={money(doc.totalCents)} />
        <p className="text-xs text-tertiary text-center mt-3">{t('securePay')}</p>
      </div>
    )
  } else if (!doc.howToPay) {
    action = <p className="text-sm text-secondary text-center">{t('docContactToPay', { company })}</p>
  }

  return shell(
    <div className="space-y-4">
      {inv.status === 'draft' && action}
      <InvoiceDocument doc={doc} />
      {inv.status !== 'draft' && action}
      <PdfLink href={`/pay/${params.token}/pdf?lang=${L}`} fileName={invoiceFileName(doc)} locale={L} />
      <p className="text-xs text-tertiary text-center">{t('docVia')}</p>
    </div>,
  )
}
