begin;
-- Some databases recorded the capture migration as 202611200001 before the
-- recipe-delete migration with the same version reached main. Reapply the
-- idempotent policy under a distinct version so both upgrade paths converge.
alter table public.recipe enable row level security;
grant delete on public.recipe to authenticated;
drop policy if exists "Users can delete their own recipes" on public.recipe;
drop policy if exists recipe_delete_own on public.recipe;
create policy recipe_delete_own on public.recipe for delete to authenticated
  using (exists (select 1 from public.profile p
    where p.user_id = recipe.user_id and p.auth_user_id = (select auth.uid())));
commit;
