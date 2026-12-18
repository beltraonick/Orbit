import { runScheduledReminders } from '@/lib/notifications/server'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

// Called every 5 minutes by Supabase (pg_cron + pg_net) with the CRON_SECRET.
// Creates the clock-in / clock-out reminders that are due now, in each
// company's own time zone, and sends them to the phones. Safe to call any
// number of times: each reminder exists at most once per person per day, and
// two runs never work at the same time. Every run is written to
// notification_runs (audit log). Only companies with ORBIT_CLOCK_REMINDERS on
// are touched.
export async function GET(req: Request) {
  if (!process.env.CRON_SECRET || req.headers.get('authorization') !== `Bearer ${process.env.CRON_SECRET}`) {
    return new Response('Unauthorized', { status: 401 })
  }
  const result = await runScheduledReminders()
  if (result.errors.length) console.error('[clock-reminders]', result.errors)
  return Response.json({ ok: true, ...result })
}

export const POST = GET
