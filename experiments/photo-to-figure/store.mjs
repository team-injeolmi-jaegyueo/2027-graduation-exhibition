// 팀 Supabase에서 체험자 사진을 읽고, 생성물(토이 이미지·3D 모델)을 Storage와 participant_media에 저장합니다.
// 중앙 PC의 생성기(worker.mjs)만 씁니다. secret 키는 RLS를 건너뛰므로 이 PC의 .env에만 두고 브라우저로 보내지 않습니다.
// 테이블: supabase/migrations/20261125120000_register_kiosk_flow.sql 의 participant_media
//   (participant_id, kind = photo | toy_2d | model_3d, status = pending | ready | failed, data, storage_path, meta, error)

export function storeConfig(env = process.env) {
  return {
    url: (env.SUPABASE_URL || '').replace(/\/+$/, ''),
    key: env.SUPABASE_SECRET_KEY || '',
    bucket: env.SUPABASE_MEDIA_BUCKET || 'participant-media',
    urlDays: Number(env.FIGURE_URL_DAYS || 30), // 키오스크가 받을 서명 URL 유효 기간
  };
}

export function createStore(sc) {
  const headers = (extra = {}) => ({ apikey: sc.key, Authorization: `Bearer ${sc.key}`, ...extra });

  async function call(pathname, init = {}) {
    const res = await fetch(`${sc.url}${pathname}`, { ...init, headers: headers(init.headers) });
    const text = await res.text();
    if (!res.ok) {
      const err = new Error(`Supabase ${init.method || 'GET'} ${pathname.split('?')[0]} 실패: HTTP ${res.status} ${text.slice(0, 300)}`);
      err.status = res.status; err.body = text;
      throw err;
    }
    if (!text) return null;
    try { return JSON.parse(text); } catch { return text; }
  }

  return {
    // 비공개 버킷이 없으면 만듭니다 (이미 있으면 그대로)
    async ensureBucket() {
      try {
        await call(`/storage/v1/bucket/${encodeURIComponent(sc.bucket)}`);
        return false;
      } catch (e) {
        if (e.status !== 400 && e.status !== 404) throw e; // Storage는 없는 버킷에 400 또는 404
      }
      await call('/storage/v1/bucket', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: sc.bucket, name: sc.bucket, public: false }),
      });
      return true;
    },

    // 사진 데이터는 빼고 종류·상태만. since(ISO) 이후 생긴 행만 (생성물 행은 언제나 사진보다 나중에 생김)
    listMedia(since) {
      const q = new URLSearchParams({ select: 'participant_id,kind,status,meta,error,created_at,updated_at', order: 'created_at.asc' });
      if (since) q.append('created_at', `gte.${since}`);
      return call(`/rest/v1/participant_media?${q}`);
    },

    async photo(participantId) {
      const q = new URLSearchParams({ select: 'data', participant_id: `eq.${participantId}`, kind: 'eq.photo' });
      const rows = await call(`/rest/v1/participant_media?${q}`);
      return rows?.[0]?.data ?? null;
    },

    // 체험자 1명 × 종류 1개를 덮어씁니다 (primary key: participant_id, kind)
    putMedia(participantId, kind, { status, storagePath = null, meta = {}, error = null }) {
      return call('/rest/v1/participant_media?on_conflict=participant_id,kind', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates,return=minimal' },
        body: JSON.stringify({
          participant_id: participantId, kind, status, storage_path: storagePath, meta,
          error: error ? String(error).slice(0, 2000) : null, updated_at: new Date().toISOString(),
        }),
      });
    },

    upload(objectPath, buf, type) {
      return call(`/storage/v1/object/${encodeURIComponent(sc.bucket)}/${objectPath}`, {
        method: 'POST',
        headers: { 'Content-Type': type, 'x-upsert': 'true', 'cache-control': 'max-age=3600' },
        body: buf,
      });
    },

    async download(objectPath) {
      const res = await fetch(`${sc.url}/storage/v1/object/${encodeURIComponent(sc.bucket)}/${objectPath}`, { headers: headers() });
      if (!res.ok) throw new Error(`Storage 내려받기 실패 ${objectPath}: HTTP ${res.status}`);
      return Buffer.from(await res.arrayBuffer());
    },

    // 키오스크·관리자 페이지가 로그인 없이 받을 수 있는 서명 URL
    async signedUrl(objectPath) {
      const expiresIn = Math.round(sc.urlDays * 86400);
      const out = await call(`/storage/v1/object/sign/${encodeURIComponent(sc.bucket)}/${objectPath}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ expiresIn }),
      });
      const rel = out.signedURL || out.signedUrl;
      if (!rel) throw new Error('서명 URL 응답에 signedURL이 없습니다.');
      return { url: rel.startsWith('http') ? rel : `${sc.url}/storage/v1${rel}`, expiresAt: new Date(Date.now() + expiresIn * 1000).toISOString() };
    },
  };
}
