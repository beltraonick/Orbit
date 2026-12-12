'use client'

import { useEffect, useState, useSyncExternalStore } from 'react'
import { subscribe, getConfirm, getUndo, UNDO_MS } from '@/lib/confirm'
import { Tr } from '@/lib/i18n/literal'

// Renders the "Are you sure?" dialog and the floating "Deleted · Undo" toast
// requested through lib/confirm.ts. Mounted once per panel layout.
export function ConfirmHost() {
  const confirm = useSyncExternalStore(subscribe, getConfirm, () => null)
  const undo = useSyncExternalStore(subscribe, getUndo, () => null)

  useEffect(() => {
    if (!confirm) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') confirm.resolve(false)
      if (e.key === 'Enter') confirm.resolve(true)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [confirm])

  return (
    <>
      {confirm && (
        <div
          className="fixed inset-0 z-[140] flex items-center justify-center p-6 bg-black/40"
          onClick={() => confirm.resolve(false)}
          role="dialog"
          aria-modal="true"
        >
          <div
            key={confirm.id}
            className="w-full max-w-[300px] rounded-2xl bg-surface shadow-2xl overflow-hidden text-center"
            onClick={e => e.stopPropagation()}
          >
            <div className="px-5 pt-5 pb-4">
              <p className="text-[17px] font-semibold text-primary">
                <Tr en="Are you sure?" pt="Tem certeza?" es="¿Estás seguro?" />
              </p>
              <p className="mt-1.5 text-[13px] leading-snug text-secondary whitespace-pre-line">{confirm.message}</p>
            </div>
            <div className="grid grid-cols-2 border-t border-[var(--border)]">
              <button
                type="button"
                onClick={() => confirm.resolve(false)}
                className="h-12 text-[17px] text-brand active:bg-surface-elevated border-r border-[var(--border)]"
              >
                <Tr en="Cancel" pt="Cancelar" es="Cancelar" />
              </button>
              <button
                type="button"
                autoFocus
                onClick={() => confirm.resolve(true)}
                className={`h-12 text-[17px] font-semibold active:bg-surface-elevated ${confirm.danger ? 'text-danger' : 'text-brand'}`}
              >
                {confirm.confirmLabel ?? (confirm.danger
                  ? <Tr en="Delete" pt="Apagar" es="Eliminar" />
                  : <Tr en="Confirm" pt="Confirmar" es="Confirmar" />)}
              </button>
            </div>
          </div>
        </div>
      )}

      {undo && <UndoToast key={undo.id} onUndo={undo.undo} />}
    </>
  )
}

function UndoToast({ onUndo }: { onUndo: () => void }) {
  const [shown, setShown] = useState(false)
  useEffect(() => { const r = requestAnimationFrame(() => setShown(true)); return () => cancelAnimationFrame(r) }, [])
  return (
    <div
      className="fixed left-1/2 z-[135] w-[calc(100%-32px)] max-w-sm transition-all duration-300 ease-out"
      style={{
        bottom: 'calc(96px + var(--sab, 0px))',
        transform: `translate(-50%, ${shown ? '0' : '24px'})`,
        opacity: shown ? 1 : 0,
      }}
      role="status"
    >
      <div className="relative overflow-hidden flex items-center gap-3 rounded-2xl bg-[#1C1C1E]/95 text-white pl-4 pr-2 py-2 shadow-2xl backdrop-blur-xl">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4 opacity-70 flex-shrink-0">
          <path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6" />
        </svg>
        <span className="flex-1 text-[14px]"><Tr en="Deleted" pt="Apagado" es="Eliminado" /></span>
        <button
          type="button"
          onClick={onUndo}
          className="h-9 px-3 rounded-xl text-[15px] font-semibold text-[#FF6B6B] active:bg-white/10"
        >
          <Tr en="Undo" pt="Desfazer" es="Deshacer" />
        </button>
        <span
          className="absolute left-0 bottom-0 h-[2px] bg-white/40"
          style={{ width: shown ? '0%' : '100%', transition: `width ${UNDO_MS}ms linear` }}
        />
      </div>
    </div>
  )
}
