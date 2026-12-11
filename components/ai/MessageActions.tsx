'use client'

import { useEffect, useRef, useState } from 'react'
import { useTx } from '@/lib/i18n/literal'
import { useTranslation } from '@/lib/i18n/LocaleContext'

// Listen / copy / share under each Orbit AI answer.
// Speeds shown to the person: 1.0 – 2x. "1.0" already plays a bit faster than
// a normal reading voice (real rate 1.5), and the others scale from there.
const SPEEDS = [1, 1.25, 1.5, 1.75, 2]
const REAL_RATE = (label: number) => label * 1.5
const SPEED_KEY = 'orbit_ai_speed'
const VOICE_LANG: Record<string, string> = { en: 'en-US', pt: 'pt-BR', es: 'es-ES' }

function plain(text: string) {
  return text
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/^\s*[-•]\s+/gm, '')
    .replace(/#+\s*/g, '')
    .trim()
}

// iPhone stops long single utterances; speak sentence by sentence.
function chunks(text: string) {
  const parts = text.split(/(?<=[.!?:;])\s+|\n+/).map(s => s.trim()).filter(Boolean)
  const out: string[] = []
  for (const p of parts) {
    if (out.length && (out[out.length - 1] + ' ' + p).length < 220) out[out.length - 1] += ' ' + p
    else out.push(p)
  }
  return out
}

function pickVoice(lang: string) {
  try {
    const voices = window.speechSynthesis.getVoices()
    return voices.find(v => v.lang === lang) ?? voices.find(v => v.lang.startsWith(lang.slice(0, 2))) ?? null
  } catch { return null }
}

export function MessageActions({ text }: { text: string }) {
  const tx = useTx()
  const { locale } = useTranslation()
  const [speaking, setSpeaking] = useState(false)
  const [speed, setSpeed] = useState(1)
  const [copied, setCopied] = useState(false)
  const [played, setPlayed] = useState(false)
  const stopped = useRef(false)
  const canSpeak = typeof window !== 'undefined' && 'speechSynthesis' in window

  useEffect(() => {
    try { const s = Number(localStorage.getItem(SPEED_KEY)); if (SPEEDS.includes(s)) setSpeed(s) } catch { /* ignore */ }
    return () => { if (canSpeak) try { window.speechSynthesis.cancel() } catch { /* ignore */ } }
  }, [canSpeak])

  function speak(rateLabel = speed) {
    if (!canSpeak) return
    const synth = window.speechSynthesis
    synth.cancel()
    stopped.current = false
    const lang = VOICE_LANG[locale] ?? 'en-US'
    const voice = pickVoice(lang)
    const list = chunks(plain(text))
    let i = 0
    const next = () => {
      if (stopped.current || i >= list.length) { setSpeaking(false); return }
      const u = new SpeechSynthesisUtterance(list[i++])
      u.lang = lang
      if (voice) u.voice = voice
      u.rate = REAL_RATE(rateLabel)
      u.onend = next
      u.onerror = () => setSpeaking(false)
      synth.speak(u)
    }
    setSpeaking(true)
    setPlayed(true)
    next()
  }

  function stop() {
    stopped.current = true
    try { window.speechSynthesis.cancel() } catch { /* ignore */ }
    setSpeaking(false)
  }

  function changeSpeed() {
    const next = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length]
    setSpeed(next)
    try { localStorage.setItem(SPEED_KEY, String(next)) } catch { /* ignore */ }
    if (speaking) speak(next)
  }

  async function copy() {
    const value = plain(text)
    try {
      await navigator.clipboard.writeText(value)
    } catch {
      const ta = document.createElement('textarea')
      ta.value = value
      document.body.appendChild(ta)
      ta.select()
      try { document.execCommand('copy') } catch { /* ignore */ }
      ta.remove()
    }
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }

  async function share() {
    const value = plain(text)
    if (navigator.share) {
      try { await navigator.share({ text: value }) } catch { /* cancelled */ }
    } else {
      await copy()
    }
  }

  const btn = 'w-8 h-8 inline-flex items-center justify-center rounded-full text-tertiary hover:text-primary hover:bg-surface-elevated active:scale-95 transition'
  const icon = { width: 18, height: 18, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const }
  return (
    <div className="flex items-center gap-0.5 mt-1.5 ml-0.5">
      {/* 1. Copy */}
      <button type="button" onClick={copy} className={btn} aria-label={tx('Copy')} title={tx('Copy')}>
        {copied ? (
          <svg {...icon} className="text-green"><path d="M20 6 9 17l-5-5" /></svg>
        ) : (
          <svg {...icon}><rect x="9" y="9" width="12" height="12" rx="2.5" /><path d="M5 15H4.5A1.5 1.5 0 0 1 3 13.5v-9A1.5 1.5 0 0 1 4.5 3h9A1.5 1.5 0 0 1 15 4.5V5" /></svg>
        )}
      </button>
      {/* 2. Share */}
      <button type="button" onClick={share} className={btn} aria-label={tx('Share')} title={tx('Share')}>
        <svg {...icon}><circle cx="18" cy="5" r="2.5" /><circle cx="6" cy="12" r="2.5" /><circle cx="18" cy="19" r="2.5" /><path d="m8.2 10.8 7.6-4.4M8.2 13.2l7.6 4.4" /></svg>
      </button>
      {/* 3. Listen — the speed only shows once it's playing / has played */}
      {canSpeak && (
        <button type="button" onClick={() => (speaking ? stop() : speak())} className={btn} aria-label={speaking ? tx('Stop') : tx('Listen')} title={speaking ? tx('Stop') : tx('Listen')}>
          {speaking ? (
            <svg {...icon}><rect x="7" y="7" width="10" height="10" rx="2" fill="currentColor" stroke="none" /></svg>
          ) : (
            <svg {...icon}><path d="M11 5 6.5 9H3v6h3.5L11 19V5Z" /><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13" /></svg>
          )}
        </button>
      )}
      {canSpeak && (speaking || played) && (
        <button type="button" onClick={changeSpeed} className="h-7 px-2 rounded-full text-[11px] font-semibold text-secondary bg-surface-elevated border border-[var(--border)] hover:text-primary active:scale-95 transition tabular-nums" aria-label={tx('Speed')} title={tx('Speed')}>
          {speed === 1 ? '1.0' : speed}x
        </button>
      )}
    </div>
  )
}
