'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { useFt } from '@/lib/i18n/use-ft'
import type { FinLocale } from '@/lib/i18n/dict/finance'
import { signContract, startInvoicePayment, startGetPaid } from '@/app/actions/financePublic'

export function SignForm({ token, locale }: { token: string; locale: FinLocale }) {
  const { t } = useFt(locale)
  const router = useRouter()
  const [name, setName] = useState('')
  const [agreed, setAgreed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function submit() {
    setError('')
    if (name.trim().length < 3) return setError(t('nameRequired'))
    if (!agreed) return setError(t('mustAgree'))
    setBusy(true)
    const res = await signContract(token, name, agreed)
    setBusy(false)
    if ('error' in res) return setError(t(res.error))
    router.replace(`/sign/${token}?signed=1&lang=${locale}`)
    router.refresh()
  }

  return (
    <div className="space-y-4">
      <Input label={t('typeFullName')} value={name} onChange={e => setName(e.target.value)} autoComplete="name" data-testid="sign-name" />
      {name.trim().length >= 3 && (
        <p className="text-2xl text-primary border-b border-[var(--border)] pb-2" style={{ fontFamily: '"Brush Script MT", "Segoe Script", cursive' }}>{name}</p>
      )}
      <label className="flex items-start gap-3 text-sm text-secondary cursor-pointer">
        <input type="checkbox" className="mt-0.5 w-5 h-5 accent-[rgb(var(--color-brand))]" checked={agreed} onChange={e => setAgreed(e.target.checked)} data-testid="sign-agree" />
        <span>{t('agree')}</span>
      </label>
      {error && <p className="text-sm text-danger">{error}</p>}
      <Button className="w-full" size="lg" loading={busy} onClick={submit} data-testid="sign-submit">{t('signButton')}</Button>
    </div>
  )
}

export function PayButtons({ token, locale, amount }: { token: string; locale: FinLocale; amount: string }) {
  const { t } = useFt(locale)
  const [busy, setBusy] = useState<'' | 'ach' | 'card'>('')
  const [error, setError] = useState('')

  async function pay(method: 'ach' | 'card') {
    setError('')
    setBusy(method)
    const res = await startInvoicePayment(token, method)
    if ('error' in res) {
      setBusy('')
      return setError(t(res.error))
    }
    window.location.href = res.url
  }

  return (
    <div className="space-y-3">
      <Button className="w-full" size="lg" loading={busy === 'ach'} disabled={!!busy} onClick={() => pay('ach')} data-testid="pay-ach">{t('payByBank')}</Button>
      <Button className="w-full" size="lg" variant="secondary" loading={busy === 'card'} disabled={!!busy} onClick={() => pay('card')} data-testid="pay-card">{t('payByCard')}</Button>
      <p className="text-xs text-tertiary text-center">{t('noFeeForYou', { amount })}</p>
      {error && <p className="text-sm text-danger text-center">{error}</p>}
    </div>
  )
}

export function GetPaidButton({ token, locale, label }: { token: string; locale: FinLocale; label: string }) {
  const { t } = useFt(locale)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function go() {
    setError('')
    setBusy(true)
    const res = await startGetPaid(token)
    if ('error' in res) {
      setBusy(false)
      return setError(t(res.error))
    }
    window.location.href = res.url
  }
  return (
    <div className="space-y-2">
      <Button className="w-full" size="lg" loading={busy} onClick={go} data-testid="get-paid">{label}</Button>
      {error && <p className="text-sm text-danger text-center">{error}</p>}
    </div>
  )
}
