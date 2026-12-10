import { Suspense } from 'react'
import { cookies } from 'next/headers'
import { getCurrentUser } from '@/lib/auth/session'
import { LOCALE_COOKIE, type Locale } from '@/lib/i18n/login'
import { ConsentForm } from './ConsentForm'

const LOCALES: Locale[] = ['en', 'pt', 'es']

// Shown in the person's own language (profile first, then the login screen choice).
export default function ConsentPage() {
  const fromProfile = getCurrentUser()?.language
  const fromCookie = cookies().get(LOCALE_COOKIE)?.value
  const locale: Locale =
    fromProfile && LOCALES.includes(fromProfile as Locale) ? (fromProfile as Locale)
    : fromCookie && LOCALES.includes(fromCookie as Locale) ? (fromCookie as Locale)
    : 'en'
  // useSearchParams in the form needs a Suspense boundary, or the build fails.
  return (
    <Suspense fallback={null}>
      <ConsentForm locale={locale} />
    </Suspense>
  )
}
