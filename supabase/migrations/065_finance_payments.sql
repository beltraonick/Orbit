-- 065: Finance — contracts the client signs, invoices the client pays
-- (deposit / stages, e.g. "50% to start"), and paying the crew from a
-- finalized pay period. Money moves through Stripe Connect:
--   * the company has its own Stripe account (payment_accounts, owner_type
--     'company') and receives the client's payments directly;
--   * each person paid through Orbit has their own Stripe account
--     (owner_type 'employee' or 'worker') and receives transfers.
-- Orbit never holds money in an account of its own beyond Stripe's flow.
--
-- Every table is read and written only by the server (service role), which
-- checks the user's role and company in code first. Logged-in browsers and
-- anonymous visitors get no direct access.
--
-- Additive only: no existing table or column is changed. Safe to re-run.

CREATE TABLE IF NOT EXISTS payment_accounts (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id         uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  owner_type         text NOT NULL CHECK (owner_type IN ('company', 'employee', 'worker')),
  owner_id           uuid NOT NULL,
  owner_name         text,
  stripe_account_id  text UNIQUE,
  charges_enabled    boolean NOT NULL DEFAULT false,
  payouts_enabled    boolean NOT NULL DEFAULT false,
  details_submitted  boolean NOT NULL DEFAULT false,
  -- Link sent to a person without a login so they can add their bank.
  onboard_token      text UNIQUE,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, owner_type, owner_id)
);

CREATE TABLE IF NOT EXISTS contracts (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id           uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  project_id           uuid REFERENCES projects(id) ON DELETE SET NULL,
  number               integer NOT NULL DEFAULT 1,
  title                text NOT NULL,
  body                 text NOT NULL DEFAULT '',
  total_cents          bigint NOT NULL DEFAULT 0 CHECK (total_cents >= 0),
  -- [{ "label": "Deposit", "percent": 50, "amount_cents": 500000 }, ...]
  milestones           jsonb NOT NULL DEFAULT '[]'::jsonb,
  client_name          text,
  client_email         text,
  status               text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'sent', 'signed', 'void')),
  public_token         text NOT NULL UNIQUE,
  sent_at              timestamptz,
  company_signer_name  text,
  company_signed_at    timestamptz,
  client_signed_name   text,
  client_signed_at     timestamptz,
  client_signed_ip     text,
  client_signed_ua     text,
  -- sha256 of the exact text the client signed (title, body, total, stages).
  content_hash         text,
  created_by           uuid REFERENCES profiles(id) ON DELETE SET NULL,
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_contracts_company ON contracts(company_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_contracts_client_email ON contracts(lower(client_email));

CREATE TABLE IF NOT EXISTS invoices (
  id                     uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id             uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  project_id             uuid REFERENCES projects(id) ON DELETE SET NULL,
  contract_id            uuid REFERENCES contracts(id) ON DELETE SET NULL,
  change_order_id        uuid REFERENCES change_orders(id) ON DELETE SET NULL,
  milestone_index        integer,
  number                 integer NOT NULL DEFAULT 1,
  title                  text NOT NULL,
  notes                  text,
  amount_cents           bigint NOT NULL CHECK (amount_cents > 0),
  due_date               date,
  client_name            text,
  client_email           text,
  status                 text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'sent', 'processing', 'paid', 'void')),
  public_token           text NOT NULL UNIQUE,
  sent_at                timestamptz,
  paid_at                timestamptz,
  paid_method            text CHECK (paid_method IN ('card', 'ach', 'outside')),
  outside_note           text,
  last_error             text,
  stripe_session_id      text,
  stripe_payment_intent  text,
  fee_cents              bigint NOT NULL DEFAULT 0,
  created_by             uuid REFERENCES profiles(id) ON DELETE SET NULL,
  created_at             timestamptz NOT NULL DEFAULT now(),
  updated_at             timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_invoices_company ON invoices(company_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_invoices_contract ON invoices(contract_id);
CREATE INDEX IF NOT EXISTS idx_invoices_client_email ON invoices(lower(client_email));
CREATE INDEX IF NOT EXISTS idx_invoices_session ON invoices(stripe_session_id);

CREATE TABLE IF NOT EXISTS payout_batches (
  id                     uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id             uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  payroll_period_id      uuid REFERENCES payroll_periods(id) ON DELETE SET NULL,
  period_start           date,
  period_end             date,
  status                 text NOT NULL DEFAULT 'funding' CHECK (status IN ('funding', 'processing', 'paid', 'failed', 'canceled')),
  total_cents            bigint NOT NULL DEFAULT 0,
  fee_cents              bigint NOT NULL DEFAULT 0,
  stripe_session_id      text,
  stripe_payment_intent  text,
  stripe_charge_id       text,
  last_error             text,
  created_by             uuid REFERENCES profiles(id) ON DELETE SET NULL,
  created_at             timestamptz NOT NULL DEFAULT now(),
  paid_at                timestamptz,
  updated_at             timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_payout_batches_company ON payout_batches(company_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_payout_batches_period ON payout_batches(payroll_period_id);
CREATE INDEX IF NOT EXISTS idx_payout_batches_session ON payout_batches(stripe_session_id);

CREATE TABLE IF NOT EXISTS payout_items (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_id            uuid NOT NULL REFERENCES payout_batches(id) ON DELETE CASCADE,
  company_id          uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  person_type         text NOT NULL CHECK (person_type IN ('employee', 'worker')),
  person_id           uuid NOT NULL,
  person_name         text NOT NULL,
  amount_cents        bigint NOT NULL CHECK (amount_cents > 0),
  payment_account_id  uuid REFERENCES payment_accounts(id) ON DELETE SET NULL,
  status              text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'failed')),
  stripe_transfer_id  text,
  error               text,
  paid_at             timestamptz,
  created_at          timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_payout_items_batch ON payout_items(batch_id);
CREATE INDEX IF NOT EXISTS idx_payout_items_person ON payout_items(company_id, person_type, person_id);

-- Stripe events already handled (the webhook may deliver one twice).
CREATE TABLE IF NOT EXISTS payment_events (
  id           text PRIMARY KEY,
  type         text NOT NULL,
  received_at  timestamptz NOT NULL DEFAULT now()
);

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['payment_accounts', 'contracts', 'invoices', 'payout_batches', 'payout_items', 'payment_events'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON %I FROM anon', t);
    EXECUTE format('REVOKE ALL ON %I FROM authenticated', t);
    EXECUTE format('GRANT ALL ON %I TO service_role', t);
  END LOOP;
END $$;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['payment_accounts', 'contracts', 'invoices', 'payout_batches'] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_%s_updated_at ON %I', t, t);
    EXECUTE format('CREATE TRIGGER trg_%s_updated_at BEFORE UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION update_updated_at()', t, t);
  END LOOP;
END $$;

NOTIFY pgrst, 'reload schema';
