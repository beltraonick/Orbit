import { createServiceRoleClient } from '@/lib/supabase/service-role'
import { notifyProfiles } from '@/lib/push'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

// Daily: a friendly nudge to people who haven't opened Orbit for 7 days —
// sent once (only to those whose last visit was 7–8 days ago), in their
// language, to the devices where they turned notifications on.
// Cost: one small query a day.
const TEXT = {
  en: { title: 'We miss you! 👋', body: 'How are the jobs going? Open Orbit to catch up on your projects.' },
  pt: { title: 'Estamos com saudade! 👋', body: 'Como andam as obras? Abra o Orbit e veja como estão seus projetos.' },
  es: { title: '¡Te extrañamos! 👋', body: '¿Cómo van las obras? Abre Orbit y mira cómo van tus proyectos.' },
}

export async function GET(req: Request) {
  if (!process.env.CRON_SECRET || req.headers.get('authorization') !== `Bearer ${process.env.CRON_SECRET}`) {
    return new Response('Unauthorized', { status: 401 })
  }
  const now = Date.now()
  const from = new Date(now - 8 * 86400_000).toISOString()
  const to = new Date(now - 7 * 86400_000).toISOString()
  const { data, error } = await createServiceRoleClient()
    .from('profiles')
    .select('id, language')
    .in('role', ['admin', 'employee', 'client'])
    .eq('auth_status', 'approved')
    .neq('status', 'archived')
    .gte('last_login_at', from)
    .lt('last_login_at', to)
    .limit(2000)
  if (error) return Response.json({ ok: false, error: error.message }, { status: 500 })
  const sent = await notifyProfiles(data ?? [], lang => ({ ...TEXT[lang], url: '/' }))
  return Response.json({ ok: true, people: data?.length ?? 0, sent })
}
