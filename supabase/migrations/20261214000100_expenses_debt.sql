-- Stage 3: Expense Audit and Debt Engine.
-- Same rules as Stage 2: RLS forced, owner-only policies, column grants, no deletes (archive),
-- composite foreign keys to the owner (and currency where money moves), actions-only activity log.

-- ---------------------------------------------------------------------------
-- Starter categories from the PRD list (Subscriptions, Insurance, Debt payments)
-- ---------------------------------------------------------------------------
insert into app.system_categories (code, kind, name_en, name_ar, sort_order) values
  ('subscriptions', 'expense', 'Subscriptions', 'اشتراكات', 75),
  ('insurance', 'expense', 'Insurance', 'تأمين', 55),
  ('debt_payments', 'expense', 'Debt payments', 'سداد ديون', 105);

-- Skips a starter category when the user already has one with the same name (or the same code).
create or replace function app.seed_user_categories(p_user_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into app.categories (user_id, kind, name, system_code, sort_order)
  select p_user_id, s.kind, n.name, s.code, s.sort_order
    from app.system_categories s
    cross join lateral (
      select case when coalesce((select p.locale from app.user_preferences p where p.user_id = p_user_id), 'ar') = 'en'
                  then s.name_en else s.name_ar end as name
    ) n
   where not exists (select 1 from app.categories c where c.user_id = p_user_id and c.system_code = s.code)
     and not exists (select 1 from app.categories c where c.user_id = p_user_id and c.kind = s.kind
                       and lower(c.name) = lower(n.name) and c.archived_at is null);
$$;
revoke all on function app.seed_user_categories(uuid) from public, anon, authenticated;

alter table app.categories disable trigger categories_audit;
select app.seed_user_categories(u.id) from auth.users u;
alter table app.categories enable trigger categories_audit;

-- ---------------------------------------------------------------------------
-- Debts
-- ---------------------------------------------------------------------------
create type app.debt_kind as enum ('loan', 'credit_card', 'instalment', 'personal', 'other');
-- Supported conventions first; the rest are stored so the app can say they are not modelled (D3-1).
create type app.debt_rate_type as enum ('apr_monthly', 'monthly', 'ear', 'flat', 'zero',
  'daily', 'average_daily', 'variable', 'balloon', 'unknown');
create type app.min_payment_kind as enum ('fixed', 'percent', 'unknown');

create table app.debts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 60 and name = btrim(name)),
  kind app.debt_kind not null,
  currency char(3) not null references app.currencies (code),
  balance_minor bigint not null check (balance_minor >= 0 and balance_minor < 1000000000000000),
  as_of date not null,
  rate_type app.debt_rate_type not null,
  rate_percent numeric(9, 4) check (rate_percent >= 0 and rate_percent <= 1000),
  promo_rate_percent numeric(9, 4) check (promo_rate_percent >= 0 and promo_rate_percent <= 1000),
  promo_until date,
  min_kind app.min_payment_kind not null,
  min_fixed_minor bigint check (min_fixed_minor > 0 and min_fixed_minor < 1000000000000000),
  min_percent numeric(7, 4) check (min_percent > 0 and min_percent <= 100),
  min_floor_minor bigint check (min_floor_minor >= 0 and min_floor_minor < 1000000000000000),
  min_assumed boolean not null default false,
  due_day smallint not null check (due_day between 1 and 31),
  monthly_fee_minor bigint not null default 0 check (monthly_fee_minor >= 0 and monthly_fee_minor < 1000000000000000),
  flat_principal_minor bigint check (flat_principal_minor > 0 and flat_principal_minor < 1000000000000000),
  flat_term_months smallint check (flat_term_months between 1 and 600),
  flat_remaining smallint check (flat_remaining >= 0),
  linked_account_id uuid,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  unique (id, user_id, currency),
  foreign key (linked_account_id, user_id, currency) references app.financial_accounts (id, user_id, currency),
  check ((rate_type in ('zero', 'unknown')) or rate_percent is not null),
  check ((promo_rate_percent is null) = (promo_until is null)),
  check (rate_type <> 'flat' or promo_rate_percent is null),
  check ((min_kind = 'fixed') = (min_fixed_minor is not null)),
  check ((min_kind = 'percent') = (min_percent is not null and min_floor_minor is not null)),
  check ((rate_type = 'flat') = (flat_principal_minor is not null and flat_term_months is not null and flat_remaining is not null)),
  check (flat_remaining is null or flat_remaining <= flat_term_months),
  check (not min_assumed or min_kind = 'fixed')
);
comment on table app.debts is 'Debt records. Balances are snapshots on as_of; simulations are estimates, not lender statements.';
create unique index debts_user_name_uq on app.debts (user_id, lower(name)) where archived_at is null;
create unique index debts_linked_account_uq on app.debts (linked_account_id) where linked_account_id is not null and archived_at is null;

-- A linked account must be a card account. Another user's account is invisible here, so the FK reports it (23503).
create or replace function app.check_debt()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.linked_account_id is not null
     and exists (select 1 from app.financial_accounts a where a.id = new.linked_account_id and a.kind <> 'credit_card') then
    raise exception 'linked account must be a credit card account' using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger debts_check before insert or update on app.debts
  for each row execute function app.check_debt();
create trigger debts_currency before insert or update of currency on app.debts
  for each row execute function app.require_active_currency();

-- ---------------------------------------------------------------------------
-- Imports
-- ---------------------------------------------------------------------------
create table app.import_batches (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  account_id uuid not null,
  file_name text not null check (char_length(file_name) between 1 and 200),
  row_count integer not null check (row_count between 0 and 5000),
  imported_count integer not null check (imported_count between 0 and 5000),
  undone_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  foreign key (account_id, user_id) references app.financial_accounts (id, user_id)
);

create table app.import_mappings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 60 and name = btrim(name)),
  mapping jsonb not null check (jsonb_typeof(mapping) = 'object' and pg_column_size(mapping) < 4096),
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index import_mappings_user_name_uq on app.import_mappings (user_id, lower(name)) where archived_at is null;

-- ---------------------------------------------------------------------------
-- Transactions: payee, debt link, import link
-- ---------------------------------------------------------------------------
alter table app.transactions
  add column payee text check (payee is null or (char_length(payee) between 1 and 120 and payee = btrim(payee))),
  add column debt_id uuid,
  add column import_batch_id uuid,
  add constraint transactions_debt_fk foreign key (debt_id, user_id, currency) references app.debts (id, user_id, currency),
  add constraint transactions_import_fk foreign key (import_batch_id, user_id) references app.import_batches (id, user_id),
  add constraint transactions_debt_kind check (debt_id is null or kind = 'expense');
create index transactions_debt_idx on app.transactions (debt_id) where debt_id is not null;
create index transactions_import_idx on app.transactions (import_batch_id) where import_batch_id is not null;

-- D3-3: a debt payment is an expense in the "Debt payments" category, and the debt must be open.
create or replace function app.check_transaction_debt()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.debt_id is not null then
    if not exists (select 1 from app.categories c where c.id = new.category_id and c.system_code = 'debt_payments') then
      raise exception 'a debt payment must use the debt payments category' using errcode = '23514';
    end if;
    if (tg_op = 'INSERT' or new.debt_id is distinct from old.debt_id)
       and exists (select 1 from app.debts d where d.id = new.debt_id and d.archived_at is not null) then
      raise exception 'debt is archived' using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;
create trigger transactions_check_debt before insert or update on app.transactions
  for each row execute function app.check_transaction_debt();

-- Undo an import: archive its transactions (history kept) and mark the batch.
create or replace function app.undo_import(p_batch_id uuid)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  update app.import_batches set undone_at = now() where id = p_batch_id and undone_at is null;
  if not found then
    raise exception 'import not found or already undone' using errcode = 'P0002';
  end if;
  update app.transactions set archived_at = now() where import_batch_id = p_batch_id and archived_at is null;
end;
$$;

-- ---------------------------------------------------------------------------
-- Saved debt plans (reproducible: inputs, assumptions and formula version are stored)
-- ---------------------------------------------------------------------------
create type app.debt_strategy as enum ('snowball', 'avalanche', 'hybrid');

create table app.debt_plans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 60 and name = btrim(name)),
  strategy app.debt_strategy not null,
  currency char(3) not null references app.currencies (code),
  monthly_budget_minor bigint not null check (monthly_budget_minor >= 0 and monthly_budget_minor < 1000000000000000),
  hybrid_threshold_minor bigint check (hybrid_threshold_minor >= 0 and hybrid_threshold_minor < 1000000000000000),
  input_snapshot jsonb not null check (jsonb_typeof(input_snapshot) = 'object' and pg_column_size(input_snapshot) < 262144),
  formula_version text not null check (formula_version ~ '^debt-\d+\.\d+\.\d+$'),
  summary jsonb not null check (jsonb_typeof(summary) = 'object' and pg_column_size(summary) < 16384),
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((strategy = 'hybrid') = (hybrid_threshold_minor is not null))
);

-- ---------------------------------------------------------------------------
-- Audit findings (the user's decisions) and 30-day reduction plans
-- ---------------------------------------------------------------------------
create type app.finding_kind as enum ('recurring', 'duplicate', 'category_rise', 'bank_fees');
create type app.finding_status as enum ('open', 'accepted', 'dismissed', 'snoozed');

create table app.audit_findings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  key text not null check (char_length(key) between 1 and 300),
  kind app.finding_kind not null,
  status app.finding_status not null default 'open',
  snooze_until date,
  currency char(3) not null references app.currencies (code),
  baseline_minor bigint check (baseline_minor >= 0 and baseline_minor < 1000000000000000),
  target_minor bigint check (target_minor >= 0 and target_minor < 1000000000000000),
  category_id uuid,
  detail jsonb not null default '{}' check (jsonb_typeof(detail) = 'object' and pg_column_size(detail) < 16384),
  detector_version text not null check (detector_version ~ '^audit-\d+\.\d+\.\d+$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  unique (user_id, key),
  foreign key (category_id, user_id) references app.categories (id, user_id),
  check ((status = 'snoozed') = (snooze_until is not null)),
  check (status <> 'accepted' or (target_minor is not null and baseline_minor is not null))
);

create table app.reduction_plans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  start_date date not null,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id)
);

create table app.reduction_plan_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  plan_id uuid not null,
  finding_id uuid not null,
  target_minor bigint not null check (target_minor >= 0 and target_minor < 1000000000000000),
  created_at timestamptz not null default now(),
  unique (user_id, plan_id, finding_id),
  foreign key (plan_id, user_id) references app.reduction_plans (id, user_id),
  foreign key (finding_id, user_id) references app.audit_findings (id, user_id)
);

-- ---------------------------------------------------------------------------
-- updated_at and activity log (actions only)
-- ---------------------------------------------------------------------------
create trigger debts_updated_at before update on app.debts for each row execute function app.set_updated_at();
create trigger import_batches_updated_at before update on app.import_batches for each row execute function app.set_updated_at();
create trigger import_mappings_updated_at before update on app.import_mappings for each row execute function app.set_updated_at();
create trigger debt_plans_updated_at before update on app.debt_plans for each row execute function app.set_updated_at();
create trigger audit_findings_updated_at before update on app.audit_findings for each row execute function app.set_updated_at();
create trigger reduction_plans_updated_at before update on app.reduction_plans for each row execute function app.set_updated_at();

create trigger debts_audit after insert or update on app.debts
  for each row execute function app.log_entity_change('debt');
create trigger debt_plans_audit after insert or update on app.debt_plans
  for each row execute function app.log_entity_change('debt_plan');
create trigger import_batches_audit after insert on app.import_batches
  for each row execute function app.log_entity_change('import');
create trigger reduction_plans_audit after insert or update on app.reduction_plans
  for each row execute function app.log_entity_change('reduction_plan');

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['debts', 'import_batches', 'import_mappings', 'debt_plans', 'audit_findings', 'reduction_plans', 'reduction_plan_items'] loop
    execute format('alter table app.%I enable row level security', t);
    execute format('alter table app.%I force row level security', t);
    execute format('create policy %I on app.%I for select to authenticated using (user_id = (select auth.uid()))', t || '_select_own', t);
    execute format('create policy %I on app.%I for insert to authenticated with check (user_id = (select auth.uid()))', t || '_insert_own', t);
    execute format('create policy %I on app.%I for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t || '_update_own', t);
    execute format('grant all on app.%I to service_role', t);
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- Grants: no delete; user_id, currency and links that define a record are never updatable.
-- ---------------------------------------------------------------------------
grant select on app.debts to authenticated;
grant insert (name, kind, currency, balance_minor, as_of, rate_type, rate_percent, promo_rate_percent, promo_until,
  min_kind, min_fixed_minor, min_percent, min_floor_minor, min_assumed, due_day, monthly_fee_minor,
  flat_principal_minor, flat_term_months, flat_remaining, linked_account_id) on app.debts to authenticated;
grant update (name, kind, balance_minor, as_of, rate_type, rate_percent, promo_rate_percent, promo_until,
  min_kind, min_fixed_minor, min_percent, min_floor_minor, min_assumed, due_day, monthly_fee_minor,
  flat_principal_minor, flat_term_months, flat_remaining, linked_account_id, archived_at) on app.debts to authenticated;

grant select on app.import_batches to authenticated;
grant insert (account_id, file_name, row_count, imported_count) on app.import_batches to authenticated;
grant update (undone_at) on app.import_batches to authenticated;

grant select on app.import_mappings to authenticated;
grant insert (name, mapping) on app.import_mappings to authenticated;
grant update (name, mapping, archived_at) on app.import_mappings to authenticated;

grant insert (payee, debt_id, import_batch_id) on app.transactions to authenticated;
grant update (payee) on app.transactions to authenticated;

grant select on app.debt_plans to authenticated;
grant insert (name, strategy, currency, monthly_budget_minor, hybrid_threshold_minor, input_snapshot, formula_version, summary)
  on app.debt_plans to authenticated;
grant update (name, archived_at) on app.debt_plans to authenticated;

grant select on app.audit_findings to authenticated;
grant insert (key, kind, status, snooze_until, currency, baseline_minor, target_minor, category_id, detail, detector_version)
  on app.audit_findings to authenticated;
grant update (status, snooze_until, baseline_minor, target_minor, detail, detector_version) on app.audit_findings to authenticated;

grant select on app.reduction_plans to authenticated;
grant insert (start_date) on app.reduction_plans to authenticated;
grant update (archived_at) on app.reduction_plans to authenticated;

grant select on app.reduction_plan_items to authenticated;
grant insert (plan_id, finding_id, target_minor) on app.reduction_plan_items to authenticated;

revoke all on function app.check_debt() from public, anon, authenticated;
revoke all on function app.check_transaction_debt() from public, anon, authenticated;
revoke all on function app.undo_import(uuid) from public, anon;
grant execute on function app.undo_import(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Record a debt payment and move the debt's balance snapshot in one transaction.
-- A card debt linked to a card account is paid with a transfer instead (purchases on the card are
-- already expenses; counting the repayment as spending too would count the money twice).
-- ---------------------------------------------------------------------------
create or replace function app.record_debt_payment(
  p_debt uuid, p_account uuid, p_amount_minor bigint, p_occurred_on date, p_new_balance_minor bigint, p_note text default null)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  d app.debts%rowtype;
  cat uuid;
  tx uuid;
begin
  select * into d from app.debts where id = p_debt;
  if not found then
    raise exception 'debt not found' using errcode = 'P0002';
  end if;
  if d.linked_account_id is not null then
    raise exception 'a linked card is paid with a transfer' using errcode = '23514';
  end if;
  select c.id into cat from app.categories c where c.user_id = d.user_id and c.system_code = 'debt_payments';
  if cat is null then
    raise exception 'debt payments category missing' using errcode = 'P0002';
  end if;
  insert into app.transactions (account_id, currency, kind, amount_minor, occurred_on, status, category_id, debt_id, payee, note)
  values (p_account, d.currency, 'expense', p_amount_minor, p_occurred_on, 'actual', cat, d.id, d.name, p_note)
  returning id into tx;
  if p_occurred_on >= d.as_of then
    if d.rate_type = 'flat' then
      update app.debts set flat_remaining = greatest(d.flat_remaining - 1, 0), as_of = p_occurred_on where id = d.id;
    else
      update app.debts set balance_minor = p_new_balance_minor, as_of = p_occurred_on where id = d.id;
    end if;
  end if;
  return tx;
end;
$$;
revoke all on function app.record_debt_payment(uuid, uuid, bigint, date, bigint, text) from public, anon;
grant execute on function app.record_debt_payment(uuid, uuid, bigint, date, bigint, text) to authenticated;
