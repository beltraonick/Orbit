import { createBrowserClient } from '@supabase/ssr'
import { getSupabaseAccessToken } from '@/app/actions/supabase-token'

// Module-level so the same value is visible to every createClient() call
// across the app without changing any of their call sites. Supabase invokes
// the accessToken callback fresh on every outgoing request (not just once
// at client creation), so updating this via setSupabaseAccessToken() takes
// effect on the very next query — see components/SupabaseAuthBridge.tsx,
// which keeps this refreshed from the server-verified session.
let currentAccessToken: string | null = null
// When the current token expires (ms since epoch), read from the token itself.
let currentTokenExp = 0

function expOf(token: string | null): number {
  if (!token) return 0
  try {
    const part = token.split('.')[1] ?? ''
    const json = JSON.parse(atob(part.replace(/-/g, '+').replace(/_/g, '/')))
    return typeof json.exp === 'number' ? json.exp * 1000 : 0
  } catch {
    return 0
  }
}
// False until the first token request settles (or a token is set directly).
// Until then a query can't know whether it should run as `authenticated`,
// so it waits for that request instead of racing ahead as `anon`.
let tokenResolved = false
let tokenRequest: Promise<string | null> | null = null

// Bumped on every direct set, so a request that was already in flight when
// the session changed (e.g. logout) can't write its stale token back.
let tokenGeneration = 0

export function setSupabaseAccessToken(token: string | null) {
  currentAccessToken = token
  currentTokenExp = expOf(token)
  tokenResolved = true
  tokenGeneration++
  tokenRequest = null
}

// Fetches a fresh token from the server session and stores it. Concurrent
// callers share the one in-flight request.
export function refreshSupabaseAccessToken(): Promise<string | null> {
  if (!tokenRequest) {
    const generation = tokenGeneration
    const request: Promise<string | null> = getSupabaseAccessToken()
      .catch(() => null)
      .then(token => {
        if (generation === tokenGeneration) {
          currentAccessToken = token
          currentTokenExp = expOf(token)
          tokenResolved = true
        }
        return currentAccessToken
      })
      .finally(() => { if (tokenRequest === request) tokenRequest = null })
    tokenRequest = request
  }
  return tokenRequest
}

// When a valid access token is set, every query from this client runs as
// the `authenticated` Postgres role with company_id/app_role claims RLS
// policies check (see migration 040) — instead of `anon`. With no token
// (logged out, or SUPABASE_JWT_SECRET not configured yet), this falls back
// to the anon key exactly as before.
//
// On a full page load, a page's first queries can fire before
// SupabaseAuthBridge's first refresh has come back. Those used to go out as
// `anon`, which migration 044 no longer lets read anything — so e.g. opening
// a project detail page returned no row and showed "Project not found".
// Waiting for the first token here closes that race for every page.
// On the iPhone app, coming back after switching to another app can leave the
// old network connection dead: a request sent on it never answers and the
// screen stays on its loading skeleton forever. Reads (GET/HEAD) therefore
// give up after a while and are tried once more on a fresh connection.
// Writes are never retried or cut short, so nothing can be saved twice.
const READ_TIMEOUTS_MS = [8_000, 20_000]

function fetchWithTimeout(input: RequestInfo | URL, init: RequestInit | undefined, ms: number): Promise<Response> {
  const controller = new AbortController()
  const outer = init?.signal
  if (outer) {
    if (outer.aborted) controller.abort()
    else outer.addEventListener('abort', () => controller.abort(), { once: true })
  }
  const timer = setTimeout(() => controller.abort(), ms)
  return fetch(input, { ...init, signal: controller.signal }).finally(() => clearTimeout(timer))
}

async function resilientFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const method = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase()
  if (method !== 'GET' && method !== 'HEAD') return fetch(input, init)
  let lastError: unknown
  for (const ms of READ_TIMEOUTS_MS) {
    try {
      return await fetchWithTimeout(input, init, ms)
    } catch (e) {
      lastError = e
      if (init?.signal?.aborted) break // the caller cancelled it on purpose
    }
  }
  throw lastError
}

export function createClient() {
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      global: { fetch: resilientFetch },
      accessToken: async () => {
        if (!tokenResolved) await refreshSupabaseAccessToken()
        // The iPhone pauses the app's timers while it's in the background, so
        // the 5-minute refresh can miss and a save on return went out with an
        // expired token ("JWT expired"). Renew first when it has (almost) run out.
        else if (currentAccessToken && currentTokenExp && currentTokenExp - Date.now() < 90_000) await refreshSupabaseAccessToken()
        return currentAccessToken
      },
    }
  )
}
