import { redirect } from 'next/navigation'
import { getCurrentUser } from '@/lib/auth/session'
import { paymentsEnabledFor } from '@/lib/payments/config'
import { FinanceApp } from '@/components/finance/FinanceApp'

export const dynamic = 'force-dynamic'

export default function FinancePage() {
  const user = getCurrentUser()
  // Finance is off for this company: the page does not exist for them.
  if (!user || user.role !== 'admin' || !paymentsEnabledFor(user.company_id)) redirect('/admin/dashboard')
  return <FinanceApp />
}
