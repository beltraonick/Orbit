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

/** The Android app buys through Google Play; the iPhone app through Apple. */
export function isAndroidApp(): boolean {
  if (typeof window === 'undefined') return false
  const cap = (window as unknown as { Capacitor?: { getPlatform?: () => string } }).Capacitor
  return cap?.getPlatform?.() === 'android'
}

// Returns the module, never the plugin itself: a Capacitor plugin is a Proxy
// that answers any name, so returning it from an async function makes the
// Promise call its fake `then` and wait forever (plans never load on iPhone).
async function plugin() {
  return import('@revenuecat/purchases-capacitor')
}

export async function configurePurchases(companyId: string): Promise<void> {
  const apiKey = isAndroidApp() ? process.env.NEXT_PUBLIC_REVENUECAT_ANDROID_KEY : process.env.NEXT_PUBLIC_REVENUECAT_IOS_KEY
  if (!apiKey) throw new Error('In-app purchase is not set up yet.')
  const { Purchases } = await plugin()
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

// App Store: orbitops.<plan>.<monthly|annual>
// Google Play: subscription orbitops.<plan> with base plan monthly|annual,
// which RevenueCat reports as orbitops.<plan>:<monthly|annual>.
function parseProduct(id: string): { plan: PlanKey; interval: BillingInterval } | null {
  const m = /^orbitops\.(crew|pro|business)[.:](monthly|annual)$/.exec(id)
  if (!m) return null
  return { plan: m[1] as PlanKey, interval: m[2] === 'annual' ? 'year' : 'month' }
}

/** The plans for sale in the App Store, from RevenueCat's current offering. */
export async function loadApplePlans(): Promise<ApplePlanOption[]> {
  const { Purchases } = await plugin()
  const offerings = await Purchases.getOfferings()
  const pkgs = offerings.current?.availablePackages ?? []
  const out: ApplePlanOption[] = []
  for (const pkg of pkgs) {
    const parsed = parseProduct(pkg.product.identifier)
    if (parsed) out.push({ ...parsed, price: pkg.product.priceString, pkg })
  }
  return out
}

// What the store says when a purchase fails. On iPhone the plugin only passes
// on the message and RevenueCat's error code: `userCancelled` and the store's
// own error never reach this side.
function errorCode(err: unknown): string | null {
  const code = (err as { code?: string | number } | null)?.code
  return code == null ? null : String(code)
}

/**
 * True when the store reports "cancelled". That is the person closing the
 * sheet, but StoreKit also answers this way when the sign-in fails after the
 * password (seen with TestFlight on iOS 27), and the two can't be told apart.
 */
export function isStoreCancelled(err: unknown): boolean {
  if ((err as { userCancelled?: boolean } | null)?.userCancelled) return true
  const code = errorCode(err)
  return code === '1' || code === 'PURCHASE_CANCELLED'
}

/** RevenueCat's error code to show on screen, e.g. "2". Never the message. */
export function storeErrorCode(err: unknown): string | null {
  const code = errorCode(err)
  return code && /^[A-Z0-9_]{1,40}$/i.test(code) ? code : null
}

/** Returns false when the store says the purchase was cancelled. */
export async function buyApplePlan(option: ApplePlanOption): Promise<boolean> {
  const { Purchases } = await plugin()
  try {
    await Purchases.purchasePackage({ aPackage: option.pkg })
    return true
  } catch (err) {
    if (isStoreCancelled(err)) return false
    throw err
  }
}

export async function restoreApplePurchases(): Promise<void> {
  const { Purchases } = await plugin()
  await Purchases.restorePurchases()
}

export const APPLE_MANAGE_SUBSCRIPTIONS_URL = 'https://apps.apple.com/account/subscriptions'
export const GOOGLE_MANAGE_SUBSCRIPTIONS_URL = 'https://play.google.com/store/account/subscriptions?package=com.nicollasbeltrao.orbitops'

export function manageSubscriptionsUrl(): string {
  return isAndroidApp() ? GOOGLE_MANAGE_SUBSCRIPTIONS_URL : APPLE_MANAGE_SUBSCRIPTIONS_URL
}
