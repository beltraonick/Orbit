// Processes: reusable ways of building a job. A process is
//   - steps done in each unit (room, apartment…) — or, with no unit, the
//     steps of the whole job,
//   - fixed areas done once (lobby, corridors…).
// Turning a process into a project creates one task per unit with the steps
// as its checklist (or one task per step when there is no unit), plus one
// task per fixed area.
//
// The built-in Orbit Standard list lives here, in three languages. Companies
// copy one and keep their own version (table `processes`, migration 064).

export type Lang = 'en' | 'pt' | 'es'
type L = { en: string; pt: string; es: string }

export type ProcessCategory = 'hotel' | 'residential' | 'finishing' | 'other'

export interface ProcessData {
  id: string
  name: string
  category: ProcessCategory
  unitLabel: string | null
  /** Symbol key (components/processes/ProcessIcon). Empty = automatic. */
  icon?: string | null
  steps: string[]
  fixedItems: string[]
  isStandard: boolean
  builtin?: boolean
  usageCount?: number
  updatedAt?: string
}

interface BuiltinProcess {
  id: string
  category: ProcessCategory
  name: L
  unit: L | null
  steps: L[]
  fixed: L[]
}

const l = (en: string, pt: string, es: string): L => ({ en, pt, es })

export const BUILTIN_PROCESSES: BuiltinProcess[] = [
  {
    id: 'orbit:hotel-renovation',
    category: 'hotel',
    name: l('Hotel renovation', 'Reforma de hotel', 'Remodelación de hotel'),
    unit: l('Room', 'Quarto', 'Habitación'),
    steps: [
      l('Protection & demolition', 'Proteção e demolição', 'Protección y demolición'),
      l('Drywall & repairs', 'Drywall e reparos', 'Drywall y reparaciones'),
      l('Paint', 'Pintura', 'Pintura'),
      l('Flooring', 'Piso', 'Piso'),
      l('Bathroom', 'Banheiro', 'Baño'),
      l('Finishes & fixtures', 'Acabamento', 'Acabados'),
      l('Final inspection', 'Vistoria final', 'Inspección final'),
    ],
    fixed: [
      l('Lobby', 'Lobby', 'Lobby'),
      l('Corridors', 'Corredores', 'Pasillos'),
      l('Elevators', 'Elevadores', 'Elevadores'),
      l('Stairwells', 'Escadas', 'Escaleras'),
      l('Breakfast area', 'Café da manhã', 'Área de desayuno'),
      l('Fitness room', 'Academia', 'Gimnasio'),
      l('Pool area', 'Piscina', 'Piscina'),
      l('Laundry', 'Lavanderia', 'Lavandería'),
    ],
  },
  {
    id: 'orbit:hotel-carpet',
    category: 'hotel',
    name: l('Carpet replacement', 'Troca de carpete', 'Cambio de alfombra'),
    unit: l('Room', 'Quarto', 'Habitación'),
    steps: [
      l('Remove old carpet', 'Retirar carpete antigo', 'Retirar alfombra vieja'),
      l('Prep the floor', 'Preparar o piso', 'Preparar el piso'),
      l('Install new carpet', 'Instalar carpete novo', 'Instalar alfombra nueva'),
    ],
    fixed: [l('Corridors', 'Corredores', 'Pasillos')],
  },
  {
    id: 'orbit:apartment-building',
    category: 'residential',
    name: l('Apartment building', 'Prédio de apartamentos', 'Edificio de apartamentos'),
    unit: l('Apartment', 'Apartamento', 'Apartamento'),
    steps: [
      l('Demolition', 'Demolição', 'Demolición'),
      l('Framing', 'Estrutura', 'Estructura'),
      l('Electrical rough-in', 'Elétrica (tubulação)', 'Eléctrica (canalización)'),
      l('Plumbing rough-in', 'Hidráulica (tubulação)', 'Plomería (canalización)'),
      l('Drywall', 'Drywall', 'Drywall'),
      l('Paint', 'Pintura', 'Pintura'),
      l('Flooring', 'Piso', 'Piso'),
      l('Kitchen & bath fixtures', 'Cozinha e banheiro', 'Cocina y baño'),
      l('Final inspection', 'Vistoria final', 'Inspección final'),
    ],
    fixed: [
      l('Lobby', 'Lobby', 'Lobby'),
      l('Hallways', 'Corredores', 'Pasillos'),
      l('Stairwells', 'Escadas', 'Escaleras'),
      l('Parking', 'Estacionamento', 'Estacionamiento'),
      l('Exterior', 'Área externa', 'Exterior'),
    ],
  },
  {
    id: 'orbit:house',
    category: 'residential',
    name: l('Full house', 'Casa completa', 'Casa completa'),
    unit: null,
    steps: [
      l('Site prep', 'Preparação do terreno', 'Preparación del terreno'),
      l('Foundation', 'Fundação', 'Cimentación'),
      l('Framing', 'Estrutura', 'Estructura'),
      l('Roofing', 'Telhado', 'Techo'),
      l('Windows & doors', 'Janelas e portas', 'Ventanas y puertas'),
      l('Electrical', 'Elétrica', 'Eléctrica'),
      l('Plumbing', 'Hidráulica', 'Plomería'),
      l('HVAC', 'Ar-condicionado', 'Climatización'),
      l('Insulation', 'Isolamento', 'Aislamiento'),
      l('Drywall', 'Drywall', 'Drywall'),
      l('Paint & finishes', 'Pintura e acabamento', 'Pintura y acabados'),
      l('Final inspection', 'Vistoria final', 'Inspección final'),
    ],
    fixed: [],
  },
  {
    id: 'orbit:bathroom',
    category: 'residential',
    name: l('Bathroom', 'Banheiro', 'Baño'),
    unit: null,
    steps: [
      l('Demolition', 'Demolição', 'Demolición'),
      l('Plumbing', 'Hidráulica', 'Plomería'),
      l('Waterproofing', 'Impermeabilização', 'Impermeabilización'),
      l('Tile', 'Revestimento', 'Revestimiento'),
      l('Fixtures', 'Louças e metais', 'Sanitarios y grifería'),
      l('Final cleaning', 'Limpeza final', 'Limpieza final'),
    ],
    fixed: [],
  },
  {
    id: 'orbit:interior-paint',
    category: 'finishing',
    name: l('Interior paint', 'Pintura interna', 'Pintura interior'),
    unit: l('Room', 'Cômodo', 'Habitación'),
    steps: [
      l('Protect & mask', 'Proteger e isolar', 'Proteger y enmascarar'),
      l('Patch & sand', 'Massa e lixa', 'Resanar y lijar'),
      l('Prime', 'Fundo', 'Imprimación'),
      l('Paint', 'Pintura', 'Pintura'),
      l('Touch-ups', 'Retoques', 'Retoques'),
    ],
    fixed: [],
  },
]

export function builtinProcesses(lang: Lang): ProcessData[] {
  return BUILTIN_PROCESSES.map(p => ({
    id: p.id,
    name: p.name[lang],
    category: p.category,
    unitLabel: p.unit ? p.unit[lang] : null,
    steps: p.steps.map(s => s[lang]),
    fixedItems: p.fixed.map(s => s[lang]),
    isStandard: true,
    builtin: true,
  }))
}

// ── Units ────────────────────────────────────────────────────────────────────

export type UnitMode = 'sequence' | 'floors' | 'list'

export interface UnitSpec {
  mode: UnitMode
  from?: number
  to?: number
  floors?: number
  perFloor?: number
  firstFloor?: number
  list?: string
}

export interface Unit { label: string; floor: string | null }

export const MAX_UNITS = 1000
export const MAX_TASKS = 1500

export function expandUnits(spec: UnitSpec): Unit[] {
  const out: Unit[] = []
  if (spec.mode === 'sequence') {
    const from = Math.floor(Number(spec.from) || 0)
    const to = Math.floor(Number(spec.to) || 0)
    if (to < from) return []
    for (let n = from; n <= to && out.length < MAX_UNITS; n++) {
      const s = String(n)
      out.push({ label: s, floor: s.length >= 3 ? s.slice(0, s.length - 2) : null })
    }
  } else if (spec.mode === 'floors') {
    const floors = Math.floor(Number(spec.floors) || 0)
    const per = Math.floor(Number(spec.perFloor) || 0)
    const first = Math.floor(Number(spec.firstFloor) || 1)
    for (let f = first; f < first + floors; f++) {
      for (let i = 1; i <= per && out.length < MAX_UNITS; i++) {
        out.push({ label: String(f * 100 + i), floor: String(f) })
      }
    }
  } else {
    const parts = (spec.list ?? '').split(/[\n,;]+/).map(s => s.trim()).filter(Boolean)
    for (const p of parts) {
      // "101-120" ranges inside a list
      const m = p.match(/^(\d+)\s*[-–]\s*(\d+)$/)
      if (m) {
        for (let n = Number(m[1]); n <= Number(m[2]) && out.length < MAX_UNITS; n++) {
          const s = String(n)
          out.push({ label: s, floor: s.length >= 3 ? s.slice(0, s.length - 2) : null })
        }
      } else if (out.length < MAX_UNITS) {
        out.push({ label: p, floor: null })
      }
    }
  }
  return out
}

export function describeUnits(units: Unit[]): string {
  if (units.length === 0) return ''
  if (units.length <= 3) return units.map(u => u.label).join(', ')
  return `${units[0].label} … ${units[units.length - 1].label}`
}

export function countTasks(unitLabel: string | null, units: number, steps: number, fixed: number) {
  return (unitLabel ? units : steps) + fixed
}
