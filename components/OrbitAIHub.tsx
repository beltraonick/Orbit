'use client'

import { useState } from 'react'
import { usePlan, openUpgrade } from '@/components/plans/PlanUpgrade'
import { useRouter } from 'next/navigation'
import { useTranslation } from '@/lib/i18n/LocaleContext'
import { useTx } from '@/lib/i18n/literal'

// Dashboard shortcut to Orbit AI. It never chats here: tapping the sphere, a
// suggestion or sending a question opens the full chat page (/admin/ai),
// which asks the AI consent there, so nothing pops up on the dashboard.

const SUGGESTION_KEYS = [
  'admin.aiChat.suggestion1',
  'admin.aiChat.suggestion2',
  'admin.aiChat.suggestion3',
  'admin.aiChat.suggestion4',
]

function HubSphere() {
  return (
    <div className="relative flex items-center justify-center" style={{ width: 88, height: 88 }}>
      <div className="absolute inset-0 rounded-full" style={{ background: 'radial-gradient(circle at 35% 30%, #1c1c1e, #0a0a0a)', boxShadow: '0 0 28px rgba(193,18,31,0.25)' }} />
      <svg width="88" height="88" viewBox="0 0 88 88" className="relative">
        <circle cx="44" cy="44" r="34" fill="none" stroke="rgba(193,18,31,0.35)" strokeWidth="1" strokeDasharray="3 5" />
        <circle cx="44" cy="44" r="22" fill="none" stroke="rgba(193,18,31,0.7)" strokeWidth="1.4" />
        <circle cx="44" cy="44" r="12" fill="none" stroke="rgba(193,18,31,0.9)" strokeWidth="1.4" />
        <circle cx="44" cy="44" r="5" fill="rgba(193,18,31,1)" />
      </svg>
    </div>
  )
}

export function OrbitAIHub() {
  const router = useRouter()
  const { t } = useTranslation()
  const tx = useTx()
  const [input, setInput] = useState('')
  const { can } = usePlan()

  function open(question?: string) {
    if (!can('ai')) { openUpgrade('ai'); return }
    const q = question?.trim()
    router.push(q ? `/admin/ai?q=${encodeURIComponent(q)}` : '/admin/ai')
  }

  return (
    <div className="mb-6 md:mb-8 orbit-hub-card">
      <div style={{ background: 'radial-gradient(ellipse at 50% 0%, rgba(193,18,31,0.09) 0%, transparent 65%)' }} className="rounded-t-card pt-7 pb-5 flex flex-col items-center">
        <button
          onClick={() => open()}
          aria-label={tx('Open Orbit AI')}
          className="mb-4 transition-transform hover:scale-105 active:scale-95 duration-200"
        >
          <HubSphere />
        </button>

        <p className="text-sm font-semibold text-primary tracking-tight">Orbit AI</p>
        <p className="text-xs text-secondary mt-1 flex items-center gap-1.5">
          <span className="w-1.5 h-1.5 rounded-full bg-green animate-pulse inline-block" />
          {t('admin.aiChat.subtitle')}
        </p>

        <div className="flex gap-2 mt-4 flex-wrap justify-center px-4">
          {SUGGESTION_KEYS.map(k => (
            <button
              key={k}
              onClick={() => open(t(k))}
              className="text-xs text-secondary bg-black/[0.03] hover:bg-black/[0.05] hover:text-primary px-3 py-1.5 rounded-full transition-colors border border-[var(--border)]"
            >
              {t(k)}
            </button>
          ))}
        </div>
      </div>

      <form
        onSubmit={e => { e.preventDefault(); open(input) }}
        className="flex gap-2 px-4 pb-4 border-t border-[var(--border)] pt-3"
      >
        <input
          value={input}
          onChange={e => setInput(e.target.value)}
          placeholder={t('admin.aiChat.inputPlaceholder')}
          className="flex-1 bg-surface-elevated text-sm text-primary placeholder:text-tertiary rounded-input px-3 py-2.5 border border-[var(--border)] focus:border-brand/50 outline-none transition-colors"
        />
        <button
          type="submit"
          aria-label="Ask"
          className="px-3 py-2.5 rounded-button bg-brand text-white hover:bg-brand-hover transition-colors flex-shrink-0"
        >
          <svg viewBox="0 0 20 20" fill="currentColor" className="w-4 h-4">
            <path d="M10.894 2.553a1 1 0 00-1.788 0l-7 14a1 1 0 001.169 1.409l5-1.429A1 1 0 009 15.571V11a1 1 0 112 0v4.571a1 1 0 00.725.962l5 1.428a1 1 0 001.17-1.408l-7-14z" />
          </svg>
        </button>
      </form>
    </div>
  )
}
