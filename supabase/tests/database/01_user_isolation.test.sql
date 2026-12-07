-- Proves that one user cannot read, change, delete or forge another user's records,
-- and that anonymous callers see nothing.
begin;
create extension if not exists pgtap with schema extensions;
select plan(25);

-- Two users, created the same way Supabase Auth creates them (trigger builds their rows).
insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, created_at, updated_at)
values
  ('11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'a@test.local', '{"locale":"ar"}', now(), now()),
  ('22222222-2222-2222-2222-222222222222', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'b@test.local', '{"locale":"en"}', now(), now());

select is((select count(*)::int from app.profiles where user_id in ('11111111-1111-1111-1111-111111111111', '22222222-2222-2222-2222-222222222222')), 2, 'trigger created a profile per user');
select is((select locale::text from app.user_preferences where user_id = '22222222-2222-2222-2222-222222222222'), 'en', 'signup locale is stored');

-- ---- Act as user A -------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);

select is((select count(*)::int from app.profiles), 1, 'A sees exactly one profile');
select is((select user_id::text from app.profiles), '11111111-1111-1111-1111-111111111111', 'A sees only A''s profile');
select is((select count(*)::int from app.user_preferences), 1, 'A sees exactly one preferences row');
select is((select count(*)::int from app.activity_log where user_id <> '11111111-1111-1111-1111-111111111111'), 0, 'A sees no other user''s activity');
select is((select count(*)::int from app.profiles where user_id = '22222222-2222-2222-2222-222222222222'), 0, 'A cannot read B by id');

-- Updates on B's rows affect nothing.
update app.user_preferences set locale = 'ar' where user_id = '22222222-2222-2222-2222-222222222222';
update app.profiles set display_name = 'hijacked' where user_id = '22222222-2222-2222-2222-222222222222';
select lives_ok($$ update app.profiles set display_name = 'Amina' where user_id = '11111111-1111-1111-1111-111111111111' $$, 'A can update own display name');

-- Forged ownership and mass assignment are refused by column grants.
select throws_ok($$ update app.profiles set user_id = '22222222-2222-2222-2222-222222222222' $$, '42501', null, 'A cannot change user_id');
select throws_ok($$ update app.user_preferences set created_at = now() $$, '42501', null, 'A cannot set system timestamps');
select throws_ok($$ insert into app.profiles (user_id) values ('22222222-2222-2222-2222-222222222222') $$, '42501', null, 'A cannot insert a profile for B');
select throws_ok($$ insert into app.activity_log (user_id, action, entity) values ('22222222-2222-2222-2222-222222222222', 'fake.action', 'user') $$, '42501', null, 'A cannot write audit records');
select throws_ok($$ delete from app.profiles $$, '42501', null, 'A cannot delete profiles directly');
select throws_ok($$ delete from app.activity_log $$, '42501', null, 'A cannot delete audit records');
select throws_ok($$ update app.currencies set minor_unit = 0 $$, '42501', null, 'A cannot change reference data');

-- Validation lives in the database too.
select throws_ok($$ update app.user_preferences set month_start_day = 29 $$, '23514', null, 'month start day above 28 rejected');
select throws_ok($$ update app.user_preferences set timezone = 'Mars/Olympus' $$, '23514', null, 'unknown timezone rejected');
-- Stage 2 (D2-3): only enabled currencies may be chosen; unknown ones fail the same check first.
select throws_ok($$ update app.user_preferences set default_currency = 'XXX' $$, '23514', null, 'unknown currency rejected');
select throws_ok($$ update app.user_preferences set default_currency = 'USD' $$, '23514', null, 'a currency not enabled yet is rejected');
select is((select count(*)::int from app.currencies), 7, 'signed-in users can read reference currencies');

-- ---- Back to the owner: B's data is untouched ------------------------------
reset role;
select is((select locale::text from app.user_preferences where user_id = '22222222-2222-2222-2222-222222222222'), 'en', 'B''s locale unchanged by A');
select is((select display_name from app.profiles where user_id = '22222222-2222-2222-2222-222222222222'), null, 'B''s profile unchanged by A');
select is((select display_name from app.profiles where user_id = '11111111-1111-1111-1111-111111111111'), 'Amina', 'A''s own update applied');

-- ---- Anonymous caller -------------------------------------------------------
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select throws_ok($$ select * from app.profiles $$, '42501', null, 'anon cannot read profiles');
select throws_ok($$ select * from app.currencies $$, '42501', null, 'anon cannot read reference data');

select * from finish();
rollback;
