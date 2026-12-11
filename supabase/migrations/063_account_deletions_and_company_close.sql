-- 063: Keep a record when someone deletes their account, and let a company
-- close its own account — nothing is ever erased.
--
-- account_deletions: a copy of who deleted their login (name, email, phone,
--   role, company) and when. The login itself is closed and its email freed,
--   but the person's work records (hours, pay, tasks, photos) stay with the
--   company exactly as before. Only the server (owner panel) reads it.
-- companies.closed_at / closed_by: the company closed its account from
--   Settings. All its logins are suspended; every record stays and the owner
--   panel can reopen it.
--
-- Additive only. Safe to run multiple times.

CREATE TABLE IF NOT EXISTS account_deletions (
  id          bigserial PRIMARY KEY,
  profile_id  uuid NOT NULL,
  company_id  uuid,
  full_name   text,
  email       text,
  phone       text,
  role        text,
  reason      text,
  deleted_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_account_deletions_company ON account_deletions(company_id, deleted_at DESC);
ALTER TABLE account_deletions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON account_deletions FROM anon, authenticated;

ALTER TABLE companies ADD COLUMN IF NOT EXISTS closed_at timestamptz;
ALTER TABLE companies ADD COLUMN IF NOT EXISTS closed_by uuid;

NOTIFY pgrst, 'reload schema';
