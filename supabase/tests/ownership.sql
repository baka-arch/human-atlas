-- Disposable PostgreSQL database only. The stub models Supabase's JWT claim accessor.
\set ON_ERROR_STOP on
begin;
create role anon;
create role authenticated;
create schema auth;
create table auth.users(id uuid primary key);
create function auth.uid() returns uuid language sql stable as
$$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
grant usage on schema auth to authenticated;
\ir ../migrations/202612040001_account_foundation.sql
insert into auth.users values ('00000000-0000-0000-0000-000000000001'),('00000000-0000-0000-0000-000000000002');
insert into public.atlas_accounts(owner_id) select id from auth.users;
set local role authenticated;
set local request.jwt.claim.sub='00000000-0000-0000-0000-000000000002';
do $$
begin
 if (select count(*) from public.atlas_accounts) <> 1 or
    not exists(select from public.atlas_accounts where owner_id=auth.uid()) then raise exception 'owner isolation failed'; end if;
 begin update public.atlas_accounts set created_at=now(); raise exception 'mutation permitted'; exception when insufficient_privilege then null; end;
 begin delete from public.atlas_accounts; raise exception 'delete permitted'; exception when insufficient_privilege then null; end;
 begin insert into public.atlas_accounts(owner_id) values(gen_random_uuid()); raise exception 'insert permitted'; exception when insufficient_privilege then null; end;
end $$;
set local role anon;
do $$ begin
 begin perform * from public.atlas_accounts; raise exception 'anonymous read permitted'; exception when insufficient_privilege then null; end;
end $$;
rollback;
