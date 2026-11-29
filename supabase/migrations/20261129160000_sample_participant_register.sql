-- 고정 샘플 NO0(#89)을 입구 장치 키로도 불러오게 한다.
-- 등록 없이 DEV 메뉴로 면접 단계에 들어가면 앱이 NO0 을 지원자로 쓰는데, 입구 맥은 입구(register) 키만 갖고 있어서.
-- 읽기만 하는 함수이고 입구 키는 이미 kiosk_media_get 으로 사진·생성물을 읽을 수 있으므로 권한이 넓어지지 않는다.
-- 예전(legacy) 키는 여전히 못 부른다.

create or replace function public.kiosk_sample(p_key text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare pid uuid;
begin
  perform private.device_auth(p_key, array['register', 'kiosk', 'admin']);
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
