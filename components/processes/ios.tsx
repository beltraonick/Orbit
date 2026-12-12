'use client'

import { useEffect, useState } from 'react'

// Small iOS-style building blocks used by the Processes screen and the
// project builder: grouped lists, switches, segmented control and a bottom
// sheet that stays above the keyboard.

export function GroupHeader({ children }: { children: React.ReactNode }) {
  return <p className="px-4 pb-1.5 pt-1 text-[13px] uppercase tracking-[0.02em] text-secondary">{children}</p>
}

export function GroupFooter({ children }: { children: React.ReactNode }) {
  return <p className="px-4 pt-1.5 text-[13px] leading-snug text-secondary">{children}</p>
}

export function Group({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  return <div className={`bg-surface rounded-2xl overflow-hidden divide-y divide-[var(--border)] ${className}`}>{children}</div>
}

export function Cell({ children, onClick, className = '' }: { children: React.ReactNode; onClick?: () => void; className?: string }) {
  const Tag = onClick ? 'button' : 'div'
  return (
    <Tag
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      className={`w-full flex items-center gap-3 px-4 min-h-[50px] py-2.5 text-left ${onClick ? 'active:bg-surface-elevated transition-colors' : ''} ${className}`}
    >
      {children}
    </Tag>
  )
}

export function Chevron() {
  return (
    <svg viewBox="0 0 20 20" fill="currentColor" className="w-4 h-4 text-tertiary flex-shrink-0">
      <path fillRule="evenodd" d="M7.21 14.77a.75.75 0 01.02-1.06L11.168 10 7.23 6.29a.75.75 0 111.04-1.08l4.5 4.25a.75.75 0 010 1.08l-4.5 4.25a.75.75 0 01-1.06-.02z" clipRule="evenodd" />
    </svg>
  )
}

export function Check() {
  return (
    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" className="w-[18px] h-[18px] text-brand flex-shrink-0">
      <path d="M4.5 10.5l3.5 3.5 7.5-8" />
    </svg>
  )
}

export function Switch({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label?: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={() => onChange(!on)}
      className={`relative w-[51px] h-[31px] rounded-full transition-colors flex-shrink-0 ${on ? 'bg-[#34C759]' : 'bg-[rgba(120,120,128,0.24)]'}`}
    >
      <span className={`absolute top-[2px] w-[27px] h-[27px] rounded-full bg-white shadow-[0_3px_8px_rgba(0,0,0,0.15)] transition-all ${on ? 'left-[22px]' : 'left-[2px]'}`} />
    </button>
  )
}

export function Segmented<T extends string>({ value, options, onChange }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="flex p-0.5 rounded-[10px] bg-[rgba(118,118,128,0.12)]">
      {options.map(o => (
        <button
          key={o.value}
          type="button"
          onClick={() => onChange(o.value)}
          className={`flex-1 py-1.5 text-[13.5px] rounded-[8px] transition-all ${value === o.value ? 'bg-surface shadow-[0_3px_8px_rgba(0,0,0,0.12)] font-semibold text-primary' : 'text-primary'}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

// Keeps a bottom sheet above the on-screen keyboard (iPhone).
function useKeyboardInset() {
  const [inset, setInset] = useState(0)
  useEffect(() => {
    const vv = window.visualViewport
    if (!vv) return
    const update = () => setInset(Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop)))
    update()
    vv.addEventListener('resize', update)
    vv.addEventListener('scroll', update)
    return () => { vv.removeEventListener('resize', update); vv.removeEventListener('scroll', update) }
  }, [])
  return inset
}

export function Sheet({ open, onClose, children, title, left, right }: {
  open: boolean
  onClose: () => void
  children: React.ReactNode
  title?: string
  left?: React.ReactNode
  right?: React.ReactNode
}) {
  const inset = useKeyboardInset()
  const [shown, setShown] = useState(false)
  useEffect(() => {
    if (!open) { setShown(false); return }
    // Close the keyboard when the sheet opens.
    try { (document.activeElement as HTMLElement | null)?.blur?.() } catch { /* ignore */ }
    const r = requestAnimationFrame(() => setShown(true))
    return () => cancelAnimationFrame(r)
  }, [open])
  if (!open) return null
  return (
    <div className="fixed inset-0 z-[120]" role="dialog" aria-modal="true">
      <div className={`absolute inset-0 bg-black/30 transition-opacity duration-300 ${shown ? 'opacity-100' : 'opacity-0'}`} onClick={onClose} />
      <div
        className="absolute left-0 right-0 md:left-1/2 md:-translate-x-1/2 md:w-[480px] bg-background rounded-t-[28px] md:rounded-[28px] md:mb-6 shadow-[0_-10px_30px_rgba(0,0,0,0.15)] flex flex-col transition-transform duration-300 ease-out"
        style={{
          bottom: inset,
          maxHeight: `calc(${inset > 0 ? `${typeof window !== 'undefined' ? window.visualViewport?.height ?? 600 : 600}px` : 'var(--app-h, 100dvh)'} - 24px)`,
          transform: shown ? 'translateY(0)' : 'translateY(100%)',
        }}
      >
        <div className="pt-2 pb-1 flex-shrink-0">
          <div className="w-9 h-[5px] rounded-full bg-[rgba(120,120,128,0.3)] mx-auto" />
          <div className="flex items-center justify-between px-4 pt-2 min-h-[36px]">
            <div className="min-w-[72px] text-left">{left}</div>
            <p className="text-[17px] font-semibold text-primary text-center flex-1 truncate">{title}</p>
            <div className="min-w-[72px] text-right">{right}</div>
          </div>
        </div>
        <div className="overflow-y-auto overscroll-contain px-4 pb-[calc(16px+var(--sab,0px))] pt-1 flex-1">{children}</div>
      </div>
    </div>
  )
}

export function SheetButton({ children, onClick, bold }: { children: React.ReactNode; onClick: () => void; bold?: boolean }) {
  return (
    <button type="button" onClick={onClick} className={`text-[17px] text-brand ${bold ? 'font-semibold' : ''}`}>{children}</button>
  )
}

export function PrimaryButton({ children, onClick, disabled }: { children: React.ReactNode; onClick: () => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="w-full h-[50px] rounded-[14px] bg-brand text-white text-[17px] font-semibold active:opacity-80 disabled:opacity-40 transition-opacity"
    >
      {children}
    </button>
  )
}

// Text input that scrolls itself into view above the keyboard.
export function SheetInput(props: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      {...props}
      onFocus={e => { props.onFocus?.(e); const el = e.currentTarget; window.setTimeout(() => el.scrollIntoView({ block: 'center', behavior: 'smooth' }), 300) }}
      className={`w-full bg-transparent text-[17px] text-primary placeholder:text-tertiary outline-none ${props.className ?? ''}`}
    />
  )
}
