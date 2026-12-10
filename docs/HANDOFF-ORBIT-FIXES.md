# Orbit Constructions — fixes in progress (handoff)

Branch: `claude/login-issue-repo-rename-85z70o` (main is at the same commit for item 1).

## Item 1 — App domain: DONE (on main)
- `app.orbitconstructions.com` added to Vercel project `orbit` (team Fleet Glass), verified, DNS OK (Cloudflare CNAME `app` DNS only + TXT `_vercel`).
- Vercel env `CANONICAL_APP_HOST=app.orbitconstructions.com` (production).
- `middleware.ts`: 301 from `orbitconstructions.vercel.app` / `gestao-upperconstruction.vercel.app` to the new domain for browser page GETs only.
  NOT redirected: iOS app (WKAppBoundDomains only allows the vercel.app host; its WebView UA has no `Safari/`), `/api` (Stripe, RevenueCat, QBO, cron), non-GET, preview deployments.
- `lib/app-url.ts`: reset-password and client activation links no longer point at localhost.
- Open: `RESEND_API_KEY` is missing in Vercel, so password reset emails are not sent. Owner must add the key (never paste it in chat).
- iOS 1.1: when built, add `app.orbitconstructions.com` to `WKAppBoundDomains` and switch `server.url` in `capacitor.config.ts`.

## Marketing site links (part of item 1): TODO
- Marketing site repo is probably `thomasjvidal/site-orbit` (orbitconstructions.com + www point to Vercel, but the project is not in the Fleet Glass or upper teams — likely another Vercel account).
- Replace every `orbitconstructions.vercel.app` link (signup, login, terms, privacy) with `https://app.orbitconstructions.com`.

## Items 2–9: TODO (one at a time, confirm each with the owner)
2. Brand "Orbit Constructions" everywhere (remove visible "OrbitOps"; terms/privacy: "Beltrão LLC", contact we@novarks.com).
3. App Store button live: https://apps.apple.com/us/app/orbit-constructions/id6823703961 ; remove "Coming soon"; "Android coming soon" only on /download.
4. Social proof section behind a flag (no client name/logo without authorization); generic version can go live.
5. Required terms checkbox on signup; terms clauses (plans, 30-day trial, recurring billing, cancel, refund, data after cancel); min password 8.
6. Login placeholder `you@company.com`; /contact page; no dead social icons.
7. sitemap.xml + robots.txt; meta description + Open Graph on every page; one H1 per page.
8. "See Orbit in action" video section (no autoplay with sound), ready for the video link.
9. EN/PT/ES switcher on marketing site (home, features, pricing).

Rules: don't change prices, plans or product features. Push to main only when the owner says so.
