// iOS Settings-style icons: a white line glyph on a coloured rounded square.
const GLYPHS: Record<string, { bg: string; path: React.ReactNode }> = {
  hotel: {
    bg: '#E5484D',
    path: <><path d="M3 19V8M3 13h18v6M21 19v-4a3 3 0 00-3-3h-7v1" /><circle cx="7" cy="10.5" r="1.8" /></>,
  },
  carpet: {
    bg: '#F59E0B',
    path: <><rect x="4" y="5" width="16" height="14" rx="2" /><path d="M4 9.5h16M4 14.5h16" /></>,
  },
  apartment: {
    bg: '#0A84FF',
    path: <><rect x="5" y="3" width="14" height="18" rx="1.5" /><path d="M9 7h1.5M13.5 7H15M9 11h1.5M13.5 11H15M9 15h1.5M13.5 15H15M11 21v-3h2v3" /></>,
  },
  house: {
    bg: '#30A46C',
    path: <><path d="M4 11.5L12 5l8 6.5" /><path d="M6 10v9h12v-9M10 19v-5h4v5" /></>,
  },
  bathroom: {
    bg: '#6E56CF',
    path: <><path d="M4 12h16v2a5 5 0 01-5 5H9a5 5 0 01-5-5v-2zM6 12V6a2 2 0 013.6-1.2M8 19l-1 2M16 19l1 2" /></>,
  },
  paint: {
    bg: '#AB4ABA',
    path: <><rect x="4" y="4" width="13" height="5" rx="1.2" /><path d="M17 6.5h2.5V12H11v3M10 15h2v5h-2z" /></>,
  },
  kitchen: {
    bg: '#F76B15',
    path: <><rect x="4" y="9" width="16" height="11" rx="1.5" /><path d="M4 13h16M9 16h1M7 3v3M12 3v3M17 3v3" /></>,
  },
  office: {
    bg: '#3E63DD',
    path: <><rect x="3" y="7" width="18" height="12" rx="2" /><path d="M9 7V5.5A1.5 1.5 0 0110.5 4h3A1.5 1.5 0 0115 5.5V7M3 12h18" /></>,
  },
  store: {
    bg: '#12A594',
    path: <><path d="M4 9l1.5-5h13L20 9M4 9h16v1.5a2.7 2.7 0 01-5.3 0 2.7 2.7 0 01-5.4 0 2.7 2.7 0 01-5.3 0z" /><path d="M5.5 13v7h13v-7M10 20v-4h4v4" /></>,
  },
  floor: {
    bg: '#978365',
    path: <><rect x="4" y="4" width="16" height="16" rx="1.5" /><path d="M12 4v16M4 12h16" /></>,
  },
  roof: {
    bg: '#D6409F',
    path: <><path d="M2.5 13L12 5l9.5 8" /><path d="M5 11v8h14v-8M15 7V4h2.5v5" /></>,
  },
  electric: {
    bg: '#FFB224',
    path: <path d="M13 3L5 13.5h6L10 21l8-10.5h-6z" />,
  },
  plumbing: {
    bg: '#0091FF',
    path: <path d="M12 3.5s-6 6.6-6 10.5a6 6 0 0012 0c0-3.9-6-10.5-6-10.5z" />,
  },
  tools: {
    bg: '#687076',
    path: <><path d="M14.5 6.5a4 4 0 00-5.2 5.2L4 17l3 3 5.3-5.3a4 4 0 005.2-5.2l-2.3 2.3-2.4-.6-.6-2.4z" /></>,
  },
  building: {
    bg: '#5B5BD6',
    path: <><rect x="4" y="8" width="7" height="13" rx="1" /><rect x="11" y="3" width="9" height="18" rx="1" /><path d="M14 7h3M14 11h3M14 15h3M7 12h1M7 16h1" /></>,
  },
  custom: {
    bg: '#8E8E93',
    path: <><path d="M12 4l2.4 4.9 5.4.8-3.9 3.8.9 5.4L12 16.3l-4.8 2.6.9-5.4L4.2 9.7l5.4-.8z" /></>,
  },
  plus: {
    bg: '#C1121F',
    path: <path d="M12 6v12M6 12h12" />,
  },
}

/** The symbols a company can pick for its own processes. */
export const PICKABLE_ICONS = ['hotel', 'apartment', 'house', 'building', 'bathroom', 'kitchen', 'office', 'store', 'paint', 'carpet', 'floor', 'roof', 'electric', 'plumbing', 'tools', 'custom']

// Words (EN/PT/ES) that point to a symbol, so a company process gets a
// fitting one on its own (e.g. unit "Quarto" → bed). The admin can change it.
const WORD_ICONS: [RegExp, string][] = [
  [/quarto|room|habitaci|suite|su[ií]te|hotel|motel|pousada/i, 'hotel'],
  [/banheir|bathroom|\bba[ñn]o|lavabo|toilet/i, 'bathroom'],
  [/cozinh|kitchen|cocina/i, 'kitchen'],
  [/apart|\bapto|condo|departamento|unidade|unit\b|flat/i, 'apartment'],
  [/casa|house|home|resid|vivienda/i, 'house'],
  [/escrit|office|oficina|sala/i, 'office'],
  [/loja|store|shop|tienda|comerc|retail/i, 'store'],
  [/pintur|paint/i, 'paint'],
  [/carpet|carpete|alfombra|moquete/i, 'carpet'],
  [/piso|floor|tile|azulej|ceram|porcelan|suelo/i, 'floor'],
  [/telhad|roof|techo|cobertura/i, 'roof'],
  [/el[eé]tric|electric|energia|luz|tomada/i, 'electric'],
  [/hidr[aá]ul|plumb|encanad|fontaner|[aá]gua|water/i, 'plumbing'],
  [/pr[eé]dio|building|edif[ií]cio|torre|tower|andar|floor\b|piso\b/i, 'building'],
  [/reparo|repair|reparaci|manuten|maintenance|mantenimiento|reforma|remodel/i, 'tools'],
]

export function guessIcon(...texts: (string | null | undefined)[]) {
  for (const t of texts) {
    if (!t) continue
    for (const [re, key] of WORD_ICONS) if (re.test(t)) return key
  }
  return 'custom'
}

export function iconKeyFor(p: { id: string; category: string; isStandard: boolean; unitLabel?: string | null; name?: string; icon?: string | null }) {
  if (p.icon && GLYPHS[p.icon]) return p.icon
  if (!p.isStandard || !p.id.startsWith('orbit:')) return guessIcon(p.unitLabel, p.name)
  if (p.id.includes('carpet')) return 'carpet'
  if (p.id.includes('apartment')) return 'apartment'
  if (p.id.includes('house')) return 'house'
  if (p.id.includes('bathroom')) return 'bathroom'
  if (p.id.includes('paint') || p.category === 'finishing') return 'paint'
  if (p.category === 'hotel') return 'hotel'
  if (p.category === 'residential') return 'house'
  return 'custom'
}

export function ProcessIcon({ kind, size = 30 }: { kind: string; size?: number }) {
  const g = GLYPHS[kind] ?? GLYPHS.custom
  return (
    <span
      className="inline-flex items-center justify-center flex-shrink-0"
      style={{ width: size, height: size, borderRadius: size * 0.27, background: g.bg }}
      aria-hidden
    >
      <svg viewBox="0 0 24 24" width={size * 0.62} height={size * 0.62} fill="none" stroke="#fff" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round">
        {g.path}
      </svg>
    </span>
  )
}

/** A grid of symbols to choose from (iOS-style, selected one gets a ring). */
export function IconPicker({ value, onChange, label }: { value: string; onChange: (k: string) => void; label: (k: string) => string }) {
  return (
    <div className="grid grid-cols-8 gap-y-3 gap-x-1 px-3 py-3">
      {PICKABLE_ICONS.map(k => (
        <button
          key={k}
          type="button"
          aria-label={label(k)}
          aria-pressed={value === k}
          onClick={() => onChange(k)}
          className="flex items-center justify-center h-11 rounded-xl active:scale-95 transition-transform"
          style={value === k ? { boxShadow: '0 0 0 2.5px var(--surface, #fff), 0 0 0 4.5px #0A84FF' } : undefined}
        >
          <ProcessIcon kind={k} size={34} />
        </button>
      ))}
    </div>
  )
}
