-- pgTAP acceptance tests for 018_customer_profiles.sql.
-- Run only in a disposable Supabase test database after applying 001-018 there.
begin;
select plan(8);
insert into auth.users (id,aud,role,email,encrypted_password,raw_app_meta_data,raw_user_meta_data)
values ('11000000-0000-4000-8000-000000000018','authenticated','authenticated','profiles@example.invalid','','{}','{}');
insert into public.companies(id,owner_id,name,slug)
values ('21000000-0000-4000-8000-000000000018','11000000-0000-4000-8000-000000000018','Profiles','profiles-018');
insert into public.surveys(id,company_id,title,status)
values ('31000000-0000-4000-8000-000000000018','21000000-0000-4000-8000-000000000018','Active','active');
insert into public.responses(id,survey_id,answers)
values ('41000000-0000-4000-8000-000000000018','31000000-0000-4000-8000-000000000018','{"rating":5}'),
       ('41000000-0000-4000-8000-000000000019','31000000-0000-4000-8000-000000000018','{"rating":4}');
select ok(has_function_privilege('anon','public.register_customer_profile(uuid,uuid,text,text,text,jsonb,text,text)','EXECUTE'),'anon can register own profile via RPC');
select ok(not has_table_privilege('anon','public.customer_profiles','SELECT'),'anon cannot read profiles');
select lives_ok($$select public.register_customer_profile('31000000-0000-4000-8000-000000000018','41000000-0000-4000-8000-000000000018','Ana','5585999999999',null,'{"coupon":true,"surveys":false,"offers":false}')$$,'registers with coupon-only consent');
select lives_ok($$select public.register_customer_profile('31000000-0000-4000-8000-000000000018','41000000-0000-4000-8000-000000000019','Ana Silva','5585999999999','ana@example.com','{"coupon":false,"surveys":true,"offers":false}')$$,'deduplicates by whatsapp in company');
select is((select count(*)::integer from public.customer_profiles where company_id='21000000-0000-4000-8000-000000000018'),1,'one profile per company/contact');
select is((select count(*)::integer from public.customer_profile_consents),6,'consent history is append-only per purpose');
select is((select granted from public.customer_profile_consents where purpose='surveys' order by created_at desc limit 1),true,'latest survey consent wins');
select throws_ok($$select public.register_customer_profile('31000000-0000-4000-8000-000000000018','41000000-0000-4000-8000-000000000019','Ana','5585999999999',null,'{"coupon":false,"surveys":false,"offers":false}')$$,'22023','Invalid customer profile','requires at least one consent');
select * from finish();
rollback;
