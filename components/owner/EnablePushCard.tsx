'use client'

import { useEffect, useState } from 'react'

// Owner panel: turn on phone notifications for "Report a problem".
// iPhone: works after adding the site to the Home Screen (Share > Add to
// Home Screen) and opening it from there (iOS 16.4+).

function b64ToUint8(b64: string) {
  const pad = '='.repeat((4 - (b64.length % 4)) % 4)
  const raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'))
  return Uint8Array.from(raw, c => c.charCodeAt(0))
}

export function EnablePushCard({ locale }: { locale: string }) {
  const pt = locale === 'pt', es = locale === 'es'
  const L = {
    title: pt ? 'Notificações no celular' : es ? 'Notificaciones en el teléfono' : 'Phone notifications',
    body: pt ? 'Receba um aviso neste aparelho sempre que alguém reportar um problema.' : es ? 'Recibe un aviso en este dispositivo cada vez que alguien reporte un problema.' : 'Get an alert on this device whenever someone reports a problem.',
    on: pt ? 'Ativar neste aparelho' : es ? 'Activar en este dispositivo' : 'Turn on for this device',
    done: pt ? 'Ativado neste aparelho ✓' : es ? 'Activado en este dispositivo ✓' : 'On for this device ✓',
    ios: pt ? 'No iPhone: abra este site no Safari, toque em Compartilhar › Adicionar à Tela de Início, abra pelo ícone e toque em Ativar.' : es ? 'En iPhone: abre este sitio en Safari, toca Compartir › Agregar a inicio, ábrelo desde el ícono y toca Activar.' : 'On iPhone: open this site in Safari, tap Share › Add to Home Screen, open it from the icon and tap Turn on.',
    denied: pt ? 'Notificações bloqueadas. Libere nas configurações do aparelho.' : es ? 'Notificaciones bloqueadas. Actívalas en los ajustes del dispositivo.' : 'Notifications are blocked. Allow them in the device settings.',
    off: pt ? 'Ainda não configurado no servidor (chaves VAPID).' : es ? 'Aún no configurado en el servidor (claves VAPID).' : 'Not set up on the server yet (VAPID keys).',
  }
  const [state, setState] = useState<'idle' | 'on' | 'busy' | 'denied' | 'unsupported' | 'error'>('idle')
  const key = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY

  useEffect(() => {
    if (!('serviceWorker' in navigator) || !('PushManager' in window)) { setState('unsupported'); return }
    navigator.serviceWorker.ready.then(r => r.pushManager.getSubscription()).then(s => { if (s) setState('on') }).catch(() => {})
  }, [])

  async function enable() {
    if (!key) return
    setState('busy')
    try {
      const perm = await Notification.requestPermission()
      if (perm !== 'granted') { setState('denied'); return }
      const reg = await navigator.serviceWorker.ready
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToUint8(key) })
      const res = await fetch('/api/push/subscribe', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(sub.toJSON()) })
      setState(res.ok ? 'on' : 'error')
    } catch {
      setState('error')
    }
  }

  return (
    <div className="rounded-card bg-surface border border-[var(--border)] p-4 mb-4">
      <p className="text-sm font-semibold text-primary">{L.title}</p>
      <p className="text-xs text-secondary mt-1">{L.body}</p>
      {!key ? (
        <p className="text-xs text-amber mt-2">{L.off}</p>
      ) : state === 'on' ? (
        <p className="text-xs text-green mt-2 font-medium">{L.done}</p>
      ) : state === 'unsupported' ? (
        <p className="text-xs text-secondary mt-2">{L.ios}</p>
      ) : (
        <>
          <button onClick={enable} disabled={state === 'busy'} className="mt-3 text-xs px-3 py-2 rounded-button bg-brand text-white font-medium disabled:opacity-60">{L.on}</button>
          {state === 'denied' && <p className="text-xs text-danger mt-2">{L.denied}</p>}
          <p className="text-[11px] text-tertiary mt-2">{L.ios}</p>
        </>
      )}
    </div>
  )
}
