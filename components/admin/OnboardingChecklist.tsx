'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { useTranslation } from '@/lib/i18n/LocaleContext'
import type { OnboardingState } from '@/lib/onboarding'

// Dashboard "First steps" for a new company. Can be skipped at any time
// (remembered on this device). Disappears by itself once all steps are done.

const W = {
  en: {
    title: 'First steps', sub: 'Set up Orbit in a few minutes.', skip: 'Skip', of: (d: number, t: number) => `${d} of ${t} done`,
    settings: ['Set your work hours and time zone', 'When clock-in opens, end of day and pay period.'],
    employee: ['Add your first employee', 'Create their login — they clock in from their phone.'],
    project: ['Create your first job', 'Name and address of the job site.'],
    clock: ['First clock-in', 'Ask an employee to clock in, or clock someone in from Team Clock.'],
  },
  pt: {
    title: 'Primeiros passos', sub: 'Deixe o Orbit pronto em poucos minutos.', skip: 'Pular', of: (d: number, t: number) => `${d} de ${t} feitos`,
    settings: ['Configure o horário e o fuso da empresa', 'Horário de entrada, fim do dia e período de pagamento.'],
    employee: ['Cadastre seu primeiro funcionário', 'Crie o login dele — ele bate o ponto pelo celular.'],
    project: ['Crie sua primeira obra', 'Nome e endereço da obra.'],
    clock: ['Primeiro ponto batido', 'Peça para um funcionário bater o ponto, ou bata por ele no Ponto da Equipe.'],
  },
  es: {
    title: 'Primeros pasos', sub: 'Deja Orbit listo en pocos minutos.', skip: 'Omitir', of: (d: number, t: number) => `${d} de ${t} hechos`,
    settings: ['Configura el horario y la zona horaria', 'Hora de entrada, fin del día y período de pago.'],
    employee: ['Agrega tu primer empleado', 'Crea su acceso — marca desde su teléfono.'],
    project: ['Crea tu primera obra', 'Nombre y dirección de la obra.'],
    clock: ['Primera marcación', 'Pide a un empleado que marque, o márcalo tú desde Reloj del Equipo.'],
  },
}

const key = (companyId: string) => `orbit-onboarding-skipped:${companyId}`

export function OnboardingChecklist({ state }: { state: OnboardingState }) {
  const { locale } = useTranslation()
  const w = W[(locale === 'pt' || locale === 'es' ? locale : 'en') as 'en' | 'pt' | 'es']
  const [hidden, setHidden] = useState(true)
  useEffect(() => {
    let skipped = false
    try { skipped = localStorage.getItem(key(state.companyId)) === '1' } catch { /* ignore */ }
    setHidden(skipped)
  }, [state.companyId])
  if (hidden) return null
  const done = state.steps.filter(s => s.done).length
  const next = state.steps.find(s => !s.done)?.key

  return (
    <div className="mb-5 md:mb-6 rounded-card border border-brand/20 bg-brand/5 p-4 md:p-5" data-testid="onboarding">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-base font-bold text-primary">🚀 {w.title}</p>
          <p className="text-xs text-secondary mt-0.5">{w.sub} · {w.of(done, state.steps.length)}</p>
        </div>
        <button
          type="button"
          className="text-xs font-semibold text-secondary px-2 py-1 shrink-0"
          onClick={() => { try { localStorage.setItem(key(state.companyId), '1') } catch { /* ignore */ } setHidden(true) }}
          data-testid="onboarding-skip"
        >{w.skip}</button>
      </div>
      <div className="mt-3 h-1.5 rounded-full bg-surface-elevated overflow-hidden">
        <div className="h-full bg-brand" style={{ width: `${Math.round((done / state.steps.length) * 100)}%` }} />
      </div>
      <ol className="mt-3 space-y-2">
        {state.steps.map((s, i) => (
          <li key={s.key}>
            <Link
              href={s.href}
              className={`flex items-center gap-3 rounded-xl px-3 py-2.5 ${s.key === next ? 'bg-background border border-brand/30' : ''}`}
              data-testid={`onboarding-${s.key}`}
            >
              <span className={`w-7 h-7 shrink-0 rounded-full flex items-center justify-center text-xs font-bold ${s.done ? 'bg-green text-white' : 'bg-surface-elevated text-secondary'}`}>
                {s.done ? '✓' : i + 1}
              </span>
              <span className="min-w-0 flex-1">
                <span className={`block text-sm font-medium ${s.done ? 'text-tertiary line-through' : 'text-primary'}`}>{w[s.key][0]}</span>
                {!s.done && <span className="block text-xs text-secondary">{w[s.key][1]}</span>}
              </span>
              {!s.done && <span className="text-brand text-sm">›</span>}
            </Link>
          </li>
        ))}
      </ol>
    </div>
  )
}
