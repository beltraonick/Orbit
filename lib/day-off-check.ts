import type { SupabaseClient } from '@supabase/supabase-js'
import { isDayOff, normalizeWeeklyDaysOff } from '@/lib/schedule'

// "Day off = no clock-in": true when this person is off on `dateStr`
// (YYYY-MM-DD, company-local) — a schedule_overrides row for that date wins
// ("works this day" unlocks a fixed day off; "off" locks a work day),
// otherwise their fixed weekly days off. Same rule as the Days Off screen
// (lib/schedule.ts) and as the database guard (migration 057), which also
// blocks offline and supervisor clock-ins.
export async function isPersonOffOn(supabase: SupabaseClient, employeeId: string, dateStr: string): Promise<boolean> {
  const [{ data: profile }, { data: override }] = await Promise.all([
    supabase.from('profiles').select('weekly_days_off').eq('id', employeeId).maybeSingle(),
    supabase.from('schedule_overrides').select('is_off').eq('employee_id', employeeId).eq('date', dateStr).maybeSingle(),
  ])
  const weekly = normalizeWeeklyDaysOff((profile as { weekly_days_off?: unknown } | null)?.weekly_days_off)
  const ov = (override as { is_off?: boolean } | null)?.is_off
  return isDayOff(weekly, typeof ov === 'boolean' ? ov : undefined, dateStr)
}

/** Error text the database guard raises for a clock-in on a day off. */
export const DAY_OFF_ERROR = 'DAY_OFF'
