import { Suspense } from 'react'
import { redirect } from 'next/navigation'
import { getCurrentUser } from '@/lib/auth/session'
import { documentsEnabledFor } from '@/lib/documents/server'
import { MyDocuments } from '@/components/documents/MyDocuments'

export default function DocumentosPage() {
  const user = getCurrentUser()
  if (!user) redirect('/login')
  if (user.status === 'pending') redirect('/pending')
  if (!documentsEnabledFor(user.company_id)) redirect('/home')
  return <Suspense><MyDocuments /></Suspense>
}
