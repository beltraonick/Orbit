import { getCurrentUser } from '@/lib/auth/session'
import { documentsEnabledFor, db, DOCS_BUCKET } from '@/lib/documents/server'

export const dynamic = 'force-dynamic'

// Shows a document's file (PDF or image) from the private bucket, on our own
// domain so it opens inside the phone apps too. Only an admin of the same
// company or a person the document was sent to can see it.
export async function GET(req: Request) {
  const user = getCurrentUser()
  const id = new URL(req.url).searchParams.get('id') ?? ''
  if (!user || !user.company_id || !documentsEnabledFor(user.company_id) || !/^[0-9a-f-]{36}$/.test(id)) {
    return new Response('Not found', { status: 404 })
  }
  const { data: doc } = await db().from('employee_documents')
    .select('company_id, file_path, file_name, file_type, archived_at').eq('id', id).maybeSingle()
  if (!doc || !doc.file_path || doc.company_id !== user.company_id) return new Response('Not found', { status: 404 })
  if (user.role !== 'admin') {
    if (doc.archived_at) return new Response('Not found', { status: 404 })
    const { data: rec } = await db().from('employee_document_recipients').select('id')
      .eq('document_id', id).eq('profile_id', user.id).maybeSingle()
    if (!rec) return new Response('Not found', { status: 404 })
  }
  const { data: blob, error } = await db().storage.from(DOCS_BUCKET).download(doc.file_path as string)
  if (error || !blob) return new Response('Not found', { status: 404 })
  const name = String(doc.file_name ?? 'document').replace(/[^\w.\- ]+/g, '_')
  return new Response(blob, {
    headers: {
      'Content-Type': (doc.file_type as string) || 'application/octet-stream',
      'Content-Disposition': `inline; filename="${name}"`,
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  })
}
