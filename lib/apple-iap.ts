'use client'

import type { PurchasesPackage } from '@revenuecat/purchases-capacitor'
import type { BillingInterval, PlanKey } from '@/lib/plans'

// iOS app only: Apple In-App Purchase through RevenueCat's Capacitor plugin.
// The plugin talks to the native StoreKit layer that the iOS build includes
// (npx cap sync ios adds the RevenuecatPurchasesCapacitor pod). The website
// never calls any of this.
//
// The RevenueCat "app user id" is the COMPANY id: the subscription belongs to
// the company, whichever admin buys it, and the server checks it by that id.

let configuredFor: string | null = null

async function plugin() {
  const mod = await import('@revenuecat/purchases-capacitor')
  return mod.Purchases
}

export async function configurePurchases(companyId: string): Promise<void> {
  const apiKey = process.env.NEXT_PUBLIC_REVENUECAT_IOS_KEY
  if (!apiKey) throw new Error('In-app purchase is not set up yet.')
  const Purchases = await plugin()
  if (configuredFor === companyId) return
  const { isConfigured } = await Purchases.isConfigured()
  if (isConfigured) await Purchases.logIn({ appUserID: companyId })
  else await Purchases.configure({ apiKey, appUserID: companyId })
  configuredFor = companyId
}

export interface ApplePlanOption {
  plan: PlanKey
  interval: BillingInterval
  /** Localized price from the App Store, e.g. "$129.99". */
  price: string
  pkg: PurchasesPackage
}

function parseProduct(id: string): { plan: PlanKey; interval: BillingInterval } | null {
  const m = /^orbitops\.(crew|pro|business)\.(monthly|annual)$/.exec(id)
  if (!m) return null
  return { plan: m[1] as PlanKey, interval: m[2] === 'annual' ? 'year' : 'month' }
}

/** The plans for sale in the App Store, from RevenueCat's current offering. */
export async function loadApplePlans(): Promise<ApplePlanOption[]> {
  const Purchases = await plugin()
  const offerings = await Purchases.getOfferings()
  const pkgs = offerings.current?.availablePackages ?? []
  const out: ApplePlanOption[] = []
  for (const pkg of pkgs) {
    const parsed = parseProduct(pkg.product.identifier)
    if (parsed) out.push({ ...parsed, price: pkg.product.priceString, pkg })
  }
  return out
}

/** Returns false when the person closed Apple's sheet without buying. */
export async function buyApplePlan(option: ApplePlanOption): Promise<boolean> {
  const Purchases = await plugin()
  try {
    await Purchases.purchasePackage({ aPackage: option.pkg })
    return true
  } catch (err) {
    if ((err as { userCancelled?: boolean })?.userCancelled) return false
    const code = (err as { code?: string | number })?.code
    if (code === '1' || code === 1 || code === 'PURCHASE_CANCELLED') return false
    throw err
  }
}

export async function restoreApplePurchases(): Promise<void> {
  const Purchases = await plugin()
  await Purchases.restorePurchases()
}

export const APPLE_MANAGE_SUBSCRIPTIONS_URL = 'https://apps.apple.com/account/subscriptions'
