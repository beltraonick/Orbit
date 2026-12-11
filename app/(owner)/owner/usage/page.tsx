import Link from 'next/link'
import { redirect } from 'next/navigation'
import { getCurrentUser } from '@/lib/auth/session'
import { createServiceRoleClient } from '@/lib/supabase/service-role'
import { Card } from '@/components/ui/Card'

export const dynamic = 'force-dynamic'

// Owner only: which screens people open most (last 30 days) and the latest
// questions asked to Orbit AI. Read-only; nothing is changed.

const L = {
  en: { title: 'App usage', sub: 'Last 30 days. Screen names only, no company data.', screens: 'Most used screens', views: 'views', byRole: 'By type of user', byCompany: 'By company', ai: 'Latest questions to Orbit AI', none: 'No data yet.', missing: 'Run migration 059 in Supabase to start counting screens.', back: '← Dashboard', total: 'Total screens opened' },
  pt: { title: 'Uso do app', sub: 'Últimos 30 dias. Só o nome das telas, sem dados das empresas.', screens: 'Telas mais usadas', views: 'aberturas', byRole: 'Por tipo de usuário', byCompany: 'Por empresa', ai: 'Últimas perguntas para o Orbit AI', none: 'Ainda sem dados.', missing: 'Rode a migração 059 no Supabase para começar a contar as telas.', back: '← Painel', total: 'Telas abertas no total' },
  es: { title: 'Uso de la app', sub: 'Últimos 30 días. Solo el nombre de las pantallas, sin datos de las empresas.', screens: 'Pantallas más usadas', views: 'aperturas', byRole: 'Por tipo de usuario', byCompany: 'Por empresa', ai: 'Últimas preguntas a Orbit AI', none: 'Aún no hay datos.', missing: 'Ejecuta la migración 059 en Supabase para empezar a contar pantallas.', back: '← Panel', total: 'Pantallas abiertas en total' },
}

const ROLE: Record<string, string> = { admin: 'Company / Empresa', employee: 'Employee / Funcionário', client: 'Client / Cliente' }

function Bars({ rows, total, unit }: { rows: [string, number][]; total: number; unit: string }) {
  return (
    <div className="space-y-2">
      {rows.map(([k, n]) => {
        const pct = total ? (n / total) * 100 : 0
        return (
          <div key={k}>
            <div className="flex justify-between text-xs mb-1">
              <span className="text-primary truncate pr-2">{k}</span>
              <span className="text-secondary tabular-nums flex-shrink-0">{pct.toFixed(1)}% · {n} {unit}</span>
            </div>
            <div className="h-1.5 rounded-full bg-surface-elevated overflow-hidden">
              <div className="h-full bg-brand" style={{ width: `${pct}%` }} />
            </div>
          </div>
        )
      })}
    </div>
  )
}

function count(list: string[]): [string, number][] {
  const m = new Map<string, number>()
  for (const k of list) m.set(k, (m.get(k) ?? 0) + 1)
  return Array.from(m.entries()).sort((a, b) => b[1] - a[1])
}

export default async function OwnerUsagePage() {
  const user = getCurrentUser()
  if (!user || user.role !== 'owner') redirect('/login')
  const l = L[(user.language as keyof typeof L) ?? 'en'] ?? L.en
  const supabase = createServiceRoleClient()
  const since = new Date(Date.now() - 30 * 86400_000).toISOString()

  const { data: views, error } = await supabase
    .from('page_views').select('path, role, company_id').gte('created_at', since).limit(50000)
  const rows = (views ?? []) as { path: string; role: string | null; company_id: string | null }[]

  const { data: cs } = await supabase.from('companies').select('id, name')
  const names: Record<string, string> = {}
  for (const c of cs ?? []) names[c.id as string] = c.name as string

  const { data: q } = await supabase
    .from('ai_messages')
    .select('content, created_at, conversation:conversation_id(company_id)')
    .eq('role', 'user')
    .order('created_at', { ascending: false })
    .limit(50)
  const questions = (q ?? []) as unknown as { content: string; created_at: string; conversation: { company_id: string } | null }[]

  const total = rows.length
  return (
    <div className="p-4 md:p-8 max-w-4xl space-y-4">
      <div>
        <Link href="/owner/dashboard" className="text-xs text-secondary hover:text-primary">{l.back}</Link>
        <h1 className="text-xl md:text-2xl font-bold text-primary tracking-tight mt-2">{l.title}</h1>
        <p className="text-sm text-secondary mt-1">{l.sub}</p>
      </div>
      {error ? <Card><p className="text-sm text-amber">{l.missing}</p></Card> : (
        <>
          <Card><p className="text-xs text-secondary uppercase tracking-wide mb-1">{l.total}</p><p className="text-2xl font-bold text-primary">{total}</p></Card>
          <Card>
            <p className="text-sm font-semibold text-primary mb-3">{l.screens}</p>
            {total ? <Bars rows={count(rows.map(r => r.path)).slice(0, 25)} total={total} unit={l.views} /> : <p className="text-sm text-secondary">{l.none}</p>}
          </Card>
          <div className="grid md:grid-cols-2 gap-4">
            <Card>
              <p className="text-sm font-semibold text-primary mb-3">{l.byRole}</p>
              {total ? <Bars rows={count(rows.map(r => ROLE[r.role ?? ''] ?? (r.role ?? '—')))} total={total} unit={l.views} /> : <p className="text-sm text-secondary">{l.none}</p>}
            </Card>
            <Card>
              <p className="text-sm font-semibold text-primary mb-3">{l.byCompany}</p>
              {total ? <Bars rows={count(rows.map(r => (r.company_id && names[r.company_id]) || '—')).slice(0, 15)} total={total} unit={l.views} /> : <p className="text-sm text-secondary">{l.none}</p>}
            </Card>
          </div>
        </>
      )}
      <Card>
        <p className="text-sm font-semibold text-primary mb-3">{l.ai}</p>
        {questions.length === 0 ? <p className="text-sm text-secondary">{l.none}</p> : (
          <div className="divide-y divide-[var(--border)]">
            {questions.map((m, i) => (
              <div key={i} className="py-2.5">
                <p className="text-sm text-primary">{m.content}</p>
                <p className="text-[11px] text-tertiary mt-0.5">{(m.conversation?.company_id && names[m.conversation.company_id]) || '—'} · {new Date(m.created_at).toLocaleString('en-US', { timeZone: 'America/New_York' })}</p>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  )
}
