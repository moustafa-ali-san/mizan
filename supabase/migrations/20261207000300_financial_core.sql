-- MIZAN Stage 2: shared financial core (accounts, categories, transactions, transfers).
-- Same security pattern as Stage 1: RLS forced, owner-only policies, column grants,
-- no hard deletes (archive), composite foreign keys so no row can point at another user's row.

-- ---------------------------------------------------------------------------
-- D2-3 / D-003: EGP only in the product until Stage 4. The data model stays currency-aware;
-- only active currencies may be chosen, enforced here and not just in the UI.
-- ---------------------------------------------------------------------------
update app.currencies set is_active = (code = 'EGP');
-- Local and test data only exists at this point (nothing is deployed).
update app.user_preferences set default_currency = 'EGP' where default_currency <> 'EGP';

create or replace function app.require_active_currency()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  cur text := to_jsonb(new) ->> (case tg_table_name when 'user_preferences' then 'default_currency' else 'currency' end);
begin
  if not exists (select 1 from app.currencies c where c.code = cur and c.is_active) then
    raise exception 'currency % is not enabled', cur using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger user_preferences_active_currency
  before insert or update of default_currency on app.user_preferences
  for each row execute function app.require_active_currency();

-- ---------------------------------------------------------------------------
-- Types
-- ---------------------------------------------------------------------------
create type app.category_kind as enum ('income', 'expense');
create type app.account_kind as enum ('cash', 'bank', 'wallet', 'savings', 'credit_card', 'other');
create type app.transaction_kind as enum ('income', 'expense', 'refund', 'transfer_out', 'transfer_in');
create type app.transfer_kind as enum ('same_currency', 'exchange');

-- ---------------------------------------------------------------------------
-- Categories (D2-1: bilingual starter set copied to each user)
-- ---------------------------------------------------------------------------
create table app.system_categories (
  code text primary key check (code ~ '^[a-z][a-z_]{1,39}$'),
  kind app.category_kind not null,
  name_en text not null check (char_length(name_en) between 1 and 60),
  name_ar text not null check (char_length(name_ar) between 1 and 60),
  sort_order smallint not null
);
comment on table app.system_categories is 'Starter categories. Read-only reference data; users get their own editable copies.';

insert into app.system_categories (code, kind, name_en, name_ar, sort_order) values
  ('food', 'expense', 'Food and groceries', 'طعام وبقالة', 10),
  ('housing', 'expense', 'Housing', 'سكن', 20),
  ('utilities', 'expense', 'Utilities', 'مرافق', 30),
  ('transport', 'expense', 'Transport', 'مواصلات', 40),
  ('health', 'expense', 'Health', 'صحة', 50),
  ('education', 'expense', 'Education', 'تعليم', 60),
  ('phone_internet', 'expense', 'Phone and internet', 'هاتف وإنترنت', 70),
  ('shopping', 'expense', 'Shopping', 'تسوق', 80),
  ('family_gifts', 'expense', 'Family and gifts', 'عائلة وهدايا', 90),
  ('entertainment', 'expense', 'Entertainment', 'ترفيه', 100),
  ('bank_fees', 'expense', 'Bank fees', 'رسوم بنكية', 110),
  ('other_expense', 'expense', 'Other spending', 'مصروفات أخرى', 120),
  ('salary', 'income', 'Salary', 'راتب', 10),
  ('freelance', 'income', 'Freelance', 'عمل حر', 20),
  ('business', 'income', 'Business', 'نشاط تجاري', 30),
  ('rent_received', 'income', 'Rent received', 'إيجار مُحصَّل', 40),
  ('investment_returns', 'income', 'Investment returns', 'عوائد استثمار', 50),
  ('gifts_received', 'income', 'Gifts received', 'هدايا مستلمة', 60),
  ('other_income', 'income', 'Other income', 'دخل آخر', 70);

create table app.categories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind app.category_kind not null,
  name text not null check (char_length(btrim(name)) between 1 and 60 and name = btrim(name)),
  system_code text references app.system_categories (code),
  sort_order smallint not null default 1000,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id)
);
create unique index categories_user_kind_name_uq on app.categories (user_id, kind, lower(name)) where archived_at is null;
create index categories_user_idx on app.categories (user_id, kind, sort_order);

-- ---------------------------------------------------------------------------
-- Financial accounts: one currency each. Opening balance is a starting point, not income (D2-4).
-- ---------------------------------------------------------------------------
create table app.financial_accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 60 and name = btrim(name)),
  kind app.account_kind not null,
  currency char(3) not null references app.currencies (code),
  opening_balance_minor bigint not null default 0 check (abs(opening_balance_minor) < 1000000000000000),
  opening_date date not null,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  unique (id, user_id, currency)
);
create unique index financial_accounts_user_name_uq on app.financial_accounts (user_id, lower(name)) where archived_at is null;

create trigger financial_accounts_active_currency
  before insert or update of currency on app.financial_accounts
  for each row execute function app.require_active_currency();

-- ---------------------------------------------------------------------------
-- Transfers link exactly two legs (checked at commit time).
-- ---------------------------------------------------------------------------
create table app.transfers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind app.transfer_kind not null,
  rate numeric(20, 10) check (rate is null or rate > 0),
  rate_source text check (rate_source is null or char_length(rate_source) between 1 and 120),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  check ((kind = 'exchange') = (rate is not null))
);

-- ---------------------------------------------------------------------------
-- Transactions: every cash movement. Amounts are positive minor units; kind gives direction.
-- ---------------------------------------------------------------------------
create table app.transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  account_id uuid not null,
  currency char(3) not null,
  kind app.transaction_kind not null,
  amount_minor bigint not null check (amount_minor > 0 and amount_minor < 1000000000000000),
  occurred_on date not null check (occurred_on between date '1900-01-01' and date '2200-12-31'),
  status app.value_state not null default 'actual' check (status in ('actual', 'planned')),
  category_id uuid,
  transfer_id uuid,
  note text check (note is null or char_length(note) between 1 and 500),
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Account must be the user's, and its currency must match.
  foreign key (account_id, user_id, currency) references app.financial_accounts (id, user_id, currency),
  foreign key (category_id, user_id) references app.categories (id, user_id),
  foreign key (transfer_id, user_id) references app.transfers (id, user_id),
  check ((kind in ('income', 'expense', 'refund')) = (category_id is not null)),
  check ((kind in ('transfer_out', 'transfer_in')) = (transfer_id is not null))
);
create index transactions_user_date_idx on app.transactions (user_id, occurred_on desc);
create index transactions_account_idx on app.transactions (account_id, occurred_on);
create index transactions_category_idx on app.transactions (category_id) where category_id is not null;
create index transactions_transfer_idx on app.transactions (transfer_id) where transfer_id is not null;

-- Category kind must match, accounts and categories must not be archived when used,
-- and an actual transaction cannot be dated after "today" in the user's timezone.
create or replace function app.check_transaction()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  cat_kind app.category_kind;
  tz text;
begin
  if new.category_id is not null then
    select c.kind into cat_kind from app.categories c where c.id = new.category_id and c.user_id = new.user_id;
    -- Not found means not the user's category: the foreign key reports that (23503).
    if found and cat_kind is distinct from (case when new.kind = 'income' then 'income' else 'expense' end)::app.category_kind then
      raise exception 'category kind does not match transaction kind' using errcode = '23514';
    end if;
    if (tg_op = 'INSERT' or new.category_id is distinct from old.category_id)
       and exists (select 1 from app.categories c where c.id = new.category_id and c.archived_at is not null) then
      raise exception 'category is archived' using errcode = '23514';
    end if;
  end if;
  if (tg_op = 'INSERT' or new.account_id is distinct from old.account_id)
     and exists (select 1 from app.financial_accounts a where a.id = new.account_id and a.archived_at is not null) then
    raise exception 'account is archived' using errcode = '23514';
  end if;
  if new.status = 'actual' then
    select p.timezone into tz from app.user_preferences p where p.user_id = new.user_id;
    if new.occurred_on > (now() at time zone coalesce(tz, 'Africa/Cairo'))::date then
      raise exception 'an actual transaction cannot be in the future' using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;

create trigger transactions_check
  before insert or update on app.transactions
  for each row execute function app.check_transaction();

-- A transfer has exactly one outflow and one inflow leg, on different accounts, with the same
-- date, status and archive state. Same-currency: equal amounts and currencies. Exchange: different currencies.
create or replace function app.check_transfer_legs(p_transfer_id uuid)
returns void
language plpgsql
set search_path = ''
as $$
declare
  t record;
  o record;
  i record;
  n_out int;
  n_in int;
begin
  select * into t from app.transfers where id = p_transfer_id;
  if not found then
    return;
  end if;
  select count(*) filter (where kind = 'transfer_out'), count(*) filter (where kind = 'transfer_in')
    into n_out, n_in
    from app.transactions where transfer_id = p_transfer_id;
  if n_out <> 1 or n_in <> 1 then
    raise exception 'transfer % must have exactly one outflow and one inflow leg', p_transfer_id using errcode = '23514';
  end if;
  select * into o from app.transactions where transfer_id = p_transfer_id and kind = 'transfer_out';
  select * into i from app.transactions where transfer_id = p_transfer_id and kind = 'transfer_in';
  if o.user_id <> t.user_id or i.user_id <> t.user_id
     or o.account_id = i.account_id
     or o.occurred_on <> i.occurred_on
     or o.status <> i.status
     or (o.archived_at is null) <> (i.archived_at is null) then
    raise exception 'transfer % legs are inconsistent', p_transfer_id using errcode = '23514';
  end if;
  if t.kind = 'same_currency' and (o.currency <> i.currency or o.amount_minor <> i.amount_minor) then
    raise exception 'same-currency transfer % needs equal amounts', p_transfer_id using errcode = '23514';
  end if;
  if t.kind = 'exchange' and o.currency = i.currency then
    raise exception 'exchange % needs two different currencies', p_transfer_id using errcode = '23514';
  end if;
end;
$$;

create or replace function app.transfer_integrity()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- transfer_id cannot be updated (column grants), so only the new link needs checking.
  if new.transfer_id is not null then
    perform app.check_transfer_legs(new.transfer_id);
  end if;
  return null;
end;
$$;

create constraint trigger transactions_transfer_integrity
  after insert or update on app.transactions
  deferrable initially deferred
  for each row execute function app.transfer_integrity();

-- Users may not edit a leg's kind or link, so a leg can never become income or expense.
-- (Enforced by column grants below.)

-- ---------------------------------------------------------------------------
-- Transfer helpers: both legs and the link in one statement, as the calling user (RLS applies).
-- ---------------------------------------------------------------------------
create or replace function app.create_transfer(
  p_from_account uuid,
  p_to_account uuid,
  p_out_amount_minor bigint,
  p_in_amount_minor bigint,
  p_occurred_on date,
  p_status app.value_state,
  p_note text default null,
  p_rate numeric default null,
  p_rate_source text default null
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  from_cur char(3);
  to_cur char(3);
  tid uuid;
begin
  select currency into from_cur from app.financial_accounts where id = p_from_account;
  select currency into to_cur from app.financial_accounts where id = p_to_account;
  if from_cur is null or to_cur is null then
    raise exception 'account not found' using errcode = '23503';
  end if;
  -- Link row first, then both legs in one statement: the leg check runs after that statement
  -- (or at commit), when both legs exist.
  insert into app.transfers (kind, rate, rate_source)
  values (
    case when from_cur = to_cur then 'same_currency' else 'exchange' end::app.transfer_kind,
    case when from_cur = to_cur then null else p_rate end,
    case when from_cur = to_cur then null else p_rate_source end
  )
  returning id into tid;
  insert into app.transactions (account_id, currency, kind, amount_minor, occurred_on, status, transfer_id, note)
  values
    (p_from_account, from_cur, 'transfer_out', p_out_amount_minor, p_occurred_on, p_status, tid, p_note),
    (p_to_account, to_cur, 'transfer_in', p_in_amount_minor, p_occurred_on, p_status, tid, p_note);
  return tid;
end;
$$;

create or replace function app.update_transfer(
  p_transfer_id uuid,
  p_out_amount_minor bigint,
  p_in_amount_minor bigint,
  p_occurred_on date,
  p_status app.value_state,
  p_note text default null,
  p_rate numeric default null,
  p_rate_source text default null
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  k app.transfer_kind;
begin
  select kind into k from app.transfers where id = p_transfer_id;
  if k is null then
    raise exception 'transfer not found' using errcode = '23503';
  end if;
  if k = 'exchange' then
    update app.transfers set rate = p_rate, rate_source = p_rate_source where id = p_transfer_id;
  end if;
  update app.transactions
     set amount_minor = case kind when 'transfer_out' then p_out_amount_minor else p_in_amount_minor end,
         occurred_on = p_occurred_on,
         status = p_status,
         note = p_note
   where transfer_id = p_transfer_id;
end;
$$;

create or replace function app.set_transfer_archived(p_transfer_id uuid, p_archived boolean)
returns void
language sql
security invoker
set search_path = ''
as $$
  update app.transactions
     set archived_at = case when p_archived then now() else null end
   where transfer_id = p_transfer_id;
$$;

-- ---------------------------------------------------------------------------
-- Balances (security_invoker: RLS of the caller applies). Sums are text to stay exact in JSON.
-- ---------------------------------------------------------------------------
create view app.v_account_balances with (security_invoker = true) as
select
  a.id as account_id,
  a.user_id,
  a.name,
  a.kind,
  a.currency,
  a.opening_balance_minor,
  a.opening_date,
  a.archived_at,
  (a.opening_balance_minor + coalesce(sum(
     case when t.kind in ('income', 'refund', 'transfer_in') then t.amount_minor else -t.amount_minor end
   ) filter (where t.status = 'actual'), 0))::text as actual_balance_minor,
  coalesce(sum(
     case when t.kind in ('income', 'refund', 'transfer_in') then t.amount_minor else -t.amount_minor end
   ) filter (where t.status = 'planned'), 0)::text as planned_net_minor
from app.financial_accounts a
left join app.transactions t on t.account_id = a.id and t.archived_at is null
group by a.id;

-- ---------------------------------------------------------------------------
-- updated_at and audit (no amounts, notes or names in the log)
-- ---------------------------------------------------------------------------
create trigger categories_set_updated_at before update on app.categories
  for each row execute function app.set_updated_at();
create trigger financial_accounts_set_updated_at before update on app.financial_accounts
  for each row execute function app.set_updated_at();
create trigger transfers_set_updated_at before update on app.transfers
  for each row execute function app.set_updated_at();
create trigger transactions_set_updated_at before update on app.transactions
  for each row execute function app.set_updated_at();

create or replace function app.log_entity_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  verb text;
begin
  if tg_op = 'INSERT' then
    verb := 'created';
  elsif old.archived_at is null and new.archived_at is not null then
    verb := 'archived';
  elsif old.archived_at is not null and new.archived_at is null then
    verb := 'restored';
  else
    verb := 'updated';
  end if;
  insert into app.activity_log (user_id, action, entity, entity_id)
  values (new.user_id, tg_argv[0] || '.' || verb, tg_argv[0], new.id::text);
  return null;
end;
$$;
revoke all on function app.log_entity_change() from public, anon, authenticated;

create trigger categories_audit after insert or update on app.categories
  for each row when (pg_trigger_depth() = 0)
  execute function app.log_entity_change('category');
create trigger financial_accounts_audit after insert or update on app.financial_accounts
  for each row execute function app.log_entity_change('financial_account');
create trigger transactions_audit after insert or update on app.transactions
  for each row execute function app.log_entity_change('transaction');

-- ---------------------------------------------------------------------------
-- New users get their own copy of the starter categories; existing users are backfilled once.
-- ---------------------------------------------------------------------------
create or replace function app.seed_user_categories(p_user_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into app.categories (user_id, kind, name, system_code, sort_order)
  select p_user_id, s.kind,
         case when coalesce((select p.locale from app.user_preferences p where p.user_id = p_user_id), 'ar') = 'en'
              then s.name_en else s.name_ar end,
         s.code, s.sort_order
    from app.system_categories s
   where not exists (select 1 from app.categories c where c.user_id = p_user_id and c.system_code = s.code);
$$;
revoke all on function app.seed_user_categories(uuid) from public, anon, authenticated;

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
  perform app.seed_user_categories(new.id);
  return new;
end;
$$;
revoke all on function app.handle_new_user() from public, anon, authenticated;

-- Seeding should not flood the activity log with one row per category.
alter table app.categories disable trigger categories_audit;
select app.seed_user_categories(u.id) from auth.users u;
alter table app.categories enable trigger categories_audit;

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------
alter table app.system_categories enable row level security;
alter table app.system_categories force row level security;
alter table app.categories enable row level security;
alter table app.categories force row level security;
alter table app.financial_accounts enable row level security;
alter table app.financial_accounts force row level security;
alter table app.transfers enable row level security;
alter table app.transfers force row level security;
alter table app.transactions enable row level security;
alter table app.transactions force row level security;

create policy system_categories_read on app.system_categories for select to authenticated using (true);

create policy categories_select_own on app.categories for select to authenticated
  using (user_id = (select auth.uid()));
create policy categories_insert_own on app.categories for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy categories_update_own on app.categories for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy accounts_select_own on app.financial_accounts for select to authenticated
  using (user_id = (select auth.uid()));
create policy accounts_insert_own on app.financial_accounts for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy accounts_update_own on app.financial_accounts for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy transfers_select_own on app.transfers for select to authenticated
  using (user_id = (select auth.uid()));
create policy transfers_insert_own on app.transfers for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy transfers_update_own on app.transfers for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy transactions_select_own on app.transactions for select to authenticated
  using (user_id = (select auth.uid()));
create policy transactions_insert_own on app.transactions for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy transactions_update_own on app.transactions for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- Grants: no delete anywhere; user_id, kind of a leg, transfer link and currency are never updatable.
-- ---------------------------------------------------------------------------
grant select on app.system_categories to authenticated;

grant select on app.categories to authenticated;
grant insert (kind, name) on app.categories to authenticated;
grant update (name, archived_at) on app.categories to authenticated;

grant select on app.financial_accounts to authenticated;
grant insert (name, kind, currency, opening_balance_minor, opening_date) on app.financial_accounts to authenticated;
grant update (name, kind, opening_balance_minor, opening_date, archived_at) on app.financial_accounts to authenticated;

grant select on app.transfers to authenticated;
grant insert (kind, rate, rate_source) on app.transfers to authenticated;
grant update (rate, rate_source) on app.transfers to authenticated;

grant select on app.transactions to authenticated;
grant insert (account_id, currency, kind, amount_minor, occurred_on, status, category_id, transfer_id, note)
  on app.transactions to authenticated;
grant update (account_id, amount_minor, occurred_on, status, category_id, note, archived_at)
  on app.transactions to authenticated;

grant select on app.v_account_balances to authenticated;

grant execute on function app.create_transfer(uuid, uuid, bigint, bigint, date, app.value_state, text, numeric, text) to authenticated;
grant execute on function app.update_transfer(uuid, bigint, bigint, date, app.value_state, text, numeric, text) to authenticated;
grant execute on function app.set_transfer_archived(uuid, boolean) to authenticated;

grant all on app.system_categories, app.categories, app.financial_accounts, app.transfers, app.transactions to service_role;
grant select on app.v_account_balances to service_role;
