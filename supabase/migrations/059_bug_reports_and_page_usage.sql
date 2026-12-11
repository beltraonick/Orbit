-- 059: Bug reports ("Report a problem") and page usage counts.
--
-- ADDITIVE ONLY: two new tables. Nothing existing is read, changed or
-- removed. Safe to run more than once.
--
-- bug_reports  — what a user sent with "Report a problem" (shake the phone
--                twice or the button): who, which company, which screen,
--                app version, their message and a screenshot.
-- page_views   — one row per screen opened (company, role, screen path),
--                so the platform owner sees which screens are used most.
--                No personal content, only the screen name.
--
-- Both are written and read only by the server (service role): row level
-- security is on with no policies, so no company or user can read them.
--
-- Rollback: DROP TABLE IF EXISTS bug_reports; DROP TABLE IF EXISTS page_views;

CREATE TABLE IF NOT EXISTS bug_reports (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at  timestamptz NOT NULL DEFAULT now(),
  company_id  uuid,
  profile_id  uuid,
  user_name   text,
  user_email  text,
  role        text,
  path        text,
  app_version text,
  user_agent  text,
  message     text NOT NULL,
  screenshot  text,             -- small JPEG as a data URL
  status      text NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'seen', 'fixed'))
);
CREATE INDEX IF NOT EXISTS bug_reports_created_idx ON bug_reports (created_at DESC);
ALTER TABLE bug_reports ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS page_views (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  created_at  timestamptz NOT NULL DEFAULT now(),
  company_id  uuid,
  role        text,
  path        text NOT NULL
);
CREATE INDEX IF NOT EXISTS page_views_created_idx ON page_views (created_at DESC);
ALTER TABLE page_views ENABLE ROW LEVEL SECURITY;

-- Only the server (service_role) uses these tables.
GRANT ALL ON bug_reports TO service_role;
GRANT ALL ON page_views TO service_role;

NOTIFY pgrst, 'reload schema';
