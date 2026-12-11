-- 062: Two-step verification for the platform-owner login + security log.
--
-- owner_mfa: the owner's authenticator-app secret (encrypted by the server
--   with a key derived from AUTH_SECRET). Once `enabled`, the owner login asks
--   for the 6-digit code after the password.
-- security_events: who signed in to the owner panel, failed codes, owner
--   actions (impersonation, password resets). Read in the owner panel.
--
-- Both tables: RLS on with NO policies, and no grants to app users — only the
-- server's service role can read or write them. Safe to run multiple times.

CREATE TABLE IF NOT EXISTS owner_mfa (
  profile_id   uuid PRIMARY KEY REFERENCES profiles(id) ON DELETE CASCADE,
  secret_enc   text NOT NULL,
  enabled      boolean NOT NULL DEFAULT false,
  created_at   timestamptz NOT NULL DEFAULT now(),
  enabled_at   timestamptz,
  last_used_step bigint
);
ALTER TABLE owner_mfa ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON owner_mfa FROM anon, authenticated;

CREATE TABLE IF NOT EXISTS security_events (
  id          bigserial PRIMARY KEY,
  kind        text NOT NULL,
  profile_id  uuid,
  email       text,
  ip          text,
  user_agent  text,
  detail      jsonb,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_security_events_created ON security_events(created_at DESC);
ALTER TABLE security_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON security_events FROM anon, authenticated;
