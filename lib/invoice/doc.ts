import { ft, fmtDate, money, type FinLocale } from '@/lib/i18n/dict/finance'

// What an invoice shows, decided in one place, so the page the client opens
// (components/finance/InvoiceDocument) and the PDF (lib/pdf/invoice) always
// say the same thing. Nothing here changes an amount: the total is the one
// saved in the invoice.

export interface InvoiceItem {
  text: string
  detail?: string
  qty?: string
  unitCents?: number
  cents: number
}

export interface InvoiceDoc {
  locale: FinLocale
  number: number
  title: string
  status: 'draft' | 'sent' | 'processing' | 'paid' | 'void'
  company: { name: string; lines: string[]; logo: string | null }
  client: { name: string; lines: string[] }
  job: { name: string; address: string } | null
  issued: string
  due: string
  paidOn: string
  reference: string
  items: InvoiceItem[]
  subtotalCents: number | null
  discountCents: number
  tax: { label: string; cents: number } | null
  totalCents: number
  howToPay: string
  notes: string
}

/** One invoice as it comes from the database, with the names it points to. */
export interface InvoiceSource {
  number: number
  title: string
  notes: string | null
  amount_cents: number | string
  due_date: string | null
  client_name: string | null
  client_email: string | null
  status: InvoiceDoc['status']
  sent_at: string | null
  paid_at: string | null
  created_at: string
  milestone_index: number | null
  company: { name: string } | null
  project: { name: string; address: string | null } | null
  contract: { number: number; total_cents: number | string; milestones: unknown } | null
  change_order: { title: string; description: string | null } | null
}

export function buildInvoiceDoc(inv: InvoiceSource, locale: FinLocale, tz: string): InvoiceDoc {
  const t = (k: Parameters<typeof ft>[1], v?: Record<string, string | number>) => ft(locale, k, v)
  const total = Number(inv.amount_cents)
  const stages = Array.isArray(inv.contract?.milestones) ? inv.contract.milestones.length : 0
  const reference = inv.contract
    ? [t('contractN', { n: inv.contract.number }), inv.milestone_index != null && stages > 1 ? t('stageOf', { i: inv.milestone_index + 1, n: stages }) : ''].filter(Boolean).join(' · ')
    : inv.change_order ? t('docChangeOrder') : ''
  const detail = inv.contract
    ? t('docContractTotal', { total: money(Number(inv.contract.total_cents)) })
    : inv.change_order?.description?.trim() || undefined
  return {
    locale,
    number: Number(inv.number),
    title: inv.title,
    status: inv.status,
    company: { name: inv.company?.name ?? '', lines: [], logo: null },
    client: { name: inv.client_name ?? '', lines: inv.client_email ? [inv.client_email] : [] },
    job: inv.project ? { name: inv.project.name, address: inv.project.address ?? '' } : null,
    issued: fmtDate(inv.sent_at ?? inv.created_at, locale, tz),
    due: fmtDate(inv.due_date, locale),
    paidOn: inv.status === 'paid' ? fmtDate(inv.paid_at, locale, tz) : '',
    reference,
    items: [{ text: inv.title, detail, cents: total }],
    subtotalCents: null,
    discountCents: 0,
    tax: null,
    totalCents: total,
    howToPay: '',
    notes: inv.notes?.trim() ?? '',
  }
}

/** "Invoice-7-Blue-Ridge-Builders.pdf": plain letters only, so every phone and mail app accepts it. */
export function invoiceFileName(d: InvoiceDoc): string {
  const name = d.company.name.normalize('NFD').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40)
  return `Invoice-${d.number}${name ? `-${name}` : ''}.pdf`
}
