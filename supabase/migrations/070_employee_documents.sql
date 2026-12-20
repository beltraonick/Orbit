-- 070: Documents for the crew to sign or acknowledge.
--
-- The company sends a document (PDF or photo, optional) or a short notice to
-- everyone or to chosen people. Each person gets a notice, opens it in the
-- app and signs (types their full name + agrees) or taps "I read it". The
-- record keeps who, when, from which device (IP and browser) and a hash of the
-- file as it was sent, so a signed copy can't be swapped later.
--
-- ADDITIVE ONLY. Read and written only by the server (service role), which
-- checks who the user is first. Files live in a PRIVATE storage bucket.
-- Rollback:
--   DROP TABLE IF EXISTS employee_document_recipients;
--   DROP TABLE IF EXISTS employee_documents;
--   DELETE FROM storage.buckets WHERE id = 'employee-docs';  -- only if empty

CREATE TABLE IF NOT EXISTS employee_documents (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id   uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  title        text NOT NULL,
  message      text,
  kind         text NOT NULL DEFAULT 'sign' CHECK (kind IN ('sign', 'ack')),  -- sign = signature; ack = "I read it"
  file_path    text,             -- in bucket employee-docs; null = text-only notice
  file_name    text,
  file_type    text,
  file_size    int,
  file_sha256  text,
  created_by   uuid REFERENCES profiles(id) ON DELETE SET NULL,
  created_at   timestamptz NOT NULL DEFAULT now(),
  archived_at  timestamptz
);
CREATE INDEX IF NOT EXISTS idx_employee_documents_company ON employee_documents(company_id, created_at DESC);

CREATE TABLE IF NOT EXISTS employee_document_recipients (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id   uuid NOT NULL REFERENCES employee_documents(id) ON DELETE CASCADE,
  company_id    uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  profile_id    uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  viewed_at     timestamptz,
  done_at       timestamptz,     -- signed / acknowledged
  signed_name   text,
  signed_ip     text,
  signed_agent  text,
  signed_email  text,            -- the signer's account e-mail at signing time
  signed_consent text,           -- the exact consent sentence they agreed to, in their language
  reminded_at   timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (document_id, profile_id)
);
ALTER TABLE employee_document_recipients ADD COLUMN IF NOT EXISTS signed_email text;
ALTER TABLE employee_document_recipients ADD COLUMN IF NOT EXISTS signed_consent text;
CREATE INDEX IF NOT EXISTS idx_edr_profile ON employee_document_recipients(profile_id, done_at);
CREATE INDEX IF NOT EXISTS idx_edr_document ON employee_document_recipients(document_id);

ALTER TABLE employee_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE employee_document_recipients ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON employee_documents FROM anon, authenticated;
REVOKE ALL ON employee_document_recipients FROM anon, authenticated;
GRANT ALL ON employee_documents TO service_role;
GRANT ALL ON employee_document_recipients TO service_role;

-- Private bucket (no public URLs). Files are uploaded with a one-time signed
-- upload link made by the server, and shown through /api/documents/file after
-- the server checks the person may see it. 10 MB max.
INSERT INTO storage.buckets (id, name, public, file_size_limit)
VALUES ('employee-docs', 'employee-docs', false, 10485760)
ON CONFLICT (id) DO NOTHING;

NOTIFY pgrst, 'reload schema';
