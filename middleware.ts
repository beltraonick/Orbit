import { NextResponse, type NextRequest } from 'next/server'

const SESSION_COOKIE = 'uc_session'

const PUBLIC_PATHS = [
  '/login', '/register', '/signup', '/pending', '/activate',
  '/forgot-password', '/reset-password', '/adminnovarkadmin',
  // Legal pages — required for App Store review.
  '/terms', '/privacy',
  // Static PWA files: fetched without a session.
  '/sw.js', '/manifest.json',
  // Finance links sent to clients and crew (each checks its own token).
  '/sign/', '/pay/', '/get-paid/',
]

// API routes that must be reachable without a session cookie.
// Everything else under /api relies on its own getCurrentUser() guard.
const PUBLIC_API_PATHS = [
  '/api/qbo/callback',   // OAuth redirect — validates CSRF state cookies instead
  '/api/cron/',          // Protected by CRON_SECRET bearer token
  '/api/version',        // Returns build ID for AppUpdater hot-reload detection
  '/api/auth/signed-out', // Only clears the session cookie and goes to /login
  '/api/billing/webhook', // Stripe → OrbitOps, verified by its signature
  '/api/billing/revenuecat', // RevenueCat → OrbitOps, verified by its auth header
  '/api/payments/webhook', // Stripe Connect → Orbit (Finance), verified by its signature
]

// Browsers that open the old vercel.app addresses are sent (301) to the
// app's own domain, set in CANONICAL_APP_HOST (e.g. app.orbitconstructions.com).
// Not redirected:
//  - the iOS app: it may only load orbitconstructions.vercel.app
//    (WKAppBoundDomains) — its WebView user agent has no "Safari/" token;
//  - the Android app (user agent "OrbitAndroid/");
//  - /api (webhooks, cron, OAuth callbacks) and anything but GET/HEAD.
// With CANONICAL_APP_HOST unset nothing is redirected.
const OLD_APP_HOSTS = ['orbitconstructions.vercel.app', 'gestao-upperconstruction.vercel.app']

function canonicalRedirect(request: NextRequest): NextResponse | null {
  const target = process.env.CANONICAL_APP_HOST?.trim()
  if (!target) return null
  const host = (request.headers.get('host') ?? '').toLowerCase()
  if (!OLD_APP_HOSTS.includes(host)) return null
  if (request.method !== 'GET' && request.method !== 'HEAD') return null
  const { pathname, search } = request.nextUrl
  if (pathname.startsWith('/api') || pathname === '/sw.js') return null
  const ua = request.headers.get('user-agent') ?? ''
  if (!/Safari\/|Firefox\//.test(ua)) return null
  // The Android app's WebView says "Safari/" too; leaving its address would
  // open the system browser, so it stays where the app loaded it.
  if (ua.includes('OrbitAndroid/')) return null
  return NextResponse.redirect(`https://${target}${pathname}${search}`, 301)
}

export function middleware(request: NextRequest) {
  const redirect = canonicalRedirect(request)
  if (redirect) return redirect

  const { pathname } = request.nextUrl

  if (PUBLIC_PATHS.some(p => pathname.startsWith(p))) {
    return NextResponse.next()
  }

  if (PUBLIC_API_PATHS.some(p => pathname.startsWith(p))) {
    return NextResponse.next()
  }

  // API routes handle their own session check via getCurrentUser().
  // Middleware only enforces a cookie-present check here; the route itself
  // verifies the signature and extracts the user.
  if (pathname.startsWith('/api')) {
    const token = request.cookies.get(SESSION_COOKIE)?.value
    if (!token) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }
    return NextResponse.next()
  }

  const token = request.cookies.get(SESSION_COOKIE)?.value
  if (!token) {
    return NextResponse.redirect(new URL('/login', request.url))
  }

  return NextResponse.next()
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)'],
}
