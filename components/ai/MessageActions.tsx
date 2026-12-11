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

  const btn = 'p-1.5 rounded-button text-tertiary hover:text-primary hover:bg-surface-elevated transition-colors'
  return (
    <div className="flex items-center gap-0.5 mt-1 ml-1">
      {canSpeak && (
        <button type="button" onClick={() => (speaking ? stop() : speak())} className={btn} aria-label={speaking ? tx('Stop') : tx('Listen')} title={speaking ? tx('Stop') : tx('Listen')}>
          {speaking ? (
            <svg viewBox="0 0 20 20" fill="currentColor" className="w-[18px] h-[18px]"><rect x="5" y="5" width="10" height="10" rx="2" /></svg>
          ) : (
            <svg viewBox="0 0 20 20" fill="currentColor" className="w-[18px] h-[18px]"><path d="M9.383 3.076A1 1 0 0110 4v12a1 1 0 01-1.707.707L4.586 13H2a1 1 0 01-1-1V8a1 1 0 011-1h2.586l3.707-3.707a1 1 0 011.09-.217zM14.657 2.929a1 1 0 011.414 0A9.972 9.972 0 0119 10a9.972 9.972 0 01-2.929 7.071 1 1 0 01-1.414-1.414A7.971 7.971 0 0017 10c0-2.21-.894-4.208-2.343-5.657a1 1 0 010-1.414zm-2.829 2.828a1 1 0 011.415 0A5.983 5.983 0 0115 10a5.984 5.984 0 01-1.757 4.243 1 1 0 01-1.415-1.415A3.984 3.984 0 0013 10a3.983 3.983 0 00-1.172-2.828 1 1 0 010-1.415z" /></svg>
          )}
        </button>
      )}
      {canSpeak && (
        <button type="button" onClick={changeSpeed} className="px-1.5 py-1 rounded-button text-[11px] font-semibold text-tertiary hover:text-primary hover:bg-surface-elevated transition-colors tabular-nums" aria-label={tx('Speed')} title={tx('Speed')}>
          {speed === 1 ? '1.0' : speed}x
        </button>
      )}
      <button type="button" onClick={copy} className={btn} aria-label={tx('Copy')} title={tx('Copy')}>
        {copied ? (
          <svg viewBox="0 0 20 20" fill="currentColor" className="w-[18px] h-[18px] text-green"><path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" /></svg>
        ) : (
          <svg viewBox="0 0 20 20" fill="currentColor" className="w-[18px] h-[18px]"><path d="M8 3a1 1 0 011-1h2a1 1 0 110 2H9a1 1 0 01-1-1z" /><path d="M6 3a2 2 0 00-2 2v11a2 2 0 002 2h8a2 2 0 002-2V5a2 2 0 00-2-2 3 3 0 01-3 3H9a3 3 0 01-3-3z" /></svg>
        )}
      </button>
      <button type="button" onClick={share} className={btn} aria-label={tx('Share')} title={tx('Share')}>
        <svg viewBox="0 0 20 20" fill="currentColor" className="w-[18px] h-[18px]"><path d="M15 8a3 3 0 10-2.977-2.63l-4.94 2.47a3 3 0 100 4.319l4.94 2.47a3 3 0 10.895-1.789l-4.94-2.47a3.027 3.027 0 000-.74l4.94-2.47C13.456 7.68 14.19 8 15 8z" /></svg>
      </button>
    </div>
  )
}
