'use server'

import { createHash } from 'crypto'
import { headers } from 'next/headers'
import { getCurrentUser } from '@/lib/auth/session'
import { addNotices, type NewNotice } from '@/lib/notifications/server'
import { documentsEnabledFor, db, DOCS_BUCKET, MAX_FILE_BYTES, ALLOWED_TYPES } from '@/lib/documents/server'
import { DW } from '@/components/documents/words'

// Documents for the crew to sign or acknowledge (migration 070).
// Every action checks the signed-in person first; the tables are only
// reachable with the service role.

type Fail = { error: string }

function adminUser() {
  const u = getCurrentUser()
  if (!u || u.role !== 'admin' || !u.company_id || !documentsEnabledFor(u.company_id)) return null
  return u
}
function employeeUser() {
  const u = getCurrentUser()
  if (!u || !u.company_id || !documentsEnabledFor(u.company_id)) return null
  return u
}

export interface DocSummary {
  id: string
  title: string
  kind: 'sign' | 'ack'
  hasFile: boolean
  createdAt: string
  total: number
  done: number
}

/** Admin: every document sent, newest first, with how many already signed. */
export async function listCompanyDocuments(): Promise<DocSummary[] | Fail> {
  const u = adminUser()
  if (!u) return { error: 'unauthorized' }
  const { data: docs } = await db().from('employee_documents')
    .select('id, title, kind, file_path, created_at')
    .eq('company_id', u.company_id!).is('archived_at', null)
    .order('created_at', { ascending: false }).limit(200)
  const ids = (docs ?? []).map(d => d.id as string)
  const { data: recs } = ids.length
    ? await db().from('employee_document_recipients').select('document_id, done_at').in('document_id', ids)
    : { data: [] as { document_id: string; done_at: string | null }[] }
  return (docs ?? []).map(d => {
    const mine = (recs ?? []).filter(r => r.document_id === d.id)
    return {
      id: d.id as string, title: d.title as string, kind: d.kind as 'sign' | 'ack',
      hasFile: !!d.file_path, createdAt: d.created_at as string,
      total: mine.length, done: mine.filter(r => r.done_at).length,
    }
  })
}

/** Admin: the people who can receive documents (active employees). */
export async function listDocumentPeople(): Promise<{ id: string; name: string }[] | Fail> {
  const u = adminUser()
  if (!u) return { error: 'unauthorized' }
  const { data } = await db().from('profiles').select('id, full_name')
    .eq('company_id', u.company_id!).eq('role', 'employee').eq('status', 'active').order('full_name')
  return (data ?? []).map(p => ({ id: p.id as string, name: p.full_name as string }))
}

/** Admin: a one-time link to upload the file straight to private storage (no size limit on our server). */
export async function prepareDocumentUpload(fileName: string, fileType: string, fileSize: number): Promise<{ path: string; token: string } | Fail> {
  const u = adminUser()
  if (!u) return { error: 'unauthorized' }
  if (!ALLOWED_TYPES.includes(fileType)) return { error: 'fileType' }
  if (!Number.isFinite(fileSize) || fileSize <= 0 || fileSize > MAX_FILE_BYTES) return { error: 'fileSize' }
  const safe = fileName.normalize('NFKD').replace(/[^\w.-]+/g, '_').slice(-80) || 'file'
  const path = `${u.company_id}/${crypto.randomUUID()}/${safe}`
  const { data, error } = await db().storage.from(DOCS_BUCKET).createSignedUploadUrl(path)
  if (error || !data) return { error: 'upload' }
  return { path, token: data.token }
}

/** Admin: create the document for everyone or chosen people and notify each one. */
export async function createDocument(input: {
  title: string
  message: string
  kind: 'sign' | 'ack'
  recipients: 'all' | string[]
  file?: { path: string; name: string; type: string; size: number } | null
}): Promise<{ id: string; sent: number } | Fail> {
  const u = adminUser()
  if (!u) return { error: 'unauthorized' }
  const title = (input.title ?? '').trim().slice(0, 120)
  const message = (input.message ?? '').trim().slice(0, 4000)
  if (title.length < 2) return { error: 'title' }
  const kind = input.kind === 'ack' ? 'ack' : 'sign'
  if (!input.file && !message) return { error: 'empty' }

  // Recipients: only active employees of this company.
  const { data: people } = await db().from('profiles').select('id')
    .eq('company_id', u.company_id!).eq('role', 'employee').eq('status', 'active')
  const valid = new Set((people ?? []).map(p => p.id as string))
  const to = input.recipients === 'all' ? Array.from(valid) : Array.from(new Set(input.recipients)).filter(id => valid.has(id))
  if (to.length === 0) return { error: 'recipients' }

  let file: { path: string; name: string; type: string; size: number; sha: string } | null = null
  if (input.file) {
    const f = input.file
    if (!f.path.startsWith(`${u.company_id}/`)) return { error: 'upload' }
    const { data: blob, error } = await db().storage.from(DOCS_BUCKET).download(f.path)
    if (error || !blob) return { error: 'upload' }
    const buf = Buffer.from(await blob.arrayBuffer())
    if (buf.length > MAX_FILE_BYTES) return { error: 'fileSize' }
    file = { path: f.path, name: f.name.slice(0, 120), type: f.type, size: buf.length, sha: createHash('sha256').update(buf).digest('hex') }
  }

  const { data: doc, error } = await db().from('employee_documents').insert({
    company_id: u.company_id, title, message: message || null, kind,
    file_path: file?.path ?? null, file_name: file?.name ?? null, file_type: file?.type ?? null,
    file_size: file?.size ?? null, file_sha256: file?.sha ?? null, created_by: u.id,
  }).select('id').single()
  if (error || !doc) return { error: 'save' }
  const docId = doc.id as string
  const { error: rErr } = await db().from('employee_document_recipients').insert(
    to.map(pid => ({ document_id: docId, company_id: u.company_id, profile_id: pid })),
  )
  if (rErr) return { error: 'save' }

  const rows: NewNotice[] = to.map(pid => ({
    company_id: u.company_id!, profile_id: pid, kind: 'doc_new' as const,
    params: { title, docKind: kind }, url: `/documentos?id=${docId}`, dedupe_key: `doc:${docId}:${pid}`,
  }))
  try { await addNotices(rows) } catch { /* the document is saved; the bell will still list it */ }
  return { id: docId, sent: to.length }
}

export interface DocDetail {
  id: string
  title: string
  message: string | null
  kind: 'sign' | 'ack'
  fileName: string | null
  fileType: string | null
  fileSha: string | null
  createdAt: string
  people: { recId: string; id: string; name: string; viewedAt: string | null; doneAt: string | null; signedName: string | null; ip: string | null; agent: string | null }[]
}

/** Admin: one document with each person's status and signature record. */
export async function getDocumentDetail(id: string): Promise<DocDetail | Fail> {
  const u = adminUser()
  if (!u) return { error: 'unauthorized' }
  const { data: d } = await db().from('employee_documents').select('*').eq('id', id).eq('company_id', u.company_id!).maybeSingle()
  if (!d) return { error: 'notFound' }
  const { data: recs } = await db().from('employee_document_recipients')
    .select('id, profile_id, viewed_at, done_at, signed_name, signed_ip, signed_agent, person:profile_id(full_name)')
    .eq('document_id', id)
  const people = (recs ?? []).map(r => ({
    recId: r.id as string,
    id: r.profile_id as string,
    name: (r.person as unknown as { full_name: string } | null)?.full_name ?? '—',
    viewedAt: r.viewed_at as string | null, doneAt: r.done_at as string | null,
    signedName: r.signed_name as string | null, ip: r.signed_ip as string | null, agent: r.signed_agent as string | null,
  })).sort((a, b) => Number(!!a.doneAt) - Number(!!b.doneAt) || a.name.localeCompare(b.name))
  return {
    id, title: d.title as string, message: d.message as string | null, kind: d.kind as 'sign' | 'ack',
    fileName: d.file_name as string | null, fileType: d.file_type as string | null, fileSha: d.file_sha256 as string | null,
    createdAt: d.created_at as string, people,
  }
}

/** Admin: remind everyone who hasn't signed yet (once a day per person at most). */
export async function remindPending(id: string): Promise<{ reminded: number } | Fail> {
  const u = adminUser()
  if (!u) return { error: 'unauthorized' }
  const { data: d } = await db().from('employee_documents').select('id, title, kind').eq('id', id).eq('company_id', u.company_id!).maybeSingle()
  if (!d) return { error: 'notFound' }
  const { data: recs } = await db().from('employee_document_recipients').select('profile_id').eq('document_id', id).is('done_at', null)
  const today = new Date().toISOString().slice(0, 10)
  const rows: NewNotice[] = (recs ?? []).map(r => ({
    company_id: u.company_id!, profile_id: r.profile_id as string, kind: 'doc_reminder' as const,
    params: { title: d.title, docKind: d.kind }, url: `/documentos?id=${id}`, dedupe_key: `docr:${id}:${r.profile_id}:${today}`,
  }))
  const stats = rows.length ? await addNotices(rows) : { created: 0 }
  if (rows.length) await db().from('employee_document_recipients').update({ reminded_at: new Date().toISOString() }).eq('document_id', id).is('done_at', null)
  return { reminded: stats.created }
}

/** Admin: hide a document from both sides (records are kept). */
export async function archiveDocument(id: string): Promise<{ ok: true } | Fail> {
  const u = adminUser()
  if (!u) return { error: 'unauthorized' }
  const { error } = await db().from('employee_documents').update({ archived_at: new Date().toISOString() }).eq('id', id).eq('company_id', u.company_id!)
  return error ? { error: 'save' } : { ok: true }
}

export interface MyDoc {
  recId: string
  id: string
  title: string
  message: string | null
  kind: 'sign' | 'ack'
  fileName: string | null
  fileType: string | null
  createdAt: string
  doneAt: string | null
  signedName: string | null
}

/** Employee: my documents (pending first). */
export async function listMyDocuments(): Promise<MyDoc[] | Fail> {
  const u = employeeUser()
  if (!u) return { error: 'unauthorized' }
  const { data } = await db().from('employee_document_recipients')
    .select('id, done_at, signed_name, doc:document_id(id, title, message, kind, file_name, file_type, created_at, archived_at, company_id)')
    .eq('profile_id', u.id)
  type Raw = { id: string; title: string; message: string | null; kind: 'sign' | 'ack'; file_name: string | null; file_type: string | null; created_at: string; archived_at: string | null; company_id: string }
  return (data ?? [])
    .map(r => ({ r, d: r.doc as unknown as Raw | null }))
    .filter(({ d }) => d && !d.archived_at && d.company_id === u.company_id)
    .map(({ r, d }) => ({
      recId: r.id as string,
      id: d!.id, title: d!.title, message: d!.message, kind: d!.kind, fileName: d!.file_name, fileType: d!.file_type,
      createdAt: d!.created_at, doneAt: r.done_at as string | null, signedName: r.signed_name as string | null,
    }))
    .sort((a, b) => Number(!!a.doneAt) - Number(!!b.doneAt) || b.createdAt.localeCompare(a.createdAt))
}

/** Employee: mark a document as opened. */
export async function markDocumentViewed(id: string): Promise<void> {
  const u = employeeUser()
  if (!u) return
  await db().from('employee_document_recipients').update({ viewed_at: new Date().toISOString() })
    .eq('document_id', id).eq('profile_id', u.id).is('viewed_at', null)
}

/** Employee: sign (full name + agree) or acknowledge ("I read it"). Can't be undone or redone. */
export async function signMyDocument(id: string, fullName: string, agreed: boolean): Promise<{ ok: true } | Fail> {
  const u = employeeUser()
  if (!u) return { error: 'unauthorized' }
  if (!agreed) return { error: 'mustAgree' }
  const { data: rec } = await db().from('employee_document_recipients')
    .select('id, done_at, doc:document_id(kind, archived_at, company_id)')
    .eq('document_id', id).eq('profile_id', u.id).maybeSingle()
  const doc = rec?.doc as unknown as { kind: string; archived_at: string | null; company_id: string } | null
  if (!rec || !doc || doc.archived_at || doc.company_id !== u.company_id) return { error: 'notFound' }
  if (rec.done_at) return { ok: true }
  const name = (fullName ?? '').trim().replace(/\s+/g, ' ').slice(0, 120)
  if (doc.kind === 'sign' && name.length < 3) return { error: 'nameRequired' }
  const h = headers()
  const ip = h.get('x-forwarded-for')?.split(',')[0]?.trim() || h.get('x-real-ip') || null
  const agent = (h.get('user-agent') ?? '').slice(0, 300) || null
  const lang = (u.language === 'pt' || u.language === 'es' ? u.language : 'en') as 'en' | 'pt' | 'es'
  const consent = doc.kind === 'sign' ? DW[lang].agreeSign : DW[lang].agreeRead
  const { data: me } = await db().from('profiles').select('email').eq('id', u.id).maybeSingle()
  const now = new Date().toISOString()
  await db().from('employee_document_recipients').update({ viewed_at: now }).eq('id', rec.id as string).is('viewed_at', null)
  const { error } = await db().from('employee_document_recipients').update({
    done_at: now, signed_name: doc.kind === 'sign' ? name : (name || null), signed_ip: ip, signed_agent: agent,
    signed_email: (me?.email as string | null) ?? null, signed_consent: consent,
  }).eq('id', rec.id as string).is('done_at', null)
  return error ? { error: 'save' } : { ok: true }
}
