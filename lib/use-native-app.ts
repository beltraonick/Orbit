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
