\set ON_ERROR_STOP on
insert into auth.users(id,email) values ('66666666-6666-6666-6666-666666666666','legacycapture@accounts.cookmarked.edw20009.workers.dev');
insert into public.temp_recipe(user_id,title,url,created_at)
select user_id,'Older','https://instagram.com/p/legacy#one','2020-01-01' from public.profile where auth_user_id='66666666-6666-6666-6666-666666666666';
insert into public.temp_recipe(user_id,title,url,created_at)
select user_id,'Later','https://instagram.com/p/legacy#two','2020-01-02' from public.profile where auth_user_id='66666666-6666-6666-6666-666666666666';
