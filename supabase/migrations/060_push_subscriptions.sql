-- 060: Phone notifications for the platform owners.
--
-- ADDITIVE ONLY: one new table. Nothing existing is read or changed.
-- Each row is one phone/computer where an owner tapped "Turn on
-- notifications" (owner panel). When someone sends "Report a problem",
-- every saved device gets a notification.
-- Only the server (service_role) reads or writes it.
--
-- Rollback: DROP TABLE IF EXISTS push_subscriptions;

CREATE TABLE IF NOT EXISTS push_subscriptions (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at  timestamptz NOT NULL DEFAULT now(),
  profile_id  uuid,
  role        text,
  endpoint    text NOT NULL UNIQUE,
  p256dh      text NOT NULL,
  auth        text NOT NULL,
  user_agent  text
);
ALTER TABLE push_subscriptions ENABLE ROW LEVEL SECURITY;
GRANT ALL ON push_subscriptions TO service_role;

NOTIFY pgrst, 'reload schema';
