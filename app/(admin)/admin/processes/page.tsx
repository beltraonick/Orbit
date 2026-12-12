'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useTranslation } from '@/lib/i18n/LocaleContext'
import { procText } from '@/lib/processes-i18n'
import { builtinProcesses, type Lang, type ProcessData, type ProcessCategory } from '@/lib/processes'
import { listProcesses, saveProcess, deleteProcess } from '@/app/actions/processes'
import { ProcessIcon, IconPicker, iconKeyFor } from '@/components/processes/ProcessIcon'
import { Group, GroupHeader, GroupFooter, Cell, Chevron, Segmented, PrimaryButton, SheetInput } from '@/components/processes/ios'
import { ProjectBuilder, type BuilderPrefill } from '@/components/processes/ProjectBuilder'
import { confirmDelete } from '@/lib/confirm'

const CATS: ProcessCategory[] = ['hotel', 'residential', 'finishing', 'other']

export default function ProcessesPage() {
  const { locale } = useTranslation()
  const lang = (['en', 'pt', 'es'].includes(locale) ? locale : 'en') as Lang
  const p = procText(lang)

  const [tab, setTab] = useState<'standard' | 'company'>('company')
  const [query, setQuery] = useState('')
  const [company, setCompany] = useState<ProcessData[]>([])
  const [dbStandard, setDbStandard] = useState<ProcessData[]>([])
  const [missingTable, setMissingTable] = useState(false)
  const [loading, setLoading] = useState(true)
  const [open, setOpen] = useState<ProcessData | null>(null)
  const [editing, setEditing] = useState<ProcessData | null>(null)
  const [builder, setBuilder] = useState<{ prefill?: BuilderPrefill; processOnly?: boolean } | null>(null)
  const [msg, setMsg] = useState('')

  const load = useCallback(async () => {
    const r = await listProcesses()
    setCompany(r.company); setDbStandard(r.standard); setMissingTable(!!r.missingTable); setLoading(false)
  }, [])
  useEffect(() => { load() }, [load])

  const standard = useMemo(() => [...builtinProcesses(lang), ...dbStandard], [lang, dbStandard])
  const list = (tab === 'standard' ? standard : company).filter(x => !query.trim() || x.name.toLowerCase().includes(query.trim().toLowerCase()))
  const catLabel = (c: ProcessCategory) => p(c === 'hotel' ? 'catHotel' : c === 'residential' ? 'catResidential' : c === 'finishing' ? 'catFinishing' : 'catOther')

  async function copyToCompany(x: ProcessData) {
    const suffix = lang === 'pt' ? 'minha empresa' : lang === 'es' ? 'mi empresa' : 'my company'
    const r = await saveProcess({ name: `${x.name} (${suffix})`, category: x.category, unitLabel: x.unitLabel, icon: iconKeyFor(x), steps: x.steps, fixedItems: x.fixedItems, sourceId: x.id, onConflict: 'new' })
    if (r.error) { setMsg(r.error); return }
    await load()
    setTab('company')
    setOpen(null)
    const fresh = (await listProcesses()).company.find(c => c.id === r.id)
    if (fresh) { setOpen(fresh); setEditing({ ...fresh }) }
  }

  async function saveEdit() {
    if (!editing) return
    const r = await saveProcess({ id: editing.id, name: editing.name, category: editing.category, unitLabel: editing.unitLabel, icon: editing.icon ?? null, steps: editing.steps, fixedItems: editing.fixedItems })
    if (r.error) { setMsg(r.error); return }
    setMsg(''); setEditing(null)
    await load()
    setOpen(o => (o ? { ...o, ...editing } : o))
  }

  async function remove(x: ProcessData) {
    if (!(await confirmDelete(p('deleteConfirm'), { undo: false }))) return
    const r = await deleteProcess(x.id)
    if (r.error) { setMsg(r.error); return }
    setOpen(null); setEditing(null); await load()
  }

  // ── Detail / edit view ──────────────────────────────────────────────────
  if (open) {
    const x = editing ?? open
    const canEdit = !open.isStandard
    return (
      <div className="p-4 md:p-8 max-w-2xl mx-auto pb-32">
        <div className="flex items-center justify-between mb-2">
          <button type="button" onClick={() => { setOpen(null); setEditing(null); setMsg('') }} className="text-brand text-[17px]">‹ {p('title')}</button>
          {canEdit && (editing
            ? <button type="button" onClick={saveEdit} className="text-brand text-[17px] font-semibold">{p('done')}</button>
            : <button type="button" onClick={() => setEditing({ ...open })} className="text-brand text-[17px]">{p('edit')}</button>)}
        </div>
        <div className="flex items-center gap-3 mb-5">
          <ProcessIcon kind={iconKeyFor(x)} size={44} />
          <div className="min-w-0">
            {editing
              ? <SheetInput value={editing.name} onChange={e => setEditing({ ...editing, name: e.target.value })} className="!text-[26px] font-bold" />
              : <h1 className="text-[26px] font-bold tracking-tight text-primary leading-tight">{open.name}</h1>}
            {open.isStandard && <span className="text-[11px] font-bold text-brand bg-brand/10 rounded-md px-1.5 py-0.5">{p('standardBadge')}</span>}
          </div>
        </div>

        <div className="space-y-5">
          {editing && (
            <div>
              <GroupHeader>{p('icon')}</GroupHeader>
              <Group><IconPicker value={iconKeyFor(editing)} onChange={k => setEditing({ ...editing, icon: k })} label={() => p('icon')} /></Group>
            </div>
          )}
          <div>
            <GroupHeader>{p('repeatFor')}</GroupHeader>
            <Group><Cell>
              {editing
                ? <SheetInput value={editing.unitLabel ?? ''} onChange={e => setEditing({ ...editing, unitLabel: e.target.value || null })} placeholder={p('noUnit')} />
                : <span className="flex-1 text-[17px] text-primary">{x.unitLabel ?? p('noUnit')}</span>}
            </Cell></Group>
          </div>
          {editing && (
            <div>
              <GroupHeader>{p('category')}</GroupHeader>
              <Segmented value={editing.category} onChange={v => setEditing({ ...editing, category: v })} options={CATS.map(c => ({ value: c, label: catLabel(c) }))} />
            </div>
          )}
          <EditableList
            title={x.unitLabel ? p('stepsOf', { unit: x.unitLabel.toLowerCase() }) : p('stepsWhole')}
            items={x.steps} editing={!!editing} numbered addLabel={p('addStep')}
            onChange={v => editing && setEditing({ ...editing, steps: v })}
          />
          <EditableList
            title={p('fixedAreas')} footer={p('fixedHint')}
            items={x.fixedItems} editing={!!editing} addLabel={p('addArea')}
            onChange={v => editing && setEditing({ ...editing, fixedItems: v })}
          />
          {msg && <p className="text-sm text-danger px-1">{msg}</p>}
          {!editing && (
            <div className="space-y-3">
              <PrimaryButton onClick={() => setBuilder({ prefill: { processId: open.id } })}>{p('useProcess')}</PrimaryButton>
              {open.isStandard
                ? (!missingTable && <button type="button" onClick={() => copyToCompany(open)} className="w-full h-[50px] rounded-[14px] bg-[rgba(118,118,128,0.12)] text-brand text-[17px] font-semibold">{p('copyToCompany')}</button>)
                : <button type="button" onClick={() => remove(open)} className="w-full h-[50px] rounded-[14px] bg-surface text-danger text-[17px]">{p('delete')}</button>}
              {open.isStandard && <GroupFooter>{p('standardHint')}</GroupFooter>}
            </div>
          )}
        </div>
        {builder && <ProjectBuilder open onClose={() => setBuilder(null)} prefill={builder.prefill} processOnly={builder.processOnly} />}
      </div>
    )
  }

  // ── List ────────────────────────────────────────────────────────────────
  const grouped = CATS.map(c => ({ c, items: list.filter(x => x.category === c) })).filter(g => g.items.length > 0)

  return (
    <div className="p-4 md:p-8 max-w-2xl mx-auto pb-32">
      <div className="flex items-start justify-between gap-3 mb-1">
        <h1 className="text-[34px] font-extrabold tracking-tight text-primary leading-tight">{p('title')}</h1>
        <button
          type="button"
          aria-label={p('newProcess')}
          onClick={() => setBuilder({ processOnly: true })}
          className="mt-1 w-9 h-9 rounded-full bg-[rgba(118,118,128,0.12)] text-brand flex items-center justify-center text-[22px] leading-none"
        >＋</button>
      </div>
      <p className="text-[15px] text-secondary mb-4">{p('subtitle')}</p>
      {missingTable && <p className="text-[13px] text-amber mb-3">{p('needTable')}</p>}

      <div className="mb-3 flex items-center gap-2 rounded-[12px] bg-[rgba(118,118,128,0.12)] px-3 h-10">
        <svg viewBox="0 0 20 20" className="w-4 h-4 text-tertiary" fill="none" stroke="currentColor" strokeWidth={2}><circle cx="9" cy="9" r="6" /><path d="M14 14l3.5 3.5" strokeLinecap="round" /></svg>
        <input value={query} onChange={e => setQuery(e.target.value)} placeholder={p('search')} className="flex-1 bg-transparent outline-none text-[16px] text-primary placeholder:text-tertiary" />
      </div>
      <div className="mb-5">
        <Segmented value={tab} onChange={setTab} options={[{ value: 'company', label: p('tabCompany') }, { value: 'standard', label: p('tabStandard') }]} />
      </div>

      {loading ? <div className="h-48 rounded-2xl bg-surface animate-pulse" /> : (
        <div className="space-y-5">
          {grouped.map(g => (
            <div key={g.c}>
              <GroupHeader>{catLabel(g.c)}</GroupHeader>
              <Group>
                {g.items.map(x => (
                  <Cell key={x.id} onClick={() => { setOpen(x); setEditing(null); setMsg('') }}>
                    <ProcessIcon kind={iconKeyFor(x)} />
                    <span className="flex-1 min-w-0">
                      <span className="block text-[17px] text-primary truncate">{x.name}</span>
                      <span className="block text-[13px] text-secondary truncate">
                        {x.unitLabel ? p('stepsPer', { n: x.steps.length, unit: x.unitLabel.toLowerCase() }) : p('steps', { n: x.steps.length })}
                        {x.fixedItems.length > 0 ? ` · ${(x.fixedItems.length === 1 ? p('area1') : p('areas', { n: x.fixedItems.length }))}` : ''}
                      </span>
                    </span>
                    <Chevron />
                  </Cell>
                ))}
              </Group>
            </div>
          ))}
          {tab === 'company' && list.length === 0 && (
            <Group>
              <Cell><span className="text-[15px] text-secondary">{p('emptyCompany')}</span></Cell>
              <Cell onClick={() => setBuilder({ processOnly: true })}><ProcessIcon kind="plus" /><span className="flex-1 text-[17px] text-brand">{p('newProcess')}</span></Cell>
              <Cell onClick={() => setTab('standard')}><span className="flex-1 text-[17px] text-brand">{p('tabStandard')}</span><Chevron /></Cell>
            </Group>
          )}
        </div>
      )}

      {builder && <ProjectBuilder open onClose={() => { setBuilder(null); load() }} prefill={builder.prefill} processOnly={builder.processOnly} />}
    </div>
  )
}

function EditableList({ title, footer, items, editing, numbered, addLabel, onChange }: {
  title: string; footer?: string; items: string[]; editing: boolean; numbered?: boolean; addLabel: string; onChange: (v: string[]) => void
}) {
  const [draft, setDraft] = useState('')
  if (!editing && items.length === 0) return null
  const move = (i: number, d: number) => { const j = i + d; if (j < 0 || j >= items.length) return; const n = [...items]; [n[i], n[j]] = [n[j], n[i]]; onChange(n) }
  return (
    <div>
      <GroupHeader>{title}</GroupHeader>
      <Group>
        {items.map((s, i) => (
          <Cell key={s + i}>
            {editing && (
              <button type="button" aria-label="Remove" onClick={() => onChange(items.filter((_, j) => j !== i))} className="w-[22px] h-[22px] rounded-full bg-[#FF3B30] text-white flex items-center justify-center text-[15px] font-bold leading-none flex-shrink-0">−</button>
            )}
            <span className="flex-1 text-[17px] text-primary">{numbered ? `${i + 1}. ` : ''}{s}</span>
            {editing && (
              <span className="flex flex-col -my-1">
                <button type="button" aria-label="Up" onClick={() => move(i, -1)} className="text-tertiary text-[12px] leading-none px-1 py-0.5">▲</button>
                <button type="button" aria-label="Down" onClick={() => move(i, 1)} className="text-tertiary text-[12px] leading-none px-1 py-0.5">▼</button>
              </span>
            )}
          </Cell>
        ))}
        {editing && (
          <Cell>
            <span className="text-brand text-[20px] leading-none">＋</span>
            <SheetInput value={draft} onChange={e => setDraft(e.target.value)} placeholder={addLabel}
              onKeyDown={e => { if (e.key === 'Enter' && draft.trim()) { e.preventDefault(); onChange([...items, draft.trim()]); setDraft('') } }} />
            {draft.trim() && <button type="button" onClick={() => { onChange([...items, draft.trim()]); setDraft('') }} className="text-brand text-[15px] font-semibold">OK</button>}
          </Cell>
        )}
      </Group>
      {footer && <GroupFooter>{footer}</GroupFooter>}
    </div>
  )
}
