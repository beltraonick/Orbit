'use client'

import { Suspense, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import Link from 'next/link'
import { recordConsent } from '@/app/actions/consent'

// useSearchParams needs a Suspense boundary, or the production build fails.
export default function ConsentPage() {
  return (
    <Suspense fallback={null}>
      <ConsentForm />
    </Suspense>
  )
}

function ConsentForm() {
  const router = useRouter()
  const params = useSearchParams()
  // Only same-site paths: never send people to another site after accepting.
  const rawNext = params.get('next') ?? '/home'
  const next = rawNext.startsWith('/') && !rawNext.startsWith('//') ? rawNext : '/home'

  const [termsAccepted, setTermsAccepted] = useState(false)
  const [locationAccepted, setLocationAccepted] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError('')

    if (!termsAccepted) {
      setError('Please accept the Terms of Use and Privacy Policy to continue.')
      return
    }
    if (!locationAccepted) {
      setError('Location consent is required to use GPS clock-in.')
      return
    }

    setLoading(true)
    const result = await recordConsent(locationAccepted)
    if (result.error) {
      setError(result.error)
      setLoading(false)
      return
    }

    router.push(next)
  }

  return (
    <div className="min-h-screen bg-background flex items-center justify-center p-4">
      <div className="w-full max-w-sm">
        <div className="flex flex-col items-center mb-8">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/icon.png" alt="Orbit Constructions" className="w-14 h-14 rounded-2xl mb-4 shadow-lg object-cover" />
          <h1 className="text-2xl font-bold text-primary tracking-tight">Before you continue</h1>
          <p className="text-sm text-secondary mt-1 text-center">
            Please review and accept the terms to use Orbit Constructions.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="bg-surface rounded-card border border-[var(--border)] p-6 flex flex-col gap-5">
          {/* Terms summary */}
          <div className="bg-surface-elevated rounded-input border border-[var(--border)] px-4 py-3 text-xs text-secondary space-y-1.5">
            <p className="font-semibold text-primary text-sm">Key points</p>
            <p>• 30-day free trial. No credit card required.</p>
            <p>• After the trial, a subscription plan is required to continue.</p>
            <p>• You can cancel at any time. No refunds for past billing periods.</p>
            <p>• Your company owns its data and may export it at any time.</p>
            <p>• Orbit Constructions calculates hours and pay totals — it does not replace your payroll provider.</p>
          </div>

          {/* Terms + Privacy */}
          <label className="flex items-start gap-3 cursor-pointer">
            <input
              type="checkbox"
              checked={termsAccepted}
              onChange={e => setTermsAccepted(e.target.checked)}
              className="mt-0.5 w-4 h-4 rounded accent-[var(--brand)] shrink-0"
            />
            <span className="text-xs text-secondary leading-relaxed">
              I agree to the{' '}
              <Link href="/terms" target="_blank" className="text-brand hover:text-brand-hover underline">
                Terms of Use
              </Link>{' '}
              and{' '}
              <Link href="/privacy" target="_blank" className="text-brand hover:text-brand-hover underline">
                Privacy Policy
              </Link>
              .
            </span>
          </label>

          {/* Location consent */}
          <label className="flex items-start gap-3 cursor-pointer">
            <input
              type="checkbox"
              checked={locationAccepted}
              onChange={e => setLocationAccepted(e.target.checked)}
              className="mt-0.5 w-4 h-4 rounded accent-[var(--brand)] shrink-0"
            />
            <span className="text-xs text-secondary leading-relaxed">
              I consent to GPS location being used to verify that I am at an authorized job site when clocking in.
              Location is checked only at the moment of clock-in and is not stored as a continuous history.
            </span>
          </label>

          {error && (
            <div className="bg-danger/10 border border-danger/20 rounded-input px-4 py-3 text-sm text-danger">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center justify-center gap-2 font-medium rounded-button transition-all duration-150 bg-brand hover:bg-brand-hover text-white h-12 px-6 text-base w-full disabled:opacity-60 disabled:cursor-not-allowed"
          >
            {loading ? (
              <>
                <svg className="animate-spin h-4 w-4" viewBox="0 0 24 24" fill="none">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.4 0 0 5.4 0 12h4z" />
                </svg>
                Saving…
              </>
            ) : (
              'Accept and continue'
            )}
          </button>
        </form>
      </div>
    </div>
  )
}
