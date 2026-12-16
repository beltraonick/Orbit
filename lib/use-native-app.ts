'use client'

import { useEffect, useState } from 'react'

// True inside the iOS app (the Capacitor wrapper injects window.Capacitor
// into the WebView), false in a normal browser, null until known.
//
// Used to pick how plans are sold: inside the iOS app only through Apple's
// In-App Purchase (components/billing/AppleBillingSection.tsx), on the
// website through Stripe (components/billing/PlanBillingSection.tsx).
export function useIsNativeApp(): boolean | null {
  const [native, setNative] = useState<boolean | null>(null)
  useEffect(() => {
    const cap = (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean; getPlatform?: () => string } }).Capacitor
    setNative(!!cap && (cap.isNativePlatform?.() === true || (cap.getPlatform?.() ?? 'web') !== 'web'))
  }, [])
  return native
}

/**
 * How this screen may sell plans / create companies:
 *   'web'   — a normal browser: company sign-up + Stripe.
 *   'apple' — an iOS build that includes Apple In-App Purchase (RevenueCat's
 *             native "Purchases" plugin, iOS 1.1+): company sign-up + IAP.
 *   'none'  — an iOS build without it (1.0), or Apple sales not turned on yet:
 *             no company sign-up, no plans, no prices — exactly as reviewed.
 *   null    — not known yet (first render).
 * The iOS app loads the live website, so this keeps every installed version
 * of the app showing what Apple approved for that version.
 */
export type SalesChannel = 'web' | 'apple' | 'none'

export function useSalesChannel(): SalesChannel | null {
  const [channel, setChannel] = useState<SalesChannel | null>(null)
  useEffect(() => {
    const cap = (window as unknown as {
      Capacitor?: {
        isNativePlatform?: () => boolean
        getPlatform?: () => string
        isPluginAvailable?: (name: string) => boolean
      }
    }).Capacitor
    const native = !!cap && (cap.isNativePlatform?.() === true || (cap.getPlatform?.() ?? 'web') !== 'web')
    if (!native) { setChannel('web'); return }
    // Apple sales (company sign-up + plans through In-App Purchase) only
    // when turned on in Vercel (NEXT_PUBLIC_IOS_IN_APP_PURCHASE=on), after the
    // App Store products are ready. Until then every app version — 1.1
    // included — shows exactly what Apple approved: no sign-up, no plans.
    // The Android app sells the same plans through Google Play Billing (same
    // RevenueCat plugin), turned on separately with
    // NEXT_PUBLIC_ANDROID_IN_APP_PURCHASE=on. 'apple' means "bought in the
    // app's store" on both.
    const android = cap?.getPlatform?.() === 'android'
    const storeSalesOn = android
      ? process.env.NEXT_PUBLIC_ANDROID_IN_APP_PURCHASE === 'on'
      : process.env.NEXT_PUBLIC_IOS_IN_APP_PURCHASE === 'on'
    setChannel(storeSalesOn && cap?.isPluginAvailable?.('Purchases') === true ? 'apple' : 'none')
  }, [])
  return channel
}
