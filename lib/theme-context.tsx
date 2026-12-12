'use client'

import { createContext, useContext, useEffect, useState } from 'react'

type Theme = 'light' | 'dark'

interface ThemeContextValue {
  theme: Theme
  toggleTheme: () => void
}

const ThemeContext = createContext<ThemeContextValue>({
  theme: 'light',
  toggleTheme: () => {},
})

// iPhone app: keep the clock/Wi-Fi text readable on whatever is behind it.
function syncStatusBar(theme: Theme) {
  try {
    const sb = (window as unknown as { Capacitor?: { Plugins?: { StatusBar?: { setStyle?: (o: { style: string }) => Promise<void> } } } })
      .Capacitor?.Plugins?.StatusBar
    // Current app build: the strips are drawn by the app in a fixed dark
    // colour, so the clock text must stay light whatever the theme.
    const nativeStrips = document.documentElement.classList.contains('cap-inset')
    void sb?.setStyle?.({ style: nativeStrips || theme === 'dark' ? 'DARK' : 'LIGHT' })?.catch?.(() => {})
  } catch { /* not the app */ }
}

// Test-only (orbit-lab, set for the owner's test account in the iPhone app):
// light mode reloads the page so the app paints its strips light, and the
// screen measurements are written to the server log to finish the fix.
function isLab() {
  try { return localStorage.getItem('orbit-lab') === '1' && document.documentElement.classList.contains('cap-inset') } catch { return false }
}
function sendStripDiag(theme: Theme) {
  try {
    const probe = document.createElement('div')
    probe.style.cssText = 'position:fixed;top:0;left:0;width:1px;padding-top:env(safe-area-inset-top);padding-bottom:env(safe-area-inset-bottom);visibility:hidden;pointer-events:none'
    document.body.appendChild(probe)
    const cs = getComputedStyle(probe)
    const header = document.querySelector('header')
    const vv = window.visualViewport
    const q = [
      'theme=' + theme,
      'reload=' + (sessionStorage.getItem('orbit-lab-reload') ?? '0'),
      'ih=' + window.innerHeight, 'iw=' + window.innerWidth,
      'sh=' + screen.height, 'sw=' + screen.width,
      'vvh=' + Math.round(vv?.height ?? -1), 'vvtop=' + Math.round(vv?.offsetTop ?? -1), 'vvpage=' + Math.round(vv?.pageTop ?? -1),
      'envtop=' + cs.paddingTop, 'envbot=' + cs.paddingBottom,
      'hdrtop=' + Math.round(header?.getBoundingClientRect().top ?? -1),
      'sy=' + Math.round(window.scrollY), 'bodyst=' + Math.round(document.body.scrollTop),
    ].join('&')
    probe.remove()
    void fetch('/api/track', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ path: '/__diag/strip?' + q }), keepalive: true })
  } catch { /* ignore */ }
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setTheme] = useState<Theme>('light')

  useEffect(() => {
    const saved = localStorage.getItem('orbit-theme') as Theme | null
    const resolved: Theme = saved === 'dark' ? 'dark' : 'light'
    setTheme(resolved)
    document.documentElement.classList.toggle('dark', resolved === 'dark')
    syncStatusBar(resolved)
    if (isLab()) {
      window.setTimeout(() => sendStripDiag(resolved), 1200)
      try { sessionStorage.removeItem('orbit-lab-reload') } catch { /* ignore */ }
    }
  }, [])

  function toggleTheme() {
    const next: Theme = theme === 'light' ? 'dark' : 'light'
    setTheme(next)
    localStorage.setItem('orbit-theme', next)
    if (next === 'light' && isLab()) {
      try { sessionStorage.setItem('orbit-lab-reload', '1') } catch { /* ignore */ }
      sendStripDiag('dark')
      const veil = document.createElement('div')
      veil.style.cssText = 'position:fixed;inset:0;z-index:99999;display:flex;align-items:center;justify-content:center;background:rgba(255,255,255,0.85)'
      veil.innerHTML = '<span style="width:28px;height:28px;border-radius:50%;border:3px solid rgba(193,18,31,0.25);border-top-color:#C1121F;animation:spin .7s linear infinite"></span><style>@keyframes spin{to{transform:rotate(360deg)}}</style>'
      document.body.appendChild(veil)
      window.setTimeout(() => window.location.reload(), 150)
      return
    }
    document.documentElement.classList.toggle('dark', next === 'dark')
    syncStatusBar(next)
  }

  return (
    <ThemeContext.Provider value={{ theme, toggleTheme }}>
      {children}
    </ThemeContext.Provider>
  )
}

export function useTheme() {
  return useContext(ThemeContext)
}
