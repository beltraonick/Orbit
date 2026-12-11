import Link from 'next/link'
import { redirect } from 'next/navigation'
import { getCurrentUser } from '@/lib/auth/session'
import { createServiceRoleClient } from '@/lib/supabase/service-role'
import { Card } from '@/components/ui/Card'
import { Badge } from '@/components/ui/Badge'
import { setBugReportStatus } from '@/app/actions/ownerBugReports'
import { EnablePushCard } from '@/components/owner/EnablePushCard'

export const dynamic = 'force-dynamic'

const L = {
  en: { title: 'Reported problems', sub: 'Sent with "Report a problem" (shake twice or the button), newest first.', none: 'No reports yet.', screen: 'Screen', version: 'Version', device: 'Device', seen: 'Mark seen', fixed: 'Mark fixed', reopen: 'Reopen', shot: 'Screenshot', missing: 'Run migration 059 in Supabase to turn this on.', back: '← Dashboard' },
  pt: { title: 'Problemas reportados', sub: 'Enviados pelo "Reportar problema" (chacoalhar 2x ou o botão), os mais novos primeiro.', none: 'Nenhum relato ainda.', screen: 'Tela', version: 'Versão', device: 'Aparelho', seen: 'Marcar visto', fixed: 'Marcar resolvido', reopen: 'Reabrir', shot: 'Print da tela', missing: 'Rode a migração 059 no Supabase para ativar.', back: '← Painel' },
  es: { title: 'Problemas reportados', sub: 'Enviados con "Reportar un problema" (agitar 2 veces o el botón), los más nuevos primero.', none: 'Aún no hay reportes.', screen: 'Pantalla', version: 'Versión', device: 'Dispositivo', seen: 'Marcar visto', fixed: 'Marcar resuelto', reopen: 'Reabrir', shot: 'Captura', missing: 'Ejecuta la migración 059 en Supabase para activarlo.', back: '← Panel' },
}

interface Report {
  id: string; created_at: string; company_id: string | null; user_name: string | null; user_email: string | null
  role: string | null; path: string | null; app_version: string | null; user_agent: string | null
  message: string; screenshot: string | null; status: 'new' | 'seen' | 'fixed'
}

export default async function OwnerBugsPage() {
  const user = getCurrentUser()
  if (!user || user.role !== 'owner') redirect('/login')
  const l = L[(user.language as keyof typeof L) ?? 'en'] ?? L.en
  const supabase = createServiceRoleClient()
  const { data, error } = await supabase.from('bug_reports').select('*').order('created_at', { ascending: false }).limit(100)
  const reports = (data ?? []) as Report[]
  const companyIds = Array.from(new Set(reports.map(r => r.company_id).filter(Boolean))) as string[]
  const names: Record<string, string> = {}
  if (companyIds.length) {
    const { data: cs } = await supabase.from('companies').select('id, name').in('id', companyIds)
    for (const c of cs ?? []) names[c.id as string] = c.name as string
  }

  return (
    <div className="p-4 md:p-8 max-w-4xl">
      <Link href="/owner/dashboard" className="text-xs text-secondary hover:text-primary">{l.back}</Link>
      <h1 className="text-xl md:text-2xl font-bold text-primary tracking-tight mt-2">{l.title}</h1>
      <p className="text-sm text-secondary mt-1 mb-6">{l.sub}</p>
      <EnablePushCard locale={user.language} />
      {error ? (
        <Card><p className="text-sm text-amber">{l.missing}</p></Card>
      ) : reports.length === 0 ? (
        <Card><p className="text-sm text-secondary">{l.none}</p></Card>
      ) : (
        <div className="space-y-3">
          {reports.map(r => (
            <Card key={r.id}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-primary">{r.user_name ?? '—'} <span className="font-normal text-secondary">· {r.role ?? ''}</span></p>
                  <p className="text-xs text-secondary">{(r.company_id && names[r.company_id]) || '—'} · {r.user_email ?? ''}</p>
                  <p className="text-xs text-tertiary mt-0.5">{new Date(r.created_at).toLocaleString('en-US', { timeZone: 'America/New_York' })}</p>
                </div>
                <Badge variant={r.status === 'fixed' ? 'green' : r.status === 'seen' ? 'gray' : 'red'}>{r.status}</Badge>
              </div>
              <p className="text-sm text-primary mt-3 whitespace-pre-wrap">{r.message}</p>
              <p className="text-xs text-tertiary mt-2">{l.screen}: {r.path || '—'} · {l.version}: {r.app_version || '—'}</p>
              <p className="text-[11px] text-tertiary truncate">{l.device}: {r.user_agent || '—'}</p>
              {r.screenshot && (
                <details className="mt-2">
                  <summary className="text-xs text-brand cursor-pointer">{l.shot}</summary>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img loading="lazy" decoding="async" src={r.screenshot} alt="" className="mt-2 max-h-[480px] rounded-input border border-[var(--border)]" />
                </details>
              )}
              <div className="flex gap-2 mt-3">
                {r.status !== 'seen' && r.status !== 'fixed' && (
                  <form action={async () => { 'use server'; await setBugReportStatus(r.id, 'seen') }}>
                    <button className="text-xs px-2.5 py-1.5 rounded-button border border-[var(--border)] text-secondary hover:text-primary">{l.seen}</button>
                  </form>
                )}
                {r.status !== 'fixed' ? (
                  <form action={async () => { 'use server'; await setBugReportStatus(r.id, 'fixed') }}>
                    <button className="text-xs px-2.5 py-1.5 rounded-button bg-green/10 text-green hover:bg-green/20">{l.fixed}</button>
                  </form>
                ) : (
                  <form action={async () => { 'use server'; await setBugReportStatus(r.id, 'new') }}>
                    <button className="text-xs px-2.5 py-1.5 rounded-button border border-[var(--border)] text-secondary hover:text-primary">{l.reopen}</button>
                  </form>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  )
}
