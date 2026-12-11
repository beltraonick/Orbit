// Grey placeholder blocks shown while a page loads, instead of "Loading…"
// text or numbers that flash 0. Purely visual.

export function SkeletonLine({ className = 'w-40' }: { className?: string }) {
  return <span aria-hidden className={`inline-block h-3.5 rounded bg-surface-elevated animate-pulse align-middle ${className}`} />
}

export function SkeletonRows({ rows = 4 }: { rows?: number }) {
  return (
    <div role="status" aria-label="Loading" className="divide-y divide-[var(--border)]">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="px-5 py-4 flex items-center gap-3">
          <div className="w-9 h-9 rounded-full bg-surface-elevated animate-pulse flex-shrink-0" />
          <div className="flex-1 space-y-2">
            <div className="h-3.5 w-1/2 rounded bg-surface-elevated animate-pulse" />
            <div className="h-3 w-1/3 rounded bg-surface-elevated animate-pulse" />
          </div>
        </div>
      ))}
    </div>
  )
}

export function PageSkeleton() {
  return (
    <div role="status" aria-label="Loading" className="p-4 md:p-8 max-w-5xl space-y-6">
      <div className="space-y-2">
        <div className="h-6 w-48 rounded bg-surface-elevated animate-pulse" />
        <div className="h-3.5 w-64 rounded bg-surface-elevated animate-pulse" />
      </div>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="h-24 rounded-card bg-surface border border-[var(--border)] p-4 space-y-3">
            <div className="h-3 w-1/2 rounded bg-surface-elevated animate-pulse" />
            <div className="h-6 w-1/3 rounded bg-surface-elevated animate-pulse" />
          </div>
        ))}
      </div>
      <div className="rounded-card bg-surface border border-[var(--border)]">
        <SkeletonRows rows={5} />
      </div>
    </div>
  )
}
