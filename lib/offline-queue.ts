// IndexedDB-backed queue for writes made while offline. Each queued
// action is replayed against Supabase once connectivity returns.

const DB_NAME = 'orbitops-offline'
const STORE = 'queue'

export interface QueuedAction {
  id: string
  table: string
  type: 'insert' | 'update'
  match?: Record<string, string>
  payload: Record<string, unknown>
  createdAt: string
}

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1)
    req.onupgradeneeded = () => {
      req.result.createObjectStore(STORE, { keyPath: 'id' })
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

export async function enqueueAction(action: Omit<QueuedAction, 'id' | 'createdAt'>): Promise<string> {
  const db = await openDB()
  const tx = db.transaction(STORE, 'readwrite')
  const id = `${Date.now()}-${Math.random().toString(36).slice(2)}`
  tx.objectStore(STORE).put({ ...action, id, createdAt: new Date().toISOString() })
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve(id)
    tx.onerror = () => reject(tx.error)
  })
}

export async function getQueue(): Promise<QueuedAction[]> {
  const db = await openDB()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readonly')
    const req = tx.objectStore(STORE).getAll()
    req.onsuccess = () => resolve(req.result as QueuedAction[])
    req.onerror = () => reject(req.error)
  })
}

export async function removeAction(id: string): Promise<void> {
  const db = await openDB()
  const tx = db.transaction(STORE, 'readwrite')
  tx.objectStore(STORE).delete(id)
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
  })
}

// A network failure is exactly what should be retried later; a real
// data/validation error (bad payload, RLS denial, missing column)
// should not — queueing that would just retry-fail forever.
export function looksLikeNetworkFailure(err: unknown): boolean {
  return !navigator.onLine || err instanceof TypeError
}

export async function queueIfOffline(
  action: Omit<QueuedAction, 'id' | 'createdAt'>,
  err: unknown
): Promise<boolean> {
  if (!looksLikeNetworkFailure(err)) return false
  await enqueueAction(action)
  return true
}

// This same clock-in is already there: an earlier try got through and only the
// answer was lost. It is saved.
export function isAlreadySaved(error: { code?: string; message?: string } | null): boolean {
  return error?.code === '23505' && String(error.message).includes('_pkey')
}

// What this phone still has to send for one person's clock: a clock-in the
// server doesn't have yet, and entries whose clock-out is waiting here.
export async function getPendingClock(employeeId: string): Promise<{
  open: { id: string; clockIn: string } | null
  clockedOut: Set<unknown>
}> {
  const clock = (await getQueue()).filter(a => a.table === 'time_entries')
  const clockedOut = new Set<unknown>(clock.filter(a => a.type === 'update' && a.payload.clock_out).map(a => a.match?.id))
  const open = clock.filter(a => a.type === 'insert' && a.payload.employee_id === employeeId && !clockedOut.has(a.payload.id)).pop()
  return { open: open ? { id: String(open.payload.id), clockIn: String(open.payload.clock_in) } : null, clockedOut }
}

// A tap on "Clock in" that hasn't reached the queue or the server yet (the
// checks and the location take a few seconds). Written at the tap itself, so
// closing the app in between doesn't lose the clock-in or its time.
export interface ClockInTap { id: string; at: string }
const tapKey = (employeeId: string) => `orbitops-clock-in-tap:${employeeId}`

export function saveTap(employeeId: string, tap: ClockInTap | null): void {
  try {
    if (tap) localStorage.setItem(tapKey(employeeId), JSON.stringify(tap))
    else localStorage.removeItem(tapKey(employeeId))
  } catch {
    // Storage blocked: works as before, just without surviving a closed app.
  }
}

export function readTap(employeeId: string): ClockInTap | null {
  try {
    const tap = JSON.parse(localStorage.getItem(tapKey(employeeId)) ?? 'null')
    return tap && typeof tap.id === 'string' && Number.isFinite(Date.parse(tap.at)) ? tap : null
  } catch {
    return null
  }
}

// Clock-ins refused for good (day off), as [entry id, employee id]. Kept on the
// phone because their clock-out may only be queued, or sent, later on.
const REFUSED_KEY = 'orbitops-refused-clock-ins'

function readRefused(): Map<unknown, unknown> {
  try {
    return new Map<unknown, unknown>(JSON.parse(localStorage.getItem(REFUSED_KEY) ?? '[]'))
  } catch {
    return new Map<unknown, unknown>()
  }
}

function rememberRefused(entryId: unknown, employeeId: unknown): void {
  try {
    const all = readRefused().set(entryId, employeeId)
    localStorage.setItem(REFUSED_KEY, JSON.stringify(Array.from(all).slice(-50)))
  } catch {
    // Storage blocked or full: only this pass knows.
  }
}

// Whether this login can see that person. If it can't (someone from another
// company on a shared phone, or nobody signed in), "0 rows" proves nothing.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function canSee(supabase: any, employeeId: unknown): Promise<boolean> {
  if (!employeeId) return false
  const { data } = await supabase.from('profiles').select('id').eq('id', employeeId).maybeSingle()
  return !!data
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function flushQueue(supabase: any): Promise<{ synced: number; failed: number }> {
  const queue = await getQueue()
  let synced = 0
  let failed = 0
  // Clock-ins the server didn't take this time (no signal, or a shared phone
  // now signed in as someone else): their clock-out waits with them.
  const waiting = new Set<unknown>()
  // Clock-ins refused for good (day off): there is nothing to clock out of.
  const refused = readRefused()
  for (const action of queue) {
    const isClock = action.table === 'time_entries'
    const entryId = action.type === 'insert' ? action.payload.id : action.match?.id
    if (isClock && action.type === 'update' && waiting.has(entryId)) {
      failed++
      continue
    }
    try {
      if (action.type === 'insert') {
        const { error } = await supabase.from(action.table).insert(action.payload)
        // Already saved: move on to its clock-out.
        if (error && !(isClock && isAlreadySaved(error))) throw error
      } else {
        let query = supabase.from(action.table).update(action.payload, { count: 'exact' })
        for (const [key, value] of Object.entries(action.match ?? {})) {
          query = query.eq(key, value)
        }
        const { error, count } = await query
        if (error) throw error
        // "0 rows" is not an error for the server, but nothing was saved (the
        // clock-in isn't there yet, or this login can't see it): keep it.
        if (isClock && count === 0 && !(await canSee(supabase, refused.get(entryId)))) throw new Error('Clock-out not saved')
      }
      await removeAction(action.id)
      synced++
    } catch (err) {
      // A clock-in made offline on a day off is refused by the server
      // (migration 057) and will never be accepted: drop it instead of
      // retrying forever. Everything else stays queued for the next try.
      if (String((err as { message?: string })?.message ?? '').includes('DAY_OFF')) {
        if (isClock && action.type === 'insert') {
          refused.set(entryId, action.payload.employee_id)
          rememberRefused(entryId, action.payload.employee_id)
        }
        await removeAction(action.id)
      } else if (isClock && action.type === 'insert') {
        waiting.add(entryId)
      }
      failed++
    }
  }
  return { synced, failed }
}
