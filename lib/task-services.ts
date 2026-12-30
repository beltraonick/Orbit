// Services inside a room task that are paid per job ("subcontracts"):
// service + person + amount. Ticking one releases that person's pay.
// Types and arithmetic only; reading and saving is app/actions/taskPay.ts.

export type PersonType = 'employee' | 'worker'

export interface ServiceItem {
  id: string
  service: string
  person_type: PersonType
  person_id: string
  person_name: string
  amount: number
  /** Ticked = done and pay released. */
  done: boolean
  /** Ticked by the room's "Complete" button, so reopening the room takes it back. */
  by_room: boolean
  /** Already inside a finalized payroll: nothing about it can change. */
  locked: boolean
  /** Payroll day of the released pay. */
  day: string | null
}

export interface TaskPay { items: ServiceItem[]; version: string | null }
export type PayMap = Record<string, TaskPay>
/** `also` = this person also earns by day or by hour. */
export interface PayPerson { id: string; type: PersonType; full_name: string; also: 'day' | 'hour' | null }

export const NO_PAY: TaskPay = { items: [], version: null }

export function newService(): ServiceItem {
  // crypto.randomUUID only exists on https; getRandomValues is everywhere.
  const b = Array.from(crypto.getRandomValues(new Uint8Array(16)))
  b[6] = (b[6] & 15) | 64
  b[8] = (b[8] & 63) | 128
  const h = b.map(x => x.toString(16).padStart(2, '0')).join('')
  const id = `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`
  return { id, service: '', person_type: 'employee', person_id: '', person_name: '', amount: 0, done: false, by_room: false, locked: false, day: null }
}

export function money(n: number): string {
  return n.toLocaleString('en-US', { style: 'currency', currency: 'USD' })
}

/** Reads "200", "200.50", "200,50", "1,200" and "1.200,50". NaN if it isn't a number. */
export function parseAmount(text: string): number {
  const s = text.replace(/[^\d.,-]/g, '')
  if (!s || !/^\d[\d.,]*$/.test(s)) return NaN
  const cut = Math.max(s.lastIndexOf('.'), s.lastIndexOf(','))
  const decimals = cut >= 0 ? s.length - cut - 1 : 0
  const whole = decimals === 1 || decimals === 2 ? s.slice(0, cut) : s
  const n = Number(whole.replace(/[.,]/g, '') + (whole === s ? '' : `.${s.slice(cut + 1)}`))
  return Math.round(n * 100) / 100
}

export const sum = (items: { amount: number }[]) => items.reduce((a, i) => a + Math.round(i.amount * 100), 0) / 100

export interface PayChange {
  /** Now ticked: this pay will be released. */
  release: ServiceItem[]
  /** Was released and was unticked or removed: this pay goes away. */
  cancel: ServiceItem[]
  /** Still released, but person or amount is different. */
  change: { from: ServiceItem; to: ServiceItem }[]
}

export function payChange(before: ServiceItem[], after: ServiceItem[]): PayChange {
  const old = new Map(before.map(i => [i.id, i]))
  const now = new Map(after.map(i => [i.id, i]))
  return {
    release: after.filter(i => i.done && !old.get(i.id)?.done),
    cancel: before.filter(i => i.done && !now.get(i.id)?.done),
    change: after.flatMap(to => {
      const from = old.get(to.id)
      return from?.done && to.done && (from.amount !== to.amount || from.person_id !== to.person_id) ? [{ from, to }] : []
    }),
  }
}

export const hasPayChange = (c: PayChange) => c.release.length + c.cancel.length + c.change.length > 0

const same = (a: ServiceItem, b?: ServiceItem) =>
  !!b && a.service.trim() === b.service && a.person_id === b.person_id && a.amount === b.amount && a.done === b.done && a.by_room === b.by_room
/** Anything to save at all, paid or not. */
export const itemsChanged = (before: ServiceItem[], after: ServiceItem[]) =>
  before.length !== after.length || after.some(i => !same(i, before.find(o => o.id === i.id)))

/** Completing the room ticks every service that was still open. */
export const completeAll = (items: ServiceItem[]) => items.map(i => (i.done ? i : { ...i, done: true, by_room: true }))
/** Reopening takes back only what the "Complete" button had ticked and wasn't paid yet. */
export const reopenAll = (items: ServiceItem[]) => items.map(i => (i.by_room && !i.locked ? { ...i, done: false, by_room: false } : i))
