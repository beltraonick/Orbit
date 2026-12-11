'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { startOwnerMfa, confirmOwnerMfa } from '@/app/actions/ownerSecurity'

const L = {
  en: { off: 'Off. Turn it on so a stolen password alone can never open this panel.', start: 'Turn on', scan: 'Scan with an authenticator app (iPhone Passwords, Google Authenticator, Microsoft Authenticator, 1Password), then type the 6-digit code.', key: 'Or type this key:', confirm: 'Confirm', wrong: 'Wrong code. Try the current one.', fail: 'Could not start. Try again.' },
  pt: { off: 'Desligada. Ligue para que uma senha roubada, sozinha, nunca abra este painel.', start: 'Ligar', scan: 'Escaneie com um app autenticador (Senhas do iPhone, Google Authenticator, Microsoft Authenticator, 1Password) e digite o código de 6 números.', key: 'Ou digite esta chave:', confirm: 'Confirmar', wrong: 'Código errado. Use o código atual.', fail: 'Não deu para iniciar. Tente de novo.' },
  es: { off: 'Desactivada. Actívala para que una contraseña robada, sola, nunca abra este panel.', start: 'Activar', scan: 'Escanea con una app autenticadora (Contraseñas de iPhone, Google Authenticator, Microsoft Authenticator, 1Password) y escribe el código de 6 dígitos.', key: 'O escribe esta clave:', confirm: 'Confirmar', wrong: 'Código incorrecto. Usa el actual.', fail: 'No se pudo iniciar. Inténtalo de nuevo.' },
}

export function MfaSetup({ lang }: { lang: 'en' | 'pt' | 'es' }) {
  const l = L[lang]
  const router = useRouter()
  const [qr, setQr] = useState<string | null>(null)
  const [secret, setSecret] = useState('')
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  async function start() {
    setBusy(true); setErr('')
    const r = await startOwnerMfa()
    setBusy(false)
    if (r.error || !r.qr) { setErr(l.fail); return }
    setQr(r.qr); setSecret(r.secret ?? '')
  }

  async function confirm() {
    setBusy(true); setErr('')
    const r = await confirmOwnerMfa(code)
    setBusy(false)
    if (r.error) { setErr(l.wrong); return }
    router.refresh()
  }

  if (!qr) {
    return (
      <div className="space-y-3">
        <p className="text-sm text-secondary">{l.off}</p>
        <button type="button" onClick={start} disabled={busy} className="h-10 px-4 rounded-button bg-brand text-white text-sm font-semibold disabled:opacity-50">{busy ? '…' : l.start}</button>
        {err && <p className="text-sm text-danger">{err}</p>}
      </div>
    )
  }
  return (
    <div className="space-y-3">
      <p className="text-sm text-secondary">{l.scan}</p>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={qr} alt="QR" className="w-48 h-48 rounded-lg bg-white p-2" />
      <p className="text-xs text-secondary">{l.key} <span className="font-mono text-primary break-all select-all">{secret}</span></p>
      <div className="flex gap-2">
        <input inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={e => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
          className="h-10 w-36 rounded-input bg-surface-elevated border border-[var(--border)] text-center text-lg tracking-[0.3em] text-primary" />
        <button type="button" onClick={confirm} disabled={busy || code.length !== 6} className="h-10 px-4 rounded-button bg-brand text-white text-sm font-semibold disabled:opacity-50">{l.confirm}</button>
      </div>
      {err && <p className="text-sm text-danger">{err}</p>}
    </div>
  )
}
