-- 중앙 PC 생성기 권한 (#23)
-- experiments/photo-to-figure/worker.mjs 는 secret 키(service_role)로 participant_media 를 직접 읽고
-- 생성물(toy_2d·model_3d) 행을 upsert 한다. 이 프로젝트는 새 테이블을 Data API 역할에 자동으로 grant 하지 않아
-- service_role 에도 권한이 없으므로(42501) 이 테이블에만 필요한 만큼 준다. anon·authenticated 는 그대로 막혀 있다.
-- upsert(on_conflict) 에는 insert·update 와 충돌 확인용 select 가 모두 필요하다. 삭제는 주지 않는다.
grant select, insert, update on public.participant_media to service_role;
