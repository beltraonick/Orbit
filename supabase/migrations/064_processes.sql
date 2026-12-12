-- 064: Processes — reusable ways of building a job (e.g. "Hotel renovation":
-- the steps done in every room + the fixed areas). Orbit AI and the
-- Processes screen turn a process into a project with its tasks.
--
-- company_id set   → the company's own process, only that company sees it.
-- is_standard true → an Orbit Standard process (company_id is null), shown to
--                    every company, read-only. Only the owner panel (service
--                    role) creates these, by promoting a company's process.
-- The built-in Orbit Standard list lives in the app code (three languages);
-- rows here are the extra ones promoted later.
--
-- Additive only. Safe to run multiple times.

CREATE TABLE IF NOT EXISTS processes (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id        uuid REFERENCES companies(id) ON DELETE CASCADE,
  is_standard       boolean NOT NULL DEFAULT false,
  name              text NOT NULL,
  category          text NOT NULL DEFAULT 'other',
  unit_label        text,
  steps             jsonb NOT NULL DEFAULT '[]'::jsonb,
  fixed_items       jsonb NOT NULL DEFAULT '[]'::jsonb,
  source_process_id uuid,
  usage_count       integer NOT NULL DEFAULT 0,
  created_by        uuid,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT processes_owner_check CHECK (is_standard OR company_id IS NOT NULL)
);
-- The symbol shown next to the process (e.g. 'hotel' = bed). Empty = picked
-- automatically from the unit / name.
ALTER TABLE processes ADD COLUMN IF NOT EXISTS icon text;

CREATE INDEX IF NOT EXISTS idx_processes_company ON processes(company_id);
CREATE INDEX IF NOT EXISTS idx_processes_standard ON processes(is_standard) WHERE is_standard;

ALTER TABLE processes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON processes FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON processes TO authenticated;
GRANT ALL ON processes TO service_role;

DROP POLICY IF EXISTS processes_read ON processes;
CREATE POLICY processes_read ON processes FOR SELECT TO authenticated
  USING (is_standard OR company_id = orbit_jwt_company_id());

DROP POLICY IF EXISTS processes_write ON processes;
CREATE POLICY processes_write ON processes FOR ALL TO authenticated
  USING (NOT is_standard AND company_id = orbit_jwt_company_id())
  WITH CHECK (NOT is_standard AND company_id = orbit_jwt_company_id());

NOTIFY pgrst, 'reload schema';
