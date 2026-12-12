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
    // In the app the clock sits on the app's own dark strip unless the page
    // is drawn behind it (--sat > 0); then follow the theme.
    const root = document.documentElement
    const pageBehindClock = parseFloat(getComputedStyle(root).getPropertyValue('--sat')) > 0
    const darkStrip = root.classList.contains('cap-inset') && !pageBehindClock
    void sb?.setStyle?.({ style: darkStrip || theme === 'dark' ? 'DARK' : 'LIGHT' })?.catch?.(() => {})
  } catch { /* not the app */ }
}

// Current iPhone app build: light mode reloads the page so the app lets the
// page paint the clock strip (see app/layout.tsx).
function isApp() {
  try { return document.documentElement.classList.contains('cap-inset') } catch { return false }
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setTheme] = useState<Theme>('light')

  useEffect(() => {
    const saved = localStorage.getItem('orbit-theme') as Theme | null
    const resolved: Theme = saved === 'dark' ? 'dark' : 'light'
    setTheme(resolved)
    document.documentElement.classList.toggle('dark', resolved === 'dark')
    syncStatusBar(resolved)
    const resync = () => syncStatusBar(document.documentElement.classList.contains('dark') ? 'dark' : 'light')
    window.addEventListener('resize', resync)
    window.setTimeout(resync, 600)
    return () => window.removeEventListener('resize', resync)
  }, [])

  function toggleTheme() {
    const next: Theme = theme === 'light' ? 'dark' : 'light'
    setTheme(next)
    localStorage.setItem('orbit-theme', next)
    if (next === 'light' && isApp()) {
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
