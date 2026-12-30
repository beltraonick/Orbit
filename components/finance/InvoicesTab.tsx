'use client'

import { useCallback, useEffect, useState } from 'react'
import { Card } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Select } from '@/components/ui/Select'
import { SkeletonRows } from '@/components/ui/Skeleton'
import { askConfirm } from '@/lib/confirm'
import { useFt } from '@/lib/i18n/use-ft'
import { money, fmtDate } from '@/lib/i18n/dict/finance'
import { toDateStr } from '@/lib/employee-period'
import { listInvoices, saveInvoice, sendInvoice, voidInvoice, markInvoicePaidOutside, previewInvoiceFee } from '@/app/actions/finance'
import { Modal, StatusBadge, LinkActions, Textarea, SendLink } from './shared'

type Data = NonNullable<Awaited<ReturnType<typeof listInvoices>>>
type Invoice = Data['invoices'][number]
type Ready = { token: string; number: number; title: string; cents: number; clientName: string; clientEmail: string }

export function InvoicesTab() {
  const { t, locale } = useFt()
  const [data, setData] = useState<Data | null>(null)
  const [creating, setCreating] = useState(false)
  const [editing, setEditing] = useState<Invoice | null>(null)
  const [ready, setReady] = useState<Ready | null>(null)
  const [paying, setPaying] = useState<Invoice | null>(null)
  const load = useCallback(() => listInvoices().then(setData), [])
  useEffect(() => { load() }, [load])

  if (!data) return <Card padding="none"><SkeletonRows /></Card>

  const paidLabel = (i: Invoice) =>
    i.paid_method === 'outside' ? t('paidOutside') : i.paid_method === 'card' ? t('paidByCard') : t('paidByBank')

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <Button onClick={() => setCreating(true)} data-testid="new-invoice">{t('newInvoice')}</Button>
      </div>
      <Card padding="none">
        {data.invoices.length === 0 ? (
          <p className="px-5 py-10 text-sm text-secondary text-center">{t('noInvoices')}</p>
        ) : (
          <div className="divide-y divide-[var(--border)]">
            {data.invoices.map(i => {
              const url = `${data.base}/pay/${i.public_token}`
              return (
                <div key={i.id} className="px-5 py-4 flex items-start gap-3" data-testid="invoice-row">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="text-sm font-medium text-primary">{i.title}</p>
                      <StatusBadge status={i.status} />
                    </div>
                    <p className="text-xs text-secondary mt-0.5">
                      {t('invoiceN', { n: i.number })}
                      {(i.project as { name: string } | null)?.name ? ` · ${(i.project as { name: string }).name}` : ''}
                      {i.client_name ? ` · ${i.client_name}` : ''}
                      {i.contract_id && i.milestone_index != null && i.stage_count ? ` · ${t('stageOf', { i: i.milestone_index + 1, n: i.stage_count })}` : ''}
                    </p>
                    {i.status === 'paid' && (
                      <p className="text-xs text-green mt-1">
                        {paidLabel(i)} · {fmtDate(i.paid_at, locale)}
                        {i.paid_method !== 'outside' && Number(i.fee_cents) > 0 ? ` · ${t('youReceive', { net: money(Number(i.amount_cents) - Number(i.fee_cents)), fee: money(Number(i.fee_cents)) })}` : ''}
                        {i.outside_note ? ` · ${i.outside_note}` : ''}
                      </p>
                    )}
                    {i.status === 'sent' && i.due_date && (
                      <p className={`text-xs mt-1 ${i.due_date < toDateStr(new Date()) ? 'text-danger' : 'text-tertiary'}`}>
                        {t(i.due_date < toDateStr(new Date()) ? 'overdue' : 'due', { date: fmtDate(i.due_date, locale) })}
                      </p>
                    )}
                    {i.status === 'sent' && i.last_error && <p className="text-xs text-danger mt-1">{t('lastError')}</p>}
                    {(i.status === 'sent' || i.status === 'processing' || i.status === 'paid') && <div className="mt-2"><LinkActions url={url} title={i.title} /></div>}
                    {(i.status === 'draft' || i.status === 'sent') && (
                      <div className="flex flex-wrap gap-x-4 gap-y-1.5 mt-2">
                        {i.status === 'draft' && (
                          <>
                            <button className="text-xs text-brand font-medium" onClick={async () => {
                              await sendInvoice(i.id)
                              setReady({ token: i.public_token, number: i.number, title: i.title, cents: Number(i.amount_cents), clientName: i.client_name ?? '', clientEmail: i.client_email ?? '' })
                              load()
                            }} data-testid="invoice-send">{t('sendToClient')}</button>
                            <button className="text-xs text-brand font-medium" onClick={() => setEditing(i)} data-testid="invoice-edit">{t('edit')}</button>
                            <a className="text-xs text-secondary hover:text-primary" href={url} target="_blank" rel="noreferrer" data-testid="invoice-preview">{t('docPreview')}</a>
                          </>
                        )}
                        <button className="text-xs text-secondary hover:text-primary" onClick={() => setPaying(i)}>{t('markPaidOutside')}</button>
                        <button className="text-xs text-tertiary hover:text-danger" onClick={async () => {
                          if (!(await askConfirm(t('confirmVoidInvoice'), { danger: true }))) return
                          await voidInvoice(i.id); load()
                        }}>{t('void')}</button>
                      </div>
                    )}
                  </div>
                  <p className="text-sm font-semibold text-primary flex-shrink-0">{money(Number(i.amount_cents))}</p>
                </div>
              )
            })}
          </div>
        )}
      </Card>
      {(creating || editing) && (
        <InvoiceForm
          data={data}
          draft={editing}
          onClose={() => { setCreating(false); setEditing(null) }}
          onSaved={r => { setCreating(false); setEditing(null); setReady(r); load() }}
        />
      )}
      {ready && (
        <Modal title={t('linkReady', { n: ready.number })} onClose={() => setReady(null)}>
          <SendLink
            url={`${data.base}/pay/${ready.token}`}
            title={ready.title}
            text={t('inviteText', { name: ready.clientName ? ` ${ready.clientName}` : '', n: ready.number, company: data.companyName, amount: money(ready.cents) })}
            email={ready.clientEmail}
            onDone={() => setReady(null)}
          />
        </Modal>
      )}
      {paying && <PaidOutsideForm invoice={paying} onClose={() => setPaying(null)} onSaved={() => { setPaying(null); load() }} />}
    </div>
  )
}

function InvoiceForm({ data, draft, onClose, onSaved }: { data: Data; draft: Invoice | null; onClose: () => void; onSaved: (sent: Ready | null) => void }) {
  const { t } = useFt()
  const [projectId, setProjectId] = useState<string>(draft?.project_id ?? '')
  const [coId, setCoId] = useState<string>(draft?.change_order_id ?? '')
  const [title, setTitle] = useState<string>(draft?.title ?? '')
  const [amount, setAmount] = useState(draft ? (Number(draft.amount_cents) / 100).toFixed(2) : '')
  const [due, setDue] = useState<string>(draft?.due_date ?? '')
  const [notes, setNotes] = useState<string>(draft?.notes ?? '')
  const [clientName, setClientName] = useState<string>(draft?.client_name ?? '')
  const [clientEmail, setClientEmail] = useState<string>(draft?.client_email ?? '')
  const locked = !!draft?.contract_id
  const [fee, setFee] = useState<{ ach: number; card: number } | null>(null)
  const [busy, setBusy] = useState<'' | 'draft' | 'send'>('')
  const [error, setError] = useState('')

  useEffect(() => {
    const n = Number(amount)
    if (!(n > 0)) { setFee(null); return }
    const h = setTimeout(() => previewInvoiceFee(n).then(setFee), 250)
    return () => clearTimeout(h)
  }, [amount])

  function pickProject(id: string) {
    setProjectId(id)
    const p = data.projects.find(x => x.id === id)
    if (p) { setClientName(p.client_name ?? ''); setClientEmail(p.client_email ?? '') }
  }
  function pickCo(id: string) {
    setCoId(id)
    const co = data.changeOrders.find(x => x.id === id)
    if (co) {
      setTitle(co.title as string)
      setAmount(String(co.amount))
      if (co.project_id) pickProject(co.project_id as string)
    }
  }
  async function save(send: boolean) {
    setError('')
    setBusy(send ? 'send' : 'draft')
    try {
      const res = await saveInvoice({
        id: draft?.id ?? null, projectId: projectId || null, changeOrderId: coId || null, title, amountUsd: Number(amount), dueDate: due || null, notes, clientName, clientEmail, send,
      })
      if ('error' in res) return setError(t(res.error))
      onSaved(send ? { token: res.token, number: res.number, title: title.trim(), cents: Math.round(Number(amount) * 100), clientName: clientName.trim(), clientEmail: clientEmail.trim() } : null)
    } catch {
      // No connection: keep what was typed and let them try again.
      setError(t('errGeneric'))
    } finally {
      setBusy('')
    }
  }
  const cents = Math.round((Number(amount) || 0) * 100)

  return (
    <Modal title={t(draft ? 'editInvoice' : 'newInvoice')} onClose={onClose}>
      <div className="space-y-4">
        {!draft && data.changeOrders.length > 0 && (
          <Select
            label={t('fromChangeOrder')}
            options={[{ value: '', label: t('none') }, ...data.changeOrders.map(c => ({ value: c.id as string, label: `${c.title} · ${money(Math.round(Number(c.amount) * 100))}` }))]}
            value={coId}
            onChange={e => pickCo(e.target.value)}
          />
        )}
        <Select
          label={t('project')}
          options={[{ value: '', label: t('noProject') }, ...data.projects.map(p => ({ value: p.id, label: p.name }))]}
          value={projectId}
          onChange={e => pickProject(e.target.value)}
        />
        <Input label={t('invoiceTitle')} value={title} onChange={e => setTitle(e.target.value)} data-testid="i-title" />
        <div className="grid grid-cols-2 gap-3">
          <Input label={t('amount')} type="number" min="0" step="0.01" inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value)} disabled={locked} data-testid="i-amount" />
          <Input label={t('dueDate')} type="date" value={due} onChange={e => setDue(e.target.value)} />
        </div>
        {locked && <p className="text-xs text-tertiary -mt-2">{t('stageAmountLocked')}</p>}
        {fee && cents > 0 && (
          <p className="text-xs text-tertiary -mt-2">
            {t('payByBank')}: {t('youReceive', { net: money(cents - fee.ach), fee: money(fee.ach) })}<br />
            {t('payByCard')}: {t('youReceive', { net: money(cents - fee.card), fee: money(fee.card) })}
          </p>
        )}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Input label={t('clientName')} value={clientName} onChange={e => setClientName(e.target.value)} />
          <Input label={t('clientEmail')} type="email" value={clientEmail} onChange={e => setClientEmail(e.target.value)} />
        </div>
        <Textarea label={t('notes')} value={notes} onChange={e => setNotes(e.target.value)} rows={3} />
        {error && <p className="text-sm text-danger">{error}</p>}
        <div className="flex gap-3 pt-2">
          <Button type="button" variant="secondary" className="flex-1" loading={busy === 'draft'} disabled={!!busy} onClick={() => save(false)}>{t('saveDraft')}</Button>
          <Button type="button" className="flex-1" loading={busy === 'send'} disabled={!!busy} onClick={() => save(true)} data-testid="i-send">{t('sendToClient')}</Button>
        </div>
      </div>
    </Modal>
  )
}

function PaidOutsideForm({ invoice, onClose, onSaved }: { invoice: Invoice; onClose: () => void; onSaved: () => void }) {
  const { t } = useFt()
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  return (
    <Modal title={t('markPaidOutside')} onClose={onClose}>
      <div className="space-y-4">
        <p className="text-sm text-primary">{invoice.title} · <b>{money(Number(invoice.amount_cents))}</b></p>
        <Input label={t('notes')} placeholder={t('outsideNotePh')} value={note} onChange={e => setNote(e.target.value)} />
        <div className="flex gap-3 pt-2">
          <Button type="button" variant="secondary" className="flex-1" onClick={onClose}>{t('back')}</Button>
          <Button type="button" className="flex-1" loading={busy} onClick={async () => { setBusy(true); await markInvoicePaidOutside(invoice.id, note); onSaved() }}>{t('stPaid')}</Button>
        </div>
      </div>
    </Modal>
  )
}
