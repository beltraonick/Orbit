-- 067: Clock reminders that run on their own (no one needs to open the app).
--
-- What this adds (ADDITIVE ONLY — nothing existing is changed or removed):
--   1. notification_runs   — one row per scheduler run (audit log: when it
--                             ran, how many companies, reminders created,
--                             phone notifications sent / failed, errors).
--   2. notifications.*     — 5 new columns that record what happened to the
--                             phone notification of each reminder, so failed
--                             sends are retried (max 3 tries) and never sent
--                             twice.
--   3. orbit_try_lock()    — a small lock so two scheduler runs can never
--                             work at the same time.
--
-- Read and written only by the server (service role). Safe to re-run.
-- Rollback:
--   DROP FUNCTION IF EXISTS orbit_try_lock(text, int);
--   DROP FUNCTION IF EXISTS orbit_unlock(text);
--   DROP TABLE IF EXISTS scheduler_locks;
--   DROP TABLE IF EXISTS notification_runs;
--   ALTER TABLE notifications DROP COLUMN IF EXISTS push_status,
--     DROP COLUMN IF EXISTS push_attempts, DROP COLUMN IF EXISTS push_last_error,
--     DROP COLUMN IF EXISTS pushed_at, DROP COLUMN IF EXISTS email_sent_at;

-- 1. Audit log of every run
CREATE TABLE IF NOT EXISTS notification_runs (
  id           bigserial PRIMARY KEY,
  source       text NOT NULL,              -- 'cron' (scheduler) or 'bell' (someone opened the app)
  started_at   timestamptz NOT NULL DEFAULT now(),
  finished_at  timestamptz,
  companies    int NOT NULL DEFAULT 0,
  created      int NOT NULL DEFAULT 0,     -- new reminders
  pushed       int NOT NULL DEFAULT 0,     -- phone notifications delivered
  no_device    int NOT NULL DEFAULT 0,     -- person has no phone with notifications on
  failed       int NOT NULL DEFAULT 0,     -- sends that failed (will be retried)
  retried      int NOT NULL DEFAULT 0,
  emailed      int NOT NULL DEFAULT 0,     -- supervisor e-mail fallback
  skipped      boolean NOT NULL DEFAULT false, -- another run was still working
  errors       jsonb NOT NULL DEFAULT '[]'::jsonb
);
CREATE INDEX IF NOT EXISTS idx_notification_runs_started ON notification_runs(started_at DESC);
ALTER TABLE notification_runs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON notification_runs FROM anon;
REVOKE ALL ON notification_runs FROM authenticated;
GRANT ALL ON notification_runs TO service_role;
GRANT USAGE, SELECT ON SEQUENCE notification_runs_id_seq TO service_role;

-- 2. What happened to each reminder's phone notification
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS push_status     text;          -- null = not tried yet; sent | no_device | failed
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS push_attempts   int NOT NULL DEFAULT 0;
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS push_last_error text;
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS pushed_at       timestamptz;
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS email_sent_at   timestamptz;
CREATE INDEX IF NOT EXISTS idx_notifications_push_retry ON notifications(created_at) WHERE push_status = 'failed';

-- 3. Lock: only one run at a time (expires by itself after `seconds`)
CREATE TABLE IF NOT EXISTS scheduler_locks (
  name          text PRIMARY KEY,
  locked_until  timestamptz NOT NULL
);
ALTER TABLE scheduler_locks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON scheduler_locks FROM anon;
REVOKE ALL ON scheduler_locks FROM authenticated;
GRANT ALL ON scheduler_locks TO service_role;

CREATE OR REPLACE FUNCTION orbit_try_lock(lock_name text, seconds int)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE got int;
BEGIN
  INSERT INTO scheduler_locks(name, locked_until) VALUES (lock_name, now() + make_interval(secs => seconds))
  ON CONFLICT (name) DO UPDATE SET locked_until = EXCLUDED.locked_until
    WHERE scheduler_locks.locked_until < now();
  GET DIAGNOSTICS got = ROW_COUNT;
  RETURN got > 0;
END $$;

CREATE OR REPLACE FUNCTION orbit_unlock(lock_name text)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  DELETE FROM scheduler_locks WHERE name = lock_name;
$$;

REVOKE ALL ON FUNCTION orbit_try_lock(text, int) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION orbit_unlock(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION orbit_try_lock(text, int) TO service_role;
GRANT EXECUTE ON FUNCTION orbit_unlock(text) TO service_role;

NOTIFY pgrst, 'reload schema';
