\set ON_ERROR_STOP on
do $$ begin
 if not exists(select 1 from public.temp_recipe where title='Older' and capture_primary and not capture_review_required)
   or not exists(select 1 from public.temp_recipe where title='Later' and not capture_primary and capture_review_required) then
   raise exception 'Legacy duplicate rows must be preserved and flagged';
 end if;
end $$;
delete from public.temp_recipe where user_id=(select user_id from public.profile where auth_user_id='66666666-6666-6666-6666-666666666666');
delete from auth.users where id='66666666-6666-6666-6666-666666666666';
