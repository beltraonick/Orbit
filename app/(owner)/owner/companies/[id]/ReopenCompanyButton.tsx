'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { ownerReopenCompany } from '@/app/actions/owner'

export function ReopenCompanyButton({ companyId, label }: { companyId: string; label: string }) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  return (
    <button
      type="button"
      disabled={busy}
      onClick={async () => { setBusy(true); await ownerReopenCompany(companyId); setBusy(false); router.refresh() }}
      className="px-3 py-1.5 rounded-button bg-brand text-white text-xs font-medium disabled:opacity-60"
    >
      {busy ? '…' : label}
    </button>
  )
}
