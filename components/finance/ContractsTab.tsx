'use client'

import { useCallback, useEffect, useState } from 'react'
import { Card } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Select } from '@/components/ui/Select'
import { SkeletonRows } from '@/components/ui/Skeleton'
import { askConfirm, confirmDelete } from '@/lib/confirm'
import { useFt } from '@/lib/i18n/use-ft'
import { money, fmtDate } from '@/lib/i18n/dict/finance'
import { listContracts, saveContract, voidContract, deleteContractDraft, type StageInput } from '@/app/actions/finance'
import { Modal, StatusBadge, LinkActions, Textarea } from './shared'

type Data = NonNullable<Awaited<ReturnType<typeof listContracts>>>
type Contract = Data['contracts'][number]

export function ContractsTab() {
  const { t, locale } = useFt()
  const [data, setData] = useState<Data | null>(null)
  const [editing, setEditing] = useState<Contract | null | 'new'>(null)
  const load = useCallback(() => listContracts().then(setData), [])
  useEffect(() => { load() }, [load])

  if (!data) return <Card padding="none"><SkeletonRows /></Card>

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <Button onClick={() => setEditing('new')} data-testid="new-contract">{t('newContract')}</Button>
      </div>
      <Card padding="none">
        {data.contracts.length === 0 ? (
          <p className="px-5 py-10 text-sm text-secondary text-center">{t('noContracts')}</p>
        ) : (
          <div className="divide-y divide-[var(--border)]">
            {data.contracts.map(c => {
              const url = `${data.base}/sign/${c.public_token}`
              const stages = (c.milestones as { label: string; percent: number }[]) ?? []
              return (
                <div key={c.id} className="px-5 py-4 flex items-start gap-3" data-testid="contract-row">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="text-sm font-medium text-primary truncate">{c.title}</p>
                      <StatusBadge status={c.status} />
                    </div>
                    <p className="text-xs text-secondary mt-0.5 truncate">
                      {t('contractN', { n: c.number })}
                      {(c.project as { name: string } | null)?.name ? ` · ${(c.project as { name: string }).name}` : ''}
                      {c.client_name ? ` · ${c.client_name}` : ''}
                    </p>
                    <p className="text-xs text-tertiary mt-0.5">{stages.map(s => `${s.percent}%`).join(' · ')}</p>
                    {c.status === 'signed' && (
                      <p className="text-xs text-green mt-1">{t('signedBy', { name: c.client_signed_name, date: fmtDate(c.client_signed_at, locale) })}</p>
                    )}
                    {c.status === 'sent' && <p className="text-xs text-tertiary mt-1">{t('sentOn', { date: fmtDate(c.sent_at, locale) })}</p>}
                    {(c.status === 'sent' || c.status === 'signed') && <div className="mt-2"><LinkActions url={url} title={c.title} /></div>}
                  </div>
                  <div className="text-right flex-shrink-0 flex flex-col items-end gap-2">
                    <p className="text-sm font-semibold text-primary">{money(Number(c.total_cents))}</p>
                    <div className="flex gap-3">
                      {c.status === 'draft' && (
                        <>
                          <button className="text-xs text-brand font-medium" onClick={() => setEditing(c)}>{t('open')}</button>
                          <button className="text-xs text-tertiary hover:text-danger" onClick={async () => {
                            if (!(await confirmDelete(t('confirmDeleteDraft')))) return
                            await deleteContractDraft(c.id); load()
                          }}>{t('delete')}</button>
                        </>
                      )}
                      {c.status === 'sent' && (
                        <button className="text-xs text-tertiary hover:text-danger" onClick={async () => {
                          if (!(await askConfirm(t('confirmVoidContract'), { danger: true }))) return
                          await voidContract(c.id); load()
                        }}>{t('void')}</button>
                      )}
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </Card>
      {editing && (
        <ContractForm
          contract={editing === 'new' ? null : editing}
          projects={data.projects}
          onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); load() }}
        />
      )}
    </div>
  )
}

function ContractForm({ contract, projects, onClose, onSaved }: {
  contract: Contract | null
  projects: Data['projects']
  onClose: () => void
  onSaved: () => void
}) {
  const { t } = useFt()
  const presets = {
    p5050: [{ label: t('stageDeposit'), percent: 50 }, { label: t('stageFinal'), percent: 50 }],
    p502525: [{ label: t('stageDeposit'), percent: 50 }, { label: t('stageMiddle'), percent: 25 }, { label: t('stageFinal'), percent: 25 }],
  }
  const [projectId, setProjectId] = useState<string>(contract?.project_id ?? '')
  const [title, setTitle] = useState(contract?.title ?? '')
  const [body, setBody] = useState(contract?.body ?? '')
  const [total, setTotal] = useState(contract ? String(Number(contract.total_cents) / 100) : '')
  const [clientName, setClientName] = useState(contract?.client_name ?? '')
  const [clientEmail, setClientEmail] = useState(contract?.client_email ?? '')
  const [plan, setPlan] = useState<'p5050' | 'p502525' | 'custom'>(contract ? 'custom' : 'p5050')
  const [stages, setStages] = useState<StageInput[]>(
    contract ? ((contract.milestones as StageInput[]) ?? []).map(s => ({ label: s.label, percent: s.percent })) : presets.p5050,
  )
  const [busy, setBusy] = useState<'' | 'draft' | 'send'>('')
  const [error, setError] = useState('')

  function pickProject(id: string) {
    setProjectId(id)
    const p = projects.find(x => x.id === id)
    if (p) {
      if (!clientName && p.client_name) setClientName(p.client_name)
      if (!clientEmail && p.client_email) setClientEmail(p.client_email)
    }
  }
  function pickPlan(v: 'p5050' | 'p502525' | 'custom') {
    setPlan(v)
    if (v !== 'custom') setStages(presets[v])
  }
  const totalNum = Number(total) || 0
  const sum = stages.reduce((a, s) => a + (Number(s.percent) || 0), 0)

  async function save(send: boolean) {
    setError('')
    setBusy(send ? 'send' : 'draft')
    const res = await saveContract({
      id: contract?.id ?? null, projectId: projectId || null, title, body, totalUsd: totalNum, clientName, clientEmail, stages, send,
    })
    setBusy('')
    if ('error' in res) return setError(t(res.error))
    onSaved()
  }

  return (
    <Modal title={t('newContract')} onClose={onClose}>
      <div className="space-y-4">
        <Select
          label={t('project')}
          options={[{ value: '', label: t('noProject') }, ...projects.map(p => ({ value: p.id, label: p.name }))]}
          value={projectId}
          onChange={e => pickProject(e.target.value)}
          data-testid="c-project"
        />
        <Input label={t('contractTitle')} placeholder={t('contractTitlePh')} value={title} onChange={e => setTitle(e.target.value)} data-testid="c-title" />
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Input label={t('clientName')} value={clientName} onChange={e => setClientName(e.target.value)} />
          <Input label={t('clientEmail')} type="email" value={clientEmail} onChange={e => setClientEmail(e.target.value)} />
        </div>
        <Textarea label={t('scope')} placeholder={t('scopePh')} value={body} onChange={e => setBody(e.target.value)} rows={5} data-testid="c-body" />
        <Input label={`${t('total')} (US$)`} type="number" min="0" step="0.01" inputMode="decimal" value={total} onChange={e => setTotal(e.target.value)} data-testid="c-total" />

        <div>
          <p className="text-sm font-medium text-secondary mb-2">{t('paymentPlan')}</p>
          <div className="flex flex-wrap gap-2">
            {([['p5050', t('plan5050')], ['p502525', t('plan502525')], ['custom', t('planCustom')]] as const).map(([v, label]) => (
              <button key={v} type="button" onClick={() => pickPlan(v)}
                className={`px-3 h-9 rounded-button text-sm border ${plan === v ? 'bg-brand text-white border-brand' : 'border-[var(--border)] text-secondary'}`}>
                {label}
              </button>
            ))}
          </div>
          <div className="mt-3 space-y-2">
            {stages.map((s, i) => (
              <div key={i} className="flex items-center gap-2">
                <input
                  className="flex-1 min-w-0 h-10 rounded-input bg-surface-elevated border border-[var(--border)] px-3 text-sm text-primary"
                  value={s.label}
                  aria-label={t('stageLabel')}
                  onChange={e => { setPlan('custom'); setStages(st => st.map((x, j) => j === i ? { ...x, label: e.target.value } : x)) }}
                />
                <input
                  className="w-16 h-10 rounded-input bg-surface-elevated border border-[var(--border)] px-2 text-sm text-primary text-right"
                  type="number" min="0" max="100" inputMode="decimal"
                  value={s.percent}
                  aria-label={t('percent')}
                  onChange={e => { setPlan('custom'); setStages(st => st.map((x, j) => j === i ? { ...x, percent: Number(e.target.value) } : x)) }}
                />
                <span className="text-xs text-tertiary w-4">%</span>
                <span className="text-xs text-secondary w-24 text-right">{money(Math.round(totalNum * 100 * (Number(s.percent) || 0) / 100))}</span>
                {stages.length > 1 && (
                  <button type="button" className="text-tertiary hover:text-danger text-lg leading-none px-1" aria-label={t('delete')}
                    onClick={() => { setPlan('custom'); setStages(st => st.filter((_, j) => j !== i)) }}>×</button>
                )}
              </div>
            ))}
            <div className="flex items-center justify-between">
              <button type="button" className="text-xs text-brand font-medium" onClick={() => { setPlan('custom'); setStages(st => [...st, { label: '', percent: 0 }]) }}>+ {t('addStage')}</button>
              <span className={`text-xs ${Math.abs(sum - 100) < 0.01 ? 'text-tertiary' : 'text-danger'}`}>{sum}%</span>
            </div>
          </div>
        </div>

        {error && <p className="text-sm text-danger">{error}</p>}
        <div className="flex gap-3 pt-2">
          <Button type="button" variant="secondary" className="flex-1" loading={busy === 'draft'} disabled={!!busy} onClick={() => save(false)}>{t('saveDraft')}</Button>
          <Button type="button" className="flex-1" loading={busy === 'send'} disabled={!!busy} onClick={() => save(true)} data-testid="c-send">{t('sendToClient')}</Button>
        </div>
      </div>
    </Modal>
  )
}
