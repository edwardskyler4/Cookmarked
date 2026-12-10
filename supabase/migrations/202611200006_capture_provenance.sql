begin;

alter table public.temp_recipe
  add column post_text_source text check (post_text_source in ('platform_api', 'open_graph')),
  add column post_text_completeness text check (post_text_completeness in ('complete', 'partial', 'unknown')),
  add column platform_api_status text check (platform_api_status in ('available', 'partial', 'unsupported_or_inaccessible', 'temporary_failure', 'not_attempted'));

create or replace function public.capture_temp_recipe(p_capture jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  owner_id integer;
  existing public.temp_recipe;
  saved public.temp_recipe;
  submitted_url text;
  submitted_host text;
  expected_platform text;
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
    shared_from_platform, url, media_type, thumbnail_url, capture_primary,
    post_text_source, post_text_completeness, platform_api_status
  ) values (
    owner_id,
    left(coalesce(nullif(p_capture->>'title', ''), 'Imported recipe'), 45),
    p_capture->>'text', p_capture->>'shared_text', p_capture->>'author_name',
    p_capture->>'external_post_id', p_capture->>'shared_from_platform',
    submitted_url, p_capture->>'media_type', p_capture->>'thumbnail_url', true,
    p_capture->>'post_text_source', p_capture->>'post_text_completeness',
    p_capture->>'platform_api_status'
  ) returning * into saved;
  return pg_catalog.jsonb_build_object('duplicate', false, 'capture', pg_catalog.to_jsonb(saved));
end;
$$;
revoke all on function public.capture_temp_recipe(jsonb) from public, anon, authenticated;
grant execute on function public.capture_temp_recipe(jsonb) to authenticated;

commit;

