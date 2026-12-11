-- 061: Password hashes are readable only by the server's own key.
--
-- Before: any signed-in user's database token could read profiles.password_hash
-- of everyone in their company (checked: has_column_privilege = true), and the
-- Employees screen even loaded them into the browser. Hashes are encrypted
-- (bcrypt), but they should never leave the server.
--
-- After: `authenticated` and `anon` can read every profiles column EXCEPT
-- password_hash. Writing it (set / change password) still works; reading it is
-- done only by the server with the service role (login, password check).
-- Nothing changes for users: no screen shows or needs the hash.
--
-- Columns added to profiles LATER are not readable by `authenticated` until
-- granted — re-run the GRANT block below (it is safe to run again).

REVOKE SELECT ON public.profiles FROM anon, authenticated;

DO $$
DECLARE
  cols text;
BEGIN
  SELECT string_agg(quote_ident(column_name), ', ' ORDER BY ordinal_position)
    INTO cols
    FROM information_schema.columns
   WHERE table_schema = 'public'
     AND table_name = 'profiles'
     AND column_name <> 'password_hash';
  EXECUTE format('GRANT SELECT (%s) ON public.profiles TO authenticated', cols);
END $$;

-- Check (should return false):
-- SELECT has_column_privilege('authenticated', 'public.profiles', 'password_hash', 'SELECT');
