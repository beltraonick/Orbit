-- 066: Notifications (the bell) — daily clock-in / clock-out reminders for
-- the crew and a "didn't clock in" alert for the company. Each row is one
-- notice for one person; its text is built at read time in that person's
-- language from `kind` + `params`, and a tap opens `url`.
--
-- dedupe_key makes every reminder at most once per person per day, so the
-- reminder sweep can run as often as it likes.
--
-- Read and written only by the server (service role), which checks who the
-- user is first. Additive only; safe to re-run.

CREATE TABLE IF NOT EXISTS notifications (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id  uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  profile_id  uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  kind        text NOT NULL,
  params      jsonb NOT NULL DEFAULT '{}'::jsonb,
  url         text,
  dedupe_key  text UNIQUE,
  read_at     timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_notifications_profile ON notifications(profile_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_notifications_unread ON notifications(profile_id) WHERE read_at IS NULL;

ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON notifications FROM anon;
REVOKE ALL ON notifications FROM authenticated;
GRANT ALL ON notifications TO service_role;

NOTIFY pgrst, 'reload schema';
