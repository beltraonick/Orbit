'use client'

import { useCallback, useContext } from 'react'
import { LocaleCtx } from './LocaleContext'
import { ft, finLocale, type FinKey, type FinLocale } from './dict/finance'

/** Finance texts in the screen's language. `override` is for pages opened from a link. */
export function useFt(override?: FinLocale) {
  const ctx = useContext(LocaleCtx)
  const locale = override ?? finLocale(ctx)
  const t = useCallback((key: FinKey, vars?: Record<string, string | number>) => ft(locale, key, vars), [locale])
  return { t, locale }
}
