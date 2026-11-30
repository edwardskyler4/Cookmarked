begin;

alter table public.temp_recipe
  add column if not exists shared_text text,
  add column if not exists author_name varchar(45),
  add column if not exists external_post_id text,
  add column if not exists capture_review_required boolean not null default false,
  add column if not exists capture_primary boolean not null default true;

alter table public.recipe add column if not exists author_name varchar(45);

-- Fragment-free URL identity is intentionally limited to the submitted URL.
-- Query strings and host aliases remain distinct for this release.
-- A linked project may already have applied this capture schema as version
-- 202611200001, which main also uses for recipe deletion. Only classify
-- legacy duplicates when the capture index has not yet been installed.
do $$
begin
if to_regclass('public.temp_recipe_primary_capture_unique') is null then
with ranked as (
  select recipe_id,
         row_number() over (
           partition by user_id, regexp_replace(url, '#[^#]*$', '')
           order by created_at, recipe_id
         ) as position
  from public.temp_recipe
  where url is not null
)
update public.temp_recipe t
set capture_primary = ranked.position = 1,
    capture_review_required = ranked.position > 1
from ranked
where t.recipe_id = ranked.recipe_id;
end if;
end;
$$;

create unique index if not exists temp_recipe_primary_capture_unique
  on public.temp_recipe (user_id, regexp_replace(url, '#[^#]*$', ''))
  where url is not null and capture_primary;

revoke insert on public.temp_recipe from authenticated;
drop policy if exists temp_recipe_insert_own on public.temp_recipe;

create or replace function public.capture_temp_recipe(p_capture jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  owner_id integer;
  existing public.temp_recipe;
  saved public.temp_recipe;
  submitted_url text;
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
  if pg_catalog.length(coalesce(p_capture->>'text', '')) > 10000
     or pg_catalog.length(coalesce(p_capture->>'shared_text', '')) > 10000
     or pg_catalog.length(coalesce(p_capture->>'author_name', '')) > 45
     or pg_catalog.length(coalesce(p_capture->>'media_type', '')) > 45
     or pg_catalog.length(coalesce(p_capture->>'external_post_id', '')) > 2048
     or pg_catalog.length(coalesce(p_capture->>'thumbnail_url', '')) > 2048 then
    raise exception 'Invalid capture field' using errcode = '22023';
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
  limit 1;
  if found then
    return pg_catalog.jsonb_build_object('duplicate', true, 'capture',
      pg_catalog.to_jsonb(existing));
  end if;

  insert into public.temp_recipe (
    user_id, title, text, shared_text, author_name, external_post_id,
    shared_from_platform, url, media_type, thumbnail_url, capture_primary
  ) values (
    owner_id,
    left(coalesce(nullif(p_capture->>'title', ''), 'Imported recipe'), 45),
    p_capture->>'text', p_capture->>'shared_text', p_capture->>'author_name',
    p_capture->>'external_post_id', p_capture->>'shared_from_platform',
    submitted_url, p_capture->>'media_type', p_capture->>'thumbnail_url', true
  ) returning * into saved;
  return pg_catalog.jsonb_build_object('duplicate', false, 'capture', pg_catalog.to_jsonb(saved));
end;
$$;
revoke all on function public.capture_temp_recipe(jsonb) from public, anon, authenticated;
grant execute on function public.capture_temp_recipe(jsonb) to authenticated;

commit;
