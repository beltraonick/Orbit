// The language dates and times are SHOWN in on screen ("13 de dez." in
// Portuguese instead of "Dec 13"). Display only: nothing here is used to work
// out days, hours or pay — those keep their own fixed formats. Exports and
// receipts (CSV, PDF, XLSX) keep their English format too.
//
// Set by LocaleProvider (lib/i18n/LocaleContext.tsx) from the user's saved
// language; server pages pass the language directly.
type Lang = 'en' | 'pt' | 'es'
let current: Lang = 'en'

export function setDateLocale(lang: Lang) { current = lang }

export function dateLocale(lang?: Lang | string | null): string {
  const l = (lang ?? current) as Lang
  return l === 'pt' ? 'pt-BR' : l === 'es' ? 'es-ES' : 'en-US'
}
