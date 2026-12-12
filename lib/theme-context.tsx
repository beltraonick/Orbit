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

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setTheme] = useState<Theme>('light')

  useEffect(() => {
    const saved = localStorage.getItem('orbit-theme') as Theme | null
    const resolved: Theme = saved === 'dark' ? 'dark' : 'light'
    setTheme(resolved)
    document.documentElement.classList.toggle('dark', resolved === 'dark')
    syncStatusBar(resolved)
  }, [])

  function toggleTheme() {
    const next: Theme = theme === 'light' ? 'dark' : 'light'
    setTheme(next)
    localStorage.setItem('orbit-theme', next)
    // Current iPhone app: it picks the colour of the clock/home-bar strips
    // when the page first paints. Switching to light reloads quickly so the
    // page starts light and the strips can follow.
    if (next === 'light' && document.documentElement.classList.contains('cap-inset')) {
      window.location.reload()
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
