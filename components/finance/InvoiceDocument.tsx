import { ft, money } from '@/lib/i18n/dict/finance'
import type { InvoiceDoc } from '@/lib/invoice/doc'

// The invoice on screen. Same content, in the same order, as the PDF
// (lib/pdf/invoice): change one, change the other.
export function InvoiceDocument({ doc: d }: { doc: InvoiceDoc }) {
  const t = (k: Parameters<typeof ft>[1], v?: Record<string, string | number>) => ft(d.locale, k, v)
  const paid = d.status === 'paid'
  const label = 'text-[11px] font-semibold text-secondary uppercase tracking-wide'
  const facts = [[t('docIssued'), d.issued], [t('dueDate'), d.due], [t('docPaidOn'), d.paidOn], [t('docReference'), d.reference]].filter(f => f[1])
  const sums = [
    ...(d.subtotalCents != null ? [[t('docSubtotal'), money(d.subtotalCents)]] : []),
    ...(d.discountCents > 0 ? [[t('docDiscount'), `-${money(d.discountCents)}`]] : []),
    ...(d.tax ? [[d.tax.label, money(d.tax.cents)]] : []),
  ]
  return (
    <div className="bg-surface rounded-card border border-[var(--border)] shadow-sm p-5 sm:p-8" data-testid="invoice-document">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0 flex-1">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {d.company.logo && <img src={d.company.logo} alt="" className="max-h-14 max-w-[160px] object-contain mb-3" />}
          <p className="text-lg font-bold text-primary leading-snug break-words">{d.company.name}</p>
          {d.company.lines.map((l, i) => <p key={i} className="text-xs text-secondary whitespace-pre-line">{l}</p>)}
        </div>
        <div className="text-right flex-shrink-0">
          <h1 className="text-xl sm:text-2xl font-bold text-primary tracking-wide">{t('docInvoice')}</h1>
          <p className="text-sm text-secondary">#{d.number}</p>
          {paid && <p className="text-sm font-bold text-green mt-1">{t('docPaid')}</p>}
        </div>
      </div>

      <div className="mt-6 rounded-input bg-surface-elevated p-4 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-primary">{t(paid ? 'amountPaid' : 'amountDue')}</p>
          {d.due && !paid && <p className="text-xs text-secondary">{t('due', { date: d.due })}</p>}
        </div>
        <p className="text-2xl sm:text-3xl font-bold text-primary flex-shrink-0" data-testid="pay-amount">{money(d.totalCents)}</p>
      </div>

      <div className="mt-6 grid grid-cols-2 gap-5">
        {(d.client.name || d.client.lines.length > 0) && (
          <div className="min-w-0">
            <p className={label}>{t('docBillTo')}</p>
            <p className="text-sm font-semibold text-primary mt-1 break-words">{d.client.name}</p>
            {d.client.lines.map((l, i) => <p key={i} className="text-xs text-secondary break-words">{l}</p>)}
          </div>
        )}
        {d.job && (
          <div className="min-w-0">
            <p className={label}>{t('project')}</p>
            <p className="text-sm font-semibold text-primary mt-1 break-words">{d.job.name}</p>
            <p className="text-xs text-secondary break-words">{d.job.address}</p>
          </div>
        )}
        {facts.map(([k, v]) => (
          <div key={k} className="min-w-0">
            <p className={label}>{k}</p>
            <p className="text-sm text-primary mt-1">{v}</p>
          </div>
        ))}
      </div>

      <div className="mt-6">
        <div className="flex justify-between gap-3 border-b border-[var(--border)] pb-2">
          <p className={label}>{t('docDescription')}</p>
          <p className={label}>{t('docAmount')}</p>
        </div>
        {d.items.map((it, i) => (
          <div key={i} className="flex justify-between gap-4 border-b border-[var(--border)] py-3">
            <div className="min-w-0 flex-1">
              <p className="text-sm text-primary break-words">{it.text}</p>
              {it.qty != null && <p className="text-xs text-secondary mt-1">{it.qty} × {money(it.unitCents ?? 0)}</p>}
              {it.detail && <p className="text-xs text-secondary mt-1 whitespace-pre-line break-words">{it.detail}</p>}
            </div>
            <p className="text-sm font-medium text-primary flex-shrink-0">{money(it.cents)}</p>
          </div>
        ))}
        {sums.map(([k, v]) => (
          <div key={k} className="flex justify-between gap-4 pt-3">
            <p className="text-sm text-secondary">{k}</p>
            <p className="text-sm text-primary">{v}</p>
          </div>
        ))}
        <div className="flex justify-between gap-4 pt-3">
          <p className="text-base font-bold text-primary">{t('docTotal')}</p>
          <p className="text-base font-bold text-primary">{money(d.totalCents)}</p>
        </div>
      </div>

      {d.howToPay && !paid && (
        <div className="mt-6">
          <p className={label}>{t('docHowToPay')}</p>
          <p className="text-sm text-primary whitespace-pre-line break-words mt-1">{d.howToPay}</p>
        </div>
      )}
      {d.notes && (
        <div className="mt-6">
          <p className={label}>{t('notes')}</p>
          <p className="text-sm text-primary whitespace-pre-line break-words mt-1">{d.notes}</p>
        </div>
      )}
    </div>
  )
}
