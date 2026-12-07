-- MIZAN Stage 1: foundation schema.
-- Every user-owned table: user_id from auth.users, RLS enabled and forced,
-- policies scoped to (select auth.uid()), column-level grants to block mass assignment.

create schema if not exists app;
comment on schema app is 'MIZAN application data. Exposed to the API; every user table is protected by RLS.';

revoke all on schema app from public;
grant usage on schema app to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Types
-- ---------------------------------------------------------------------------
create type app.locale as enum ('ar', 'en');
create type app.theme_preference as enum ('system', 'light', 'dark');
create type app.digit_style as enum ('western', 'arabic_indic');
create type app.value_state as enum ('actual', 'planned', 'forecast', 'scenario', 'estimate');

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------
create or replace function app.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create or replace function app.is_valid_timezone(tz text)
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (select 1 from pg_catalog.pg_timezone_names where name = tz);
$$;

-- ---------------------------------------------------------------------------
-- Reference data (shared, read-only for users)
-- ---------------------------------------------------------------------------
create table app.currencies (
  code char(3) primary key check (code ~ '^[A-Z]{3}$'),
  minor_unit smallint not null check (minor_unit between 0 and 4),
  name_en text not null check (char_length(name_en) between 1 and 60),
  name_ar text not null check (char_length(name_ar) between 1 and 60),
  is_active boolean not null default true
);
comment on table app.currencies is 'ISO 4217 currencies and their minor-unit exponent. Read-only reference data.';

insert into app.currencies (code, minor_unit, name_en, name_ar) values
  ('EGP', 2, 'Egyptian pound', 'جنيه مصري'),
  ('USD', 2, 'US dollar', 'دولار أمريكي'),
  ('EUR', 2, 'Euro', 'يورو'),
  ('GBP', 2, 'Pound sterling', 'جنيه إسترليني'),
  ('SAR', 2, 'Saudi riyal', 'ريال سعودي'),
  ('AED', 2, 'UAE dirham', 'درهم إماراتي'),
  ('KWD', 3, 'Kuwaiti dinar', 'دينار كويتي');

-- ---------------------------------------------------------------------------
-- Profiles and preferences (1:1 with auth.users, created by trigger)
-- ---------------------------------------------------------------------------
create table app.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  display_name text check (display_name is null or char_length(btrim(display_name)) between 1 and 80),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table app.user_preferences (
  user_id uuid primary key references auth.users (id) on delete cascade,
  locale app.locale not null default 'ar',
  default_currency char(3) not null default 'EGP' references app.currencies (code),
  timezone text not null default 'Africa/Cairo' check (app.is_valid_timezone(timezone)),
  month_start_day smallint not null default 1 check (month_start_day between 1 and 28),
  theme app.theme_preference not null default 'system',
  digit_style app.digit_style not null default 'western',
  onboarding_completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger profiles_set_updated_at
  before update on app.profiles
  for each row execute function app.set_updated_at();

create trigger user_preferences_set_updated_at
  before update on app.user_preferences
  for each row execute function app.set_updated_at();

-- ---------------------------------------------------------------------------
-- Activity log: what happened, never amounts or free text
-- ---------------------------------------------------------------------------
create table app.activity_log (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  action text not null check (action ~ '^[a-z][a-z_.]{2,63}$'),
  entity text not null check (entity ~ '^[a-z][a-z_]{2,63}$'),
  entity_id text check (entity_id is null or char_length(entity_id) <= 64),
  occurred_at timestamptz not null default now()
);
create index activity_log_user_time_idx on app.activity_log (user_id, occurred_at desc);
comment on table app.activity_log is 'Audit trail of actions. Must never hold amounts, descriptions or other financial payloads.';

-- ---------------------------------------------------------------------------
-- New user bootstrap
-- ---------------------------------------------------------------------------
create or replace function app.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  requested_locale text := new.raw_user_meta_data ->> 'locale';
  requested_name text := nullif(btrim(left(new.raw_user_meta_data ->> 'display_name', 80)), '');
begin
  insert into app.profiles (user_id, display_name) values (new.id, requested_name);
  insert into app.user_preferences (user_id, locale)
  values (
    new.id,
    case when requested_locale in ('ar', 'en') then requested_locale::app.locale else 'ar'::app.locale end
  );
  insert into app.activity_log (user_id, action, entity, entity_id)
  values (new.id, 'account.created', 'user', new.id::text);
  return new;
end;
$$;
revoke all on function app.handle_new_user() from public, anon, authenticated;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function app.handle_new_user();

-- Audit preference and profile changes (no values recorded).
create or replace function app.log_owner_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into app.activity_log (user_id, action, entity, entity_id)
  values (new.user_id, tg_argv[0], tg_argv[1], new.user_id::text);
  return new;
end;
$$;
revoke all on function app.log_owner_change() from public, anon, authenticated;

create trigger profiles_audit
  after update on app.profiles
  for each row when (old.* is distinct from new.*)
  execute function app.log_owner_change('profile.updated', 'profile');

create trigger user_preferences_audit
  after update on app.user_preferences
  for each row when (old.* is distinct from new.*)
  execute function app.log_owner_change('preferences.updated', 'preferences');

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------
alter table app.currencies enable row level security;
alter table app.currencies force row level security;
alter table app.profiles enable row level security;
alter table app.profiles force row level security;
alter table app.user_preferences enable row level security;
alter table app.user_preferences force row level security;
alter table app.activity_log enable row level security;
alter table app.activity_log force row level security;

-- Reference data: readable by signed-in users only.
create policy currencies_read on app.currencies
  for select to authenticated using (true);

-- Profiles: owner may read and update; rows are created and deleted only by the system.
create policy profiles_select_own on app.profiles
  for select to authenticated using (user_id = (select auth.uid()));
create policy profiles_update_own on app.profiles
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy preferences_select_own on app.user_preferences
  for select to authenticated using (user_id = (select auth.uid()));
create policy preferences_update_own on app.user_preferences
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy activity_select_own on app.activity_log
  for select to authenticated using (user_id = (select auth.uid()));

-- System triggers run as the table owner (postgres), which has BYPASSRLS on Supabase,
-- so users get no insert or delete policy at all on these tables.

-- ---------------------------------------------------------------------------
-- Grants: least privilege, column-level for updates (blocks user_id / timestamps)
-- ---------------------------------------------------------------------------
revoke all on all tables in schema app from anon, authenticated;
revoke all on all sequences in schema app from anon, authenticated;
revoke all on all functions in schema app from public, anon, authenticated;

grant select on app.currencies to authenticated;
grant select on app.profiles to authenticated;
grant update (display_name) on app.profiles to authenticated;
grant select on app.user_preferences to authenticated;
grant update (locale, default_currency, timezone, month_start_day, theme, digit_style, onboarding_completed_at)
  on app.user_preferences to authenticated;
grant select on app.activity_log to authenticated;

grant execute on function app.is_valid_timezone(text) to authenticated;

grant all on all tables in schema app to service_role;
grant all on all sequences in schema app to service_role;

alter default privileges in schema app revoke all on tables from anon, authenticated;
alter default privileges in schema app revoke all on functions from public, anon, authenticated;
