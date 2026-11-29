-- 체험자 번호를 NO01부터 (#89 논의 중 사용자 결정, 2026-11-29)
--
-- 처음에는 "앞에 다른 지원자가 있었던 것처럼" NO17부터 보여 주었으나(20261124120000_participants.sql),
-- 중간전시부터 실제 체험자를 NO01부터 세기로 했다. NO0 은 개발·시험용 고정 샘플(20261129150000_sample_participant.sql).
-- 이미 실제 체험자가 있는 DB에 적용돼도 번호가 겹치지 않도록, 남아 있는 가장 큰 번호 다음부터 이어 간다.
-- 앱은 번호를 두 자리로 보여 준다(NO01, NO02 … NO10).

alter sequence public.participant_no_seq start with 1;
select setval('public.participant_no_seq',
              coalesce((select max(no) from public.participants where no > 0), 0) + 1,
              false);
