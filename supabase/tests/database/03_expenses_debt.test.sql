-- Stage 3: debts, imports, debt plans, audit findings and reduction plans stay private and consistent.
begin;
create extension if not exists pgtap with schema extensions;
select plan(55);

insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, created_at, updated_at)
values
  ('aaaaaaaa-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'da@test.local', '{"locale":"en"}', now(), now()),
  ('bbbbbbbb-0000-0000-0000-000000000004', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'db@test.local', '{"locale":"ar"}', now(), now());

-- Starter categories now include the three PRD additions; reseeding skips a name the user already uses.
select is((select count(*)::int from app.categories where user_id = 'aaaaaaaa-0000-0000-0000-000000000003'), 22, 'new users get 22 starter categories');
select is((select name from app.categories where user_id = 'aaaaaaaa-0000-0000-0000-000000000003' and system_code = 'debt_payments'), 'Debt payments', 'Debt payments category exists');
update app.categories set system_code = null where user_id = 'aaaaaaaa-0000-0000-0000-000000000003' and system_code = 'insurance';
select lives_ok($$ select app.seed_user_categories('aaaaaaaa-0000-0000-0000-000000000003') $$, 'reseeding with a same-named category does not fail');
select is((select count(*)::int from app.categories where user_id = 'aaaaaaaa-0000-0000-0000-000000000003' and lower(name) = 'insurance'), 1, 'and does not duplicate the name');

-- ---- B's data -----------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-0000-0000-000000000004","role":"authenticated"}', true);
insert into app.financial_accounts (name, kind, currency, opening_balance_minor, opening_date) values ('B card', 'credit_card', 'EGP', -100000, '2026-01-01');
insert into app.debts (name, kind, currency, balance_minor, as_of, rate_type, rate_percent, min_kind, min_fixed_minor, due_day)
values ('B loan', 'loan', 'EGP', 500000, '2026-12-01', 'apr_monthly', 20, 'fixed', 20000, 5);
insert into app.import_batches (account_id, file_name, row_count, imported_count)
select id, 'b.csv', 1, 1 from app.financial_accounts where name = 'B card';
insert into app.audit_findings (key, kind, currency, detector_version) values ('duplicate:x:y', 'duplicate', 'EGP', 'audit-1.0.0');

reset role;
create temp table b_ids as
  select (select id from app.financial_accounts where name = 'B card') as b_account,
         (select id from app.debts where name = 'B loan') as b_debt,
         (select id from app.import_batches where file_name = 'b.csv') as b_batch,
         (select id from app.audit_findings where key = 'duplicate:x:y') as b_finding,
         (select id from app.categories where user_id = 'bbbbbbbb-0000-0000-0000-000000000004' and system_code = 'food') as b_category;
grant select on b_ids to authenticated;

-- ---- Act as A -----------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000003","role":"authenticated"}', true);

select is((select count(*)::int from app.debts), 0, 'A sees none of B''s debts');
select is((select count(*)::int from app.import_batches), 0, 'A sees none of B''s imports');
select is((select count(*)::int from app.audit_findings), 0, 'A sees none of B''s findings');
select is((select count(*)::int from app.debt_plans), 0, 'A sees none of B''s plans');

insert into app.financial_accounts (name, kind, currency, opening_balance_minor, opening_date) values ('A bank', 'bank', 'EGP', 1000000, '2026-01-01');
insert into app.financial_accounts (name, kind, currency, opening_balance_minor, opening_date) values ('A card', 'credit_card', 'EGP', -250000, '2026-01-01');

-- Debts
select lives_ok($$ insert into app.debts (name, kind, currency, balance_minor, as_of, rate_type, rate_percent, min_kind, min_fixed_minor, due_day)
  values ('Car loan', 'loan', 'EGP', 2000000, '2026-12-01', 'apr_monthly', 18, 'fixed', 100000, 10) $$, 'A adds a debt');
select lives_ok($$ insert into app.debts (name, kind, currency, balance_minor, as_of, rate_type, rate_percent, min_kind, min_percent, min_floor_minor, due_day, linked_account_id)
  select 'Visa', 'credit_card', 'EGP', 0, '2026-12-01', 'monthly', 3.25, 'percent', 5, 15000, 25, id from app.financial_accounts where name = 'A card' $$, 'a card debt can link to A''s card account');
select lives_ok($$ insert into app.debts (name, kind, currency, balance_minor, as_of, rate_type, rate_percent, min_kind, due_day, flat_principal_minor, flat_term_months, flat_remaining)
  values ('Phone', 'instalment', 'EGP', 0, '2026-12-01', 'flat', 10, 'unknown', 5, 2400000, 12, 9) $$, 'a flat-rate instalment loan');
select lives_ok($$ insert into app.debts (name, kind, currency, balance_minor, as_of, rate_type, rate_percent, min_kind, min_fixed_minor, due_day)
  values ('Daily card', 'credit_card', 'EGP', 100000, '2026-12-01', 'daily', 24, 'fixed', 5000, 1) $$, 'an unsupported convention can be stored (and is flagged by the app)');
select throws_ok($$ insert into app.debts (name, kind, currency, balance_minor, as_of, rate_type, rate_percent, min_kind, min_fixed_minor, due_day)
  values ('Dollar', 'loan', 'USD', 1, '2026-12-01', 'zero', 0, 'fixed', 1, 1) $$, '23514', null, 'USD debts are refused while EGP-only');
select throws_ok($$ insert into app.debts (user_id, name, kind, currency, balance_minor, as_of, rate_type, min_kind, min_fixed_minor, due_day)
  values ('bbbbbbbb-0000-0000-0000-000000000004', 'Forged', 'loan', 'EGP', 1, '2026-12-01', 'zero', 'fixed', 1, 1) $$, '42501', null, 'A cannot set user_id');
select throws_ok($$ insert into app.debts (name, kind, currency, balance_minor, as_of, rate_type, rate_percent, min_kind, due_day)
  values ('No min', 'loan', 'EGP', 1, '2026-12-01', 'apr_monthly', 10, 'fixed', 1) $$, '23514', null, 'a fixed minimum needs an amount');
select throws_ok($$ insert into app.debts (name, kind, currency, balance_minor, as_of, rate_type, rate_percent, min_kind, due_day)
  values ('Flat bad', 'loan', 'EGP', 1, '2026-12-01', 'flat', 10, 'unknown', 1) $$, '23514', null, 'a flat loan needs its terms');
select throws_ok($$ insert into app.debts (name, kind, currency, balance_minor, as_of, rate_type, rate_percent, min_kind, min_fixed_minor, due_day)
  values ('No rate', 'loan', 'EGP', 1, '2026-12-01', 'apr_monthly', null, 'fixed', 1, 1) $$, '23514', null, 'a rate is required unless zero or unknown');
select throws_ok($$ insert into app.debts (name, kind, currency, balance_minor, as_of, rate_type, rate_percent, min_kind, min_fixed_minor, due_day)
  values ('Bad day', 'loan', 'EGP', 1, '2026-12-01', 'zero', 0, 'fixed', 1, 32) $$, '23514', null, 'due day is 1 to 31');
select throws_ok($$ insert into app.debts (name, kind, currency, balance_minor, as_of, rate_type, rate_percent, min_kind, min_fixed_minor, due_day, linked_account_id)
  select 'Linked bank', 'loan', 'EGP', 1, '2026-12-01', 'zero', 0, 'fixed', 1, 1, id from app.financial_accounts where name = 'A bank' $$, '23514', null, 'only a card account can be linked');
select throws_ok($$ insert into app.debts (name, kind, currency, balance_minor, as_of, rate_type, rate_percent, min_kind, min_fixed_minor, due_day, linked_account_id)
  select 'Linked B', 'credit_card', 'EGP', 1, '2026-12-01', 'zero', 0, 'fixed', 1, 1, b_account from b_ids $$, '23503', null, 'B''s account cannot be linked');
select throws_ok($$ insert into app.debts (name, kind, currency, balance_minor, as_of, rate_type, rate_percent, min_kind, min_fixed_minor, due_day)
  values ('car loan', 'loan', 'EGP', 1, '2026-12-01', 'zero', 0, 'fixed', 1, 1) $$, '23505', null, 'debt names are unique per user, ignoring case');
select is_empty($$ update app.debts set name = 'Hacked' where id = (select b_debt from b_ids) returning id $$, 'A cannot update B''s debt');
select throws_ok($$ update app.debts set currency = 'EGP' where name = 'Car loan' $$, '42501', null, 'currency is never updatable');
select throws_ok($$ delete from app.debts where name = 'Car loan' $$, '42501', null, 'debts cannot be deleted');

-- Debt payments (D3-3): one expense in the Debt payments category, counted once.
select lives_ok($$ insert into app.transactions (account_id, currency, kind, amount_minor, occurred_on, status, category_id, debt_id, payee)
  select a.id, 'EGP', 'expense', 100000, '2026-12-10', 'actual', c.id, d.id, 'Car finance'
    from app.financial_accounts a, app.categories c, app.debts d
   where a.name = 'A bank' and c.system_code = 'debt_payments' and d.name = 'Car loan' $$, 'A records a debt payment');
select is((select actual_balance_minor from app.v_account_balances where name = 'A bank'), '900000', 'the payment leaves the bank once');
select throws_ok($$ insert into app.transactions (account_id, currency, kind, amount_minor, occurred_on, status, category_id, debt_id)
  select a.id, 'EGP', 'expense', 1, '2026-12-10', 'actual', c.id, d.id
    from app.financial_accounts a, app.categories c, app.debts d
   where a.name = 'A bank' and c.system_code = 'food' and d.name = 'Car loan' $$, '23514', null, 'a debt payment must use the Debt payments category');
select throws_ok($$ insert into app.transactions (account_id, currency, kind, amount_minor, occurred_on, status, category_id, debt_id)
  select a.id, 'EGP', 'income', 1, '2026-12-10', 'actual', c.id, d.id
    from app.financial_accounts a, app.categories c, app.debts d
   where a.name = 'A bank' and c.system_code = 'salary' and d.name = 'Car loan' $$, '23514', null, 'income cannot be a debt payment');
select throws_ok($$ insert into app.transactions (account_id, currency, kind, amount_minor, occurred_on, status, category_id, debt_id)
  select a.id, 'EGP', 'expense', 1, '2026-12-10', 'actual', c.id, (select b_debt from b_ids)
    from app.financial_accounts a, app.categories c
   where a.name = 'A bank' and c.system_code = 'debt_payments' $$, '23503', null, 'A cannot pay into B''s debt');
update app.debts set archived_at = now() where name = 'Daily card';
select throws_ok($$ insert into app.transactions (account_id, currency, kind, amount_minor, occurred_on, status, category_id, debt_id)
  select a.id, 'EGP', 'expense', 1, '2026-12-10', 'actual', c.id, d.id
    from app.financial_accounts a, app.categories c, app.debts d
   where a.name = 'A bank' and c.system_code = 'debt_payments' and d.name = 'Daily card' $$, '23514', null, 'no payments to an archived debt');

-- Imports
select lives_ok($$ insert into app.import_batches (account_id, file_name, row_count, imported_count)
  select id, 'statement.csv', 2, 2 from app.financial_accounts where name = 'A bank' $$, 'A records an import');
select throws_ok($$ insert into app.import_batches (account_id, file_name, row_count, imported_count)
  select b_account, 'x.csv', 1, 1 from b_ids $$, '23503', null, 'A cannot import into B''s account');
select lives_ok($$ insert into app.transactions (account_id, currency, kind, amount_minor, occurred_on, status, category_id, payee, import_batch_id)
  select a.id, 'EGP', 'expense', v.amt, '2026-12-05', 'actual', c.id, 'Imported', b.id
    from app.financial_accounts a, app.categories c, app.import_batches b, (values (1000), (2000)) v(amt)
   where a.name = 'A bank' and c.system_code = 'shopping' and b.file_name = 'statement.csv' $$, 'imported rows go in with their batch');
select throws_ok($$ insert into app.transactions (account_id, currency, kind, amount_minor, occurred_on, status, category_id, import_batch_id)
  select a.id, 'EGP', 'expense', 1, '2026-12-05', 'actual', c.id, (select b_batch from b_ids)
    from app.financial_accounts a, app.categories c where a.name = 'A bank' and c.system_code = 'shopping' $$, '23503', null, 'A cannot attach rows to B''s import');
select lives_ok($$ select app.undo_import((select id from app.import_batches where file_name = 'statement.csv')) $$, 'A can undo an import');
select is((select count(*)::int from app.transactions where payee = 'Imported' and archived_at is not null), 2, 'undo archives the imported rows, keeping history');
select throws_ok($$ select app.undo_import((select id from app.import_batches where file_name = 'statement.csv')) $$, 'P0002', null, 'an import is undone once');
select throws_ok($$ select app.undo_import((select b_batch from b_ids)) $$, 'P0002', null, 'A cannot undo B''s import');
select throws_ok($$ insert into app.import_mappings (name, mapping) values ('Bad', '[]') $$, '23514', null, 'a mapping must be an object');

-- Saved debt plans
select lives_ok($$ insert into app.debt_plans (name, strategy, currency, monthly_budget_minor, input_snapshot, formula_version, summary)
  values ('Plan', 'avalanche', 'EGP', 500000, '{"debts":[]}', 'debt-1.0.0', '{"months":0}') $$, 'A saves a plan');
select throws_ok($$ insert into app.debt_plans (name, strategy, currency, monthly_budget_minor, input_snapshot, formula_version, summary)
  values ('Hybrid', 'hybrid', 'EGP', 1, '{}', 'debt-1.0.0', '{}') $$, '23514', null, 'a hybrid plan needs its threshold');
select throws_ok($$ insert into app.debt_plans (name, strategy, currency, monthly_budget_minor, input_snapshot, formula_version, summary)
  values ('Bad', 'snowball', 'EGP', 1, '{}', 'v1', '{}') $$, '23514', null, 'the formula version is recorded in its own format');
select throws_ok($$ update app.debt_plans set input_snapshot = '{}' $$, '42501', null, 'saved inputs cannot be changed');

-- Findings and reduction plans
select lives_ok($$ insert into app.audit_findings (key, kind, status, currency, baseline_minor, target_minor, category_id, detector_version)
  select 'recurring:netflix:x:monthly', 'recurring', 'accepted', 'EGP', 12000, 0, id, 'audit-1.0.0' from app.categories where system_code = 'subscriptions' $$, 'A accepts a finding with a target');
select throws_ok($$ insert into app.audit_findings (key, kind, status, currency, detector_version) values ('recurring:netflix:x:monthly', 'recurring', 'open', 'EGP', 'audit-1.0.0') $$, '23505', null, 'one decision per finding key');
select throws_ok($$ insert into app.audit_findings (key, kind, status, currency, detector_version) values ('k2', 'recurring', 'accepted', 'EGP', 'audit-1.0.0') $$, '23514', null, 'accepting needs a baseline and a target');
select throws_ok($$ insert into app.audit_findings (key, kind, status, currency, detector_version) values ('k3', 'recurring', 'snoozed', 'EGP', 'audit-1.0.0') $$, '23514', null, 'snoozing needs a date');
select throws_ok($$ insert into app.audit_findings (key, kind, currency, category_id, detector_version) select 'k4', 'category_rise', 'EGP', b_category, 'audit-1.0.0' from b_ids $$, '23503', null, 'B''s category cannot be used');
insert into app.reduction_plans (start_date) values ('2026-12-14');
select lives_ok($$ insert into app.reduction_plan_items (plan_id, finding_id, target_minor)
  select p.id, f.id, 0 from app.reduction_plans p, app.audit_findings f $$, 'A adds a finding to a 30-day plan');
select throws_ok($$ insert into app.reduction_plan_items (plan_id, finding_id, target_minor)
  select p.id, (select b_finding from b_ids), 0 from app.reduction_plans p $$, '23503', null, 'B''s finding cannot be added');
select throws_ok($$ delete from app.audit_findings $$, '42501', null, 'findings cannot be deleted');

-- Activity log: actions only
select ok(exists (select 1 from app.activity_log where action = 'debt.created'), 'debt creation is logged');
select ok(exists (select 1 from app.activity_log where action = 'import.created'), 'imports are logged');

-- Anonymous callers
reset role;
set local role anon;
select throws_ok($$ select * from app.debts $$, '42501', null, 'anon cannot read debts');
select throws_ok($$ select app.undo_import(gen_random_uuid()) $$, '42501', null, 'anon cannot undo imports');

select * from finish();
rollback;
