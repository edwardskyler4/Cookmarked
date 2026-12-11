\set ON_ERROR_STOP on
begin;
insert into auth.users(id,email) values ('55555555-5555-5555-5555-555555555555','capture@accounts.cookmarked.edw20009.workers.dev');
insert into auth.users(id,email) values ('77777777-7777-7777-7777-777777777777','captureother@accounts.cookmarked.edw20009.workers.dev');
insert into public.temp_recipe(user_id,title,url) select user_id,'Null URL 1',null from public.profile where auth_user_id='55555555-5555-5555-5555-555555555555';
insert into public.temp_recipe(user_id,title,url) select user_id,'Null URL 2',null from public.profile where auth_user_id='55555555-5555-5555-5555-555555555555';
set local role authenticated;
set local request.jwt.claim.sub='55555555-5555-5555-5555-555555555555';
do $$
declare
  captured jsonb;
  temp_id integer;
  saved_id integer;
  error_field text;
  original text := 'https://instagram.com/reel/Original/?igsh=tracking';
  replacement text := 'https://www.facebook.com/photo?fbid=123';
  original_embed jsonb := '{"platform":"Instagram","postUrl":"https://www.instagram.com/reel/Original/"}';
  replacement_embed jsonb := '{"platform":"Facebook","postUrl":"https://www.facebook.com/photo?fbid=123"}';
  completed jsonb := '{"title":"Completed","prep_time":"10 min","ingredients":"Water","instructions":"Boil","servings":4,"meal_type":"N/A","course":"N/A"}';
begin
  captured := public.capture_temp_recipe(jsonb_build_object('url', original, 'shared_from_platform', 'Instagram', 'embed', original_embed));
  temp_id := (captured->'capture'->>'recipe_id')::integer;
  if captured->'capture'->'embed' is distinct from original_embed then
    raise exception 'Capture must persist a validated embed';
  end if;
  begin
    perform public.capture_temp_recipe(jsonb_build_object('url', original, 'shared_from_platform', 'Instagram', 'embed', jsonb_set(original_embed, '{postUrl}', '"https://www.instagram.com/reel/Different/"')));
    raise exception 'Unrelated embed accepted for a duplicate capture';
  exception when invalid_parameter_value then null; end;
  begin
    perform public.capture_temp_recipe(jsonb_build_object('url', original, 'shared_from_platform', 'Instagram', 'embed', original_embed || '{"html":"<script>"}'));
    raise exception 'Arbitrary embed markup accepted';
  exception when invalid_parameter_value then null; end;

  begin
    perform public.save_recipe_edit(temp_id, U&'{"prep_time":"−\00A05 min"}'::jsonb, true);
    raise exception 'Editing a draft accepted negative prep time';
  exception when invalid_parameter_value then
    get stacked diagnostics error_field = pg_exception_hint;
    if error_field is distinct from 'prep_time' then raise; end if;
  end;
  perform public.save_recipe_edit(temp_id, jsonb_build_object('title', '', 'url', replacement, 'embed', replacement_embed), true);
  if not exists (select 1 from public.temp_recipe where recipe_id=temp_id and url=original and draft->'embed'=replacement_embed) then
    raise exception 'Saving an unfinished draft must preserve capture identity and save the replacement embed';
  end if;
  if (public.capture_temp_recipe(jsonb_build_object('url', original, 'shared_from_platform', 'Instagram'))->>'duplicate')::boolean is distinct from true then
    raise exception 'Editing a draft changed the duplicate identity';
  end if;
  saved_id := (public.convert_temp_recipe(temp_id, completed || jsonb_build_object('url', replacement))->>'recipeId')::integer;
  if not exists (select 1 from public.recipe where recipe_id=saved_id and embed=replacement_embed) then
    raise exception 'Conversion must copy the saved draft embed from the owned temporary row';
  end if;
  if (public.convert_temp_recipe(temp_id, completed)->>'recipeId')::integer is distinct from saved_id then
    raise exception 'Conversion retry did not return the existing recipe';
  end if;
  begin
    perform public.save_recipe_edit(saved_id, completed || '{"prep_time":"-5 min"}', false);
    raise exception 'Editing a completed recipe accepted negative prep time';
  exception when invalid_parameter_value then
    get stacked diagnostics error_field = pg_exception_hint;
    if error_field is distinct from 'prep_time' then raise; end if;
  end;
  perform public.save_recipe_edit(saved_id, completed || '{"url":"https://example.com/recipe"}', false);
  if not exists (select 1 from public.recipe where recipe_id=saved_id and url='https://example.com/recipe' and embed is null) then
    raise exception 'Changing a completed recipe source must clear the previous embed';
  end if;

  perform pg_catalog.set_config('request.jwt.claim.sub', '77777777-7777-7777-7777-777777777777', true);
  begin
    perform public.save_recipe_edit(saved_id, completed, false);
    raise exception 'Another user could edit the completed recipe';
  exception when no_data_found then null; end;
  perform pg_catalog.set_config('request.jwt.claim.sub', '55555555-5555-5555-5555-555555555555', true);
end $$;
do $$
declare
  temp_id integer;
  saved_id integer;
  final_url text;
  original text := 'https://www.instagram.com/reel/Restored/';
  original_embed jsonb := jsonb_build_object('platform', 'Instagram', 'postUrl', original);
  completed jsonb := '{"title":"Completed","prep_time":"10 min","ingredients":"Water","instructions":"Boil","servings":4,"meal_type":"N/A","course":"N/A"}';
begin
  foreach final_url in array array[original, 'https://example.com/recipe', null] loop
    temp_id := (public.capture_temp_recipe(jsonb_build_object(
      'url', original, 'shared_from_platform', 'Instagram', 'embed', original_embed
    ))->'capture'->>'recipe_id')::integer;
    perform public.save_recipe_edit(temp_id, '{"title":"Cleared source","url":null}', true);
    if not exists (select 1 from public.temp_recipe where recipe_id=temp_id
        and draft ? 'url' and draft->>'url' is null and embed=original_embed) then
      raise exception 'A cleared draft URL must stay blank while preserving the capture embed';
    end if;
    saved_id := (public.convert_temp_recipe(temp_id, completed || jsonb_build_object('url', final_url))->>'recipeId')::integer;
    if not exists (select 1 from public.recipe where recipe_id=saved_id
        and url is not distinct from final_url
        and embed is not distinct from (case when final_url=original then original_embed end)) then
      raise exception 'Conversion used the wrong embed for final source %', final_url;
    end if;
  end loop;
end $$;
do $$
declare
  temp_id integer;
  saved_id integer;
  duplicate_result jsonb;
  original text := 'https://www.instagram.com/p/Retry/';
  original_embed jsonb := jsonb_build_object('platform', 'Instagram', 'postUrl', original);
  capture_payload jsonb := jsonb_build_object('url', original, 'shared_from_platform', 'Instagram', 'title', 'Original title');
  completed jsonb := '{"title":"Completed","prep_time":"10 min","ingredients":"Water","instructions":"Boil","servings":4,"meal_type":"N/A","course":"N/A"}';
begin
  temp_id := (public.capture_temp_recipe(capture_payload)->'capture'->>'recipe_id')::integer;
  perform public.save_recipe_edit(temp_id, jsonb_build_object('title', 'Keep draft', 'url', original), true);
  duplicate_result := public.capture_temp_recipe(capture_payload || jsonb_build_object('title', 'New title', 'embed', original_embed));
  if duplicate_result->>'duplicate' is distinct from 'true'
    or (duplicate_result->'capture'->>'recipe_id')::integer is distinct from temp_id
    or duplicate_result->'capture'->'embed' is distinct from original_embed then
    raise exception 'Reimport must fill the missing embed on the existing capture';
  end if;
  if (select count(*) from public.temp_recipe where url=original) <> 1
    or not exists (select 1 from public.temp_recipe where recipe_id=temp_id
      and title='Original title' and draft->>'title'='Keep draft' and draft->>'url'=original) then
    raise exception 'Reimport changed the existing capture or draft';
  end if;

  original := 'https://www.instagram.com/p/ConvertRetry/';
  original_embed := jsonb_build_object('platform', 'Instagram', 'postUrl', original);
  temp_id := (public.capture_temp_recipe(capture_payload || jsonb_build_object('url', original))->'capture'->>'recipe_id')::integer;
  saved_id := (public.convert_temp_recipe(temp_id, completed || jsonb_build_object('url', original, 'embed', original_embed))->>'recipeId')::integer;
  if not exists (select 1 from public.recipe where recipe_id=saved_id and embed=original_embed) then
    raise exception 'Conversion must accept a supplied match when the unchanged source has no stored embed';
  end if;
end $$;
do $$
declare first_result jsonb; duplicate_result jsonb;
begin
  if exists (select 1 from public.temp_recipe where title='Null URL 1'
    and (post_text_source is not null or post_text_completeness is not null or platform_api_status is not null)) then
    raise exception 'Legacy provenance must remain unknown';
  end if;
  first_result := public.capture_temp_recipe('{"url":"https://instagram.com/p/provenance","shared_from_platform":"Instagram","text":"preview","post_text_source":"open_graph","post_text_completeness":"unknown","platform_api_status":"not_attempted"}');
  duplicate_result := public.capture_temp_recipe('{"url":"https://instagram.com/p/provenance","shared_from_platform":"Instagram"}');
  if first_result->'capture'->>'post_text_source' is distinct from 'open_graph'
    or first_result->'capture'->>'post_text_completeness' is distinct from 'unknown'
    or first_result->'capture'->>'platform_api_status' is distinct from 'not_attempted'
    or duplicate_result->'capture'->>'post_text_source' is distinct from 'open_graph' then
    raise exception 'Capture provenance must survive insert and duplicate lookup';
  end if;
  begin
    perform public.capture_temp_recipe('{"url":"https://instagram.com/p/provenance","shared_from_platform":"Instagram","post_text_source":"invented"}');
    raise exception 'Invalid provenance accepted';
  exception when invalid_parameter_value then null; end;
end $$;
do $$
declare invalid_capture jsonb;
begin
  for invalid_capture in
    select value from pg_catalog.jsonb_array_elements('[
      {"url":"https://example.com/post","shared_from_platform":"Instagram"},
      {"url":"https://instagram.com.evil.example/post","shared_from_platform":"Instagram"},
      {"url":"https://instagram.com@evil.example/post","shared_from_platform":"Instagram"},
      {"url":"https://instagram.com/p/1","shared_from_platform":"Facebook"},
      {"url":"https://instagram.com/p/1"}
    ]'::jsonb)
  loop
    begin
      perform public.capture_temp_recipe(invalid_capture);
      raise exception 'Invalid capture accepted: %', invalid_capture;
    exception when invalid_parameter_value then null; end;
  end loop;
end $$;
do $$
declare first_result jsonb; second_result jsonb; converted jsonb; valid_capture jsonb;
begin
  first_result := public.capture_temp_recipe('{"url":"https://instagram.com/p/1","title":"Soup","shared_from_platform":"Instagram","author_name":"Chef","text":"preview","shared_text":"note"}');
  second_result := public.capture_temp_recipe('{"url":"https://instagram.com/p/1","title":"Again","shared_from_platform":"Instagram"}');
  if first_result->>'duplicate' <> 'false' or second_result->>'duplicate' <> 'true'
    or first_result->'capture'->>'recipe_id' <> second_result->'capture'->>'recipe_id' then
    raise exception 'Capture must return existing row';
  end if;
  begin
    perform public.capture_temp_recipe('{"url":"https://instagram.com/p/1","shared_from_platform":"Facebook"}');
    raise exception 'Incorrect platform accepted for an existing capture';
  exception when invalid_parameter_value then null; end;
  for valid_capture in
    select value from pg_catalog.jsonb_array_elements('[
      {"url":"https://www.facebook.com/post","shared_from_platform":"Facebook"},
      {"url":"https://fb.watch/post","shared_from_platform":"Facebook"},
      {"url":"https://instagr.am/post","shared_from_platform":"Instagram"},
      {"url":"https://www.pinterest.com/post","shared_from_platform":"Pinterest"},
      {"url":"https://pin.it/post","shared_from_platform":"Pinterest"}
    ]'::jsonb)
  loop
    perform public.capture_temp_recipe(valid_capture);
  end loop;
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
