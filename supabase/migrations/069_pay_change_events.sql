-- 069: Tell employees when their pay changes, so they check it (and approve
-- again if they already had).
--
-- ADDITIVE ONLY. Nothing in pay, hours or approvals is changed by this file.
--
-- pay_change_events: one small row each time a day, a manual amount
-- (daily / bonus / correction) or a reimbursement of an employee is added,
-- changed or removed BY SOMEONE ELSE (the employee clocking in/out
-- themselves is not recorded). The clock-reminder scheduler reads these rows,
-- and if the change falls inside the pay period that is waiting for approval,
-- sends the employee a notice; then it marks the row processed.
--
-- The triggers only INSERT into pay_change_events. Any error inside them is
-- swallowed, so they can never block or undo the original save.
--
-- Rollback:
--   DROP TRIGGER IF EXISTS orbit_pay_change_te ON time_entries;
--   DROP TRIGGER IF EXISTS orbit_pay_change_mc ON manual_compensations;
--   DROP TRIGGER IF EXISTS orbit_pay_change_ex ON expenses;
--   DROP FUNCTION IF EXISTS orbit_record_pay_change();
--   DROP TABLE IF EXISTS pay_change_events;

CREATE TABLE IF NOT EXISTS pay_change_events (
  id            bigserial PRIMARY KEY,
  company_id    uuid NOT NULL,
  employee_id   uuid NOT NULL,
  day           date NOT NULL,          -- the work/pay day that changed
  source        text NOT NULL,          -- time_entry | manual | reimbursement
  action        text NOT NULL,          -- INSERT | UPDATE | DELETE
  created_at    timestamptz NOT NULL DEFAULT now(),
  processed_at  timestamptz
);
CREATE INDEX IF NOT EXISTS idx_pay_change_events_open ON pay_change_events(created_at) WHERE processed_at IS NULL;
ALTER TABLE pay_change_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON pay_change_events FROM anon;
REVOKE ALL ON pay_change_events FROM authenticated;
GRANT ALL ON pay_change_events TO service_role;
GRANT USAGE, SELECT ON SEQUENCE pay_change_events_id_seq TO service_role;

CREATE OR REPLACE FUNCTION orbit_record_pay_change()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  r        record;
  emp      uuid;
  d        date;
  src      text;
  who      text;
BEGIN
  BEGIN
    IF TG_OP = 'DELETE' THEN r := OLD; ELSE r := NEW; END IF;
    -- Who is saving (signed-in app user); empty for server/system writes.
    who := nullif(current_setting('request.jwt.claims', true), '')::json->>'sub';

    IF TG_TABLE_NAME = 'time_entries' THEN
      emp := r.employee_id; d := (r.clock_in AT TIME ZONE 'UTC')::date; src := 'time_entry';
      -- Only real pay changes: skip updates that don't touch times/day type.
      IF TG_OP = 'UPDATE' AND NEW.clock_in IS NOT DISTINCT FROM OLD.clock_in
         AND NEW.clock_out IS NOT DISTINCT FROM OLD.clock_out
         AND NEW.is_full_day IS NOT DISTINCT FROM OLD.is_full_day THEN
        RETURN NULL;
      END IF;
      -- The system's own automatic clock-out (no signed-in user) is not a change by the company.
      IF TG_OP = 'UPDATE' AND who IS NULL AND OLD.clock_out IS NULL THEN RETURN NULL; END IF;
    ELSIF TG_TABLE_NAME = 'manual_compensations' THEN
      IF r.person_type <> 'employee' THEN RETURN NULL; END IF;
      emp := r.person_id; d := r.compensation_date; src := 'manual';
    ELSIF TG_TABLE_NAME = 'expenses' THEN
      IF r.expense_type <> 'reimbursement' THEN RETURN NULL; END IF;
      -- Only when it is (or was) approved — that is when it is part of the pay.
      IF NOT (r.status = 'approved' OR (TG_OP = 'UPDATE' AND OLD.status = 'approved')) THEN RETURN NULL; END IF;
      emp := r.submitted_by; d := r.expense_date; src := 'reimbursement';
    ELSE
      RETURN NULL;
    END IF;

    IF emp IS NULL THEN RETURN NULL; END IF;
    -- The employee's own change (clocking in/out, editing their own expense) is not news to them.
    IF who IS NOT NULL AND who = emp::text THEN RETURN NULL; END IF;

    INSERT INTO pay_change_events(company_id, employee_id, day, source, action)
    VALUES (r.company_id, emp, d, src, TG_OP);
  EXCEPTION WHEN OTHERS THEN
    -- Never block or undo the original save.
    NULL;
  END;
  RETURN NULL;
END $$;

REVOKE ALL ON FUNCTION orbit_record_pay_change() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS orbit_pay_change_te ON time_entries;
CREATE TRIGGER orbit_pay_change_te AFTER INSERT OR UPDATE OR DELETE ON time_entries
  FOR EACH ROW EXECUTE FUNCTION orbit_record_pay_change();

DROP TRIGGER IF EXISTS orbit_pay_change_mc ON manual_compensations;
CREATE TRIGGER orbit_pay_change_mc AFTER INSERT OR UPDATE OR DELETE ON manual_compensations
  FOR EACH ROW EXECUTE FUNCTION orbit_record_pay_change();

DROP TRIGGER IF EXISTS orbit_pay_change_ex ON expenses;
CREATE TRIGGER orbit_pay_change_ex AFTER INSERT OR UPDATE OR DELETE ON expenses
  FOR EACH ROW EXECUTE FUNCTION orbit_record_pay_change();

-- Company switches (Settings › Clock reminders → also pay notices). On by default.
ALTER TABLE company_document_settings ADD COLUMN IF NOT EXISTS notify_pay_ready   boolean NOT NULL DEFAULT true;
ALTER TABLE company_document_settings ADD COLUMN IF NOT EXISTS notify_pay_changed boolean NOT NULL DEFAULT true;

NOTIFY pgrst, 'reload schema';
