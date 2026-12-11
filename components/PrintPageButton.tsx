'use client'

import { useIsNativeApp } from '@/lib/use-native-app'

// Plain browser print — works on a computer. Inside the iPhone app the system
// has no print for web pages (the button did nothing), so it is hidden there;
// the PDF button next to it shares the file, and the share sheet can print.
export function PrintPageButton({ label = 'Print', className, style }: { label?: string; className?: string; style?: React.CSSProperties }) {
  const native = useIsNativeApp()
  if (native) return null
  return (
    <button type="button" data-pdf-ignore onClick={() => window.print()} className={className} style={style}>
      {label}
    </button>
  )
}
