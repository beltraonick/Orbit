'use client'

import { useAuthTx } from '../AuthText'
import { useEffect, useState } from 'react'
import { getStoredLocale, translateError, type Locale } from '@/lib/i18n/login'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { signupCompany } from '@/app/actions/company-signup'
import { Input } from '@/components/ui/Input'
import type { Language } from '@/lib/auth/types'

// Same text the server action returns when the email already has a login.
const EMAIL_TAKEN = 'An account with this email already exists.'
const TAKEN: Record<Locale, { text: string; signIn: string; forgot: string }> = {
  en: { text: 'This email already has an Orbit account, maybe in another company. Sign in with it, or use a different email to create a new company.', signIn: 'Sign in', forgot: 'Forgot password?' },
  pt: { text: 'Este e-mail já tem conta no Orbit, talvez em outra empresa. Entre com ele ou use outro e-mail para criar uma empresa nova.', signIn: 'Entrar', forgot: 'Esqueceu a senha?' },
  es: { text: 'Este correo ya tiene una cuenta en Orbit, quizás en otra empresa. Inicia sesión o usa otro correo para crear una empresa nueva.', signIn: 'Iniciar sesión', forgot: '¿Olvidaste tu contraseña?' },
}

export function SignupForm() {
  const tx = useAuthTx()
  // Starts on the language picked with the flags on the login screen.
  const [language, setLanguage] = useState('en')
  useEffect(() => { setLanguage(getStoredLocale()) }, [])
  const formLocale: Locale = language === 'pt' || language === 'es' ? language : 'en'
  const router = useRouter()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [emailTaken, setEmailTaken] = useState(false)
  const [termsAccepted, setTermsAccepted] = useState(false)

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setError('')
    setEmailTaken(false)

    if (!termsAccepted) {
      setError(tx('You must accept the Terms of Use and Privacy Policy to continue.'))
      return
    }

    setLoading(true)

    const fd = new FormData(e.currentTarget)

    try {
      const result = await signupCompany({
        company_name: fd.get('company_name') as string,
        full_name: fd.get('full_name') as string,
        email: fd.get('email') as string,
        password: fd.get('password') as string,
        confirm_password: fd.get('confirm_password') as string,
        language: (fd.get('language') as Language) || 'en',
        terms_accepted: termsAccepted,
      })

      if (result.error) {
        setEmailTaken(result.error === EMAIL_TAKEN)
        setError(result.error)
        setLoading(false)
        return
      }

      router.push('/admin/dashboard')
    } catch {
      setError(tx('Something went wrong. Please try again.'))
      setLoading(false)
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      // An old message must not look like the answer to a new try.
      onChange={() => { if (error) { setError(''); setEmailTaken(false) } }}
      className="flex flex-col gap-4"
    >
      <Input label={tx('Company Name')} name="company_name" type="text" placeholder="Acme Construction" required />
      <Input label={tx('Your Full Name')} name="full_name" type="text" placeholder="Jane Smith" required autoComplete="name" />
      <Input label={tx('Email')} name="email" type="email" placeholder="you@company.com" required autoComplete="email" />

      <div className="flex flex-col gap-1.5">
        <label className="text-sm font-medium text-secondary">{tx('Preferred Language')}</label>
        <select
          name="language"
          value={language}
          onChange={e => setLanguage(e.target.value)}
          className="h-11 w-full rounded-input bg-surface-elevated border border-[var(--border)] px-4 text-sm text-primary transition-colors duration-150 focus:outline-none focus:ring-2 focus:ring-brand/40 focus:border-brand/60 hover:border-[var(--border-strong)]"
        >
          <option value="en" className="bg-surface-elevated">English</option>
          <option value="pt" className="bg-surface-elevated">Português</option>
          <option value="es" className="bg-surface-elevated">Español</option>
        </select>
      </div>

      <Input label={tx('Password')} name="password" type="password" placeholder={tx('Min. 8 characters')} required autoComplete="new-password" />
      <Input label={tx('Confirm Password')} name="confirm_password" type="password" placeholder="••••••••" required autoComplete="new-password" />

      <div className="rounded-input border border-brand/30 bg-brand/5 px-4 py-3">
        <p className="text-sm font-semibold text-primary">{tx('30 days free, with every feature')}</p>
        <p className="text-xs text-secondary mt-0.5">{tx('No credit card needed. Choose a plan any time before the trial ends.')}</p>
      </div>

      {/* Terms checkbox */}
      <label className="flex items-start gap-3 cursor-pointer">
        <input
          type="checkbox"
          checked={termsAccepted}
          onChange={e => setTermsAccepted(e.target.checked)}
          className="mt-0.5 w-4 h-4 rounded accent-[var(--brand)] shrink-0"
        />
        <span className="text-xs text-secondary leading-relaxed">
          {tx('I agree to the')}{' '}
          <Link href="/terms" target="_blank" className="text-brand hover:text-brand-hover underline">
            {tx('Terms of Use')}
          </Link>{' '}
          {tx('and')}{' '}
          <Link href="/privacy" target="_blank" className="text-brand hover:text-brand-hover underline">
            {tx('Privacy Policy')}
          </Link>
          {tx(', including the use of GPS location to verify clock-ins.')}
        </span>
      </label>

      {error && (
        <div className="bg-danger/10 border border-danger/20 rounded-input px-4 py-3 text-sm text-danger">
          {emailTaken ? TAKEN[formLocale].text : translateError(formLocale, error)}
          {emailTaken && (
            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
              <Link href="/login" className="font-semibold underline">{TAKEN[formLocale].signIn}</Link>
              <Link href="/forgot-password" className="font-semibold underline">{TAKEN[formLocale].forgot}</Link>
            </div>
          )}
        </div>
      )}

      <button
        type="submit"
        disabled={loading}
        className="inline-flex items-center justify-center gap-2 font-medium rounded-button transition-all duration-150 bg-brand hover:bg-brand-hover text-white h-12 px-6 text-base w-full mt-1 disabled:opacity-60 disabled:cursor-not-allowed"
      >
        {loading ? (
          <>
            <svg className="animate-spin h-4 w-4" viewBox="0 0 24 24" fill="none">
              <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
              <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.4 0 0 5.4 0 12h4z" />
            </svg>
            {tx('Creating your workspace…')}
          </>
        ) : (
          tx('Start Free Trial')
        )}
      </button>
    </form>
  )
}
