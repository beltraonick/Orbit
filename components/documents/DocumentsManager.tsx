'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { Card } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { useTranslation } from '@/lib/i18n/LocaleContext'
import { createClient } from '@/lib/supabase/client'
import { askConfirm } from '@/lib/confirm'
import {
  listCompanyDocuments, listDocumentPeople, prepareDocumentUpload, createDocument,
  getDocumentDetail, remindPending, archiveDocument, type DocSummary, type DocDetail,
} from '@/app/actions/employeeDocuments'
import { DW, type DocLang, fmtDateTime, shrinkImage } from './words'

// Admin › Documents: send a document (or a short notice) to everyone or to
// chosen people, see who signed, remind who didn't.

export function DocumentsManager() {
  const { locale } = useTranslation()
  const L = (locale === 'pt' || locale === 'es' ? locale : 'en') as DocLang
  const w = DW[L]
  const [docs, setDocs] = useState<DocSummary[] | null>(null)
  const [composer, setComposer] = useState(false)
  const [openId, setOpenId] = useState<string | null>(null)

  const load = useCallback(async () => {
    const r = await listCompanyDocuments()
    setDocs('error' in r ? [] : r)
  }, [])
  useEffect(() => { load() }, [load])

  return (
    <div className="p-4 md:p-8 max-w-2xl mx-auto pb-32 space-y-4" data-testid="docs-admin">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-primary">{w.title}</h1>
          <p className="text-sm text-secondary mt-0.5">{w.subtitle}</p>
        </div>
        <Button className="shrink-0 whitespace-nowrap" onClick={() => setComposer(true)} data-testid="docs-new">+ {w.newShort}</Button>
      </div>

      {docs === null ? (
        <div className="space-y-3">{[0, 1].map(i => <div key={i} className="h-20 rounded-card bg-surface-elevated animate-pulse" />)}</div>
      ) : docs.length === 0 ? (
        <Card><p className="text-sm text-secondary text-center py-6">{w.empty}</p></Card>
      ) : (
        <div className="space-y-3">
          {docs.map(d => {
            const pct = d.total ? Math.round((d.done / d.total) * 100) : 0
            const allDone = d.total > 0 && d.done === d.total
            return (
              <button key={d.id} type="button" onClick={() => setOpenId(d.id)} className="w-full text-left" data-testid="docs-item">
                <Card>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-semibold text-primary truncate">{d.kind === 'sign' ? '✍️' : '📢'} {d.title}</p>
                      <p className="text-xs text-tertiary mt-0.5">{d.kind === 'sign' ? w.kindSign : w.kindAck} · {fmtDateTime(d.createdAt, L)}{d.hasFile ? ' · 📎' : ''}</p>
                    </div>
                    <span className={`shrink-0 text-xs font-semibold px-2 py-1 rounded-full ${allDone ? 'bg-green/15 text-green' : 'bg-amber/15 text-amber'}`}>
                      {d.done}/{d.total}
                    </span>
                  </div>
                  <div className="mt-3 h-1.5 rounded-full bg-surface-elevated overflow-hidden">
                    <div className={`h-full ${allDone ? 'bg-green' : 'bg-brand'}`} style={{ width: `${pct}%` }} />
                  </div>
                  <p className="text-xs text-secondary mt-1.5">{(d.kind === 'sign' ? w.signedOf : w.readOf)(d.done, d.total)}</p>
                </Card>
              </button>
            )
          })}
        </div>
      )}

      {composer && <Composer L={L} onClose={() => setComposer(false)} onSent={() => { setComposer(false); load() }} />}
      {openId && <Detail L={L} id={openId} onClose={() => setOpenId(null)} onChanged={load} />}
    </div>
  )
}

function Overlay({ children, onClose }: { children: React.ReactNode; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-[110] bg-black/50 flex items-end md:items-center justify-center" onClick={onClose} role="dialog" aria-modal="true">
      <div
        className="w-full md:max-w-lg max-h-[92dvh] overflow-y-auto bg-background rounded-t-3xl md:rounded-3xl p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-2xl"
        onClick={e => e.stopPropagation()}
      >
        {children}
      </div>
    </div>
  )
}

function Composer({ L, onClose, onSent }: { L: DocLang; onClose: () => void; onSent: () => void }) {
  const w = DW[L]
  const [kind, setKind] = useState<'sign' | 'ack'>('sign')
  const [title, setTitle] = useState('')
  const [message, setMessage] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [people, setPeople] = useState<{ id: string; name: string }[]>([])
  const [mode, setMode] = useState<'all' | 'pick'>('all')
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [q, setQ] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => { listDocumentPeople().then(r => setPeople('error' in r ? [] : r)) }, [])
  const shown = useMemo(() => people.filter(p => p.name.toLowerCase().includes(q.trim().toLowerCase())), [people, q])
  const count = mode === 'all' ? people.length : picked.size

  async function send() {
    setError('')
    if (title.trim().length < 2) return setError(w.errTitle)
    if (!file && !message.trim()) return setError(w.errEmpty)
    if (count === 0) return setError(w.errPeople)
    setBusy(true)
    try {
      let uploaded: { path: string; name: string; type: string; size: number } | null = null
      if (file) {
        const f = file.type.startsWith('image/') ? await shrinkImage(file) : file
        if (f.size > 4 * 1024 * 1024) { setBusy(false); return setError(w.errSize) }
        const prep = await prepareDocumentUpload(f.name, f.type, f.size)
        if ('error' in prep) { setBusy(false); return setError(prep.error === 'fileType' ? w.errType : prep.error === 'fileSize' ? w.errSize : w.errUpload) }
        const { error: upErr } = await createClient().storage.from('employee-docs').uploadToSignedUrl(prep.path, prep.token, f, { contentType: f.type })
        if (upErr) { setBusy(false); return setError(w.errUpload) }
        uploaded = { path: prep.path, name: f.name, type: f.type, size: f.size }
      }
      const res = await createDocument({ title, message, kind, recipients: mode === 'all' ? 'all' : Array.from(picked), file: uploaded })
      setBusy(false)
      if ('error' in res) return setError(w.errSave)
      onSent()
    } catch {
      setBusy(false)
      setError(w.errSave)
    }
  }

  const seg = (on: boolean) => `flex-1 rounded-xl px-3 py-2.5 text-sm font-semibold transition-colors ${on ? 'bg-brand text-white' : 'bg-surface-elevated text-secondary'}`

  return (
    <Overlay onClose={busy ? () => {} : onClose}>
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-lg font-bold text-primary">{w.new}</h2>
        <button type="button" onClick={onClose} disabled={busy} className="text-secondary text-sm px-2 py-1">{w.cancel}</button>
      </div>
      <div className="space-y-4">
        <div className="flex gap-2">
          <button type="button" className={seg(kind === 'sign')} onClick={() => setKind('sign')} data-testid="docs-kind-sign">✍️ {w.kindSign}</button>
          <button type="button" className={seg(kind === 'ack')} onClick={() => setKind('ack')} data-testid="docs-kind-ack">📢 {w.kindAck}</button>
        </div>
        <p className="text-xs text-secondary -mt-2">{kind === 'sign' ? w.kindSignHint : w.kindAckHint}</p>

        <label className="block">
          <span className="text-sm font-medium text-secondary">{w.fTitle}</span>
          <input value={title} onChange={e => setTitle(e.target.value)} maxLength={120} placeholder={w.fTitlePh} data-testid="docs-title"
            className="mt-1.5 h-11 w-full rounded-input bg-surface-elevated border border-[var(--border)] px-4 text-sm text-primary focus:outline-none focus:ring-2 focus:ring-brand/40" />
        </label>
        <label className="block">
          <span className="text-sm font-medium text-secondary">{w.fMessage}</span>
          <textarea value={message} onChange={e => setMessage(e.target.value)} rows={3} maxLength={4000} placeholder={w.fMessagePh} data-testid="docs-message"
            className="mt-1.5 w-full rounded-input bg-surface-elevated border border-[var(--border)] px-4 py-3 text-sm text-primary focus:outline-none focus:ring-2 focus:ring-brand/40" />
        </label>
        <div>
          <span className="text-sm font-medium text-secondary">{w.fFile}</span>
          <label className="mt-1.5 flex items-center justify-between gap-3 rounded-input border border-dashed border-[var(--border)] px-4 py-3 cursor-pointer">
            <span className="text-sm text-primary truncate">{file ? `📎 ${file.name}` : w.fFilePick}</span>
            {file
              ? <button type="button" className="text-xs text-danger shrink-0" onClick={e => { e.preventDefault(); setFile(null) }}>{w.remove}</button>
              : <span className="text-xs text-tertiary shrink-0">PDF / foto · 4 MB</span>}
            <input type="file" accept="application/pdf,image/jpeg,image/png,image/webp" className="sr-only" data-testid="docs-file"
              onChange={e => setFile(e.target.files?.[0] ?? null)} />
          </label>
        </div>

        <div>
          <span className="text-sm font-medium text-secondary">{w.fTo}</span>
          <div className="mt-1.5 flex gap-2">
            <button type="button" className={seg(mode === 'all')} onClick={() => setMode('all')} data-testid="docs-to-all">{w.toAll(people.length)}</button>
            <button type="button" className={seg(mode === 'pick')} onClick={() => setMode('pick')} data-testid="docs-to-pick">{w.toPick}</button>
          </div>
          {mode === 'pick' && (
            <div className="mt-2 rounded-input border border-[var(--border)] overflow-hidden">
              <input value={q} onChange={e => setQ(e.target.value)} placeholder={w.search}
                className="h-10 w-full bg-surface-elevated px-4 text-sm text-primary focus:outline-none border-b border-[var(--border)]" />
              <div className="max-h-56 overflow-y-auto">
                {shown.map(p => (
                  <label key={p.id} className="flex items-center gap-3 px-4 py-2.5 border-b border-[var(--border)] last:border-0 cursor-pointer">
                    <input type="checkbox" className="w-5 h-5 accent-[rgb(var(--color-brand))]" checked={picked.has(p.id)} data-testid="docs-person"
                      onChange={e => setPicked(s => { const n = new Set(s); if (e.target.checked) n.add(p.id); else n.delete(p.id); return n })} />
                    <span className="text-sm text-primary">{p.name}</span>
                  </label>
                ))}
              </div>
            </div>
          )}
          {kind === 'sign' && mode === 'pick' && <p className="text-xs text-tertiary mt-1.5">{w.contractTip}</p>}
        </div>

        {error && <p className="text-sm text-danger">{error}</p>}
        <Button className="w-full" size="lg" loading={busy} disabled={busy} onClick={send} data-testid="docs-send">{w.send(count)}</Button>
      </div>
    </Overlay>
  )
}

function Detail({ L, id, onClose, onChanged }: { L: DocLang; id: string; onClose: () => void; onChanged: () => void }) {
  const w = DW[L]
  const [d, setD] = useState<DocDetail | null>(null)
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => { getDocumentDetail(id).then(r => setD('error' in r ? null : r)) }, [id])
  const pending = d ? d.people.filter(p => !p.doneAt).length : 0

  return (
    <Overlay onClose={onClose}>
      {!d ? <div className="h-40 animate-pulse" /> : (
        <div className="space-y-4" data-testid="docs-detail">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="text-lg font-bold text-primary">{d.kind === 'sign' ? '✍️' : '📢'} {d.title}</h2>
              <p className="text-xs text-tertiary">{d.kind === 'sign' ? w.kindSign : w.kindAck} · {fmtDateTime(d.createdAt, L)}</p>
            </div>
            <button type="button" onClick={onClose} className="text-secondary text-sm px-2 py-1 shrink-0">{w.close}</button>
          </div>
          {d.message && <p className="text-sm text-primary whitespace-pre-wrap">{d.message}</p>}
          {d.fileName && (
            <a href={`/api/documents/file?id=${d.id}`} target="_blank" rel="noopener" className="flex items-center gap-2 rounded-input bg-surface-elevated px-4 py-3 text-sm text-primary">
              📎 <span className="truncate">{d.fileName}</span><span className="ml-auto text-brand text-xs font-semibold">{w.open}</span>
            </a>
          )}

          <div className="rounded-2xl border border-[var(--border)] divide-y divide-[var(--border)]">
            {d.people.map(p => (
              <div key={p.id} className="px-4 py-3" data-testid="docs-person-row">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-sm font-medium text-primary">{p.name}</span>
                  <span className={`text-xs font-semibold ${p.doneAt ? 'text-green' : p.viewedAt ? 'text-amber' : 'text-tertiary'}`}>
                    {p.doneAt ? (d.kind === 'sign' ? `✅ ${w.signed}` : `✅ ${w.read}`) : p.viewedAt ? `👁 ${w.viewed}` : `⏳ ${w.pending}`}
                  </span>
                </div>
                {p.doneAt && (
                  <p className="text-xs text-tertiary mt-1">
                    {p.signedName ? <span style={{ fontFamily: '"Brush Script MT","Segoe Script",cursive' }} className="text-base text-primary mr-1">{p.signedName}</span> : null}
                    {fmtDateTime(p.doneAt, L)}{p.ip ? ` · IP ${p.ip}` : ''}
                    {' · '}<a href={`/comprovante/${p.recId}`} target="_blank" rel="noopener" className="text-brand font-semibold" data-testid="docs-cert">{w.certificate}</a>
                  </p>
                )}
              </div>
            ))}
          </div>
          {d.fileSha && <p className="text-[11px] text-tertiary break-all">{w.hash}: {d.fileSha}</p>}

          {msg && <p className="text-sm text-green">{msg}</p>}
          <div className="flex flex-col gap-2">
            {pending > 0 && (
              <Button variant="secondary" loading={busy} disabled={busy} data-testid="docs-remind" onClick={async () => {
                setBusy(true); const r = await remindPending(d.id); setBusy(false)
                setMsg('error' in r ? w.errSave : w.reminded(r.reminded))
              }}>🔔 {w.remind(pending)}</Button>
            )}
            <button type="button" className="text-sm text-danger py-2" data-testid="docs-archive" onClick={async () => {
              if (!(await askConfirm(`${w.archiveQ}\n${w.archiveHint}`, { confirmLabel: w.archive, danger: true }))) return
              const r = await archiveDocument(d.id)
              if (!('error' in r)) { onChanged(); onClose() }
            }}>{w.archive}</button>
          </div>
        </div>
      )}
    </Overlay>
  )
}
