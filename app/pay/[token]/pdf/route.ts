import { publicLocale } from '@/lib/payments/public'
import { loadInvoiceByToken } from '@/lib/invoice/load'
import { canPayOnline } from '@/lib/payments/service'
import { invoiceFileName } from '@/lib/invoice/doc'
import { renderInvoicePdf } from '@/lib/pdf/invoice'
import { appBaseUrl } from '@/lib/app-url'

// The invoice as a PDF file. Same access as the page: only with the link.
export const dynamic = 'force-dynamic'

export async function GET(req: Request, { params }: { params: { token: string } }) {
  const lang = new URL(req.url).searchParams.get('lang') ?? undefined
  const found = await loadInvoiceByToken(params.token, publicLocale(lang))
  if (!found?.canSee) return new Response('Not found', { status: 404 })
  const { inv, doc } = found
  const online = inv.status === 'sent' && await canPayOnline(inv.company_id)
  return new Response(renderInvoicePdf(doc, online ? `${appBaseUrl()}/pay/${params.token}` : null), {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="${invoiceFileName(doc)}"`,
      'Cache-Control': 'private, no-store',
      'X-Robots-Tag': 'noindex, nofollow',
    },
  })
}
