begin;

-- Match the canonical public post reference to its separate, original URL.
-- Both RPC payloads and direct recipe inserts are user-controlled.
create function public.recipe_embed_matches(embed jsonb, source_url text)
returns boolean language plpgsql immutable set search_path = '' as $$
declare
  source_parts text[];
  source_host text;
  source_path text;
  platform text;
  canonical_url text;
  query_key text;
  post_ids text[];
begin
  if pg_catalog.jsonb_typeof(embed) is distinct from 'object'
    or pg_catalog.jsonb_typeof(embed->'platform') is distinct from 'string'
    or pg_catalog.jsonb_typeof(embed->'postUrl') is distinct from 'string'
    or (embed - 'platform' - 'postUrl') <> '{}'::jsonb
    or source_url is null or pg_catalog.length(source_url) > 2048
  then return false; end if;

  source_parts := pg_catalog.regexp_match(source_url,
    '^https://([a-z0-9.-]+)(?::443)?(/[^?#]*)?(?:[?]([^#]*))?(?:#.*)?$', 'i');
  if source_parts is null then return false; end if;
  source_host := pg_catalog.lower(source_parts[1]);
  source_path := pg_catalog.regexp_replace(coalesce(source_parts[2], ''), '/$', '');

  if source_host in ('instagram.com', 'www.instagram.com', 'instagr.am')
    and source_path ~ '^/(p|reel|tv)/[A-Za-z0-9_-]+$' then
    platform := 'Instagram';
    canonical_url := 'https://www.instagram.com' || source_path || '/';
  elsif source_host = 'fb.watch' and source_path ~ '^/[A-Za-z0-9_-]+$' then
    platform := 'Facebook';
    canonical_url := 'https://fb.watch' || source_path || '/';
  elsif source_host in ('facebook.com', 'www.facebook.com', 'm.facebook.com', 'web.facebook.com') then
    platform := 'Facebook';
    if source_path ~ '^/(reel/[0-9]+|share/[rv]/[A-Za-z0-9_-]+|[A-Za-z0-9._-]+/videos/[0-9]+|share/(p/)?[A-Za-z0-9_-]+|[A-Za-z0-9._-]+/posts/[A-Za-z0-9_-]+|groups/[A-Za-z0-9._-]+/(posts|permalink)/[0-9]+)$' then
      canonical_url := 'https://www.facebook.com' || source_path || '/';
    elsif source_path in ('/watch', '/video.php', '/photo', '/photo.php') then
      query_key := case when source_path in ('/watch', '/video.php') then 'v' else 'fbid' end;
      select pg_catalog.array_agg(pg_catalog.substr(pair, pg_catalog.length(query_key) + 2))
        into post_ids
        from pg_catalog.unnest(pg_catalog.string_to_array(source_parts[3], '&')) pair
        where pg_catalog.split_part(pair, '=', 1) = query_key;
      if pg_catalog.cardinality(post_ids) = 1 and post_ids[1] ~ '^[0-9]+$' then
        canonical_url := 'https://www.facebook.com' || source_path || '?' || query_key || '=' || post_ids[1];
      end if;
    end if;
  end if;

  return canonical_url is not null and embed->>'platform' = platform and embed->>'postUrl' = canonical_url;
end;
$$;

alter table public.temp_recipe
  add column embed jsonb check (embed is null or public.recipe_embed_matches(embed, url)),
  add column draft jsonb check (
    draft is null or (
      pg_catalog.jsonb_typeof(draft) = 'object'
      and (nullif(draft->'embed', 'null'::jsonb) is null
        or public.recipe_embed_matches(draft->'embed', draft->>'url'))
    )
  );

alter table public.recipe
  add column embed jsonb check (embed is null or public.recipe_embed_matches(embed, url));

create or replace function public.capture_temp_recipe(p_capture jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  owner_id integer;
  existing public.temp_recipe;
  saved public.temp_recipe;
  submitted_url text;
  submitted_host text;
  expected_platform text;
  submitted_embed jsonb;
begin
  if auth.uid() is null then raise insufficient_privilege; end if;
  select user_id into owner_id from public.profile where auth_user_id = auth.uid();
  if owner_id is null then raise insufficient_privilege; end if;
  if pg_catalog.jsonb_typeof(p_capture) is distinct from 'object' then
    raise exception 'Invalid capture data' using errcode = '22023';
  end if;
  submitted_url := p_capture->>'url';
  if submitted_url is null or pg_catalog.length(submitted_url) > 2048
     or submitted_url !~ '^https?://[^/#?]+[^#]*$' then
    raise exception 'Invalid capture URL' using errcode = '22023';
  end if;
  -- The RPC is callable directly by authenticated users, so validate the
  -- authority and platform before the duplicate lookup as well as the insert.
  submitted_host := pg_catalog.lower(pg_catalog.substring(submitted_url, '^https?://([^/?#]+)'));
  if submitted_host !~ '^[a-z0-9.-]+(:[0-9]+)?$' then
    raise exception 'Invalid capture host' using errcode = '22023';
  end if;
  submitted_host := pg_catalog.regexp_replace(submitted_host, ':[0-9]+$', '');
  expected_platform := case
    when submitted_host ~ '(^|\.)(facebook\.com|fb\.watch)$' then 'Facebook'
    when submitted_host ~ '(^|\.)(instagram\.com|instagr\.am)$' then 'Instagram'
    when submitted_host ~ '(^|\.)(pinterest\.com|pin\.it)$' then 'Pinterest'
    else null
  end;
  if expected_platform is null or p_capture->>'shared_from_platform' is distinct from expected_platform then
    raise exception 'Invalid capture platform' using errcode = '22023';
  end if;
  if pg_catalog.length(coalesce(p_capture->>'text', '')) > 10000
     or pg_catalog.length(coalesce(p_capture->>'shared_text', '')) > 10000
     or pg_catalog.length(coalesce(p_capture->>'author_name', '')) > 45
     or pg_catalog.length(coalesce(p_capture->>'media_type', '')) > 45
     or pg_catalog.length(coalesce(p_capture->>'external_post_id', '')) > 2048
     or pg_catalog.length(coalesce(p_capture->>'thumbnail_url', '')) > 2048 then
    raise exception 'Invalid capture field' using errcode = '22023';
  end if;

  if (p_capture->>'post_text_source' is not null and p_capture->>'post_text_source' not in ('platform_api', 'open_graph'))
     or (p_capture->>'post_text_completeness' is not null and p_capture->>'post_text_completeness' not in ('complete', 'partial', 'unknown'))
     or (p_capture->>'platform_api_status' is not null and p_capture->>'platform_api_status' not in ('available', 'partial', 'unsupported_or_inaccessible', 'temporary_failure', 'not_attempted')) then
    raise exception 'Invalid capture provenance' using errcode = '22023';
  end if;

  submitted_embed := nullif(p_capture->'embed', 'null'::jsonb);
  if submitted_embed is not null and (
    submitted_embed->>'platform' is distinct from expected_platform
    or not public.recipe_embed_matches(submitted_embed, submitted_url)
  ) then
    raise exception 'Invalid capture embed' using errcode = '22023';
  end if;

  -- Serialize both the lookup and insert for one owner and submitted URL.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(owner_id::text || ':' || submitted_url, 0)
  );

  select * into existing
  from public.temp_recipe
  where user_id = owner_id
    and url is not null
    and regexp_replace(url, '#[^#]*$', '') = regexp_replace(submitted_url, '#[^#]*$', '')
  order by created_at, recipe_id
  limit 1
  for update;
  if found then
    if existing.embed is null and submitted_embed is not null then
      update public.temp_recipe
      set embed = submitted_embed
      where recipe_id = existing.recipe_id and user_id = owner_id
      returning * into existing;
    end if;
    return pg_catalog.jsonb_build_object('duplicate', true, 'capture',
      pg_catalog.to_jsonb(existing));
  end if;

  insert into public.temp_recipe (
    user_id, title, text, shared_text, author_name, external_post_id,
    shared_from_platform, url, media_type, thumbnail_url, capture_primary,
    post_text_source, post_text_completeness, platform_api_status, embed
  ) values (
    owner_id,
    left(coalesce(nullif(p_capture->>'title', ''), 'Imported recipe'), 45),
    p_capture->>'text', p_capture->>'shared_text', p_capture->>'author_name',
    p_capture->>'external_post_id', p_capture->>'shared_from_platform',
    submitted_url, p_capture->>'media_type', p_capture->>'thumbnail_url', true,
    p_capture->>'post_text_source', p_capture->>'post_text_completeness',
    p_capture->>'platform_api_status', submitted_embed
  ) returning * into saved;
  return pg_catalog.jsonb_build_object('duplicate', false, 'capture', pg_catalog.to_jsonb(saved));
end;
$$;
revoke all on function public.capture_temp_recipe(jsonb) from public, anon, authenticated;
grant execute on function public.capture_temp_recipe(jsonb) to authenticated;

create or replace function public.convert_temp_recipe(p_temp_recipe_id integer, p_recipe jsonb)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  owner_id integer;
  saved_id integer;
  removed_count integer;
  field text;
  amount numeric;
  captured public.temp_recipe;
  supplied_embed jsonb;
  saved_embed jsonb;
  saved_url text;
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

  select * into captured from public.temp_recipe where recipe_id=p_temp_recipe_id and user_id=owner_id;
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
  saved_url := p_recipe->>'url';
  supplied_embed := nullif(p_recipe->'embed', 'null'::jsonb);
  if supplied_embed is not null and not public.recipe_embed_matches(supplied_embed, saved_url) then
    raise exception 'Invalid recipe embed' using errcode='22023', hint='url';
  end if;

  -- The final URL may restore the capture source after the draft cleared it.
  saved_embed := case
    when public.recipe_embed_matches(captured.draft->'embed', saved_url) then captured.draft->'embed'
    when public.recipe_embed_matches(captured.embed, saved_url) then captured.embed
    else supplied_embed
  end;

  insert into public.recipe (
    user_id,title,prep_time,servings,ingredients,instructions,meal_type,course,
    url,note,nutrition_info,description,shared_from_platform,thumbnail_url,author_name,embed
  ) values (
    owner_id,p_recipe->>'title',p_recipe->>'prep_time',(p_recipe->>'servings')::integer,
    p_recipe->>'ingredients',p_recipe->>'instructions',p_recipe->>'meal_type',p_recipe->>'course',
    p_recipe->>'url',p_recipe->>'note',p_recipe->>'nutrition_info',p_recipe->>'description',
    p_recipe->>'shared_from_platform',p_recipe->>'thumbnail_url',captured.author_name,saved_embed
  ) returning recipe_id into saved_id;
  insert into public.recipe_conversion(user_id,temp_recipe_id,recipe_id)
    values(owner_id,p_temp_recipe_id,saved_id);
  delete from public.temp_recipe where recipe_id=p_temp_recipe_id and user_id=owner_id;
  get diagnostics removed_count = row_count;
  if removed_count <> 1 then raise no_data_found; end if;
  return pg_catalog.jsonb_build_object('recipeId', saved_id);
end;
$$;

-- Restrict editing to this owner-scoped RPC rather than granting table updates.
create function public.save_recipe_edit(p_recipe_id integer, p_recipe jsonb, p_temporary boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  owner_id integer;
  saved_id integer;
  field text;
  amount numeric;
  submitted_embed jsonb;
begin
  if auth.uid() is null then raise insufficient_privilege; end if;
  select user_id into owner_id from public.profile where auth_user_id=auth.uid();
  if owner_id is null then raise insufficient_privilege; end if;
  if p_recipe_id is null or p_recipe_id < 1 or p_temporary is null
    or pg_catalog.jsonb_typeof(p_recipe) is distinct from 'object' then
    raise exception 'Invalid recipe edit' using errcode='22023';
  end if;

  foreach field in array array[
    'title','prep_time','ingredients','instructions','meal_type','course','url',
    'note','nutrition_info','description','shared_from_platform','thumbnail_url'
  ] loop
    if p_recipe ? field and pg_catalog.jsonb_typeof(p_recipe->field) not in ('string','null') then
      raise exception 'Invalid recipe field' using errcode='22023', hint=field;
    end if;
  end loop;
  -- Match the Edge Function's negative prep-time rule, including JS whitespace.
  if (p_recipe->>'prep_time') ~ U&'[-−][\0009-\000D\0020\00A0\1680\2000-\200A\2028\2029\202F\205F\3000\FEFF]*[0-9]' then
    raise exception 'Invalid recipe field' using errcode='22023', hint='prep_time';
  end if;
  if nullif(p_recipe->'servings', 'null'::jsonb) is not null then
    if pg_catalog.jsonb_typeof(p_recipe->'servings') <> 'number' then
      raise exception 'Invalid recipe field' using errcode='22023', hint='servings';
    end if;
    amount := (p_recipe->>'servings')::numeric;
    if amount <> pg_catalog.trunc(amount) or amount < -2147483648 or amount > 2147483647 then
      raise exception 'Invalid recipe field' using errcode='22023', hint='servings';
    end if;
  end if;
  submitted_embed := nullif(p_recipe->'embed', 'null'::jsonb);
  if submitted_embed is not null and not public.recipe_embed_matches(submitted_embed, p_recipe->>'url') then
    raise exception 'Invalid recipe embed' using errcode='22023', hint='url';
  end if;

  if p_temporary then
    -- Use the same lock namespace as conversion of this temporary row.
    perform pg_catalog.pg_advisory_xact_lock(73104, p_recipe_id);
    update public.temp_recipe
    set draft = pg_catalog.jsonb_build_object(
      'title', p_recipe->>'title', 'prep_time', p_recipe->>'prep_time', 'servings', amount::integer,
      'ingredients', p_recipe->>'ingredients', 'instructions', p_recipe->>'instructions',
      'meal_type', p_recipe->>'meal_type', 'course', p_recipe->>'course', 'url', p_recipe->>'url',
      'note', p_recipe->>'note', 'nutrition_info', p_recipe->>'nutrition_info',
      'description', p_recipe->>'description', 'shared_from_platform', p_recipe->>'shared_from_platform',
      'thumbnail_url', p_recipe->>'thumbnail_url', 'embed', submitted_embed
    ), updated_at = pg_catalog.now()
    where recipe_id=p_recipe_id and user_id=owner_id returning recipe_id into saved_id;
  else
    update public.recipe set
      title=p_recipe->>'title', prep_time=p_recipe->>'prep_time', servings=amount::integer,
      ingredients=p_recipe->>'ingredients', instructions=p_recipe->>'instructions',
      meal_type=p_recipe->>'meal_type', course=p_recipe->>'course', url=p_recipe->>'url',
      note=p_recipe->>'note', nutrition_info=p_recipe->>'nutrition_info',
      description=p_recipe->>'description', shared_from_platform=p_recipe->>'shared_from_platform',
      thumbnail_url=p_recipe->>'thumbnail_url', embed=submitted_embed, updated_at=pg_catalog.now()
    where recipe_id=p_recipe_id and user_id=owner_id returning recipe_id into saved_id;
  end if;
  if saved_id is null then raise no_data_found; end if;
  return pg_catalog.jsonb_build_object('recipeId', saved_id);
end;
$$;
revoke all on function public.save_recipe_edit(integer, jsonb, boolean) from public, anon, authenticated;
grant execute on function public.save_recipe_edit(integer, jsonb, boolean) to authenticated;

commit;
