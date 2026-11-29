-- 중앙 PC 생성기 권한 (20261129120000_figure_worker_grants.sql)
-- service_role 은 participant_media 를 읽고 upsert 할 수 있고(삭제는 못 함), anon·authenticated 는 여전히 막혀 있다.
-- 원격: npx supabase db query --remote --yes -f supabase/tests/figure_worker_grants.test.sql  (읽기만 하지만 DO 블록이라 --read-only 불가)
do $$
begin
  if not has_table_privilege('service_role', 'public.participant_media', 'SELECT')
     or not has_table_privilege('service_role', 'public.participant_media', 'INSERT')
     or not has_table_privilege('service_role', 'public.participant_media', 'UPDATE') then
    raise exception 'service_role 에 participant_media select·insert·update 권한이 없음';
  end if;
  if has_table_privilege('service_role', 'public.participant_media', 'DELETE') then
    raise exception 'service_role 에 participant_media delete 권한이 있으면 안 됨';
  end if;
  if has_table_privilege('anon', 'public.participant_media', 'SELECT')
     or has_table_privilege('authenticated', 'public.participant_media', 'SELECT') then
    raise exception 'anon·authenticated 가 participant_media 를 읽을 수 있으면 안 됨';
  end if;
  raise notice 'figure worker grants ok';
end $$;
