# iOS 1.1 — company sign-up + Apple In-App Purchase

> iOS 1.0 was approved by Apple (Nov 30, 2026). The website code is safe to
> run for every installed app: `useSalesChannel()` keeps the 1.0 build
> exactly as approved (no company sign-up, no plans) and only builds that
> include the RevenueCat "Purchases" plugin (1.1+) show sign-up + IAP.
> In-app purchase stays off until the steps below are done.

## What this branch changes

- Company sign-up (“Create account”) is back inside the iOS app.
- iOS Settings → Plan & Billing sells Crew / Pro / Business (monthly and
  annual) with Apple In-App Purchase through RevenueCat, with “Restore
  purchases”, “Manage subscription” and the auto-renew disclosure (3.1.2).
- The server confirms every App Store purchase with RevenueCat
  (`lib/apple-billing.ts`, `/api/billing/revenuecat`). A company pays through
  Stripe (website) or Apple (app), never both.
- The website keeps Stripe; an Apple-managed plan shows a notice there.
- Migration `056_apple_in_app_purchase.sql` (additive; does not apply 055).

## Order of release (after 1.0 is approved)

1. App Store Connect (Account Holder):
   - App Store Small Business Program (15% commission).
   - Business → Agreements: Paid Apps Agreement active (bank + tax).
   - Monetization → Subscriptions → group “OrbitOps Plans” with:
     `orbitops.crew.monthly`, `orbitops.crew.annual`,
     `orbitops.pro.monthly`, `orbitops.pro.annual`,
     `orbitops.business.monthly`, `orbitops.business.annual`.
2. RevenueCat: project + iOS app (bundle `com.nicollasbeltrao.orbitops`),
   App Store Connect API / shared secret, the 6 products in one “current”
   offering, webhook to `https://<app>/api/billing/revenuecat` with an
   Authorization value.
3. Vercel env vars (production):
   `NEXT_PUBLIC_REVENUECAT_IOS_KEY` (public `appl_…` key),
   `REVENUECAT_SECRET_KEY` (`sk_…`), `REVENUECAT_WEBHOOK_AUTH`.
4. Database: backup, then run migration 056.
5. New iOS build (Codemagic) — includes the RevenueCat native pod.
   Test on TestFlight with an App Store sandbox account: buy, restore,
   cancel, upgrade.
6. Merge to main, then submit iOS 1.1 with the subscriptions attached.
