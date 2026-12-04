-- An account can have at most one cloud space. Creating data is deferred to import.
create table public.atlas_accounts (
  owner_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.atlas_accounts enable row level security;
revoke all on public.atlas_accounts from public, anon, authenticated;
grant select on public.atlas_accounts to authenticated;
create policy account_owner_read on public.atlas_accounts
  for select to authenticated using (owner_id = (select auth.uid()));
