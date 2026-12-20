import { redirect } from 'next/navigation'
import { getCurrentUser } from '@/lib/auth/session'
import { documentsEnabledFor } from '@/lib/documents/server'
import { DocumentsManager } from '@/components/documents/DocumentsManager'

export default function DocumentsPage() {
  const user = getCurrentUser()
  if (!user) redirect('/login')
  if (user.role !== 'admin' || !documentsEnabledFor(user.company_id)) redirect('/admin/dashboard')
  return <DocumentsManager />
}
