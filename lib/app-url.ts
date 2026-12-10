import { headers } from 'next/headers'

// Public address of the app. Links that leave the app (password reset,
// client activation emails) use it so they never point at localhost.
// Order: NEXT_PUBLIC_APP_URL if set → the host the request came in on →
// the app's own domain.
export const DEFAULT_APP_URL = 'https://app.orbitconstructions.com'

export function appBaseUrl(): string {
  const env = process.env.NEXT_PUBLIC_APP_URL?.trim()
  if (env) return env.replace(/\/+$/, '')
  try {
    const h = headers()
    const host = h.get('x-forwarded-host') ?? h.get('host')
    if (host) {
      const proto = h.get('x-forwarded-proto') ?? (host.startsWith('localhost') || host.startsWith('127.') ? 'http' : 'https')
      return `${proto}://${host}`
    }
  } catch {
    // outside a request
  }
  return DEFAULT_APP_URL
}
