'use client'

import { useEffect, useState } from 'react'
import { Card } from '@/components/ui/Card'
import { Tr } from '@/lib/i18n/literal'
import { dateLocale } from '@/lib/date-locale'
import { myServicePay, type MyServicePay } from '@/app/actions/taskPay'
import { money, sum } from '@/lib/task-services'

// Paid per service: every room this person finished and hasn't been paid for
// yet, with the total. Shows nothing for people who aren't paid this way.
export function useServicePay(from: string): MyServicePay[] {
  const [rows, setRows] = useState<MyServicePay[]>([])
  useEffect(() => {
    if (!from) return
    let on = true
    myServicePay(from).then(r => { if (on) setRows(r) }).catch(() => {})
    return () => { on = false }
  }, [from])
  return rows
}

export function ServicePayCard({ rows, periodEnd }: { rows: MyServicePay[]; periodEnd: string }) {
  if (rows.length === 0) return null
  const later = rows.filter(r => r.day > periodEnd)

  return (
    <Card padding="none" className="mb-6">
      <div className="px-5 py-4 border-b border-[var(--border)] flex items-center justify-between gap-3">
        <h3 className="text-sm font-semibold text-primary"><Tr en="Per service" pt="Por serviço" es="Por servicio" /></h3>
        <p className="text-right">
          <span className="text-xs text-secondary mr-2"><Tr en="To receive" pt="A receber" es="Por cobrar" /></span>
          <span className="text-lg font-bold text-green tabular-nums">{money(sum(rows))}</span>
        </p>
      </div>
      <div className="divide-y divide-[var(--border)]">
        {rows.map(r => (
          <div key={r.id} className="flex items-center gap-3 px-5 py-3">
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-primary truncate">{r.room}</p>
              <p className="text-xs text-secondary mt-0.5 truncate">
                {r.service} · {new Date(r.day + 'T12:00:00').toLocaleDateString(dateLocale(), { month: 'short', day: 'numeric' })}
              </p>
            </div>
            <span className="text-sm font-semibold text-primary tabular-nums flex-shrink-0">{money(r.amount)}</span>
          </div>
        ))}
      </div>
      <p className="px-5 py-3 border-t border-[var(--border)] text-xs text-secondary">
        {later.length === 0
          ? <Tr en="Already included in the total above." pt="Já está somado no total acima." es="Ya está sumado en el total de arriba." />
          : later.length === rows.length
            ? <Tr en="Goes into your next pay period." pt="Entra no seu próximo período de pagamento." es="Entra en tu próximo período de pago." />
            : <Tr en={`${money(sum(later))} goes into your next pay period.`} pt={`${money(sum(later))} entram no próximo período de pagamento.`} es={`${money(sum(later))} entran en el próximo período de pago.`} />}
      </p>
    </Card>
  )
}
