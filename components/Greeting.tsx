'use client'

import { useTranslation } from '@/lib/i18n/LocaleContext'

// "Good evening, / James Walker / Friday, Dec 11" — the same greeting on
// every panel. Worked out on the phone, so the hour is the person's own
// (the server runs in UTC and said "Good evening" in the middle of the day).
// "bar": compact, for the top bar. "hero": big, for the employee home.
export function Greeting({ name, variant = 'bar' }: { name: string; variant?: 'bar' | 'hero' }) {
  const { t, locale } = useTranslation()
  const now = new Date()
  const h = now.getHours()
  const hello = h < 12 ? t('employee.home.goodMorning') : h < 18 ? t('employee.home.goodAfternoon') : t('employee.home.goodEvening')
  const date = now.toLocaleDateString(locale === 'pt' ? 'pt-BR' : locale === 'es' ? 'es-ES' : 'en-US', { weekday: 'long', month: 'short', day: 'numeric' })

  if (variant === 'hero') {
    return (
      <div className="flex-1 min-w-0">
        <p className="text-sm text-secondary" suppressHydrationWarning>{hello},</p>
        <h1 className="text-2xl font-bold tracking-tight name-gradient truncate">{name}</h1>
        <p className="text-sm text-secondary capitalize" suppressHydrationWarning>{date}</p>
      </div>
    )
  }
  return (
    <div className="min-w-0 leading-tight">
      <p className="text-[11px] text-secondary truncate" suppressHydrationWarning>
        {hello} · <span className="capitalize">{date}</span>
      </p>
      <p className="text-[17px] font-bold tracking-tight name-gradient truncate">{name}</p>
    </div>
  )
}
