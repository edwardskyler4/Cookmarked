begin;

create or replace function public.convert_temp_recipe(p_temp_recipe_id integer, p_recipe jsonb)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  owner_id integer;
  saved_id integer;
  removed_count integer;
  field text;
  amount numeric;
  captured_author text;
begin
  if auth.uid() is null then raise insufficient_privilege; end if;
  if p_temp_recipe_id is null or p_temp_recipe_id < 1 then
    raise exception 'Invalid temporary recipe ID' using errcode='22023';
  end if;
  select user_id into owner_id from public.profile where auth_user_id=auth.uid();
  if owner_id is null then raise insufficient_privilege; end if;

  -- Serialize conversions of the same temporary row, including simultaneous
  -- retries. This fixed two-key namespace avoids locking unrelated operations.
  perform pg_catalog.pg_advisory_xact_lock(73104, p_temp_recipe_id);
  select recipe_id into saved_id from public.recipe_conversion
    where user_id=owner_id and temp_recipe_id=p_temp_recipe_id;
  if found then return pg_catalog.jsonb_build_object('recipeId', saved_id); end if;

  select author_name into captured_author from public.temp_recipe where recipe_id=p_temp_recipe_id and user_id=owner_id;
  if not found then raise no_data_found; end if;
  if pg_catalog.jsonb_typeof(p_recipe) is distinct from 'object' then
    raise exception 'Invalid recipe data' using errcode='22023';
  end if;
  -- Wire types are checked before ->> can coerce arrays/objects to text.
  foreach field in array array['title','prep_time','ingredients','instructions','meal_type','course'] loop
    if pg_catalog.jsonb_typeof(p_recipe->field) is distinct from 'string'
       or not public.recipe_text_present(p_recipe->>field) then
      raise exception 'Invalid recipe field' using errcode='22023', hint=field;
    end if;
  end loop;
  foreach field in array array['url','note','nutrition_info','description','shared_from_platform','thumbnail_url'] loop
    if p_recipe ? field and pg_catalog.jsonb_typeof(p_recipe->field) not in ('string','null') then
      raise exception 'Invalid recipe field' using errcode='22023', hint=field;
    end if;
  end loop;
  if pg_catalog.jsonb_typeof(p_recipe->'servings') is distinct from 'number' then
    raise exception 'Invalid recipe field' using errcode='22023', hint='servings';
  end if;
  amount := (p_recipe->>'servings')::numeric;
  if amount <> pg_catalog.trunc(amount) or amount < -2147483648 or amount > 2147483647 then
    raise exception 'Invalid recipe field' using errcode='22023', hint='servings';
  end if;
  p_recipe := pg_catalog.jsonb_set(p_recipe, '{servings}', pg_catalog.to_jsonb(amount::integer));
  insert into public.recipe (
    user_id,title,prep_time,servings,ingredients,instructions,meal_type,course,
    url,note,nutrition_info,description,shared_from_platform,thumbnail_url,author_name
  ) values (
    owner_id,p_recipe->>'title',p_recipe->>'prep_time',(p_recipe->>'servings')::integer,
    p_recipe->>'ingredients',p_recipe->>'instructions',p_recipe->>'meal_type',p_recipe->>'course',
    p_recipe->>'url',p_recipe->>'note',p_recipe->>'nutrition_info',p_recipe->>'description',
    p_recipe->>'shared_from_platform',p_recipe->>'thumbnail_url',captured_author
  ) returning recipe_id into saved_id;
  insert into public.recipe_conversion(user_id,temp_recipe_id,recipe_id)
    values(owner_id,p_temp_recipe_id,saved_id);
  delete from public.temp_recipe where recipe_id=p_temp_recipe_id and user_id=owner_id;
  get diagnostics removed_count = row_count;
  if removed_count <> 1 then raise no_data_found; end if;
  return pg_catalog.jsonb_build_object('recipeId', saved_id);
end;
$$;
commit;
