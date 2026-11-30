\set ON_ERROR_STOP on
begin;
insert into auth.users(id,email) values ('55555555-5555-5555-5555-555555555555','capture@accounts.cookmarked.edw20009.workers.dev');
insert into auth.users(id,email) values ('77777777-7777-7777-7777-777777777777','captureother@accounts.cookmarked.edw20009.workers.dev');
insert into public.temp_recipe(user_id,title,url) select user_id,'Null URL 1',null from public.profile where auth_user_id='55555555-5555-5555-5555-555555555555';
insert into public.temp_recipe(user_id,title,url) select user_id,'Null URL 2',null from public.profile where auth_user_id='55555555-5555-5555-5555-555555555555';
set local role authenticated;
set local request.jwt.claim.sub='55555555-5555-5555-5555-555555555555';
do $$
declare first_result jsonb; second_result jsonb; converted jsonb;
begin
  first_result := public.capture_temp_recipe('{"url":"https://instagram.com/p/1","title":"Soup","shared_from_platform":"Instagram","author_name":"Chef","text":"preview","shared_text":"note"}');
  second_result := public.capture_temp_recipe('{"url":"https://instagram.com/p/1","title":"Again","shared_from_platform":"Instagram"}');
  if first_result->>'duplicate' <> 'false' or second_result->>'duplicate' <> 'true'
    or first_result->'capture'->>'recipe_id' <> second_result->'capture'->>'recipe_id' then
    raise exception 'Capture must return existing row';
  end if;
  begin
    insert into public.temp_recipe(user_id,title) select user_id,'Bypass' from public.profile where auth_user_id=auth.uid();
    raise exception 'Direct insert accepted';
  exception when insufficient_privilege then null; end;
  converted := public.convert_temp_recipe((first_result->'capture'->>'recipe_id')::integer,
    '{"title":"Saved","prep_time":"10 min","ingredients":"Water","instructions":"Boil","servings":4,"meal_type":"N/A","course":"N/A","author_name":"Forged"}');
  if not exists(select 1 from public.recipe where recipe_id=(converted->>'recipeId')::integer and author_name='Chef') then
    raise exception 'Conversion must copy author from the owned temporary row';
  end if;
  if exists(select 1 from public.temp_recipe where recipe_id=(first_result->'capture'->>'recipe_id')::integer) then
    raise exception 'Conversion must remove the temporary caption';
  end if;
end $$;
set local request.jwt.claim.sub='77777777-7777-7777-7777-777777777777';
do $$
declare captured jsonb;
begin
 captured := public.capture_temp_recipe('{"url":"https://instagram.com/p/1","title":"Other owner","shared_from_platform":"Instagram"}');
 if captured->>'duplicate' <> 'false' then raise exception 'Owners must have separate capture identities'; end if;
 if exists(select 1 from public.temp_recipe where title='Null URL 1') then raise exception 'Other owners inbox must remain private'; end if;
end $$;
reset role;
set local role anon;
do $$ begin
 begin
   perform public.capture_temp_recipe('{"url":"https://instagram.com/p/1"}');
   raise exception 'Anonymous capture accepted';
 exception when insufficient_privilege then null; end;
end $$;
rollback;
