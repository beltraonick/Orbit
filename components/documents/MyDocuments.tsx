'use client'

import { useCallback, useEffect, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { Card } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { useTranslation } from '@/lib/i18n/LocaleContext'
import { listMyDocuments, markDocumentViewed, signMyDocument, type MyDoc } from '@/app/actions/employeeDocuments'
import { DW, type DocLang, fmtDateTime } from './words'

// Employee › My documents: read and sign (full name + agree) or mark a
// notice as read. A notice in the bell opens /documentos?id=… straight on
// that document.

export function MyDocuments() {
  const { locale } = useTranslation()
  const L = (locale === 'pt' || locale === 'es' ? locale : 'en') as DocLang
  const w = DW[L]
  const params = useSearchParams()
  const router = useRouter()
  const [docs, setDocs] = useState<MyDoc[] | null>(null)
  const [openId, setOpenId] = useState<string | null>(params.get('id'))

  const load = useCallback(async () => {
    const r = await listMyDocuments()
    setDocs('error' in r ? [] : r)
  }, [])
  useEffect(() => { load() }, [load])

  const open = docs?.find(d => d.id === openId) ?? null
  const todo = (docs ?? []).filter(d => !d.doneAt)
  const done = (docs ?? []).filter(d => d.doneAt)

  if (open) {
    return <Reader L={L} doc={open} onBack={() => { setOpenId(null); router.replace('/documentos') }} onDone={load} />
  }

  return (
    <div className="max-w-lg mx-auto px-4 pt-6 pb-32 space-y-4" data-testid="docs-mine">
      <div>
        <h1 className="text-2xl font-bold text-primary">{w.myTitle}</h1>
        <p className="text-sm text-secondary mt-0.5">{w.mySubtitle}</p>
      </div>
      {docs === null ? (
        <div className="h-24 rounded-card bg-surface-elevated animate-pulse" />
      ) : docs.length === 0 ? (
        <Card><p className="text-sm text-secondary text-center py-6">{w.myEmpty}</p></Card>
      ) : (
        <>
          {todo.length > 0 && <Section title={`${w.toDo} (${todo.length})`} items={todo} L={L} onOpen={setOpenId} />}
          {done.length > 0 && <Section title={w.done} items={done} L={L} onOpen={setOpenId} />}
        </>
      )}
    </div>
  )
}

function Section({ title, items, L, onOpen }: { title: string; items: MyDoc[]; L: DocLang; onOpen: (id: string) => void }) {
  const w = DW[L]
  return (
    <div>
      <p className="text-xs font-semibold uppercase tracking-wide text-tertiary mb-2">{title}</p>
      <div className="space-y-2">
        {items.map(d => (
          <button key={d.id} type="button" onClick={() => onOpen(d.id)} className="w-full text-left" data-testid="docs-mine-item">
            <Card>
              <div className="flex items-center gap-3">
                <span className="text-2xl">{d.doneAt ? '✅' : d.kind === 'sign' ? '✍️' : '📢'}</span>
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-primary truncate">{d.title}</p>
                  <p className="text-xs text-tertiary">
                    {d.doneAt ? fmtDateTime(d.doneAt, L) : d.kind === 'sign' ? w.tapToSign : w.tapToRead}
                  </p>
                </div>
                <span className="text-tertiary">›</span>
              </div>
            </Card>
          </button>
        ))}
      </div>
    </div>
  )
}

function Reader({ L, doc, onBack, onDone }: { L: DocLang; doc: MyDoc; onBack: () => void; onDone: () => void }) {
  const w = DW[L]
  const [name, setName] = useState('')
  const [agreed, setAgreed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const isImg = !!doc.fileType && doc.fileType.startsWith('image/')
  const fileUrl = `/api/documents/file?id=${doc.id}`

  useEffect(() => { if (!doc.doneAt) markDocumentViewed(doc.id) }, [doc.id, doc.doneAt])

  async function submit() {
    setError('')
    if (doc.kind === 'sign' && name.trim().length < 3) return setError(w.nameRequired)
    if (!agreed) return setError(w.mustAgree)
    setBusy(true)
    const r = await signMyDocument(doc.id, name, agreed)
    setBusy(false)
    if ('error' in r) return setError(r.error === 'nameRequired' ? w.nameRequired : r.error === 'mustAgree' ? w.mustAgree : w.errSave)
    onDone()
  }

  return (
    <div className="max-w-lg mx-auto px-4 pt-6 pb-32 space-y-4" data-testid="docs-reader">
      <button type="button" onClick={onBack} className="text-sm text-brand font-medium">‹ {w.myTitle}</button>
      <div>
        <h1 className="text-xl font-bold text-primary">{doc.kind === 'sign' ? '✍️' : '📢'} {doc.title}</h1>
        <p className="text-xs text-tertiary mt-0.5">{doc.kind === 'sign' ? w.kindSign : w.kindAck} · {fmtDateTime(doc.createdAt, L)}</p>
      </div>
      {doc.message && <Card><p className="text-sm text-primary whitespace-pre-wrap">{doc.message}</p></Card>}
      {doc.fileName && (
        isImg ? (
          // eslint-disable-next-line @next/next/no-img-element
          <a href={fileUrl} target="_blank" rel="noopener"><img src={fileUrl} alt={doc.fileName} className="w-full rounded-2xl border border-[var(--border)]" /></a>
        ) : (
          <a href={fileUrl} target="_blank" rel="noopener" className="flex items-center gap-3 rounded-2xl bg-surface-elevated px-4 py-4 text-sm text-primary" data-testid="docs-open-file">
            <span className="text-2xl">📄</span><span className="truncate flex-1">{doc.fileName}</span><span className="text-brand font-semibold">{w.open}</span>
          </a>
        )
      )}

      {doc.doneAt ? (
        <Card>
          <p className="text-sm text-green font-medium" data-testid="docs-done">
            ✅ {doc.kind === 'sign' && doc.signedName ? w.youSigned(doc.signedName, fmtDateTime(doc.doneAt, L)) : w.youRead(fmtDateTime(doc.doneAt, L))}
          </p>
          <a href={`/comprovante/${doc.recId}`} target="_blank" rel="noopener" className="inline-block mt-2 text-sm text-brand font-semibold" data-testid="docs-my-cert">📄 {w.certificate}</a>
        </Card>
      ) : (
        <Card>
          <div className="space-y-4">
            {doc.kind === 'sign' && (
              <label className="block">
                <span className="text-sm font-medium text-secondary">{w.typeName}</span>
                <input value={name} onChange={e => { setName(e.target.value); setError('') }} autoComplete="name" data-testid="docs-sign-name"
                  className="mt-1.5 h-11 w-full rounded-input bg-surface-elevated border border-[var(--border)] px-4 text-sm text-primary focus:outline-none focus:ring-2 focus:ring-brand/40" />
                {name.trim().length >= 3 && (
                  <p className="mt-2 text-2xl text-primary border-b border-[var(--border)] pb-1" style={{ fontFamily: '"Brush Script MT","Segoe Script",cursive' }}>{name}</p>
                )}
              </label>
            )}
            <label className="flex items-start gap-3 text-sm text-secondary cursor-pointer">
              <input type="checkbox" className="mt-0.5 w-5 h-5 accent-[rgb(var(--color-brand))]" checked={agreed} onChange={e => { setAgreed(e.target.checked); setError('') }} data-testid="docs-agree" />
              <span>{doc.kind === 'sign' ? w.agreeSign : w.agreeRead}</span>
            </label>
            {error && <p className="text-sm text-danger">{error}</p>}
            <Button className="w-full" size="lg" loading={busy} disabled={busy} onClick={submit} data-testid="docs-submit">
              {doc.kind === 'sign' ? `✍️ ${w.signBtn}` : `✓ ${w.readBtn}`}
            </Button>
          </div>
        </Card>
      )}
    </div>
  )
}

/** Employee home: shown only when something is waiting. */
export function PendingDocsCard({ count, lang }: { count: number; lang: DocLang }) {
  if (count <= 0) return null
  const w = DW[lang] ?? DW.en
  return (
    <a href="/documentos" className="block mb-4" data-testid="docs-home-card">
      <div className="rounded-2xl border border-amber/40 bg-amber/10 p-4 flex items-center gap-3">
        <span className="text-2xl">✍️</span>
        <p className="flex-1 text-sm font-semibold text-primary">{w.homeCard(count)}</p>
        <span className="text-sm font-semibold text-brand">{w.homeCardBtn} ›</span>
      </div>
    </a>
  )
}
