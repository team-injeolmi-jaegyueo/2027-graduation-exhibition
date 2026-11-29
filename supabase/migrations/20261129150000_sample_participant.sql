-- 개발·시험용 고정 샘플 체험자 NO0 불러오기
--
-- NO0 은 실제 전시에서 나오지 않는 번호다(번호 시퀀스는 17부터). 카드에 연결하지 않고 이 함수로만 꺼낸다.
-- 팀 DB에서는 중간전시 전 NO23(사진·토이 이미지·3D·응답·결과가 다 있는 기록)을 NO0 으로 바꿔 두었다.
-- 앱은 키오스크 주소에 ?sample 을 붙이면 카드 대신 이 함수로 NO0 을 불러오고, NO0 에는 아무것도 쓰지 않는다.
--
-- 이 함수도 읽기만 한다(kiosk_lookup 과 달리 last_device·last_seen_at 도 바꾸지 않음).
-- 돌려주는 모양은 kiosk_lookup 과 같고 'sample': true 가 더 붙는다.

create function public.kiosk_sample(p_key text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare pid uuid;
begin
  perform private.device_auth(p_key, array['kiosk', 'admin']);
  select id into pid from public.participants where no = 0;
  if pid is null then
    raise exception 'sample participant NO0 not found' using errcode = 'P0002';
  end if;
  return private.participant_json(pid)
      || jsonb_build_object('media', private.media_summary(pid),
                            'finished', (select finished_at is not null from public.participants where id = pid),
                            'sample', true);
end $$;

revoke all on function public.kiosk_sample(text) from public;
grant execute on function public.kiosk_sample(text) to anon, authenticated;
