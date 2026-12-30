'use client'

import { useEffect } from 'react'
import { Tr } from '@/lib/i18n/literal'

export function Check({ className = 'w-3 h-3' }: { className?: string }) {
  return (
    <svg viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className={`${className} flex-shrink-0`} aria-hidden>
      <path d="M2 6.5l2.7 2.7L10 3.5" />
    </svg>
  )
}

export function CompleteButton({ done, owed = false, busy, onClick }: { done: boolean; owed?: boolean; busy: boolean; onClick: () => void }) {
  // Finished (by the crew, for example) but a service's pay is still waiting for the admin.
  const release = done && owed
  return (
    <button
      type="button"
      disabled={busy}
      aria-pressed={done && !release}
      onClick={e => { e.stopPropagation(); onClick() }}
      className={[
        'h-8 px-2 rounded-button border text-[11px] font-semibold flex items-center justify-center gap-1 flex-shrink-0 transition-colors active:opacity-70 disabled:opacity-50',
        release ? 'bg-amber/10 border-amber/40 text-amber' : done ? 'bg-green border-green text-white dark:text-black' : 'bg-surface border-green/40 text-green',
      ].join(' ')}
    >
      {!release && <Check />}
      {release ? <Tr en="Release pay" pt="Liberar pagamento" es="Liberar pago" /> : done ? <Tr en="Completed" pt="Concluído" es="Completado" /> : <Tr en="Complete" pt="Concluir" es="Completar" />}
    </button>
  )
}

const MAX_TAGS = 4

export function ServiceTags({ items }: { items: { text: string; done: boolean }[] }) {
  if (items.length === 0) return null
  return (
    <div className="mt-2 flex flex-wrap gap-1">
      {items.slice(0, MAX_TAGS).map((item, i) => (
        <span
          key={i}
          className={[
            'inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-lg border text-[11px] font-medium max-w-full',
            item.done ? 'bg-green/10 border-green/40 text-green' : 'bg-surface border-[var(--border)] text-primary',
          ].join(' ')}
        >
          {item.done && <Check className="w-2.5 h-2.5" />}
          <span className="truncate">{item.text}</span>
        </span>
      ))}
      {items.length > MAX_TAGS && (
        <span className="text-[11px] text-secondary self-center">{items.filter(i => i.done).length}/{items.length}</span>
      )}
    </div>
  )
}

export interface DoneToast { id: string; title: string; paid?: string }

export function DoneUndo({ toast, onUndo, onClose }: { toast: DoneToast; onUndo: () => void; onClose: () => void }) {
  useEffect(() => { const x = setTimeout(onClose, 8000); return () => clearTimeout(x) }, [toast, onClose])
  return (
    <div className="fixed left-4 right-4 z-[55] mx-auto max-w-sm" style={{ bottom: 'calc(96px + var(--sab, 0px))' }} role="status">
      <div className="flex items-center gap-3 rounded-2xl bg-[#1C1C1E] text-white pl-4 pr-2 py-2 shadow-2xl border border-white/10">
        <div className="flex-1 min-w-0">
          <p className="text-[14px] font-medium truncate">
            <Tr en="Completed" pt="Concluído" es="Completado" />: {toast.title}
          </p>
          {toast.paid && <p className="text-[13px] text-white/70"><Tr en={`${toast.paid} released`} pt={`${toast.paid} liberados`} es={`${toast.paid} liberados`} /></p>}
        </div>
        <button type="button" onClick={() => { onClose(); onUndo() }} className="h-10 px-3 rounded-xl text-[15px] font-semibold text-[#FF6B6B] active:bg-white/10">
          <Tr en="Undo" pt="Desfazer" es="Deshacer" />
        </button>
      </div>
    </div>
  )
}
