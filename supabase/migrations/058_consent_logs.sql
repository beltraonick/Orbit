-- consent_logs: records every acceptance of Terms of Use + Privacy Policy
-- profile_id references the user; company_id for multi-tenant audit queries
-- terms_version allows re-prompting when terms change (bump TERMS_VERSION in lib/consent.ts)

create table if not exists consent_logs (
  id              uuid primary key default gen_random_uuid(),
  profile_id      uuid not null references profiles(id) on delete cascade,
  company_id      uuid,
  terms_version   text not null default '1.0',
  accepted_at     timestamptz not null default now(),
  ip_address      text,
  user_agent      text
);

create index if not exists consent_logs_profile_version_idx
  on consent_logs (profile_id, terms_version);

-- RLS: users can only read their own rows; inserts handled server-side (service role)
alter table consent_logs enable row level security;

create policy "users read own consent logs"
  on consent_logs for select
  using (profile_id = auth.uid());
