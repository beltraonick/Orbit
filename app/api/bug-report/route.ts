import { getCurrentUser, getImpersonatorToken } from '@/lib/auth/session'
import { createServiceRoleClient } from '@/lib/supabase/service-role'
import { notifyOwners } from '@/lib/push'

// "Report a problem": saves what the user wrote + a screenshot, and emails the
// team when RESEND_API_KEY and BUG_REPORT_TO are set in Vercel.
// Never touches any company data — it only adds a row to bug_reports.

const MAX_SHOT = 1_500_000 // ~1.5 MB data URL

export async function POST(req: Request) {
  const user = getCurrentUser()
  if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await req.json().catch(() => null) as {
    message?: string; screenshot?: string; path?: string; version?: string
  } | null
  const message = body?.message?.trim().slice(0, 4000)
  if (!message) return Response.json({ error: 'Please write what happened.' }, { status: 400 })
  const shot = typeof body?.screenshot === 'string' && body.screenshot.startsWith('data:image/') && body.screenshot.length <= MAX_SHOT
    ? body.screenshot : null
  const path = (body?.path ?? '').slice(0, 300)
  const version = (body?.version ?? '').slice(0, 60)
  const ua = (req.headers.get('user-agent') ?? '').slice(0, 400)

  const supabase = createServiceRoleClient()
  // Abuse guard: at most 15 reports per person per hour.
  const since = new Date(Date.now() - 60 * 60 * 1000).toISOString()
  const { count: recent } = await supabase.from('bug_reports').select('id', { count: 'exact', head: true }).eq('profile_id', user.id).gte('created_at', since)
  if ((recent ?? 0) >= 15) return Response.json({ error: 'Too many reports. Try again later.' }, { status: 429 })
  const { error } = await supabase.from('bug_reports').insert({
    company_id: user.company_id ?? null,
    profile_id: user.id,
    user_name: user.full_name,
    user_email: user.email,
    role: getImpersonatorToken() ? `${user.role} (viewed by owner)` : user.role,
    path,
    app_version: version,
    user_agent: ua,
    message,
    screenshot: shot,
  })
  if (error) {
    console.error('[bug-report] insert failed', error.message)
    return Response.json({ error: 'Could not send. Please try again.' }, { status: 500 })
  }

  // Notification on the platform owners' phones.
  await notifyOwners({
    title: 'New problem reported',
    body: `${user.full_name}: ${message.slice(0, 120)}`,
    url: '/owner/bugs',
  }).catch(() => {})

  const to = process.env.BUG_REPORT_TO
  if (process.env.RESEND_API_KEY && to) {
    try {
      let companyName = ''
      if (user.company_id) {
        const { data } = await supabase.from('companies').select('name').eq('id', user.company_id).maybeSingle()
        companyName = (data?.name as string | undefined) ?? ''
      }
      const { Resend } = await import('resend')
      const attachments = shot
        ? [{ filename: 'screenshot.jpg', content: shot.split(',')[1] ?? '' }]
        : undefined
      await new Resend(process.env.RESEND_API_KEY).emails.send({
        from: process.env.PASSWORD_RESET_FROM ?? 'Orbit Constructions <onboarding@resend.dev>',
        to,
        subject: `Bug report — ${companyName || 'no company'} — ${path || '/'}`,
        text: [
          `Message: ${message}`,
          '',
          `User: ${user.full_name} <${user.email}> (${user.role})`,
          `Company: ${companyName || '—'}`,
          `Screen: ${path || '—'}`,
          `Version: ${version || '—'}`,
          `Device: ${ua || '—'}`,
        ].join('\n'),
        attachments,
      })
    } catch (err) {
      // The report is saved either way; the owner panel lists it.
      console.error('[bug-report] email failed', err instanceof Error ? err.message : err)
    }
  }

  return Response.json({ ok: true })
}
