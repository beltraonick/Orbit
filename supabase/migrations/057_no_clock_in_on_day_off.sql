-- 057: A day off locks clock-in (requested by CAA).
--
-- When a person is off on a date — a schedule_overrides row with is_off =
-- true, or one of their fixed weekly days off (profiles.weekly_days_off)
-- without an override saying they work that day — nobody but an admin can
-- create a time entry for them on that date: not the employee (online or
-- from the offline queue later), not a supervisor clocking in the crew.
-- An admin can still add an entry manually (Time → Add Entry), and marking
-- "works this day" (schedule_overrides is_off = false) unlocks that one day.
--
-- The date is the company's local date (company_document_settings.timezone,
-- default America/New_York) of the entry's clock_in. Workers without an app
-- account (worker_id) have no schedule and are not affected. Service-role
-- writes (server tools, auto clock-out) are not affected.
--
-- ADDITIVE: one function + one trigger. Safe to run multiple times.
-- Rollback: DROP TRIGGER orbit_guard_day_off ON time_entries;

CREATE OR REPLACE FUNCTION orbit_is_day_off(emp uuid, cid uuid, at timestamptz)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  WITH d AS (
    SELECT (at AT TIME ZONE coalesce(
      (SELECT timezone FROM company_document_settings WHERE company_id = cid LIMIT 1),
      'America/New_York'))::date AS day
  )
  SELECT coalesce(
    (SELECT so.is_off FROM schedule_overrides so, d WHERE so.employee_id = emp AND so.date = d.day LIMIT 1),
    (SELECT extract(dow FROM d.day)::smallint = ANY (coalesce(p.weekly_days_off, '{}'))
       FROM profiles p, d WHERE p.id = emp),
    false
  )
$$;

GRANT EXECUTE ON FUNCTION orbit_is_day_off(uuid, uuid, timestamptz) TO authenticated;

CREATE OR REPLACE FUNCTION orbit_guard_day_off()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF current_user <> 'authenticated' THEN RETURN NEW; END IF;
  IF orbit_jwt_role() = 'admin' THEN RETURN NEW; END IF;
  IF NEW.employee_id IS NULL OR NEW.company_id IS NULL OR NEW.clock_in IS NULL THEN RETURN NEW; END IF;
  IF orbit_is_day_off(NEW.employee_id, NEW.company_id, NEW.clock_in) THEN
    RAISE EXCEPTION 'DAY_OFF' USING ERRCODE = '42501',
      HINT = 'This person is off on this day. An admin can unlock the day in Days Off.';
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS orbit_guard_day_off ON time_entries;
CREATE TRIGGER orbit_guard_day_off
  BEFORE INSERT ON time_entries
  FOR EACH ROW EXECUTE FUNCTION orbit_guard_day_off();

NOTIFY pgrst, 'reload schema';

-- "Don't pay" reason: when an admin marks an entry as not paid
-- (approval_status = 'rejected'), the reason is kept here so it can be checked later.
ALTER TABLE time_entries ADD COLUMN IF NOT EXISTS unpaid_reason text;
-- Rollback: ALTER TABLE time_entries DROP COLUMN unpaid_reason;
NOTIFY pgrst, 'reload schema';
