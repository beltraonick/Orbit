-- 068: Each company chooses which clock reminders it wants (Settings ›
-- Clock reminders). All on by default — same behavior as today. A company
-- whose clock-out closes by itself (auto clock-out) can turn the clock-out
-- reminder off and keep the "entries closed automatically" alert.
-- ADDITIVE ONLY; safe to re-run.
-- Rollback:
--   ALTER TABLE company_document_settings DROP COLUMN IF EXISTS reminder_clock_in,
--     DROP COLUMN IF EXISTS reminder_clock_out, DROP COLUMN IF EXISTS reminder_missed,
--     DROP COLUMN IF EXISTS reminder_before_close, DROP COLUMN IF EXISTS reminder_auto_closed;

ALTER TABLE company_document_settings ADD COLUMN IF NOT EXISTS reminder_clock_in     boolean NOT NULL DEFAULT true;
ALTER TABLE company_document_settings ADD COLUMN IF NOT EXISTS reminder_clock_out    boolean NOT NULL DEFAULT true;
ALTER TABLE company_document_settings ADD COLUMN IF NOT EXISTS reminder_missed       boolean NOT NULL DEFAULT true;
ALTER TABLE company_document_settings ADD COLUMN IF NOT EXISTS reminder_before_close boolean NOT NULL DEFAULT true;
ALTER TABLE company_document_settings ADD COLUMN IF NOT EXISTS reminder_auto_closed  boolean NOT NULL DEFAULT true;

NOTIFY pgrst, 'reload schema';
