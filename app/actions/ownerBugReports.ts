'use server'

import { revalidatePath } from 'next/cache'
import { getCurrentUser } from '@/lib/auth/session'
import { createServiceRoleClient } from '@/lib/supabase/service-role'

// Owner only: mark a bug report as seen / fixed. Touches only bug_reports.
export async function setBugReportStatus(id: string, status: 'new' | 'seen' | 'fixed') {
  const user = getCurrentUser()
  if (!user || user.role !== 'owner') return { error: 'Not authorized' }
  if (!['new', 'seen', 'fixed'].includes(status)) return { error: 'Invalid status' }
  const { error } = await createServiceRoleClient().from('bug_reports').update({ status }).eq('id', id)
  if (error) return { error: error.message }
  revalidatePath('/owner/bugs')
  return {}
}
