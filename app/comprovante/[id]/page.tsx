import { createHash } from 'crypto'
import { notFound, redirect } from 'next/navigation'
import { getCurrentUser } from '@/lib/auth/session'
import { documentsEnabledFor, db, DOCS_BUCKET } from '@/lib/documents/server'
import { type DocLang } from '@/components/documents/words'
import { PrintButton } from './PrintButton'

export const dynamic = 'force-dynamic'
export const metadata = { robots: { index: false, follow: false } }

// Signature certificate: everything that proves who signed what, and when.
// Only the company's admins and the signer themselves can open it. The file
// is re-checked against the fingerprint saved when it was sent.

const C = {
  en: { title: 'Electronic signature certificate', doc: 'Document', file: 'File', fp: 'File fingerprint (SHA-256)', check: 'File check', ok: 'Matches the file that was sent ✓', bad: 'DOES NOT match the file that was sent', noFile: 'No file (text only)', company: 'Company', sentBy: 'Sent by', sentAt: 'Sent on', text: 'Text', signer: 'Signer', account: 'Orbit account', typed: 'Name typed as signature', when: 'Signed on', ip: 'IP address', device: 'Device / browser', consent: 'Consent the signer agreed to', how: 'How it was signed', howText: 'The signer was logged in to their own Orbit account (e-mail and password), opened the document, typed their full name and checked the consent box above. This record is stored by Orbit and cannot be edited.', ack: 'Read confirmation', notDone: 'Not signed yet.', print: 'Print / save as PDF' },
  pt: { title: 'Comprovante de assinatura eletrônica', doc: 'Documento', file: 'Arquivo', fp: 'Impressão digital do arquivo (SHA-256)', check: 'Conferência do arquivo', ok: 'Igual ao arquivo enviado ✓', bad: 'DIFERENTE do arquivo enviado', noFile: 'Sem arquivo (só texto)', company: 'Empresa', sentBy: 'Enviado por', sentAt: 'Enviado em', text: 'Texto', signer: 'Quem assinou', account: 'Conta no Orbit', typed: 'Nome digitado como assinatura', when: 'Assinado em', ip: 'Endereço IP', device: 'Aparelho / navegador', consent: 'Aceite que a pessoa confirmou', how: 'Como foi assinado', howText: 'A pessoa estava conectada na própria conta do Orbit (e-mail e senha), abriu o documento, digitou o nome completo e marcou a caixa de aceite acima. Este registro fica guardado pelo Orbit e não pode ser alterado.', ack: 'Confirmação de leitura', notDone: 'Ainda não assinado.', print: 'Imprimir / salvar em PDF' },
  es: { title: 'Comprobante de firma electrónica', doc: 'Documento', file: 'Archivo', fp: 'Huella del archivo (SHA-256)', check: 'Verificación del archivo', ok: 'Igual al archivo enviado ✓', bad: 'DISTINTO del archivo enviado', noFile: 'Sin archivo (solo texto)', company: 'Empresa', sentBy: 'Enviado por', sentAt: 'Enviado el', text: 'Texto', signer: 'Quién firmó', account: 'Cuenta en Orbit', typed: 'Nombre escrito como firma', when: 'Firmado el', ip: 'Dirección IP', device: 'Dispositivo / navegador', consent: 'Aceptación que confirmó', how: 'Cómo se firmó', howText: 'La persona había iniciado sesión en su propia cuenta de Orbit (correo y contraseña), abrió el documento, escribió su nombre completo y marcó la casilla de aceptación. Este registro lo guarda Orbit y no se puede modificar.', ack: 'Confirmación de lectura', notDone: 'Todavía no firmado.', print: 'Imprimir / guardar en PDF' },
}

export default async function CertificatePage({ params }: { params: { id: string } }) {
  const user = getCurrentUser()
  if (!user) redirect('/login')
  if (!/^[0-9a-f-]{36}$/.test(params.id) || !documentsEnabledFor(user.company_id)) notFound()
  const { data: rec } = await db().from('employee_document_recipients')
    .select('*, person:profile_id(full_name, email), doc:document_id(*, company:company_id(name), sender:created_by(full_name, email))')
    .eq('id', params.id).maybeSingle()
  const doc = rec?.doc as Record<string, unknown> | null
  if (!rec || !doc || doc.company_id !== user.company_id) notFound()
  if (user.role !== 'admin' && rec.profile_id !== user.id) notFound()

  const L = (user.language === 'pt' || user.language === 'es' ? user.language : 'en') as DocLang
  const t = C[L]
  const tz = 'America/New_York'
  const { data: cfg } = await db().from('company_document_settings').select('timezone').eq('company_id', user.company_id!).maybeSingle()
  const zone = (cfg?.timezone as string | undefined) || tz
  const when = (iso: unknown) => iso ? `${new Date(String(iso)).toLocaleString(L === 'pt' ? 'pt-BR' : L === 'es' ? 'es-ES' : 'en-US', { timeZone: zone, dateStyle: 'long', timeStyle: 'medium' })} (${zone}) · ${String(iso).replace('T', ' ').slice(0, 19)} UTC` : '—'

  // Re-check the stored file against the fingerprint saved when it was sent.
  let fileOk: boolean | null = null
  if (doc.file_path && doc.file_sha256) {
    try {
      const { data: blob } = await db().storage.from(DOCS_BUCKET).download(doc.file_path as string)
      if (blob) fileOk = createHash('sha256').update(Buffer.from(await blob.arrayBuffer())).digest('hex') === doc.file_sha256
    } catch { fileOk = null }
  }
  const person = rec.person as { full_name: string; email: string | null } | null
  const sender = doc.sender as { full_name: string; email: string | null } | null
  const company = (doc.company as { name: string } | null)?.name ?? ''
  const isSign = doc.kind === 'sign'
  const row = (k: string, v: React.ReactNode) => (
    <div className="grid grid-cols-[38%_minmax(0,1fr)] gap-3 py-2 border-b border-neutral-200 text-sm"><span className="text-neutral-500">{k}</span><span className="text-neutral-900 break-words">{v}</span></div>
  )

  return (
    <main className="min-h-screen bg-white text-neutral-900 px-5 py-8 print:p-0" data-testid="certificate">
      <div className="max-w-2xl mx-auto">
        <div className="flex flex-wrap items-start justify-between gap-3 mb-6">
          <div>
            <p className="text-xs uppercase tracking-widest text-neutral-500">Orbit Constructions</p>
            <h1 className="text-2xl font-bold">{isSign ? t.title : t.ack}</h1>
          </div>
          <PrintButton label={t.print} />
        </div>

        <h2 className="text-sm font-semibold mt-4 mb-1">{t.doc}</h2>
        {row(t.doc, String(doc.title))}
        {row(t.company, company)}
        {row(t.sentBy, `${sender?.full_name ?? '—'}${sender?.email ? ` <${sender.email}>` : ''}`)}
        {row(t.sentAt, when(doc.created_at))}
        {doc.message ? row(t.text, <span className="whitespace-pre-wrap">{String(doc.message)}</span>) : null}
        {row(t.file, doc.file_name ? String(doc.file_name) : t.noFile)}
        {doc.file_sha256 ? row(t.fp, <code className="text-xs break-all">{String(doc.file_sha256)}</code>) : null}
        {fileOk !== null ? row(t.check, <span className={fileOk ? 'text-green-700 font-semibold' : 'text-red-700 font-semibold'}>{fileOk ? t.ok : t.bad}</span>) : null}

        <h2 className="text-sm font-semibold mt-6 mb-1">{t.signer}</h2>
        {!rec.done_at ? <p className="text-sm text-neutral-600 py-2">{t.notDone}</p> : (
          <>
            {row(t.account, `${person?.full_name ?? '—'}${rec.signed_email || person?.email ? ` <${rec.signed_email ?? person?.email}>` : ''}`)}
            {isSign && rec.signed_name ? row(t.typed, <span className="text-2xl" style={{ fontFamily: '"Brush Script MT","Segoe Script",cursive' }}>{String(rec.signed_name)}</span>) : null}
            {row(t.when, when(rec.done_at))}
            {row(t.ip, rec.signed_ip ? String(rec.signed_ip) : '—')}
            {row(t.device, <span className="text-xs">{rec.signed_agent ? String(rec.signed_agent) : '—'}</span>)}
            {rec.signed_consent ? row(t.consent, `“${String(rec.signed_consent)}”`) : null}
            <p className="text-xs text-neutral-500 mt-4">{t.how}: {t.howText}</p>
          </>
        )}
        <p className="text-[10px] text-neutral-400 mt-8">ID {String(rec.id)} · {String(doc.id)}</p>
      </div>
    </main>
  )
}
