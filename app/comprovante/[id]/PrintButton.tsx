'use client'

export function PrintButton({ label }: { label: string }) {
  return (
    <button type="button" onClick={() => window.print()} className="print:hidden shrink-0 rounded-xl bg-neutral-900 text-white text-sm font-semibold px-4 py-2.5">
      🖨 {label}
    </button>
  )
}
