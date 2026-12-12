import Link from 'next/link'
import { redirect } from 'next/navigation'
import { getCurrentUser } from '@/lib/auth/session'
import { ownerListProcesses } from '@/app/actions/ownerProcesses'
import { PromoteButton, RemoveStandardButton } from './PromoteButton'

export const dynamic = 'force-dynamic'

const L = {
  en: { back: '← Dashboard', title: 'Company processes', sub: 'Processes companies saved, most used first. Only what you approve here becomes Orbit Standard; the company keeps its own.', used: 'used {n}×', promote: 'Make standard', ask: 'Name for everyone (no company name):', std: 'Orbit Standard (added by you)', remove: 'Remove', removeAsk: 'Remove this from Orbit Standard? Companies that copied it keep their copy.', none: 'No company processes yet.', missing: 'Run migration 064 in Supabase to turn this on.', steps: '{n} steps', per: '{n} steps per {u}' },
  pt: { back: '← Painel', title: 'Processos das empresas', sub: 'Processos que as empresas salvaram, os mais usados primeiro. Só vira Padrão Orbit o que você aprovar aqui; a empresa continua com o dela.', used: 'usado {n}×', promote: 'Tornar padrão', ask: 'Nome para todos (sem o nome da empresa):', std: 'Padrão Orbit (adicionados por você)', remove: 'Remover', removeAsk: 'Tirar do Padrão Orbit? As empresas que copiaram continuam com a cópia.', none: 'Nenhum processo de empresa ainda.', missing: 'Rode a migração 064 no Supabase para ativar.', steps: '{n} etapas', per: '{n} etapas por {u}' },
  es: { back: '← Panel', title: 'Procesos de las empresas', sub: 'Procesos que las empresas guardaron, los más usados primero. Solo es Estándar Orbit lo que apruebes aquí; la empresa conserva el suyo.', used: 'usado {n}×', promote: 'Hacer estándar', ask: 'Nombre para todos (sin el nombre de la empresa):', std: 'Estándar Orbit (agregados por ti)', remove: 'Quitar', removeAsk: '¿Quitar del Estándar Orbit? Las empresas que lo copiaron conservan su copia.', none: 'Aún no hay procesos de empresas.', missing: 'Ejecuta la migración 064 en Supabase para activarlo.', steps: '{n} pasos', per: '{n} pasos por {u}' },
}

export default async function OwnerProcessesPage() {
  const user = getCurrentUser()
  if (!user || user.role !== 'owner') redirect('/login')
  const lang = (['en', 'pt', 'es'].includes(user.language) ? user.language : 'en') as 'en' | 'pt' | 'es'
  const l = L[lang]
  const { rows, standard, missing } = await ownerListProcesses()
  const sub = (r: { steps: number; unitLabel: string | null }) => (r.unitLabel ? l.per.replace('{n}', String(r.steps)).replace('{u}', r.unitLabel.toLowerCase()) : l.steps.replace('{n}', String(r.steps)))

  return (
    <div className="max-w-2xl mx-auto p-4 md:p-8 pb-24 space-y-5">
      <Link href="/owner/dashboard" className="text-sm text-brand">{l.back}</Link>
      <div>
        <h1 className="text-[28px] font-extrabold tracking-tight text-primary">{l.title}</h1>
        <p className="text-[15px] text-secondary mt-1">{l.sub}</p>
      </div>
      {missing && <p className="text-sm text-amber">{l.missing}</p>}
      <div className="bg-surface rounded-2xl overflow-hidden divide-y divide-[var(--border)]">
        {rows.length === 0 && <p className="px-4 py-4 text-[15px] text-secondary">{l.none}</p>}
        {rows.map(r => (
          <div key={r.id} className="flex items-center gap-3 px-4 py-3">
            <div className="flex-1 min-w-0">
              <p className="text-[16px] text-primary truncate">{r.name}</p>
              <p className="text-[13px] text-secondary truncate">{r.companyName} · {sub(r)} · {l.used.replace('{n}', String(r.usage))}</p>
            </div>
            <PromoteButton id={r.id} name={r.name} label={l.promote} ask={l.ask} />
          </div>
        ))}
      </div>
      {standard.length > 0 && (
        <div>
          <p className="px-4 pb-1.5 text-[13px] uppercase tracking-wide text-secondary">{l.std}</p>
          <div className="bg-surface rounded-2xl overflow-hidden divide-y divide-[var(--border)]">
            {standard.map(r => (
              <div key={r.id} className="flex items-center gap-3 px-4 py-3">
                <div className="flex-1 min-w-0"><p className="text-[16px] text-primary truncate">{r.name}</p><p className="text-[13px] text-secondary">{sub(r)}</p></div>
                <RemoveStandardButton id={r.id} label={l.remove} ask={l.removeAsk} />
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
