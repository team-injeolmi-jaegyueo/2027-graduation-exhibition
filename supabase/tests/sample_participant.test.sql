-- 고정 샘플 체험자 NO0 불러오기 시험 (20261129150000_sample_participant.sql, 160000_sample_participant_register.sql)
--
-- 한 트랜잭션 안에서 시험용 장치 키를 만들고 끝에 rollback 하므로 데이터가 남지 않는다.
-- NO0 이 이미 있으면(팀 DB) 그 기록을 그대로 읽어 보고, 없으면(빈 로컬 DB) 시험용 NO0 을 만든다.
--
-- 로컬:   cd supabase/tests && npm install && npm test
-- 팀 DB:  npx supabase db query --remote --yes -f supabase/tests/sample_participant.test.sql  (rollback 이라 바뀌는 것 없음)
-- 통과하면 'sample participant ok' notice, 실패하면 오류로 멈춘다.

begin;

create function pg_temp.ok(p_label text, p_cond boolean) returns void language plpgsql as $$
begin
  if p_cond is not true then raise exception 'FAIL: %', p_label; end if;
  raise notice 'ok  %', p_label;
end $$;

create function pg_temp.expect_err(p_label text, p_sql text, p_code text) returns void language plpgsql as $$
begin
  execute p_sql;
  raise exception 'FAIL: % (오류가 나지 않음)', p_label;
exception when others then
  if sqlstate = 'P0001' and sqlerrm like 'FAIL:%' then raise; end if;
  if sqlstate <> p_code then raise exception 'FAIL: % (기대 %, 실제 % %)', p_label, p_code, sqlstate, sqlerrm; end if;
  raise notice 'ok  % → %', p_label, sqlstate;
end $$;

do $test$
declare
  legacy text; reg text; kio text; adm text;
  pid uuid; seen timestamptz; dev text; n_answers int;
  s jsonb;
begin
  legacy := private.new_kiosk_key('test-sample-legacy');
  reg := private.new_device_key('test-sample-register', 'register');
  kio := private.new_device_key('test-sample-kiosk', 'kiosk');
  adm := private.new_device_key('test-sample-admin', 'admin');

  select id into pid from public.participants where no = 0;
  if pid is null then   -- 빈 로컬 DB: 시험용 NO0
    insert into public.participants (no, card_uid, job, stage, registered_at, finished_at, result)
    values (0, null, 'design', '면접 완료', now(), now(), '{"robot_percent": 40}')
    returning id into pid;
    insert into public.participant_answers (participant_id, section, detail, device)
    values (pid, 'person', '{"section": "person", "question": 0, "choice": 1}', 'test');
    insert into public.participant_media (participant_id, kind, status, data)
    values (pid, 'photo', 'ready', 'data:image/jpeg;base64,' || repeat('A', 100));
  end if;
  select last_seen_at, last_device into seen, dev from public.participants where id = pid;
  select count(*) into n_answers from public.participant_answers where participant_id = pid;

  set local role anon;   -- 브라우저(anon 키)와 같은 권한

  s := public.kiosk_sample(kio);
  perform pg_temp.ok('키오스크 키로 NO0 을 불러옴', (s->>'no')::int = 0 and (s->>'id')::uuid = pid);
  perform pg_temp.ok('sample 표시', (s->>'sample')::boolean);
  perform pg_temp.ok('응답이 함께 옴', jsonb_array_length(s->'answers') = n_answers);
  perform pg_temp.ok('사진·생성물 목록이 함께 옴', jsonb_typeof(s->'media') = 'array' and jsonb_array_length(s->'media') >= 1);
  perform pg_temp.ok('완료 여부가 옴', jsonb_typeof(s->'finished') = 'boolean');
  perform pg_temp.ok('관리자 키로도 불러옴', (public.kiosk_sample(adm)->>'no')::int = 0);
  perform pg_temp.ok('입구 키로도 불러옴(DEV 로 등록 없이 면접 단계에 들어갈 때)', (public.kiosk_sample(reg)->>'no')::int = 0);
  perform pg_temp.expect_err('예전(legacy) 키로는 못 부름', format('select public.kiosk_sample(%L)', legacy), '42501');
  perform pg_temp.expect_err('틀린 키로는 못 부름', format('select public.kiosk_sample(%L)', 'wrong-key'), '28000');

  reset role;
  perform pg_temp.ok('불러와도 NO0 기록은 그대로',
    (select last_seen_at is not distinct from seen and last_device is not distinct from dev from public.participants where id = pid));

  update public.participants set no = -1000 where id = pid;   -- NO0 이 없는 경우(rollback 으로 되돌아감)
  set local role anon;
  perform pg_temp.expect_err('NO0 이 없으면 P0002', format('select public.kiosk_sample(%L)', kio), 'P0002');
  reset role;

  raise notice 'sample participant ok';
end $test$;

rollback;
