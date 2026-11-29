-- 056: Subscriptions bought inside the iOS app (Apple In-App Purchase,
-- through RevenueCat), next to the website's Stripe subscriptions.
--
-- ADDITIVE ONLY — nothing is dropped, no existing row is changed except:
--   * plans: the Crew / Pro / Business rows are added (same as step 1 of
--     migration 055) so an App Store purchase can point a company at its
--     plan even where 055 hasn't been applied yet. Old plans stay; only
--     their is_active flag is set to false, which nothing in the app reads
--     to decide access.
--
-- 1. companies.billing_provider — 'stripe' or 'apple' (NULL = no paid
--    subscription yet). Written only by the server (Stripe webhook,
--    RevenueCat webhook / sync).
-- 2. companies.apple_product_id / apple_expires_at — the App Store product
--    the company pays for and when the current period ends, as reported by
--    RevenueCat. Shown in Settings; Apple stays the source of truth.
-- 3. The companies guard (from 054/055) is re-created so billing fields —
--    plan, status, trial, Stripe ids and these new Apple columns — can only
--    be changed by the server, never from an admin's browser. Columns are
--    read through jsonb, so this works whether or not 055 was applied. No
--    screen of the app writes these fields with the user's token (Settings
--    only saves the company name and default hourly rate).
--
-- Does NOT apply migration 055's trial/lock rules. Safe to run multiple times.

-- ── 1/2. columns ─────────────────────────────────────────────────────────────
ALTER TABLE companies
  ADD COLUMN IF NOT EXISTS billing_provider text,
  ADD COLUMN IF NOT EXISTS apple_product_id text,
  ADD COLUMN IF NOT EXISTS apple_expires_at timestamptz;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'companies_billing_provider_check') THEN
    ALTER TABLE companies ADD CONSTRAINT companies_billing_provider_check
      CHECK (billing_provider IS NULL OR billing_provider IN ('stripe', 'apple'));
  END IF;
END $$;

-- ── plans (same rows as 055 step 1) ─────────────────────────────────────────
ALTER TABLE plans
  ADD COLUMN IF NOT EXISTS annual_price_cents integer,
  ADD COLUMN IF NOT EXISTS extra_seat_cents integer,
  ADD COLUMN IF NOT EXISTS is_active boolean NOT NULL DEFAULT true;

INSERT INTO plans (key, name, price_cents, annual_price_cents, extra_seat_cents, project_limit, admin_limit, employee_limit, is_popular, is_active)
VALUES
  ('crew',     'Crew',     5900,  59000,  400, NULL, 1,    10, false, true),
  ('pro',      'Pro',      12900, 129000, 400, NULL, 3,    30, true,  true),
  ('business', 'Business', 24900, 249000, 300, NULL, NULL, 75, false, true)
ON CONFLICT (key) DO NOTHING;

-- ── 3. companies guard ──────────────────────────────────────────────────────
    CREATE OR REPLACE FUNCTION orbit_guard_companies_write()
    RETURNS trigger
    LANGUAGE plpgsql
    AS $body$
    DECLARE
      protected text[] := ARRAY[
        'plan_id', 'subscription_status', 'trial_ends_at', 'stripe_customer_id',
        'stripe_subscription_id', 'billing_interval', 'extra_seats', 'current_period_end',
        'months_overdue', 'owner_notes', 'unlimited_override',
        'billing_provider', 'apple_product_id', 'apple_expires_at'
      ];
      k text;
    BEGIN
      IF current_user <> 'authenticated' THEN
        IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
        RETURN NEW;
      END IF;

      IF orbit_jwt_role() IS DISTINCT FROM 'admin' THEN
        RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
      END IF;

      IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;

      IF TG_OP = 'UPDATE' THEN
        FOREACH k IN ARRAY protected LOOP
          IF (to_jsonb(NEW)->k) IS DISTINCT FROM (to_jsonb(OLD)->k) THEN
            RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
          END IF;
        END LOOP;
      END IF;

      IF TG_OP = 'INSERT' THEN
        IF coalesce((to_jsonb(NEW)->>'unlimited_override')::boolean, false)
           OR (to_jsonb(NEW)->>'stripe_subscription_id') IS NOT NULL
           OR (to_jsonb(NEW)->>'billing_provider') IS NOT NULL
           OR coalesce(to_jsonb(NEW)->>'subscription_status', 'trialing') <> 'trialing' THEN
          RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
        END IF;
      END IF;

      RETURN NEW;
    END $body$;

DROP TRIGGER IF EXISTS orbit_guard_companies_write ON companies;
CREATE TRIGGER orbit_guard_companies_write
  BEFORE INSERT OR UPDATE OR DELETE ON companies
  FOR EACH ROW EXECUTE FUNCTION orbit_guard_companies_write();

NOTIFY pgrst, 'reload schema';
