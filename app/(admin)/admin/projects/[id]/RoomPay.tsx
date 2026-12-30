'use client'

import { useEffect, useState } from 'react'
import { Tr } from '@/lib/i18n/literal'
import { money, newService, parseAmount, sum, type PayChange, type PayPerson, type ServiceItem } from '@/lib/task-services'
import { Check } from './RoomDone'

// ─── Inside "Edit task" ───────────────────────────────────────────────────────

/** What is still missing in a row, or null when it is ready to save. */
export function missingIn(i: ServiceItem): 'service' | 'person' | 'amount' | null {
  if (!i.service.trim()) return 'service'
  if (!i.person_id) return 'person'
  if (!(i.amount > 0)) return 'amount'
  return null
}

export function SubcontractsEditor({
  items,
  people,
  showMissing,
  onChange,
}: {
  items: ServiceItem[]
  people: PayPerson[]
  showMissing: boolean
  onChange: (items: ServiceItem[]) => void
}) {
  const [focusId, setFocusId] = useState<string | null>(null)
  const set = (id: string, patch: Partial<ServiceItem>) => onChange(items.map(i => (i.id === id ? { ...i, ...patch } : i)))
  const doneSum = sum(items.filter(i => i.done))

  return (
    <div className="border border-[var(--border)] rounded-card p-3">
      <div className="flex items-center gap-2 mb-2">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7} className="w-5 h-5 text-primary flex-shrink-0" aria-hidden>
          <ellipse cx="14.5" cy="5.5" rx="6.5" ry="2.7" />
          <path d="M8 5.5v4c0 1.5 2.9 2.7 6.5 2.7S21 11 21 9.5v-4M3 13.5c0-1.5 2.9-2.7 6.5-2.7M3 13.5c0 1.5 2.9 2.7 6.5 2.7s6.5-1.2 6.5-2.7M3 13.5v4.5c0 1.5 2.9 2.7 6.5 2.7s6.5-1.2 6.5-2.7v-4.5" />
        </svg>
        <p className="text-sm font-semibold text-primary">
          <Tr en="Subcontracts" pt="Subcontratos" es="Subcontratos" />{' '}
          <span className="text-xs font-normal text-secondary"><Tr en="(Separate payment)" pt="(Pagamento separado)" es="(Pago separado)" /></span>
        </p>
      </div>

      <div className="space-y-1.5">
        {items.map(item => (
          <Row
            key={item.id}
            item={item}
            people={people}
            autoFocus={focusId === item.id}
            missing={showMissing ? missingIn(item) : null}
            onSet={patch => set(item.id, patch)}
            onRemove={() => onChange(items.filter(i => i.id !== item.id))}
          />
        ))}
      </div>

      <button
        type="button"
        onClick={() => { const n = newService(); setFocusId(n.id); onChange([...items, n]) }}
        className="mt-2 w-full h-10 rounded-button border border-[var(--border-strong)] bg-surface text-sm font-medium text-primary flex items-center justify-center gap-1.5 active:opacity-70"
      >
        <span className="text-base leading-none" aria-hidden>+</span>
        <Tr en="Add subcontract" pt="Adicionar subcontrato" es="Agregar subcontrato" />
      </button>

      {items.length > 0 && (
        <p className="mt-2 text-xs text-secondary text-right">
          <Tr en="Done" pt="Feito" es="Hecho" /> <b className="text-green">{money(doneSum)}</b>{' '}
          <Tr en="of" pt="de" es="de" /> {money(sum(items))}
        </p>
      )}
    </div>
  )
}

function Row({ item, people, autoFocus, missing, onSet, onRemove }: {
  item: ServiceItem
  people: PayPerson[]
  autoFocus: boolean
  missing: ReturnType<typeof missingIn>
  onSet: (patch: Partial<ServiceItem>) => void
  onRemove: () => void
}) {
  const [text, setText] = useState(item.amount ? item.amount.toFixed(2) : '')
  // The amount can also change from outside (someone else saved it first).
  useEffect(() => { if (item.amount) setText(x => (parseAmount(x) === item.amount ? x : item.amount.toFixed(2))) }, [item.amount])
  const person = people.find(e => e.id === item.person_id)
  const field = 'h-9 w-full min-w-0 rounded-lg border bg-surface text-[13px] text-primary outline-none focus:border-brand/50'
  const edge = (bad: boolean) => (bad ? 'border-danger' : 'border-[var(--border)]')

  return (
    <div>
      <div className={['flex items-center gap-1.5 rounded-button px-1.5 py-1', item.done ? 'bg-green/10' : ''].join(' ')} data-undo-row>
        <button
          type="button"
          role="checkbox"
          aria-checked={item.done}
          aria-label={item.service || 'Service'}
          disabled={item.locked}
          onClick={() => onSet({ done: !item.done, by_room: false })}
          className="w-8 h-9 flex items-center justify-center flex-shrink-0"
        >
          <span className={['w-5 h-5 rounded-md border-2 flex items-center justify-center', item.done ? 'bg-green border-green text-white dark:text-black' : 'border-[var(--border-strong)] bg-surface'].join(' ')}>
            {item.done && <Check className="w-3.5 h-3.5" />}
          </span>
        </button>

        <div className="flex-1 min-w-0">
          <input
            data-f="service"
            autoFocus={autoFocus}
            value={item.service}
            disabled={item.locked}
            maxLength={80}
            onChange={e => onSet({ service: e.target.value })}
            placeholder="Tile"
            className={`${field} ${edge(missing === 'service')} px-2 font-medium placeholder:text-tertiary`}
          />
        </div>

        <div className="relative flex-1 min-w-0">
          <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.5} className="absolute left-2 top-2.5 w-3.5 h-3.5 text-secondary pointer-events-none" aria-hidden>
            <circle cx="8" cy="5" r="2.7" /><path d="M2.7 14c0-2.9 2.4-4.7 5.3-4.7s5.3 1.8 5.3 4.7" />
          </svg>
          <select
            data-f="person"
            value={item.person_id}
            disabled={item.locked}
            onChange={e => {
              const p = people.find(x => x.id === e.target.value)
              onSet({ person_id: p?.id ?? '', person_type: p?.type ?? 'employee', person_name: p?.full_name ?? '' })
            }}
            className={`${field} ${edge(missing === 'person')} pl-7 pr-1 appearance-none truncate`}
          >
            <option value="">—</option>
            {!person && item.person_id && <option value={item.person_id}>{item.person_name}</option>}
            {people.map(e => <option key={e.id} value={e.id}>{e.id === person?.id ? shortName(e, people) : e.full_name}</option>)}
          </select>
        </div>

        <div className="relative w-[78px] flex-shrink-0">
          <span className="absolute left-2 top-2 text-[13px] text-secondary pointer-events-none">$</span>
          <input
            data-f="amount"
            inputMode="decimal"
            value={text}
            disabled={item.locked}
            onChange={e => { setText(e.target.value); const n = parseAmount(e.target.value); onSet({ amount: n > 0 && n < 1e8 ? n : 0 }) }}
            onBlur={() => setText(item.amount ? item.amount.toFixed(2) : '')}
            placeholder="0.00"
            className={`${field} ${edge(missing === 'amount')} pl-4 pr-2 text-right font-medium placeholder:text-tertiary`}
          />
        </div>

        {item.locked
          ? <span className="w-7 text-center text-[10px] font-semibold text-green flex-shrink-0"><Tr en="Paid" pt="Pago" es="Pagado" /></span>
          : <button type="button" onClick={onRemove} aria-label="Remove" className="w-7 h-9 flex items-center justify-center text-secondary active:text-danger flex-shrink-0">
            <svg viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" className="w-3 h-3" aria-hidden><path d="M1.5 1.5l9 9M10.5 1.5l-9 9" /></svg>
          </button>}
      </div>
      {missing && (
        <p className="px-2 pt-1 text-xs text-danger">
          {missing === 'service' ? <Tr en="Write the service." pt="Escreva o serviço." es="Escribe el servicio." />
            : missing === 'person' ? <Tr en="Choose who did it." pt="Escolha a pessoa." es="Elige a la persona." />
            : <Tr en="Fill in the amount." pt="Preencha o valor." es="Escribe el monto." />}
        </p>
      )}
    </div>
  )
}

/** First name, or the full name when two people share it. */
function shortName(p: PayPerson, all: PayPerson[]) {
  const first = p.full_name.split(' ')[0]
  return all.some(o => o.id !== p.id && o.full_name.split(' ')[0] === first) ? p.full_name : first
}

// ─── Confirmation before any pay changes ──────────────────────────────────────

export interface PayAsk {
  room: string
  kind: 'complete' | 'release' | 'reopen' | 'save'
  change: PayChange
  /** Pay released before, that stays as it is. */
  already: number
  resolve: (ok: boolean) => void
}

export function PayConfirm({ ask, people }: { ask: PayAsk; people: PayPerson[] }) {
  const { room, kind, change, already } = ask
  const [sent, setSent] = useState(false)
  const total = sum(change.release)
  const back = sum(change.cancel)
  const onlyBack = !change.release.length && !change.change.length
  const name = (i: ServiceItem) => i.person_name || '—'
  // Whoever also earns by day or hour gets both: say so before it's released.
  const also = people.filter(p => p.also && change.release.some(i => i.person_id === p.id))

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') ask.resolve(false) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [ask])

  const line = (i: ServiceItem, value: React.ReactNode) => (
    <div key={i.id} className="flex items-center gap-3 py-2.5 border-b border-[var(--border)]">
      <div className="flex-1 min-w-0">
        <p className="text-[15px] font-semibold text-primary truncate">{name(i)}</p>
        <p className="text-[13px] text-secondary truncate">{i.service}</p>
      </div>
      <p className="text-[15px] font-semibold text-primary flex-shrink-0">{value}</p>
    </div>
  )
  const heading = (node: React.ReactNode) => <p className="pt-3 text-xs font-semibold text-secondary">{node}</p>

  return (
    <div className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-black/50" role="dialog" aria-modal="true" onClick={() => ask.resolve(false)}>
      <div className="w-full max-w-md max-h-[85vh] overflow-y-auto bg-surface rounded-t-3xl sm:rounded-3xl px-5 pt-5 shadow-2xl" style={{ paddingBottom: 'calc(20px + var(--sab, 0px))' }} onClick={e => e.stopPropagation()}>
        <p className="text-xl font-bold text-primary">
          {kind === 'complete' ? <Tr en={`Complete ${room}?`} pt={`Concluir ${room}?`} es={`¿Completar ${room}?`} />
            : kind === 'reopen' ? <Tr en={`Reopen ${room}?`} pt={`Reabrir ${room}?`} es={`¿Reabrir ${room}?`} />
            : kind === 'release' ? <Tr en={`Release pay for ${room}?`} pt={`Liberar pagamento de ${room}?`} es={`¿Liberar pago de ${room}?`} />
            : <Tr en={`Save ${room}?`} pt={`Salvar ${room}?`} es={`¿Guardar ${room}?`} />}
        </p>

        {change.release.length > 0 && <>
          {heading(<Tr en="Will be released to" pt="Vai liberar para" es="Se liberará a" />)}
          {change.release.map(i => line(i, money(i.amount)))}
        </>}
        {change.change.length > 0 && <>
          {heading(<Tr en="Changes" pt="Vai mudar" es="Va a cambiar" />)}
          {change.change.map(({ from, to }) => line(to, <><span className="text-[13px] font-normal text-secondary">{from.person_id !== to.person_id ? `${name(from)} ` : ''}{money(from.amount)} → </span>{money(to.amount)}</>))}
        </>}
        {change.cancel.length > 0 && <>
          {heading(<Tr en="Will no longer be paid" pt="Deixa de ser pago" es="Dejará de pagarse" />)}
          {change.cancel.map(i => line(i, <span className="text-danger">−{money(i.amount)}</span>))}
        </>}

        {change.release.length > 0 && (
          <div className="flex items-baseline justify-between pt-3">
            <p className="text-[15px] font-semibold text-primary"><Tr en="Total now" pt="Total agora" es="Total ahora" /></p>
            <p className="text-2xl font-bold text-green">{money(total)}</p>
          </div>
        )}
        {also.length > 0 && (
          <p className="mt-3 rounded-button bg-amber/10 px-3 py-2 text-[13px] text-primary">
            {also.map(p => p.full_name.split(' ')[0]).join(', ')}:{' '}
            <Tr en="also paid by day or hour. Both amounts are added." pt="também recebe por dia ou hora. Os dois valores somam." es="también cobra por día u hora. Los dos montos se suman." />
          </p>
        )}
        {already > 0 && (
          <p className="pt-1 text-[13px] text-secondary">
            <Tr en={`${money(already)} was already released for this room.`} pt={`${money(already)} já estavam liberados neste quarto.`} es={`${money(already)} ya estaban liberados en esta habitación.`} />
          </p>
        )}

        <button
          type="button"
          disabled={sent}
          onClick={() => { setSent(true); ask.resolve(true) }}
          className={['mt-5 w-full h-12 rounded-button text-[16px] font-semibold active:opacity-80', onlyBack ? 'bg-danger text-white' : 'bg-green text-white dark:text-black'].join(' ')}
        >
          {onlyBack
            ? (kind === 'reopen' ? <Tr en={`Reopen and take back ${money(back)}`} pt={`Reabrir e tirar ${money(back)}`} es={`Reabrir y quitar ${money(back)}`} />
              : <Tr en={`Take back ${money(back)}`} pt={`Tirar ${money(back)}`} es={`Quitar ${money(back)}`} />)
            : !change.release.length ? <Tr en="Save change" pt="Salvar mudança" es="Guardar cambio" />
            : kind === 'complete' ? <Tr en={`Complete and release ${money(total)}`} pt={`Concluir e liberar ${money(total)}`} es={`Completar y liberar ${money(total)}`} />
            : <Tr en={`Release ${money(total)}`} pt={`Liberar ${money(total)}`} es={`Liberar ${money(total)}`} />}
        </button>
        <button type="button" onClick={() => ask.resolve(false)} className="mt-2 w-full h-11 rounded-button text-[15px] font-medium text-secondary active:bg-surface-elevated">
          <Tr en="Cancel" pt="Cancelar" es="Cancelar" />
        </button>
        <p className="mt-1 text-center text-xs text-secondary">
          <Tr en="Goes to their pay. No money is sent." pt="Vai para a conta a receber. Nenhum dinheiro é enviado." es="Va a su cuenta por cobrar. No se envía dinero." />
        </p>
      </div>
    </div>
  )
}
