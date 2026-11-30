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
 *   'none'  — an older iOS build without it (1.0, as approved by Apple):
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
    setChannel(cap?.isPluginAvailable?.('Purchases') === true ? 'apple' : 'none')
  }, [])
  return channel
}
