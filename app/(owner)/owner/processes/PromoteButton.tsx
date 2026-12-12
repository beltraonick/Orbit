'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { ownerPromoteProcess, ownerRemoveStandard } from '@/app/actions/ownerProcesses'
import { askConfirm } from '@/lib/confirm'

export function PromoteButton({ id, name, label, ask }: { id: string; name: string; label: string; ask: string }) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  return (
    <button
      type="button"
      disabled={busy}
      onClick={async () => {
        const n = window.prompt(ask, name.replace(/\s*\([^)]*\)\s*$/, ''))
        if (!n) return
        setBusy(true)
        const r = await ownerPromoteProcess(id, n)
        setBusy(false)
        if (r.error) window.alert(r.error)
        router.refresh()
      }}
      className="text-[14px] font-semibold text-brand disabled:opacity-50 whitespace-nowrap"
    >{label}</button>
  )
}

export function RemoveStandardButton({ id, label, ask }: { id: string; label: string; ask: string }) {
  const router = useRouter()
  return (
    <button
      type="button"
      onClick={async () => {
        if (!(await askConfirm(ask, { danger: true }))) return
        const r = await ownerRemoveStandard(id)
        if (r.error) window.alert(r.error)
        router.refresh()
      }}
      className="text-[14px] text-danger whitespace-nowrap"
    >{label}</button>
  )
}
