'use client'

import { useEffect, useState } from 'react'

// Opening animation (once per session, ~2.5 s; the logo stays a bit longer):
// 1. the icon comes in (scale + glow),
// 2. the icon leaves (shrinks up and fades) and "ORBIT CONSTRUCTIONS" comes
//    in letter-spaced,
// 3. everything fades into the app.
export function SplashScreen() {
  const [phase, setPhase] = useState<'icon-in' | 'icon' | 'swap' | 'out' | 'done'>('icon-in')

  useEffect(() => {
    // iPhone app: app/layout.tsx says whether this is a real app launch (the
    // browser knows; sessionStorage can survive closing the app). The page
    // that is about to reload itself shows nothing — the next one does.
    const w = window as unknown as { __orbitLaunch?: number; __orbitReloading?: number }
    if (w.__orbitReloading) {
      setPhase('done')
      return
    }
    if (!w.__orbitLaunch && sessionStorage.getItem('orbit-splash-shown')) {
      setPhase('done')
      return
    }
    sessionStorage.setItem('orbit-splash-shown', '1')
    const t = [
      setTimeout(() => setPhase('icon'), 60),
      setTimeout(() => setPhase('swap'), 1350),
      setTimeout(() => setPhase('out'), 2000),
      setTimeout(() => setPhase('done'), 2500),
    ]
    return () => t.forEach(clearTimeout)
  }, [])

  if (phase === 'done') return null

  const iconVisible = phase === 'icon'
  const wordVisible = phase === 'swap' || phase === 'out'

  return (
    <div
      id="orbit-splash"
      style={{
        position: 'fixed', inset: 0, zIndex: 9999, background: '#111113',
        // iPhone app: also cover the clock strip and the home-bar strip.
        top: 'calc(-1 * env(safe-area-inset-top, 0px))', bottom: 'calc(-1 * env(safe-area-inset-bottom, 0px))',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        transition: phase === 'out' ? 'opacity 0.5s cubic-bezier(0.4,0,0.2,1)' : 'none',
        opacity: phase === 'out' ? 0 : 1, pointerEvents: 'none', overflow: 'hidden',
      }}
    >
      {/* soft red glow behind */}
      <div
        style={{
          position: 'absolute', width: 340, height: 340, borderRadius: '50%',
          background: 'radial-gradient(circle, rgba(193,18,31,0.28) 0%, rgba(193,18,31,0.08) 40%, transparent 70%)',
          transition: 'opacity 0.7s ease, transform 1.2s cubic-bezier(0.22,1,0.36,1)',
          opacity: phase === 'icon-in' ? 0 : wordVisible ? 0.55 : 1,
          transform: phase === 'icon-in' ? 'scale(0.6)' : wordVisible ? 'scale(1.35)' : 'scale(1)',
        }}
      />

      {/* 1. icon */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/icon.png"
        alt="Orbit Constructions"
        width={88}
        height={88}
        style={{
          position: 'absolute', borderRadius: 22, display: 'block',
          boxShadow: '0 0 0 1px rgba(255,255,255,0.06), 0 8px 48px rgba(193,18,31,0.3), 0 2px 16px rgba(0,0,0,0.6)',
          transition: 'opacity 0.45s ease, transform 0.6s cubic-bezier(0.34,1.36,0.64,1), filter 0.45s ease',
          opacity: iconVisible ? 1 : 0,
          transform: phase === 'icon-in' ? 'scale(0.6) rotate(-8deg)' : iconVisible ? 'scale(1) rotate(0deg)' : 'scale(0.7) translateY(-18px)',
          filter: iconVisible ? 'blur(0px)' : 'blur(6px)',
        }}
      />

      {/* 2. wordmark */}
      <p
        style={{
          position: 'absolute', margin: 0,
          fontFamily: "-apple-system, 'SF Pro Display', Inter, system-ui, sans-serif",
          fontSize: 13, fontWeight: 400, color: 'rgba(245,245,247,0.9)', textTransform: 'uppercase',
          whiteSpace: 'nowrap', userSelect: 'none',
          transition: 'opacity 0.5s ease, letter-spacing 0.7s cubic-bezier(0.22,1,0.36,1), transform 0.6s cubic-bezier(0.22,1,0.36,1), filter 0.5s ease',
          opacity: wordVisible ? 1 : 0,
          letterSpacing: wordVisible ? '0.3em' : '0.8em',
          transform: wordVisible ? 'translateY(0)' : 'translateY(10px)',
          filter: wordVisible ? 'blur(0px)' : 'blur(4px)',
        }}
      >
        Orbit Constructions
      </p>
    </div>
  )
}
