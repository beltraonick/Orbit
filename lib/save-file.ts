// Saves a generated file (spreadsheet, CSV, PDF).
// Computer / Android: a normal download.
// iPhone (the Orbit app or the home-screen app): downloads do nothing there,
// so the file goes to the iPhone share sheet (Save to Files, WhatsApp, Mail,
// Print…). iOS only opens that sheet right after a tap; when building the file
// took too long for that, a "Share file" button appears for one more tap.

export function isIOSApp(): boolean {
  if (typeof window === 'undefined') return false
  const w = window as unknown as { Capacitor?: unknown; navigator: Navigator & { standalone?: boolean } }
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  return !!w.Capacitor || (ios && !!w.navigator.standalone) || (ios && !/Safari\//.test(navigator.userAgent))
}

function download(file: File) {
  const url = URL.createObjectURL(file)
  const a = document.createElement('a')
  a.href = url
  a.download = file.name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 4000)
}

const LABEL: Record<string, string> = { en: 'Share file', pt: 'Compartilhar arquivo', es: 'Compartir archivo' }

function shareButton(file: File) {
  document.getElementById('orbit-share-file')?.remove()
  const lang = (document.documentElement.getAttribute('data-locale') || navigator.language || 'en').slice(0, 2)
  const wrap = document.createElement('div')
  wrap.id = 'orbit-share-file'
  wrap.setAttribute('style', 'position:fixed;left:16px;right:16px;bottom:calc(110px + env(safe-area-inset-bottom,0px));z-index:300;display:flex;gap:8px;justify-content:center')
  const btn = document.createElement('button')
  btn.type = 'button'
  btn.textContent = '📤 ' + (LABEL[lang] ?? LABEL.en) + ' · ' + file.name
  btn.setAttribute('style', 'max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;padding:14px 18px;border-radius:14px;border:0;background:#C1121F;color:#fff;font:600 15px -apple-system,system-ui;box-shadow:0 8px 24px rgba(0,0,0,.35)')
  const close = document.createElement('button')
  close.type = 'button'
  close.textContent = '✕'
  close.setAttribute('aria-label', 'Close')
  close.setAttribute('style', 'padding:14px 16px;border-radius:14px;border:0;background:#2c2c2e;color:#fff;font:600 15px system-ui')
  btn.onclick = async () => {
    try { await navigator.share({ files: [file], title: file.name }) } catch { /* closed */ }
    wrap.remove()
  }
  close.onclick = () => wrap.remove()
  wrap.append(btn, close)
  document.body.appendChild(wrap)
  setTimeout(() => wrap.remove(), 60000)
}

export async function saveFile(data: Blob, fileName: string, type?: string): Promise<void> {
  const file = new File([data], fileName, { type: type || data.type || 'application/octet-stream' })
  let canShare = false
  try { canShare = !!navigator.canShare && navigator.canShare({ files: [file] }) } catch { canShare = false }
  if (!isIOSApp() || !canShare) { download(file); return }
  try {
    await navigator.share({ files: [file], title: fileName })
  } catch (err) {
    const name = (err as Error)?.name
    if (name === 'AbortError') return // the person closed the sheet
    shareButton(file) // too long since the tap — one more tap opens the sheet
  }
}
