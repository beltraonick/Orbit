'use client'

// App-wide "Are you sure?" dialog and "Deleted · Undo" toast.
//
//   if (!(await askConfirm(msg))) return            // any question
//   if (!(await confirmDelete(msg))) return         // delete: confirm + undo window
//   ...existing delete code runs here, unchanged...
//
// confirmDelete resolves true only after the undo window (5 s) passes without
// Undo being tapped, so nothing is deleted until then. While waiting, the row
// that was tapped is dimmed; Undo brings it back. If the app is closed during
// the window the delete simply does not happen (the safe side).
// Rendering lives in components/ConfirmHost.tsx.

export type ConfirmRequest = {
  id: number
  message: string
  danger: boolean
  confirmLabel?: string
  resolve: (ok: boolean) => void
}
export type UndoRequest = {
  id: number
  undo: () => void
  commit: () => void
}

type Listener = () => void
const listeners = new Set<Listener>()
let confirmReq: ConfirmRequest | null = null
let undoReq: UndoRequest | null = null
let seq = 0

function emit() { listeners.forEach(l => l()) }
export function subscribe(l: Listener) { listeners.add(l); return () => { listeners.delete(l) } }
export function getConfirm() { return confirmReq }
export function getUndo() { return undoReq }

export const UNDO_MS = 5000

export function askConfirm(message: string, opts: { danger?: boolean; confirmLabel?: string } = {}): Promise<boolean> {
  if (typeof window === 'undefined') return Promise.resolve(false)
  // Fallback when no host is mounted on this screen.
  if (listeners.size === 0) return Promise.resolve(window.confirm(message))
  return new Promise(resolve => {
    confirmReq?.resolve(false)
    confirmReq = {
      id: ++seq, message, danger: opts.danger ?? false, confirmLabel: opts.confirmLabel,
      resolve: ok => { confirmReq = null; emit(); resolve(ok) },
    }
    emit()
  })
}

// iPhone Safari does not focus a tapped button, so remember what was tapped.
let lastTap: Element | null = null
if (typeof document !== 'undefined') {
  document.addEventListener('pointerdown', e => { lastTap = e.target instanceof Element ? e.target : null }, true)
}

function rowOf(el: Element | null): HTMLElement | null {
  if (!el || !(el instanceof HTMLElement) || el === document.body) return null
  const row = el.closest<HTMLElement>('[data-undo-row], tr, li, .rounded-card')
  // Never dim a whole panel or list — only a single row/card.
  if (!row || row.getBoundingClientRect().height > window.innerHeight * 0.5) return null
  return row
}

export async function confirmDelete(message: string, opts: { undo?: boolean } = {}): Promise<boolean> {
  const row = typeof document !== 'undefined' ? rowOf(lastTap ?? document.activeElement) : null
  const ok = await askConfirm(message, { danger: true })
  if (!ok) return false
  if (opts.undo === false) return true
  return undoWindow(row)
}

// Only the "Deleted · Undo" window, for screens that already asked.
export function undoWindow(row: HTMLElement | null = null): Promise<boolean> {
  if (listeners.size === 0) return Promise.resolve(true)

  const prev = row ? { opacity: row.style.opacity, pe: row.style.pointerEvents, tr: row.style.transition } : null
  if (row) { row.style.transition = 'opacity .25s ease'; row.style.opacity = '0.3'; row.style.pointerEvents = 'none' }
  const restore = () => { if (row && prev) { row.style.opacity = prev.opacity; row.style.pointerEvents = prev.pe; row.style.transition = prev.tr } }

  return new Promise(resolve => {
    // A newer delete ends the previous undo window early (it goes ahead).
    const earlier = undoReq
    const id = ++seq
    let done = false
    const finish = (go: boolean) => {
      if (done) return
      done = true
      clearTimeout(timer)
      if (undoReq?.id === id) { undoReq = null; emit() }
      // On delete the list reloads and the row goes away; if it is still there
      // (e.g. the delete failed) it is shown normally again.
      if (go) setTimeout(restore, 4000); else restore()
      resolve(go)
    }
    const timer = setTimeout(() => finish(true), UNDO_MS)
    undoReq = { id, undo: () => finish(false), commit: () => finish(true) }
    emit()
    earlier?.commit()
  })
}
