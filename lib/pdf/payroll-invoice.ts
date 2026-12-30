import { Pdf, wrap, type Rgb } from './pdf'
import { drawHeader, drawFooters, INK, GRAY, RULE, PAPER, M, RIGHT, BOTTOM } from './invoice'

// Payroll › "Invoice PDF": the pay period, who worked, and what each person is
// owed. First page: the total and one line per person. After it, each person's
// days. Always in English, like the CSV. It only prints the numbers Payroll
// already worked out.

export interface PayrollLine { date: string; type: string; text: string; amount: number }
export interface PayrollPerson { name: string; kind: string; lines: PayrollLine[]; payroll: number; extra: number; reimbursed: number }
export interface PayrollInvoice {
  company: string
  period: string
  issued: string
  people: PayrollPerson[]
  payrollTotal: number
  overtimeTotal: number
  extraTotal: number
  reimbursedTotal: number
  total: number
}

const WHITE: Rgb = [255, 255, 255]
const usd = (n: number) => n.toLocaleString('en-US', { style: 'currency', currency: 'USD' })
const cents = (n: number) => Math.round(n * 100)

export function renderPayrollInvoicePdf(d: PayrollInvoice): Uint8Array<ArrayBuffer> {
  const pdf = new Pdf(`Payroll Invoice ${d.period} - ${d.company}`)
  let y = drawHeader(pdf, { company: d.company, lines: [], logo: null, heading: 'PAYROLL INVOICE', sub: d.period })
  const label = (x: number, s: string, align: 'left' | 'right' = 'left') => pdf.text(x, y, s.toUpperCase(), { size: 7.5, bold: true, color: GRAY, align })
  const room = (h: number, again?: () => void) => {
    if (y + h <= BOTTOM) return
    pdf.addPage()
    y = M
    again?.()
  }

  y += 24
  for (const [x, k] of [[M, 'Invoice date'], [M + 130, 'Pay period'], [M + 330, 'People']] as [number, string][]) label(x, k)
  y += 14
  pdf.text(M, y, d.issued)
  pdf.text(M + 130, y, d.period)
  pdf.text(M + 330, y, String(d.people.length))
  y += 26

  // One line per person
  const withReimb = d.reimbursedTotal !== 0
  const cols = [RIGHT - 8 - (withReimb ? 255 : 170), RIGHT - 8 - (withReimb ? 170 : 85), ...(withReimb ? [RIGHT - 8 - 85] : []), RIGHT - 8]
  const sumHead = () => {
    pdf.rect(M, y, RIGHT - M, 22, PAPER)
    y += 14
    label(M + 8, 'Name')
    ;['Payroll', 'Extras', ...(withReimb ? ['Reimbursed'] : []), 'Total'].forEach((h, i) => label(cols[i], h, 'right'))
    y += 8
  }
  sumHead()
  for (const p of d.people) {
    const name = wrap(p.name, cols[0] - 70 - M, 10)
    room(12 + name.length * 13, sumHead)
    y += 6
    const top = y + 10
    ;[p.payroll, p.extra, ...(withReimb ? [p.reimbursed] : []), p.payroll + p.extra + p.reimbursed]
      .forEach((v, i, all) => pdf.text(cols[i], top, v === 0 && i < all.length - 1 ? '-' : usd(v), { align: 'right', bold: i === all.length - 1 }))
    for (const l of name) { pdf.text(M + 8, y + 10, l); y += 13 }
    y += 6
    pdf.line(M, y, RIGHT, RULE)
  }

  // Totals
  const sums = ([['Payroll', d.payrollTotal], ['Overtime', d.overtimeTotal], ['Extras', d.extraTotal], ['Reimbursements', d.reimbursedTotal]] as [string, number][]).filter(s => s[1] !== 0)
  room(sums.length * 18 + 60)
  y += 10
  const xl = RIGHT - 240
  for (const [k, v] of sums) {
    y += 14
    pdf.text(xl + 12, y, k, { color: GRAY })
    pdf.text(RIGHT - 8, y, usd(v), { align: 'right' })
    y += 4
  }
  y += 8
  pdf.rect(xl, y, 240, 38, INK)
  pdf.text(xl + 12, y + 24, 'Total', { size: 11, bold: true, color: WHITE })
  pdf.text(RIGHT - 12, y + 25, usd(d.total), { size: 17, bold: true, color: WHITE, align: 'right' })
  y += 38

  // Each person's days
  let rounded = false
  room(140)
  y += 36
  pdf.text(M, y, 'Details', { size: 13, bold: true })
  y += 4
  for (const p of d.people) {
    const total = p.payroll + p.extra + p.reimbursed
    const head = (more: boolean) => {
      pdf.text(M, y + 12, `${wrap(p.name, 330, 11, true)[0]}${more ? ' (continued)' : ''}`, { size: 11, bold: true })
      pdf.text(RIGHT - 8, y + 12, p.kind, { size: 9, color: GRAY, align: 'right' })
      y += 20
      pdf.line(M, y, RIGHT, INK, 1)
    }
    room(80)
    y += 16
    head(false)
    for (const l of p.lines) {
      const text = wrap(l.text, RIGHT - 90 - (M + 150), 9)
      room(10 + text.length * 12, () => head(true))
      y += 5
      const top = y + 9
      pdf.text(M, top, l.date, { size: 9 })
      pdf.text(M + 62, top, l.type, { size: 9, color: GRAY })
      pdf.text(RIGHT - 8, top, usd(l.amount), { size: 9, align: 'right' })
      for (const s of text) { room(12, () => head(true)); pdf.text(M + 150, y + 9, s, { size: 9 }); y += 12 }
      y += 5
      pdf.line(M, y, RIGHT, RULE, 0.5)
    }
    room(20, () => head(true))
    y += 16
    pdf.text(RIGHT - 90, y, 'Subtotal', { size: 9, color: GRAY, align: 'right' })
    pdf.text(RIGHT - 8, y, usd(total), { size: 10, bold: true, align: 'right' })
    if (p.lines.reduce((s, l) => s + cents(l.amount), 0) !== cents(total)) rounded = true
  }
  if (rounded) {
    room(30)
    y += 24
    pdf.text(M, y, 'Hourly lines are shown rounded to the cent. Totals use the exact time worked, so they can differ by a cent or two.', { size: 8, color: GRAY })
  }
  drawFooters(pdf, `${d.company} · Payroll ${d.period}`, (i, n) => `Page ${i} of ${n}`)
  return pdf.output()
}
