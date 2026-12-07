-- Stage 2: accounts, categories, transactions and transfers stay private, consistent and EGP-only.
begin;
create extension if not exists pgtap with schema extensions;
select plan(45);

insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, created_at, updated_at)
values
  ('aaaaaaaa-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'fa@test.local', '{"locale":"ar"}', now(), now()),
  ('bbbbbbbb-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'fb@test.local', '{"locale":"en"}', now(), now());

-- Signup seeds the starter categories in the user's language.
select is((select count(*)::int from app.categories where user_id = 'aaaaaaaa-0000-0000-0000-000000000001'), 19, 'A got 19 starter categories');
select is((select name from app.categories where user_id = 'bbbbbbbb-0000-0000-0000-000000000002' and system_code = 'salary'), 'Salary', 'B''s categories are in English');
select is((select name from app.categories where user_id = 'aaaaaaaa-0000-0000-0000-000000000001' and system_code = 'salary'), 'راتب', 'A''s categories are in Arabic');
select is((select count(*)::int from app.activity_log where entity = 'category'), 0, 'seeding does not flood the activity log');

-- B's data, created as B.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-0000-0000-000000000002","role":"authenticated"}', true);
insert into app.financial_accounts (name, kind, currency, opening_balance_minor, opening_date)
values ('B bank', 'bank', 'EGP', 500000, '2026-01-01');
insert into app.financial_accounts (name, kind, currency, opening_balance_minor, opening_date)
values ('B cash', 'cash', 'EGP', 0, '2026-01-01');
insert into app.transactions (account_id, currency, kind, amount_minor, occurred_on, status, category_id)
select a.id, 'EGP', 'expense', 12345, '2026-11-02', 'actual', c.id
  from app.financial_accounts a, app.categories c where a.name = 'B bank' and c.system_code = 'food';
select app.create_transfer(
  (select id from app.financial_accounts where name = 'B bank'),
  (select id from app.financial_accounts where name = 'B cash'),
  1000, 1000, '2026-11-03', 'actual');

-- ---- Act as A ----------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000001","role":"authenticated"}', true);
-- Check transfer integrity per statement inside this test transaction.
set constraints app.transactions_transfer_integrity immediate;

select is((select count(*)::int from app.categories), 19, 'A sees only A''s categories');
select is((select count(*)::int from app.financial_accounts), 0, 'A sees none of B''s accounts');
select is((select count(*)::int from app.transactions), 0, 'A sees none of B''s transactions');
select is((select count(*)::int from app.transfers), 0, 'A sees none of B''s transfers');
select is((select count(*)::int from app.v_account_balances), 0, 'A sees none of B''s balances through the view');
select is((select count(*)::int from app.system_categories), 19, 'starter list is readable');

select lives_ok($$ insert into app.financial_accounts (name, kind, currency, opening_balance_minor, opening_date) values ('Main bank', 'bank', 'EGP', 1000000, '2026-01-01') $$, 'A can open an EGP account');
select lives_ok($$ insert into app.financial_accounts (name, kind, currency, opening_balance_minor, opening_date) values ('Wallet', 'cash', 'EGP', 20000, '2026-01-01') $$, 'A can open a second account');
select lives_ok($$ insert into app.financial_accounts (name, kind, currency, opening_balance_minor, opening_date) values ('Card', 'credit_card', 'EGP', -50000, '2026-01-01') $$, 'a credit card can open below zero');
select throws_ok($$ insert into app.financial_accounts (name, kind, currency, opening_balance_minor, opening_date) values ('Dollars', 'bank', 'USD', 0, '2026-01-01') $$, '23514', null, 'USD accounts are refused while EGP-only (D2-3)');
select throws_ok($$ insert into app.financial_accounts (user_id, name, kind, currency, opening_date) values ('bbbbbbbb-0000-0000-0000-000000000002', 'Forged', 'bank', 'EGP', '2026-01-01') $$, '42501', null, 'A cannot set user_id on insert');
select throws_ok($$ insert into app.financial_accounts (name, kind, currency, opening_date) values ('main bank', 'bank', 'EGP', '2026-01-01') $$, '23505', null, 'account names are unique per user, ignoring case');

-- Valid transactions.
select lives_ok($$ insert into app.transactions (account_id, currency, kind, amount_minor, occurred_on, status, category_id)
  select a.id, 'EGP', 'income', 1500000, '2026-11-25', 'actual', c.id from app.financial_accounts a, app.categories c
  where a.name = 'Main bank' and c.system_code = 'salary' $$, 'A records salary');
select lives_ok($$ insert into app.transactions (account_id, currency, kind, amount_minor, occurred_on, status, category_id)
  select a.id, 'EGP', 'expense', 250000, '2026-11-26', 'actual', c.id from app.financial_accounts a, app.categories c
  where a.name = 'Main bank' and c.system_code = 'housing' $$, 'A records rent');
select lives_ok($$ insert into app.transactions (account_id, currency, kind, amount_minor, occurred_on, status, category_id)
  select a.id, 'EGP', 'expense', 100000, '2200-01-01', 'planned', c.id from app.financial_accounts a, app.categories c
  where a.name = 'Main bank' and c.system_code = 'education' $$, 'a planned item may be in the future');

-- Ownership and consistency are enforced by the database.
select throws_ok($$ insert into app.transactions (account_id, currency, kind, amount_minor, occurred_on, category_id)
  select (select id from app.financial_accounts where false), 'EGP', 'expense', 1, '2026-11-01', c.id from app.categories c where c.system_code = 'food' $$,
  '23502', null, 'an account is required');
select throws_ok($$ insert into app.transactions (account_id, currency, kind, amount_minor, occurred_on, category_id)
  select id, 'EGP', 'expense', 1, '2026-11-01', 'cccccccc-0000-0000-0000-000000000000' from app.financial_accounts where name = 'Main bank' $$,
  '23503', null, 'a category that does not exist is rejected');
reset role;
create temp table b_ids as
  select (select id from app.financial_accounts where name = 'B bank') as b_account,
         (select id from app.categories where user_id = 'bbbbbbbb-0000-0000-0000-000000000002' and system_code = 'food') as b_category,
         (select id from app.transfers limit 1) as b_transfer;
grant select on b_ids to authenticated;
set local role authenticated;
select throws_ok($$ insert into app.transactions (account_id, currency, kind, amount_minor, occurred_on, category_id)
  select b_account, 'EGP', 'expense', 1, '2026-11-01', (select id from app.categories where system_code = 'food') from b_ids $$,
  '23503', null, 'A cannot post to B''s account');
select throws_ok($$ insert into app.transactions (account_id, currency, kind, amount_minor, occurred_on, category_id)
  select (select id from app.financial_accounts where name = 'Main bank'), 'EGP', 'expense', 1, '2026-11-01', b_category from b_ids $$,
  '23503', null, 'A cannot use B''s category');
select throws_ok($$ insert into app.transactions (account_id, currency, kind, amount_minor, occurred_on, category_id)
  select (select id from app.financial_accounts where name = 'Main bank'), 'USD', 'expense', 1, '2026-11-01', (select id from app.categories where system_code = 'food') $$,
  '23503', null, 'transaction currency must match the account');
select throws_ok($$ insert into app.transactions (account_id, currency, kind, amount_minor, occurred_on, category_id)
  select (select id from app.financial_accounts where name = 'Main bank'), 'EGP', 'income', 1, '2026-11-01', (select id from app.categories where system_code = 'food') $$,
  '23514', null, 'income cannot use an expense category');
select throws_ok($$ insert into app.transactions (account_id, currency, kind, amount_minor, occurred_on)
  select id, 'EGP', 'expense', 1, '2026-11-01' from app.financial_accounts where name = 'Main bank' $$,
  '23514', null, 'an expense needs a category');
select throws_ok($$ insert into app.transactions (account_id, currency, kind, amount_minor, occurred_on, category_id)
  select (select id from app.financial_accounts where name = 'Main bank'), 'EGP', 'expense', 0, '2026-11-01', (select id from app.categories where system_code = 'food') $$,
  '23514', null, 'amounts must be positive');
select throws_ok($$ insert into app.transactions (account_id, currency, kind, amount_minor, occurred_on, status, category_id)
  select (select id from app.financial_accounts where name = 'Main bank'), 'EGP', 'expense', 1, '2200-01-01', 'actual', (select id from app.categories where system_code = 'food') $$,
  '23514', null, 'an actual transaction cannot be in the future');
select throws_ok($$ insert into app.transactions (account_id, currency, kind, amount_minor, occurred_on, category_id, transfer_id)
  select (select id from app.financial_accounts where name = 'Main bank'), 'EGP', 'transfer_in', 1, '2026-11-01', null, b_transfer from b_ids $$,
  '23503', null, 'A cannot attach a leg to B''s transfer');

-- Column grants: no delete, no edits to identity or a leg's nature.
select throws_ok($$ delete from app.transactions $$, '42501', null, 'transactions cannot be deleted, only archived');
select throws_ok($$ update app.transactions set kind = 'income' $$, '42501', null, 'kind cannot be changed after creation');
select throws_ok($$ update app.transactions set user_id = 'bbbbbbbb-0000-0000-0000-000000000002' $$, '42501', null, 'user_id cannot be changed');
select throws_ok($$ update app.financial_accounts set currency = 'EGP' $$, '42501', null, 'account currency cannot be changed');

-- Transfers.
select lives_ok($$ select app.create_transfer((select id from app.financial_accounts where name = 'Main bank'),
  (select id from app.financial_accounts where name = 'Wallet'), 300000, 300000, '2026-11-27', 'actual', null) $$, 'A moves money between own accounts');
select is((select count(*)::int from app.transactions where transfer_id is not null), 2, 'a transfer writes exactly two legs');
select throws_ok($$ select app.create_transfer((select id from app.financial_accounts where name = 'Main bank'),
  (select id from app.financial_accounts where name = 'Main bank'), 1, 1, '2026-11-27', 'actual') $$, '23514', null, 'a transfer needs two different accounts');
select throws_ok($$ select app.create_transfer((select id from app.financial_accounts where name = 'Main bank'),
  (select id from app.financial_accounts where name = 'Wallet'), 100, 99, '2026-11-27', 'actual') $$, '23514', null, 'a same-currency transfer needs equal amounts');
select is((select count(*)::int from app.transactions where transfer_id is not null), 2, 'failed transfers leave nothing behind');
select throws_ok($$ update app.transactions set amount_minor = 1 where kind = 'transfer_out' $$, '23514', null, 'editing one leg alone is refused');
select throws_ok($$ select app.update_transfer(b_transfer, 1, 1, '2026-11-27', 'actual') from b_ids $$, '23503', null, 'A cannot edit B''s transfer');

-- Archived accounts take no new entries.
update app.financial_accounts set archived_at = now() where name = 'Card';
select throws_ok($$ insert into app.transactions (account_id, currency, kind, amount_minor, occurred_on, category_id)
  select (select id from app.financial_accounts where name = 'Card'), 'EGP', 'expense', 1, '2026-11-01', (select id from app.categories where system_code = 'food') $$,
  '23514', null, 'an archived account takes no new transactions');

-- Balances: opening + actual inflows - actual outflows; planned kept apart; transfers move, not create, money.
select is((select actual_balance_minor from app.v_account_balances where name = 'Main bank'), '1950000', 'bank balance = 10,000 + 15,000 - 2,500 - 3,000');
select is((select actual_balance_minor from app.v_account_balances where name = 'Wallet'), '320000', 'wallet balance = 200 + 3,000');
select is((select planned_net_minor from app.v_account_balances where name = 'Main bank'), '-100000', 'planned items are reported separately');

-- Anonymous callers.
reset role;
set local role anon;
select throws_ok($$ select count(*) from app.transactions $$, '42501', null, 'anonymous callers cannot read transactions');

select * from finish();
rollback;
