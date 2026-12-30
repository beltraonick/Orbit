import Link from 'next/link'

// Frame of the pages opened from a link (sign a contract, pay an invoice,
// add a bank): no menus, the company's name on top, works logged out.
// `own`: the page is the company's own document (an invoice), so its name is not
// put next to Orbit's icon.
export function PublicShell({ company, children, back, own }: { company: string; children: React.ReactNode; back?: { href: string; label: string }; own?: boolean }) {
  return (
    <div className="min-h-screen bg-background" style={{ paddingTop: 'var(--sat, 0px)' }}>
      <div className="max-w-xl mx-auto px-4 py-6 sm:py-10">
        {(!own || back) && <div className="flex items-center justify-between gap-3 mb-6">
          {own ? <span /> : <div className="flex items-center gap-3 min-w-0">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/icon.png" alt="" className="w-9 h-9 rounded-lg object-cover flex-shrink-0" />
            <div className="min-w-0">
              <p className="text-sm font-semibold text-primary truncate">{company}</p>
              <p className="text-[11px] text-tertiary">Orbit Constructions</p>
            </div>
          </div>}
          {back && <Link href={back.href} className="text-sm text-brand font-medium">{back.label}</Link>}
        </div>}
        {children}
      </div>
    </div>
  )
}

export function PublicMessage({ title, sub }: { title: string; sub?: string }) {
  return (
    <div className="bg-surface rounded-card border border-[var(--border)] shadow-sm p-8 text-center">
      <p className="text-lg font-semibold text-primary">{title}</p>
      {sub && <p className="text-sm text-secondary mt-2">{sub}</p>}
    </div>
  )
}
