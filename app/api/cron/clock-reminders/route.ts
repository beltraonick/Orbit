import { companiesWithReminders, runClockReminders } from '@/lib/notifications/server'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

// Every few minutes (Supabase pg_cron calls it with the CRON_SECRET): creates the clock-in / clock-out reminders that are due now and
// sends them to the phones. Each reminder goes out at most once per person
// per day, so running it often is harmless. Only companies with
// ORBIT_CLOCK_REMINDERS on are touched.
export async function GET(req: Request) {
  if (!process.env.CRON_SECRET || req.headers.get('authorization') !== `Bearer ${process.env.CRON_SECRET}`) {
    return new Response('Unauthorized', { status: 401 })
  }
  let created = 0
  const ids = await companiesWithReminders()
  for (const id of ids) {
    try { created += (await runClockReminders(id)).created } catch (err) { console.error('[clock-reminders]', id, err) }
  }
  return Response.json({ ok: true, companies: ids.length, created })
}
