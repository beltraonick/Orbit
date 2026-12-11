'use client'

import { useEffect, useRef, useState } from 'react'
import { useTx } from '@/lib/i18n/literal'

// Crop a profile photo: drag to move, pinch or slider to zoom, circle preview.
// Returns a 512×512 JPEG.
const VIEW = 280

export function AvatarCropper({ file, onCancel, onDone }: { file: File; onCancel: () => void; onDone: (blob: Blob) => void }) {
  const tx = useTx()
  const [img, setImg] = useState<HTMLImageElement | null>(null)
  const [zoom, setZoom] = useState(1)
  const [pos, setPos] = useState({ x: 0, y: 0 })
  const drag = useRef<{ x: number; y: number; px: number; py: number } | null>(null)
  const pinch = useRef<{ d: number; z: number } | null>(null)

  useEffect(() => {
    const url = URL.createObjectURL(file)
    const i = new Image()
    i.onload = () => setImg(i)
    i.src = url
    return () => URL.revokeObjectURL(url)
  }, [file])

  // Image drawn to cover the circle at zoom 1.
  const base = img ? Math.max(VIEW / img.width, VIEW / img.height) : 1
  const w = img ? img.width * base * zoom : 0
  const h = img ? img.height * base * zoom : 0
  const clamp = (p: { x: number; y: number }, z = zoom) => {
    if (!img) return p
    const ww = img.width * base * z, hh = img.height * base * z
    const mx = Math.max(0, (ww - VIEW) / 2), my = Math.max(0, (hh - VIEW) / 2)
    return { x: Math.min(mx, Math.max(-mx, p.x)), y: Math.min(my, Math.max(-my, p.y)) }
  }

  function onPointerDown(e: React.PointerEvent) {
    (e.target as HTMLElement).setPointerCapture?.(e.pointerId)
    drag.current = { x: e.clientX, y: e.clientY, px: pos.x, py: pos.y }
  }
  function onPointerMove(e: React.PointerEvent) {
    if (!drag.current || pinch.current) return
    setPos(clamp({ x: drag.current.px + e.clientX - drag.current.x, y: drag.current.py + e.clientY - drag.current.y }))
  }
  function onPointerUp() { drag.current = null }
  function onTouchMove(e: React.TouchEvent) {
    if (e.touches.length !== 2) return
    const d = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY)
    if (!pinch.current) { pinch.current = { d, z: zoom }; return }
    const z = Math.min(4, Math.max(1, pinch.current.z * (d / pinch.current.d)))
    setZoom(z); setPos(p => clamp(p, z))
  }
  function onTouchEnd() { pinch.current = null }

  function done() {
    if (!img) return
    const out = document.createElement('canvas')
    out.width = out.height = 512
    const ctx = out.getContext('2d')
    if (!ctx) return
    const k = 512 / VIEW
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, 512, 512)
    ctx.drawImage(img, ((VIEW - w) / 2 + pos.x) * k, ((VIEW - h) / 2 + pos.y) * k, w * k, h * k)
    out.toBlob(b => { if (b) onDone(b) }, 'image/jpeg', 0.9)
  }

  return (
    <div className="fixed inset-0 z-[120] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-sm bg-surface rounded-3xl p-5 space-y-4 shadow-2xl">
        <p className="text-base font-semibold text-primary text-center">{tx('Move and zoom')}</p>
        <div
          className="relative mx-auto overflow-hidden rounded-full touch-none select-none bg-surface-elevated"
          style={{ width: VIEW, height: VIEW, cursor: 'grab' }}
          onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}
          onTouchMove={onTouchMove} onTouchEnd={onTouchEnd}
        >
          {img && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={img.src} alt="" draggable={false} className="absolute max-w-none pointer-events-none"
              style={{ width: w, height: h, left: (VIEW - w) / 2 + pos.x, top: (VIEW - h) / 2 + pos.y }} />
          )}
        </div>
        <div className="flex items-center gap-3 px-2">
          <span className="text-xs text-tertiary">−</span>
          <input type="range" min={1} max={4} step={0.01} value={zoom} aria-label={tx('Zoom')}
            onChange={e => { const z = Number(e.target.value); setZoom(z); setPos(p => clamp(p, z)) }}
            className="flex-1 accent-brand" />
          <span className="text-xs text-tertiary">+</span>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <button type="button" onClick={onCancel} className="h-11 rounded-xl bg-surface-elevated text-sm font-medium text-primary">{tx('Cancel')}</button>
          <button type="button" onClick={done} disabled={!img} className="h-11 rounded-xl bg-brand text-white text-sm font-semibold disabled:opacity-50">{tx('Use photo')}</button>
        </div>
      </div>
    </div>
  )
}
