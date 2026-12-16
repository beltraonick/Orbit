// Finance (contracts, invoices, paying the crew) — on/off switch and fees.
//
// ORBIT_PAYMENTS
//   unset / "off"      → Finance is hidden for every company (default).
//   "on"               → shown to every company.
//   "<id>,<id>,..."    → shown only to these company ids (pilot).
//
// Fees (all optional, in basis points / cents):
//   ORBIT_FEE_BPS               Orbit's share of each client payment. Default 50 (0.5%).
//   ORBIT_FEE_CAP_CENTS         Most Orbit takes from one client payment. Default 20000 ($200).
//   ORBIT_PAYOUT_FEE_CENTS      Orbit's fee per person paid in a crew payment. Default 250 ($2.50).
// Stripe's own cost is added on top so the company always sees one fee:
//   card 2.9% + 30¢, bank (ACH) 0.8% up to $5.

export function paymentsEnabledFor(companyId: string | null | undefined): boolean {
  const v = (process.env.ORBIT_PAYMENTS ?? '').trim()
  if (!v || v === 'off') return false
  if (v === 'on') return true
  if (!companyId) return false
  return v.split(',').map(s => s.trim()).includes(companyId)
}

function intEnv(name: string, fallback: number): number {
  const n = Number(process.env[name])
  return Number.isFinite(n) && n >= 0 ? Math.round(n) : fallback
}

export type PayMethod = 'card' | 'ach'

/** Stripe's processing cost for one payment of `cents`. */
export function stripeCostCents(cents: number, method: PayMethod): number {
  if (method === 'card') return Math.round(cents * 0.029) + 30
  return Math.min(Math.round(cents * 0.008), 500)
}

/** Orbit's own share of a client payment. */
export function orbitInvoiceFeeCents(cents: number): number {
  const bps = intEnv('ORBIT_FEE_BPS', 50)
  const cap = intEnv('ORBIT_FEE_CAP_CENTS', 20000)
  return Math.min(Math.round((cents * bps) / 10000), cap)
}

/** Total fee kept from a client payment (Stripe + Orbit). The company receives amount − fee. */
export function invoiceFeeCents(cents: number, method: PayMethod): number {
  return Math.min(stripeCostCents(cents, method) + orbitInvoiceFeeCents(cents), cents)
}

/** Fee the company pays on top of a crew payment (always by bank / ACH). */
export function payoutFeeCents(totalCents: number, people: number): number {
  const perPerson = intEnv('ORBIT_PAYOUT_FEE_CENTS', 250)
  return stripeCostCents(totalCents, 'ach') + perPerson * people
}
