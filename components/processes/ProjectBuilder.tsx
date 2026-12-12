'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useTranslation } from '@/lib/i18n/LocaleContext'
import { procText } from '@/lib/processes-i18n'
import { builtinProcesses, expandUnits, describeUnits, BUILTIN_PROCESSES, type Lang, type ProcessData, type ProcessCategory, type UnitSpec } from '@/lib/processes'
import { listProcesses, saveProcess, createProjectFromProcess } from '@/app/actions/processes'
import { ProcessIcon, IconPicker, guessIcon, iconKeyFor } from './ProcessIcon'
import { Sheet, SheetButton, Group, GroupHeader, GroupFooter, Cell, Check, Switch, Segmented, PrimaryButton, SheetInput } from './ios'

type Step = 'pick' | 'unit' | 'steps' | 'areas' | 'project' | 'summary' | 'done'

export interface BuilderPrefill {
  projectName?: string
  unitCount?: number
  processHint?: string
  processId?: string
}

const UNIT_CHOICES: Record<Lang, string[]> = {
  en: ['Room', 'Apartment', 'House', 'Floor', 'Unit'],
  pt: ['Quarto', 'Apartamento', 'Casa', 'Andar', 'Cômodo'],
  es: ['Habitación', 'Apartamento', 'Casa', 'Piso', 'Unidad'],
}

// Suggested steps for "my process": the Orbit Standard steps whose unit
// matches what she chose, plus common construction steps.
function suggestionsFor(lang: Lang, unit: string | null): { steps: string[]; areas: string[] } {
  const all = builtinProcesses(lang)
  const match = all.filter(p => (unit ? (p.unitLabel ?? '').toLowerCase() === unit.toLowerCase() : !p.unitLabel))
  const pool = match.length ? match : all
  const steps = Array.from(new Set(pool.flatMap(p => p.steps)))
  const areas = Array.from(new Set(all.flatMap(p => p.fixedItems)))
  return { steps: steps.slice(0, 16), areas: areas.slice(0, 12) }
}

export function ProjectBuilder({ open, onClose, prefill, onCreated, processOnly }: {
  open: boolean
  onClose: () => void
  prefill?: BuilderPrefill
  onCreated?: (r: { projectId: string; tasks: number; projectName: string }) => void
  /** From the Processes screen "+": build and save a process, no project. */
  processOnly?: boolean
}) {
  const { locale } = useTranslation()
  const lang = (['en', 'pt', 'es'].includes(locale) ? locale : 'en') as Lang
  const p = procText(lang)

  const [step, setStep] = useState<Step>('pick')
  const [processes, setProcesses] = useState<{ company: ProcessData[]; standard: ProcessData[] }>({ company: [], standard: [] })
  const [loaded, setLoaded] = useState(false)
  const [missingTable, setMissingTable] = useState(false)
  const [expanded, setExpanded] = useState<string | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)

  // The process being used (picked or built).
  const [proc, setProc] = useState<ProcessData | null>(null)
  const [mine, setMine] = useState(false) // building "my process"
  const [unitChoice, setUnitChoice] = useState<string | null>(null)
  const [unitOther, setUnitOther] = useState('')
  const [steps, setSteps] = useState<{ text: string; on: boolean }[]>([])
  const [areas, setAreas] = useState<{ text: string; on: boolean }[]>([])
  const [newStep, setNewStep] = useState('')
  const [newArea, setNewArea] = useState('')
  const [savedId, setSavedId] = useState<string | null>(null)
  const [processName, setProcessName] = useState('')
  const [icon, setIcon] = useState<string | null>(null)

  const [projectName, setProjectName] = useState(prefill?.projectName ?? '')
  const [mode, setMode] = useState<'sequence' | 'floors' | 'list'>('sequence')
  const [from, setFrom] = useState('101')
  const [to, setTo] = useState('200')
  const [floors, setFloors] = useState('5')
  const [perFloor, setPerFloor] = useState('20')
  const [firstFloor, setFirstFloor] = useState('1')
  const [list, setList] = useState('')
  const [saveAs, setSaveAs] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [result, setResult] = useState<{ projectId: string; tasks: number } | null>(null)

  useEffect(() => {
    if (!open) return
    setStep('pick'); setError(''); setResult(null); setExpanded(null); setMine(false); setSavedId(null); setSelectedId(null)
    setProjectName(prefill?.projectName ?? '')
    if (prefill?.unitCount && prefill.unitCount > 0) { setMode('sequence'); setFrom('101'); setTo(String(100 + prefill.unitCount)) }
    listProcesses().then(r => {
      setProcesses({ company: r.company, standard: [...builtinProcesses(lang), ...r.standard] })
      setMissingTable(!!r.missingTable)
      setLoaded(true)
      const want = prefill?.processId
      if (want) {
        const found = [...r.company, ...builtinProcesses(lang), ...r.standard].find(x => x.id === want)
        if (found) pickProcess(found)
      }
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const unitLabel = mine ? (unitChoice === '__none' ? null : (unitChoice === '__other' ? unitOther.trim() || null : unitChoice)) : proc?.unitLabel ?? null
  const unitSpec: UnitSpec | null = unitLabel ? (mode === 'sequence' ? { mode, from: Number(from), to: Number(to) } : mode === 'floors' ? { mode, floors: Number(floors), perFloor: Number(perFloor), firstFloor: Number(firstFloor) } : { mode, list }) : null
  const units = useMemo(() => (unitSpec ? expandUnits(unitSpec) : []), [unitSpec?.mode, from, to, floors, perFloor, firstFloor, list, unitLabel]) // eslint-disable-line react-hooks/exhaustive-deps
  const stepsOn = steps.filter(s => s.on).map(s => s.text)
  const areasOn = areas.filter(a => a.on).map(a => a.text)
  const totalTasks = (unitLabel ? units.length : stepsOn.length) + areasOn.length
  // The process symbol: picked by the admin, or guessed from the unit (Quarto → bed).
  const iconKey = icon ?? guessIcon(unitLabel, processName)

  function pickProcess(x: ProcessData) {
    setProc(x); setMine(false)
    setSteps(x.steps.map(text => ({ text, on: true })))
    setAreas(x.fixedItems.map(text => ({ text, on: true })))
    setSaveAs(x.isStandard)
    setProcessName(x.isStandard ? `${x.name} (${lang === 'pt' ? 'minha empresa' : lang === 'es' ? 'mi empresa' : 'my company'})` : x.name)
    setStep(processOnly ? 'steps' : 'project')
  }

  function startMine() {
    setMine(true); setProc(null); setUnitChoice(null); setUnitOther(''); setSteps([]); setAreas([]); setSavedId(null); setIcon(null)
    setStep('unit')
  }

  // "My process" is saved after every answer, so nothing is lost.
  async function autoSave(nextSteps = steps, nextAreas = areas) {
    if (!mine || missingTable) return
    const name = processName.trim() || (unitLabel ? `${lang === 'pt' ? 'Meu processo' : lang === 'es' ? 'Mi proceso' : 'My process'} — ${unitLabel}` : (lang === 'pt' ? 'Meu processo' : lang === 'es' ? 'Mi proceso' : 'My process'))
    if (!processName.trim()) setProcessName(name)
    const r = await saveProcess({
      id: savedId, name, category: 'other' as ProcessCategory, unitLabel, icon: iconKey,
      steps: nextSteps.filter(s => s.on).map(s => s.text),
      fixedItems: nextAreas.filter(a => a.on).map(a => a.text),
      onConflict: 'update',
    })
    if (r.id) setSavedId(r.id)
  }

  function afterUnit() {
    const sug = suggestionsFor(lang, unitLabel)
    if (steps.length === 0) setSteps(sug.steps.map((text, i) => ({ text, on: i < 6 })))
    if (areas.length === 0) setAreas(sug.areas.map(text => ({ text, on: false })))
    setStep('steps')
  }

  async function create() {
    setBusy(true); setError('')
    const r = await createProjectFromProcess({
      projectName, unitLabel, units: unitSpec, steps: stepsOn, fixedItems: areasOn,
      processId: mine ? savedId : proc?.id ?? null,
      saveAs: !mine && saveAs && !missingTable ? { name: processName, category: proc?.category ?? 'other', onConflict: 'update' } : null,
    })
    setBusy(false)
    if (r.error) { setError(r.error); return }
    if (r.projectId) {
      setResult({ projectId: r.projectId, tasks: r.tasks ?? 0 })
      setStep('done')
      onCreated?.({ projectId: r.projectId, tasks: r.tasks ?? 0, projectName })
    }
  }

  const order: Step[] = processOnly ? ['pick', 'unit', 'steps', 'areas'] : mine ? ['pick', 'unit', 'steps', 'areas', 'project', 'summary'] : ['pick', 'project', 'steps', 'summary']
  const idx = Math.max(0, order.indexOf(step))
  function back() { if (idx > 0) setStep(order[idx - 1]); else onClose() }

  const dots = step === 'done' ? null : (
    <div className="flex gap-1.5 justify-center pb-4">
      {order.map((s, i) => <span key={s} className={`h-1 w-6 rounded-full ${i <= idx ? 'bg-brand' : 'bg-[rgba(120,120,128,0.24)]'}`} />)}
    </div>
  )

  const title = processOnly ? p('newProcess') : p('newProject')
  const left = step === 'pick' || step === 'done'
    ? <SheetButton onClick={onClose}>{step === 'done' ? '' : p('cancel')}</SheetButton>
    : <SheetButton onClick={back}>‹ {p('back')}</SheetButton>
  const right = step === 'done' ? <SheetButton bold onClick={onClose}>{p('done')}</SheetButton> : null

  const unitWord = (unitLabel ?? '').toLowerCase()

  return (
    <Sheet open={open} onClose={onClose} title={title} left={left} right={right}>
      {dots}

      {step === 'pick' && (
        <div className="space-y-5">
          <div className="px-1"><h2 className="text-[22px] font-bold text-primary tracking-tight">{p('step1')}</h2><p className="text-[15px] text-secondary">{p('step1Hint')}</p></div>
          {!loaded ? <div className="h-32 rounded-2xl bg-surface animate-pulse" /> : (
            <>
              <Group>
                <Cell onClick={startMine}>
                  <ProcessIcon kind="plus" />
                  <span className="flex-1 min-w-0"><span className="block text-[17px] text-primary">{lang === 'pt' ? 'Criar meu processo' : lang === 'es' ? 'Crear mi proceso' : 'Create my process'}</span><span className="block text-[13px] text-secondary">{lang === 'pt' ? 'Algumas perguntas rápidas · fica salvo' : lang === 'es' ? 'Unas preguntas rápidas · queda guardado' : 'A few quick questions · saved for next time'}</span></span>
                </Cell>
              </Group>
              {processes.company.length > 0 && (
                <div><GroupHeader>{p('tabCompany')}</GroupHeader><ProcessList items={processes.company} lang={lang} p={p} expanded={expanded} setExpanded={setExpanded} selectedId={selectedId} onPick={x => setSelectedId(x.id)} /></div>
              )}
              <div><GroupHeader>{p('tabStandard')}</GroupHeader><ProcessList items={processes.standard} lang={lang} p={p} expanded={expanded} setExpanded={setExpanded} selectedId={selectedId} onPick={x => setSelectedId(x.id)} /></div>
              <div className="sticky bottom-0 pt-2 pb-1 bg-background">
                <PrimaryButton disabled={!selectedId} onClick={() => { const x = [...processes.company, ...processes.standard].find(y => y.id === selectedId); if (x) pickProcess(x) }}>{p('continue')}</PrimaryButton>
              </div>
            </>
          )}
        </div>
      )}

      {step === 'unit' && (
        <div className="space-y-5">
          <div className="px-1"><h2 className="text-[22px] font-bold text-primary tracking-tight">{lang === 'pt' ? 'O que se repete nessa obra?' : lang === 'es' ? '¿Qué se repite en esta obra?' : 'What repeats in this job?'}</h2><p className="text-[15px] text-secondary">{lang === 'pt' ? 'Cada um vira uma tarefa com as etapas.' : lang === 'es' ? 'Cada uno será una tarea con sus pasos.' : 'Each one becomes a task with the steps.'}</p></div>
          <Group>
            {UNIT_CHOICES[lang].map(u => (
              <Cell key={u} onClick={() => setUnitChoice(u)}><span className="flex-1 text-[17px] text-primary">{u}</span>{unitChoice === u && <Check />}</Cell>
            ))}
            <Cell onClick={() => setUnitChoice('__none')}><span className="flex-1 text-[17px] text-primary">{p('noUnit')}</span>{unitChoice === '__none' && <Check />}</Cell>
            <Cell onClick={() => setUnitChoice('__other')}>
              {unitChoice === '__other'
                ? <SheetInput autoFocus value={unitOther} onChange={e => setUnitOther(e.target.value)} placeholder={p('unitPlaceholder')} />
                : <span className="flex-1 text-[17px] text-tertiary">{lang === 'pt' ? 'Outro… escreva aqui' : lang === 'es' ? 'Otro… escribe aquí' : 'Other… type here'}</span>}
              {unitChoice === '__other' && <Check />}
            </Cell>
          </Group>
          <PrimaryButton disabled={!unitChoice || (unitChoice === '__other' && !unitOther.trim())} onClick={afterUnit}>{p('continue')}</PrimaryButton>
        </div>
      )}

      {step === 'steps' && (
        <div className="space-y-5">
          <div className="px-1"><h2 className="text-[22px] font-bold text-primary tracking-tight">{unitLabel ? p('stepsOf', { unit: unitWord }) : p('stepsWhole')}</h2>
            <p className="text-[15px] text-secondary">{mine ? (lang === 'pt' ? 'Já sugerimos as mais comuns. Ligue, desligue ou adicione.' : lang === 'es' ? 'Sugerimos las más comunes. Activa, desactiva o agrega.' : 'We suggested the usual ones. Switch on, off or add.') : (lang === 'pt' ? 'Desligue o que não vai ter nesta obra.' : lang === 'es' ? 'Desactiva lo que no lleva esta obra.' : 'Switch off what this job won’t have.')}</p></div>
          <ToggleList items={steps} setItems={setSteps} />
          <AddRow value={newStep} setValue={setNewStep} placeholder={p('addStep')} onAdd={() => { if (!newStep.trim()) return; const n = [...steps, { text: newStep.trim(), on: true }]; setSteps(n); setNewStep('') }} />
          {!mine && !processOnly && (
            <div><GroupHeader>{p('fixedAreas')}</GroupHeader><ToggleList items={areas} setItems={setAreas} />
              <div className="mt-2"><AddRow value={newArea} setValue={setNewArea} placeholder={p('addArea')} onAdd={() => { if (!newArea.trim()) return; setAreas([...areas, { text: newArea.trim(), on: true }]); setNewArea('') }} /></div>
            </div>
          )}
          <PrimaryButton disabled={stepsOn.length === 0 && !(!mine && areasOn.length)} onClick={async () => { if (mine || processOnly) { await autoSave(); setStep('areas') } else setStep('summary') }}>{p('continue')}</PrimaryButton>
        </div>
      )}

      {step === 'areas' && (
        <div className="space-y-5">
          <div className="px-1"><h2 className="text-[22px] font-bold text-primary tracking-tight">{p('fixedAreas')}</h2><p className="text-[15px] text-secondary">{p('fixedHint')}</p></div>
          <ToggleList items={areas} setItems={setAreas} />
          <AddRow value={newArea} setValue={setNewArea} placeholder={p('addArea')} onAdd={() => { if (!newArea.trim()) return; setAreas([...areas, { text: newArea.trim(), on: true }]); setNewArea('') }} />
          <div><GroupHeader>{p('name')}</GroupHeader><Group><Cell><SheetInput value={processName} onChange={e => setProcessName(e.target.value)} placeholder={p('name')} /></Cell></Group>
            <GroupFooter>{lang === 'pt' ? 'Fica salvo em Processos › Minha empresa. Você pode mudar quando quiser.' : lang === 'es' ? 'Queda guardado en Procesos › Mi empresa. Puedes cambiarlo cuando quieras.' : 'Saved in Processes › My company. Change it any time.'}</GroupFooter></div>
          <div><GroupHeader>{p('icon')}</GroupHeader><Group><IconPicker value={iconKey} onChange={setIcon} label={() => p('icon')} /></Group>
            <GroupFooter>{p('iconHint')}</GroupFooter></div>
          <PrimaryButton onClick={async () => { await autoSave(); if (processOnly) { setStep('done') } else setStep('project') }}>{processOnly ? p('save') : p('continue')}</PrimaryButton>
        </div>
      )}

      {step === 'project' && (
        <div className="space-y-5">
          <div><GroupHeader>{p('projectName')}</GroupHeader><Group><Cell><SheetInput value={projectName} onChange={e => setProjectName(e.target.value)} placeholder={p('projectNamePh')} /></Cell></Group></div>
          {unitLabel && (
            <div className="space-y-2">
              <GroupHeader>{p('howNumbered')} ({unitWord})</GroupHeader>
              <Segmented value={mode} onChange={setMode} options={[{ value: 'sequence', label: p('modeSequence') }, { value: 'floors', label: p('modeFloors') }, { value: 'list', label: p('modeList') }]} />
              <Group>
                {mode === 'sequence' && (<>
                  <Cell><span className="flex-1 text-[17px] text-primary">{p('from')}</span><NumInput value={from} onChange={setFrom} /></Cell>
                  <Cell><span className="flex-1 text-[17px] text-primary">{p('to')}</span><NumInput value={to} onChange={setTo} /></Cell>
                </>)}
                {mode === 'floors' && (<>
                  <Cell><span className="flex-1 text-[17px] text-primary">{p('floorsCount')}</span><NumInput value={floors} onChange={setFloors} /></Cell>
                  <Cell><span className="flex-1 text-[17px] text-primary">{p('perFloor')}</span><NumInput value={perFloor} onChange={setPerFloor} /></Cell>
                  <Cell><span className="flex-1 text-[17px] text-primary">{p('firstFloor')}</span><NumInput value={firstFloor} onChange={setFirstFloor} /></Cell>
                </>)}
                {mode === 'list' && <Cell><SheetInput value={list} onChange={e => setList(e.target.value)} placeholder={p('listPh')} /></Cell>}
              </Group>
              <GroupFooter>{units.length > 0 ? p('unitsPreview', { n: units.length, unit: unitWord, range: describeUnits(units) }) : '—'}</GroupFooter>
            </div>
          )}
          <PrimaryButton disabled={!projectName.trim() || (!!unitLabel && units.length === 0)} onClick={() => setStep(mine ? 'summary' : 'steps')}>{p('continue')}</PrimaryButton>
        </div>
      )}

      {step === 'summary' && (
        <div className="space-y-5">
          <div className="px-1">
            <p className="text-[12px] font-semibold uppercase tracking-wide text-secondary">{projectName}</p>
            <p className="text-[40px] font-extrabold tracking-tight text-primary leading-tight">{p('tasksTotal', { n: totalTasks })}</p>
            <p className="text-[15px] text-secondary">
              {unitLabel ? p('perUnitLine', { units: units.length, unit: unitWord, steps: stepsOn.length }) : p('wholeLine', { steps: stepsOn.length })}
              {areasOn.length > 0 && ` ${p('fixedLine', { n: areasOn.length })}`}
            </p>
          </div>
          <Group>
            <Cell><span className="flex-1 text-[17px] text-primary">{lang === 'pt' ? 'Processo' : lang === 'es' ? 'Proceso' : 'Process'}</span><span className="text-[15px] text-secondary truncate max-w-[55%]">{mine ? processName : proc?.name}</span></Cell>
            {unitLabel && <Cell><span className="flex-1 text-[17px] text-primary">{p('units', { unit: unitLabel })}</span><span className="text-[15px] text-secondary">{describeUnits(units)}</span></Cell>}
            <Cell><span className="flex-1 text-[15px] text-secondary leading-snug">{stepsOn.join(' · ')}</span></Cell>
          </Group>
          {!mine && !missingTable && (
            <div>
              <Group>
                <Cell><span className="flex-1 min-w-0"><span className="block text-[17px] text-primary">{p('saveAsCompany')}</span><span className="block text-[13px] text-secondary truncate">{processName}</span></span><Switch on={saveAs} onChange={setSaveAs} /></Cell>
              </Group>
            </div>
          )}
          {error && <p className="text-sm text-danger px-1">{error}</p>}
          <PrimaryButton disabled={busy || totalTasks === 0} onClick={create}>{busy ? p('creating') : p('create')}</PrimaryButton>
        </div>
      )}

      {step === 'done' && (
        <div className="py-6 text-center space-y-4">
          <div className="w-16 h-16 rounded-full bg-[#34C759] mx-auto flex items-center justify-center">
            <svg viewBox="0 0 24 24" className="w-9 h-9" fill="none" stroke="#fff" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
          </div>
          {result ? (
            <>
              <p className="text-[20px] font-bold text-primary">{p('created', { n: result.tasks })}</p>
              <Link href={`/admin/projects/${result.projectId}`} onClick={onClose} className="inline-block text-brand text-[17px] font-semibold">{p('openProject')} ›</Link>
            </>
          ) : <p className="text-[20px] font-bold text-primary">{p('saved')}</p>}
        </div>
      )}
    </Sheet>
  )
}

function ProcessList({ items, lang, p, expanded, setExpanded, selectedId, onPick }: {
  items: ProcessData[]; lang: Lang; p: ReturnType<typeof procText>; expanded: string | null; setExpanded: (v: string | null) => void; selectedId: string | null; onPick: (x: ProcessData) => void
}) {
  return (
    <Group>
      {items.map(x => (
        <div key={x.id}>
          <div className={`flex items-center gap-3 px-4 min-h-[56px] py-2 ${selectedId === x.id ? 'bg-brand/[0.06]' : ''}`}>
            <button type="button" onClick={() => onPick(x)} className="flex-1 flex items-center gap-3 text-left min-w-0 active:opacity-60">
              <ProcessIcon kind={iconKeyFor(x)} />
              <span className="min-w-0">
                <span className="block text-[17px] text-primary truncate">{x.name}</span>
                <span className="block text-[13px] text-secondary truncate">
                  {x.unitLabel ? p('stepsPer', { n: x.steps.length, unit: x.unitLabel.toLowerCase() }) : p('steps', { n: x.steps.length })}
                  {x.fixedItems.length > 0 ? ` · ${(x.fixedItems.length === 1 ? p('area1') : p('areas', { n: x.fixedItems.length }))}` : ''}
                </span>
              </span>
            </button>
            {selectedId === x.id && <Check />}
            <button type="button" aria-label="Info" onClick={() => setExpanded(expanded === x.id ? null : x.id)} className="w-8 h-8 -mr-1 flex items-center justify-center text-brand">
              <svg viewBox="0 0 24 24" className="w-[22px] h-[22px]" fill="none" stroke="currentColor" strokeWidth={1.8}><circle cx="12" cy="12" r="9.2" /><path d="M12 11v5.5M12 7.6v.1" strokeLinecap="round" strokeWidth={2.2} /></svg>
            </button>
          </div>
          {expanded === x.id && (
            <div className="px-4 pb-3 -mt-1 ml-[42px]">
              <ol className="text-[14px] text-secondary space-y-0.5 list-decimal pl-4">{x.steps.map(s => <li key={s}>{s}</li>)}</ol>
              {x.fixedItems.length > 0 && <p className="text-[13px] text-tertiary mt-1.5">+ {x.fixedItems.join(', ')}</p>}
            </div>
          )}
        </div>
      ))}
      {items.length === 0 && <Cell><span className="text-[15px] text-secondary">{p('emptyCompany')}</span></Cell>}
      {lang && null}
    </Group>
  )
}

function ToggleList({ items, setItems }: { items: { text: string; on: boolean }[]; setItems: (v: { text: string; on: boolean }[]) => void }) {
  if (items.length === 0) return null
  return (
    <Group>
      {items.map((it, i) => (
        <Cell key={it.text + i}>
          <span className={`flex-1 text-[17px] ${it.on ? 'text-primary' : 'text-tertiary'}`}>{it.text}</span>
          <Switch on={it.on} label={it.text} onChange={v => setItems(items.map((x, j) => (j === i ? { ...x, on: v } : x)))} />
        </Cell>
      ))}
    </Group>
  )
}

function AddRow({ value, setValue, placeholder, onAdd }: { value: string; setValue: (v: string) => void; placeholder: string; onAdd: () => void }) {
  return (
    <Group>
      <Cell>
        <span className="text-brand text-[20px] leading-none">＋</span>
        <SheetInput value={value} onChange={e => setValue(e.target.value)} placeholder={placeholder} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); onAdd() } }} />
        {value.trim() && <button type="button" onClick={onAdd} className="text-brand text-[15px] font-semibold">OK</button>}
      </Cell>
    </Group>
  )
}

function NumInput({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <input
      inputMode="numeric"
      value={value}
      onChange={e => onChange(e.target.value.replace(/[^0-9]/g, '').slice(0, 5))}
      onFocus={e => { const el = e.currentTarget; window.setTimeout(() => el.scrollIntoView({ block: 'center', behavior: 'smooth' }), 300) }}
      className="w-20 text-right bg-transparent text-[17px] text-secondary outline-none"
    />
  )
}

export { BUILTIN_PROCESSES }
