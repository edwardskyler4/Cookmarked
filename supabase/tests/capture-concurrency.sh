#!/usr/bin/env bash
set -euo pipefail
capture_container="$1"
capture_output="$(mktemp -d)"
trap 'rm -f "$capture_output/first" "$capture_output/second"; rmdir "$capture_output"' EXIT

docker exec -i "$capture_container" psql -U postgres -v ON_ERROR_STOP=1 -q <<'SQL'
insert into auth.users(id,email) values ('88888888-8888-8888-8888-888888888888','captureconcurrent@accounts.cookmarked.edw20009.workers.dev');
create function public.slow_capture_insert() returns trigger language plpgsql as $$
begin perform pg_sleep(0.2); return new; end $$;
create trigger slow_capture_insert before insert on public.temp_recipe for each row execute function public.slow_capture_insert();
SQL

capture_once() {
  docker exec -i "$capture_container" psql -U postgres -v ON_ERROR_STOP=1 -Atq <<'SQL'
set role authenticated;
set request.jwt.claim.sub='88888888-8888-8888-8888-888888888888';
select (result->>'duplicate') || ':' || (result->'capture'->>'recipe_id')
from (select public.capture_temp_recipe('{"url":"https://instagram.com/p/concurrent","title":"Concurrent capture","shared_from_platform":"Instagram"}') as result) request;
SQL
}
capture_once > "$capture_output/first" &
capture_first=$!
capture_once > "$capture_output/second" &
capture_second=$!
wait "$capture_first"
wait "$capture_second"
capture_first_result="$(<"$capture_output/first")"
capture_second_result="$(<"$capture_output/second")"
if [[ "${capture_first_result#*:}" != "${capture_second_result#*:}" ]] ||
   [[ "$capture_first_result" == "$capture_second_result" ]]; then
  echo 'Concurrent captures did not return one new row and one duplicate.' >&2
  exit 1
fi
docker exec -i "$capture_container" psql -U postgres -v ON_ERROR_STOP=1 -q <<'SQL'
drop trigger slow_capture_insert on public.temp_recipe;
drop function public.slow_capture_insert();
delete from public.temp_recipe where user_id=(select user_id from public.profile where auth_user_id='88888888-8888-8888-8888-888888888888');
delete from auth.users where id='88888888-8888-8888-8888-888888888888';
SQL
echo 'Concurrent captures returned the same inbox row.'
