'use client'

import Link from 'next/link'
import { useTranslation } from '@/lib/i18n/LocaleContext'
import { useSalesChannel } from '@/lib/use-native-app'
import { isAndroidApp } from '@/lib/apple-iap'
import type { AccessState, BillingProvider } from '@/lib/billing'

// Top-of-screen notice about the company's plan: trial ending, payment
// failed, or trial over. "Choose a plan" opens Settings → Plan & Billing,
// which is Stripe on the website and Apple In-App Purchase in the iOS app.

export function AccountBanner({
  role,
  state,
  blocked,
  trialDaysLeft,
  subscribed,
  provider = null,
}: {
  role: 'admin' | 'employee'
  state: AccessState
  blocked: boolean
  trialDaysLeft: number | null
  subscribed: boolean
  provider?: BillingProvider | null
}) {
  const { t } = useTranslation()
  const channel = useSalesChannel()
  // iOS 1.0 (no in-app purchase): never a price, a plan or a way to pay —
  // only that the account needs attention (as approved by Apple).
  const noSales = channel !== 'web' && channel !== 'apple'
  const native = channel === 'apple' || channel === 'none'
  const b = (key: string, n?: number) => t(`admin.billing.${key}`).split('{n}').join(String(n ?? ''))

  let tone: 'red' | 'amber' | null = null
  let text = ''
  let link: { href: string; label: string } | null = null

  if (role === 'employee') {
    if (!blocked) return null
    tone = 'red'
    text = b('bannerEmployee')
  } else if (blocked) {
    tone = 'red'
    text = noSales ? b('bannerAttention') : b(state === 'canceled' ? 'bannerCanceled' : 'bannerBlocked')
    link = { href: '/admin/settings#plan', label: b('choosePlanLink') }
  } else if (state === 'past_due') {
    tone = 'amber'
    const store = provider === 'apple'
    text = noSales || (native && !store) ? b('bannerAttention')
      : native ? b(isAndroidApp() ? 'googlePastDue' : 'applePastDue')
      : b(store ? 'storePastDue' : 'bannerPastDue')
    link = native || store ? null : { href: '/admin/settings#plan', label: b('updateCardLink') }
  } else if (state === 'trial' && !subscribed && trialDaysLeft != null && trialDaysLeft <= 9) {
    if (noSales) return null
    tone = 'amber'
    text = b('bannerTrialEnding', trialDaysLeft)
    link = { href: '/admin/settings#plan', label: b('choosePlanLink') }
  }

  if (!tone) return null
  const cls = tone === 'red' ? 'bg-danger/10 border-danger/30 text-danger' : 'bg-amber/10 border-amber/30 text-primary'

  return (
    <div className={`mx-4 md:mx-8 mt-3 rounded-input border px-4 py-3 text-sm flex items-center justify-between gap-3 flex-wrap ${cls}`} role="status">
      <span>{text}</span>
      {link && !noSales && (
        <Link href={link.href} className="font-semibold underline whitespace-nowrap">{link.label}</Link>
      )}
    </div>
  )
}
