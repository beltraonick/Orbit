import { ft, money } from '@/lib/i18n/dict/finance'
import type { InvoiceDoc } from '@/lib/invoice/doc'
import { Pdf, PAGE_W, PAGE_H, wrap, type Rgb } from './pdf'

// The invoice as a PDF (US Letter). Neutral colors on purpose: the paper is
// the contractor's, not Orbit's.

export const INK: Rgb = [29, 29, 31]
export const GRAY: Rgb = [104, 104, 110]
export const RULE: Rgb = [221, 221, 226]
export const PAPER: Rgb = [245, 245, 247]
const WHITE: Rgb = [255, 255, 255]
const GREEN: Rgb = [28, 122, 46]
export const M = 48
export const RIGHT = PAGE_W - M
export const BOTTOM = PAGE_H - 64

/** Company on the left, name of the document on the right. Returns the y below it. */
export function drawHeader(pdf: Pdf, o: { company: string; lines: string[]; logo: Uint8Array | null; heading: string; sub: string; tag?: string }): number {
  let y = M
  const colW = 300
  if (o.logo) {
    const s = pdf.jpeg(o.logo, M, y, 170, 60)
    if (s) y += s.h + 10
  }
  for (const l of wrap(o.company, colW, 16, true).slice(0, 3)) { y += 15; pdf.text(M, y, l, { size: 16, bold: true }); y += 4 }
  for (const line of o.lines) for (const l of wrap(line, colW, 9)) { y += 12; pdf.text(M, y, l, { size: 9, color: GRAY }) }
  pdf.text(RIGHT, M + 20, o.heading, { size: 24, bold: true, align: 'right' })
  pdf.text(RIGHT, M + 38, o.sub, { size: 11, color: GRAY, align: 'right' })
  if (o.tag) pdf.text(RIGHT, M + 56, o.tag, { size: 11, bold: true, color: GREEN, align: 'right' })
  y = Math.max(y, M + (o.tag ? 58 : 40)) + 16
  pdf.line(M, y, RIGHT, INK, 1.5)
  return y
}

/** Company and page number at the foot of every page. */
export function drawFooters(pdf: Pdf, left: string, page: (i: number, n: number) => string) {
  for (let i = 0; i < pdf.pageCount; i++) {
    pdf.goTo(i)
    pdf.line(M, PAGE_H - 44, RIGHT, RULE)
    pdf.text(M, PAGE_H - 30, wrap(left, 380, 8)[0], { size: 8, color: GRAY })
    pdf.text(RIGHT, PAGE_H - 30, page(i + 1, pdf.pageCount), { size: 8, color: GRAY, align: 'right' })
  }
}

export function logoBytes(dataUrl: string | null): Uint8Array | null {
  const b64 = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl ?? '')?.[1]
  if (!b64) return null
  try {
    const bin = atob(b64)
    const out = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
    return out
  } catch { return null }
}

export function renderInvoicePdf(d: InvoiceDoc, payUrl: string | null): Uint8Array<ArrayBuffer> {
  const t = (k: Parameters<typeof ft>[1], v?: Record<string, string | number>) => ft(d.locale, k, v)
  const pdf = new Pdf(`${t('docInvoice')} #${d.number} - ${d.company.name}`)
  const paid = d.status === 'paid'
  let y = drawHeader(pdf, {
    company: d.company.name, lines: d.company.lines, logo: logoBytes(d.company.logo),
    heading: t('docInvoice'), sub: `#${d.number}`, tag: paid ? t('docPaid') : undefined,
  })

  // Bill to · Job · dates
  const label = (x: number, yy: number, s: string) => pdf.text(x, yy, s.toUpperCase(), { size: 7.5, bold: true, color: GRAY })
  const block = (x: number, w: number, title: string, name: string, lines: string[]) => {
    let yy = y + 24
    label(x, yy, title)
    yy += 2
    for (const l of wrap(name, w, 10, true)) { yy += 13; pdf.text(x, yy, l, { size: 10, bold: true }) }
    for (const s of lines) if (s) for (const l of wrap(s, w, 9)) { yy += 12; pdf.text(x, yy, l, { size: 9, color: GRAY }) }
    return yy
  }
  let low = y + 24
  if (d.client.name || d.client.lines.length) low = Math.max(low, block(M, 165, t('docBillTo'), d.client.name, d.client.lines))
  if (d.job) low = Math.max(low, block(M + 182, 165, t('project'), d.job.name, [d.job.address]))
  let dy = y + 24
  for (const [k, v] of [[t('docIssued'), d.issued], [t('dueDate'), d.due], [t('docPaidOn'), d.paidOn], [t('docReference'), d.reference]]) {
    if (!v) continue
    label(M + 364, dy, k)
    for (const l of wrap(v, RIGHT - M - 364, 10)) { dy += 13; pdf.text(M + 364, dy, l, { size: 10 }) }
    dy += 17
  }
  y = Math.max(low, dy - 17) + 28

  // Items
  const withQty = d.items.some(i => i.qty != null)
  const xQty = RIGHT - 160
  const xUnit = RIGHT - 80
  const textW = (withQty ? xQty - 45 : RIGHT - 110) - M - 8
  const head = () => {
    pdf.rect(M, y, RIGHT - M, 22, PAPER)
    label(M + 8, y + 14, t('docDescription'))
    const r = (x: number, s: string) => pdf.text(x, y + 14, s.toUpperCase(), { size: 7.5, bold: true, color: GRAY, align: 'right' })
    if (withQty) { r(xQty, t('docQty')); r(xUnit, t('docUnit')) }
    r(RIGHT - 8, t('docAmount'))
    y += 22
  }
  const room = (h: number, again = false) => {
    if (y + h <= BOTTOM) return
    pdf.addPage()
    y = M
    if (again) head()
  }
  room(60)
  head()
  for (const it of d.items) {
    const lines = wrap(it.text, textW, 10)
    const more = it.detail ? wrap(it.detail, textW, 9) : []
    // A normal line never splits between pages; only one taller than half a page may.
    const h = 14 + lines.length * 13 + more.length * 12
    room(Math.min(h, 340), true)
    y += 7
    const top = y + 10
    pdf.text(RIGHT - 8, top, money(it.cents), { size: 10, align: 'right' })
    if (it.qty != null) {
      pdf.text(xQty, top, it.qty, { size: 10, align: 'right' })
      pdf.text(xUnit, top, money(it.unitCents ?? 0), { size: 10, align: 'right' })
    }
    for (const l of lines) { room(16, true); pdf.text(M + 8, y + 10, l, { size: 10 }); y += 13 }
    for (const l of more) { room(16, true); pdf.text(M + 8, y + 9, l, { size: 9, color: GRAY }); y += 12 }
    y += 7
    pdf.line(M, y, RIGHT, RULE)
  }

  // Totals: kept together on one page
  const sums: [string, string][] = []
  if (d.subtotalCents != null) sums.push([t('docSubtotal'), money(d.subtotalCents)])
  if (d.discountCents > 0) sums.push([t('docDiscount'), `-${money(d.discountCents)}`])
  if (d.tax) sums.push([d.tax.label, money(d.tax.cents)])
  room(sums.length * 18 + 60)
  y += 10
  const xl = RIGHT - 240
  for (const [k, v] of sums) {
    y += 14
    pdf.text(xl + 12, y, k, { size: 10, color: GRAY })
    pdf.text(RIGHT - 8, y, v, { size: 10, align: 'right' })
    y += 4
  }
  y += 8
  pdf.rect(xl, y, 240, 38, INK)
  pdf.text(xl + 12, y + 24, t(paid ? 'amountPaid' : 'amountDue'), { size: 11, bold: true, color: WHITE })
  pdf.text(RIGHT - 12, y + 25, money(d.totalCents), { size: 17, bold: true, color: WHITE, align: 'right' })
  y += 38

  // How to pay, notes
  const para = (title: string, text: string) => {
    const lines = wrap(text, RIGHT - M, 10)
    room(Math.min(28 + lines.length * 14, 120))
    y += 26
    label(M, y, title)
    y += 4
    for (const l of lines) { room(14); y += 14; pdf.text(M, y, l, { size: 10 }) }
  }
  if (!paid && d.status !== 'processing') {
    para(t('docHowToPay'), [d.howToPay, payUrl ? t('docPayOnline', { url: payUrl }) : '', !d.howToPay && !payUrl ? t('docContactToPay', { company: d.company.name }) : ''].filter(Boolean).join('\n'))
  }
  if (d.notes) para(t('notes'), d.notes)

  drawFooters(pdf, `${d.company.name} · ${t('docInvoice')} #${d.number}`, (i, n) => t('docPage', { i, n }))
  return pdf.output()
}
