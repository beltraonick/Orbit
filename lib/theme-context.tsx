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

// iPhone app: the clock/Wi-Fi strip now takes the top bar's colour (white in
// light mode), so switch the status bar text to dark/light to stay readable.
function syncStatusBar(theme: Theme) {
  try {
    const sb = (window as unknown as { Capacitor?: { Plugins?: { StatusBar?: { setStyle?: (o: { style: string }) => Promise<void> } } } })
      .Capacitor?.Plugins?.StatusBar
    void sb?.setStyle?.({ style: theme === 'dark' ? 'DARK' : 'LIGHT' })?.catch?.(() => {})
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
