import Link from 'next/link'
import { redirect } from 'next/navigation'
import { getCurrentUser } from '@/lib/auth/session'
import { Card } from '@/components/ui/Card'
import { getOwnerSecurity } from '@/app/actions/ownerSecurity'
import { MfaSetup } from './MfaSetup'

export const dynamic = 'force-dynamic'

const L = {
  en: { back: '← Dashboard', title: 'Security', sub: 'Protection for the owner panel and a log of sensitive events.', mfa: 'Two-step verification', on: 'On — the owner login asks for the code from your authenticator app.', log: 'Security log', none: 'Nothing logged yet.', missing: 'Run migration 062 in Supabase to turn this on.', when: 'When', what: 'What', who: 'Who', where: 'IP' },
  pt: { back: '← Painel', title: 'Segurança', sub: 'Proteção do painel do dono e registro de eventos sensíveis.', mfa: 'Verificação em 2 etapas', on: 'Ligada — o login do dono pede o código do app autenticador.', log: 'Registro de segurança', none: 'Nada registrado ainda.', missing: 'Rode a migração 062 no Supabase para ativar.', when: 'Quando', what: 'O quê', who: 'Quem', where: 'IP' },
  es: { back: '← Panel', title: 'Seguridad', sub: 'Protección del panel del dueño y registro de eventos sensibles.', mfa: 'Verificación en 2 pasos', on: 'Activada — el inicio de sesión del dueño pide el código de la app autenticadora.', log: 'Registro de seguridad', none: 'Nada registrado aún.', missing: 'Ejecuta la migración 062 en Supabase para activarlo.', when: 'Cuándo', what: 'Qué', who: 'Quién', where: 'IP' },
}

const KIND: Record<string, Record<string, string>> = {
  owner_login: { en: 'Owner signed in', pt: 'Dono entrou', es: 'El dueño entró' },
  owner_password_ok_code_asked: { en: 'Password OK, code asked', pt: 'Senha certa, código pedido', es: 'Contraseña OK, código pedido' },
  owner_code_wrong: { en: 'Wrong code', pt: 'Código errado', es: 'Código incorrecto' },
  owner_mfa_enabled: { en: '2-step turned on', pt: '2 etapas ligada', es: '2 pasos activado' },
  impersonation_start: { en: 'Entered as a company', pt: 'Entrou como empresa', es: 'Entró como empresa' },
  owner_temp_password: { en: 'Temporary password generated', pt: 'Senha temporária gerada', es: 'Contraseña temporal generada' },
}

export default async function OwnerSecurityPage() {
  const user = getCurrentUser()
  if (!user || user.role !== 'owner') redirect('/login')
  const lang = (['en', 'pt', 'es'].includes(user.language) ? user.language : 'en') as 'en' | 'pt' | 'es'
  const l = L[lang]
  const res = await getOwnerSecurity()

  return (
    <div className="p-4 md:p-8 max-w-3xl space-y-5">
      <Link href="/owner/dashboard" className="text-xs text-secondary hover:text-primary">{l.back}</Link>
      <div>
        <h1 className="text-xl md:text-2xl font-bold text-primary tracking-tight">{l.title}</h1>
        <p className="text-sm text-secondary mt-1">{l.sub}</p>
      </div>
      {res.error ? (
        <Card className="p-4 text-sm text-amber">{l.missing}</Card>
      ) : (
        <>
          <Card className="p-4 space-y-3">
            <p className="text-sm font-semibold text-primary">{l.mfa}</p>
            {res.enabled ? <p className="text-sm text-green">✓ {l.on}</p> : <MfaSetup lang={lang} />}
          </Card>
          <Card className="p-0 overflow-hidden">
            <p className="text-sm font-semibold text-primary px-4 pt-4 pb-2">{l.log}</p>
            {(res.events ?? []).length === 0 ? (
              <p className="text-sm text-secondary px-4 pb-4">{l.none}</p>
            ) : (
              <ul className="divide-y divide-[var(--border)]">
                {(res.events ?? []).map(e => (
                  <li key={e.id} className="px-4 py-2.5 text-sm">
                    <div className="flex items-center justify-between gap-3">
                      <span className="font-medium text-primary">{KIND[e.kind]?.[lang] ?? e.kind}</span>
                      <span className="text-xs text-tertiary whitespace-nowrap">{new Date(e.created_at).toLocaleString(lang === 'pt' ? 'pt-BR' : lang === 'es' ? 'es-ES' : 'en-US')}</span>
                    </div>
                    <p className="text-xs text-secondary truncate">{[e.email, e.ip].filter(Boolean).join(' · ')}</p>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </>
      )}
    </div>
  )
}
