// 중앙 PC 생성기(worker.mjs)를 가짜 Supabase(REST·Storage)·OpenAI·Tripo 서버로 확인합니다. 실제 DB·API·크레딧을 쓰지 않습니다.
// 실행: node --test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdtemp, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { config } from './pipeline.mjs';
import { storeConfig, createStore } from './store.mjs';
import { planJobs, processJob, tick } from './worker.mjs';
import { tinyGlb } from './glb.test.mjs';
import { countVertices } from './glb.mjs';

const PNG = Buffer.from('89504e470d0a1a0a', 'hex');
const GLB = Buffer.from('glTF-binary');
const PHOTO = `data:image/jpeg;base64,${Buffer.from('jpeg').toString('base64')}`;
const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';

// participant_media 를 메모리에 두는 가짜 Supabase + 가짜 OpenAI·Tripo
function fakeServer({ openaiStatus = 200, tripoState = 'success', buckets = [] } = {}) {
  const media = new Map(); // `${id}:${kind}` → row
  const objects = new Map(); // `${bucket}/${path}` → { buf, type }
  const bucketSet = new Set(buckets);
  const seen = { auth: new Set(), apikey: new Set(), bucketCreated: null, openai: 0, tripoTasks: 0, listQueries: [] };
  const put = (row) => {
    const key = `${row.participant_id}:${row.kind}`;
    const prev = media.get(key);
    media.set(key, { created_at: prev?.created_at ?? new Date().toISOString(), data: null, ...prev, ...row });
  };

  const server = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const body = Buffer.concat(chunks);
    const url = new URL(req.url, 'http://x');
    const send = (code, obj, type = 'application/json') => { res.writeHead(code, { 'content-type': type }); res.end(type === 'application/json' ? JSON.stringify(obj) : obj); };
    const base = `http://localhost:${server.address().port}`;

    if (url.pathname.startsWith('/rest/') || url.pathname.startsWith('/storage/')) {
      seen.auth.add(req.headers.authorization); seen.apikey.add(req.headers.apikey);
      if (req.headers.apikey !== 'sb_secret_test') return send(401, { message: 'bad key' });
    }
    // ---- PostgREST ----
    if (url.pathname === '/rest/v1/participant_media' && req.method === 'GET') {
      seen.listQueries.push(url.search);
      let rows = [...media.values()];
      const f = (col) => url.searchParams.get(col);
      if (f('participant_id')) rows = rows.filter((r) => r.participant_id === f('participant_id').replace(/^eq\./, ''));
      if (f('kind')) rows = rows.filter((r) => r.kind === f('kind').replace(/^eq\./, ''));
      if (f('created_at')) rows = rows.filter((r) => r.created_at >= f('created_at').replace(/^gte\./, ''));
      const cols = f('select').split(',');
      return send(200, rows.map((r) => Object.fromEntries(cols.map((c) => [c, r[c] ?? null]))));
    }
    if (url.pathname === '/rest/v1/participant_media' && req.method === 'POST') {
      assert.equal(url.searchParams.get('on_conflict'), 'participant_id,kind');
      assert.match(req.headers.prefer, /resolution=merge-duplicates/);
      put(JSON.parse(body));
      return send(201, '', 'text/plain');
    }
    // ---- Storage ----
    let m;
    if ((m = /^\/storage\/v1\/bucket\/(.+)$/.exec(url.pathname))) {
      return bucketSet.has(m[1]) ? send(200, { id: m[1] }) : send(400, { statusCode: '404', error: 'Bucket not found' });
    }
    if (url.pathname === '/storage/v1/bucket' && req.method === 'POST') {
      seen.bucketCreated = JSON.parse(body); bucketSet.add(seen.bucketCreated.id);
      return send(200, { name: seen.bucketCreated.id });
    }
    if ((m = /^\/storage\/v1\/object\/sign\/([^/]+)\/(.+)$/.exec(url.pathname))) {
      if (!objects.has(`${m[1]}/${m[2]}`)) return send(400, { error: 'not found' });
      return send(200, { signedURL: `/object/sign/${m[1]}/${m[2]}?token=t&e=${JSON.parse(body).expiresIn}` });
    }
    if ((m = /^\/storage\/v1\/object\/([^/]+)\/(.+)$/.exec(url.pathname))) {
      if (!bucketSet.has(m[1])) return send(400, { error: 'Bucket not found' });
      const key = `${m[1]}/${m[2]}`;
      if (req.method === 'POST') {
        assert.equal(req.headers['x-upsert'], 'true');
        objects.set(key, { buf: body, type: req.headers['content-type'] });
        return send(200, { Key: key });
      }
      return objects.has(key) ? send(200, objects.get(key).buf, objects.get(key).type) : send(400, { error: 'not found' });
    }
    // ---- OpenAI / Tripo ----
    if (url.pathname === '/openai/images/edits') {
      seen.openai++;
      seen.toyStatusAtOpenai = [...media.values()].find((r) => r.kind === 'toy_2d')?.status; // 생성 전에 pending 을 남겼는지
      const form = await new Request('http://x', { method: 'POST', headers: req.headers, body }).formData();
      seen.openaiImages = form.getAll('image[]').map((f) => f.name);
      if (openaiStatus !== 200) return send(openaiStatus, { error: { message: 'nope' } });
      return send(200, { data: [{ b64_json: PNG.toString('base64') }], usage: { total_tokens: 42 } });
    }
    if (url.pathname === '/tripo/files') return send(200, { code: 0, data: { file_token: 'f1' } });
    if (url.pathname === '/tripo/generation/image-to-model') { seen.tripoTasks++; return send(200, { code: 0, data: { task_id: 't1' } }); }
    if (url.pathname === '/tripo/tasks/t1') {
      const output = tripoState === 'success' ? { model_url: `${base}/cdn/m.glb`, rendered_image_url: `${base}/cdn/p.png` } : {};
      return send(200, { code: 0, data: { status: tripoState, progress: 100, output, credits_consumed: 30, error_message: tripoState === 'failed' ? 'bad image' : undefined } });
    }
    if (url.pathname === '/cdn/m.glb') return send(200, GLB, 'model/gltf-binary');
    if (url.pathname === '/cdn/p.png') return send(200, PNG, 'image/png');
    send(404, { message: `unknown ${req.method} ${url.pathname}` });
  });

  return new Promise((r) => server.listen(0, () => {
    const base = `http://localhost:${server.address().port}`;
    const cfg = config({ OPENAI_API_KEY: 'sk-test', TRIPO_API_KEY: 'tsk-test', OPENAI_BASE_URL: `${base}/openai`, TRIPO_BASE_URL: `${base}/tripo`, TRIPO_POLL_MS: '5', TRIPO_TIMEOUT_SEC: '2', FIGURE_GLB_COMPRESS: 'none', FIGURE_GLB_MAX_VERTS: '0' });
    const store = createStore(storeConfig({ SUPABASE_URL: base + '/', SUPABASE_SECRET_KEY: 'sb_secret_test' }));
    r({ server, base, cfg, store, media, objects, seen, put });
  }));
}

async function files() {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'p2f-w-'));
  const master = path.join(dir, 'master.png');
  const mockModel = path.join(dir, 'robot.glb');
  await writeFile(master, PNG);
  await writeFile(mockModel, GLB);
  return { master, mockModel };
}

const row = (id, kind, status, extra = {}) => ({ participant_id: id, kind, status, meta: {}, created_at: '2026-11-29T01:00:00.000Z', updated_at: '2026-11-29T01:00:00.000Z', ...extra });

test('planJobs: 사진만 있으면 토이 이미지, 토이가 끝나면 3D', () => {
  const rows = [
    row(A, 'photo', 'ready', { created_at: '2026-11-29T01:00:00Z' }),
    row(B, 'photo', 'ready', { created_at: '2026-11-29T00:30:00Z' }),
    row(B, 'toy_2d', 'ready'),
  ];
  assert.deepEqual(planJobs(rows).map((j) => [j.participantId, j.kind, j.attempt]), [[A, 'toy_2d', 1], [B, 'model_3d', 1]]);
  assert.deepEqual(planJobs(rows, { with3d: false }).map((j) => j.kind), ['toy_2d']);
});

test('planJobs: 실패는 정해진 횟수까지, 오래된 pending 은 다시, 진행 중·완료는 건너뜀', () => {
  const now = Date.parse('2026-11-29T02:00:00Z');
  const plan = (toy) => planJobs([row(A, 'photo', 'ready'), { ...row(A, 'toy_2d', 'ready'), ...toy }], { now, maxAttempts: 2 });
  assert.deepEqual(plan({ status: 'failed', meta: { attempts: 1 } }).map((j) => j.attempt), [2]);
  // 실패 직후(2분 안)는 기다림
  assert.deepEqual(plan({ status: 'failed', meta: { attempts: 1 }, updated_at: '2026-11-29T01:59:30Z' }), []);
  assert.deepEqual(plan({ status: 'failed', meta: { attempts: 2 } }), []);
  assert.deepEqual(plan({ status: 'pending', meta: { attempts: 1 }, updated_at: '2026-11-29T01:55:00Z' }), []);
  assert.deepEqual(plan({ status: 'pending', meta: { attempts: 1 }, updated_at: '2026-11-29T01:40:00Z' }).map((j) => j.attempt), [2]);
  // 사진이 없거나 준비 안 된 체험자는 건너뜀
  assert.deepEqual(planJobs([row(A, 'photo', 'pending')]), []);
  // 3D가 이미 끝났으면 할 일 없음
  assert.deepEqual(planJobs([row(A, 'photo', 'ready'), row(A, 'toy_2d', 'ready'), row(A, 'model_3d', 'ready')]), []);
});

test('실제 경로: 사진 → 토이 이미지 → 3D 를 Storage·participant_media 에 저장', async () => {
  const f = await fakeServer();
  const { master, mockModel } = await files();
  try {
    f.put({ participant_id: A, kind: 'photo', status: 'ready', data: PHOTO, meta: {} });
    assert.equal(await f.store.ensureBucket(), true);
    assert.deepEqual(f.seen.bucketCreated, { id: 'participant-media', name: 'participant-media', public: false });
    assert.equal(await f.store.ensureBucket(), false);

    const inFlight = new Set();
    const log = () => {};
    const run = (job) => processJob(job, { store: f.store, cfg: f.cfg, mock: false, master, mockModel, log });
    const opts = { store: f.store, since: '2026-01-01T00:00:00.000Z', inFlight, concurrency: 2, plan: {}, run };

    let started = await tick(opts);
    assert.equal(started.length, 1);
    await Promise.all(started);
    assert.equal(f.seen.toyStatusAtOpenai, 'pending'); // 만드는 동안 pending (관리자 페이지에서 보임)
    const toy = f.media.get(`${A}:toy_2d`);
    assert.equal(toy.status, 'ready');
    assert.equal(toy.storage_path, `${A}/toy_2d.png`);
    assert.equal(toy.meta.attempts, 1);
    assert.equal(toy.meta.usage.total_tokens, 42);
    assert.match(toy.meta.url, new RegExp(`^${f.base}/storage/v1/object/sign/participant-media/${A}/toy_2d\\.png\\?token=t&e=2592000$`));
    assert.deepEqual(f.objects.get(`participant-media/${A}/toy_2d.png`), { buf: PNG, type: 'image/png' });
    assert.deepEqual(f.seen.openaiImages, ['image1-master.png', 'image2-person.jpg']); // 마스터가 Image 1

    started = await tick(opts); // 다음 훑기에서 3D
    assert.equal(started.length, 1);
    await Promise.all(started);
    const model = f.media.get(`${A}:model_3d`);
    assert.equal(model.status, 'ready');
    assert.equal(model.storage_path, `${A}/model_3d.glb`);
    assert.equal(model.meta.credits, 30);
    assert.match(model.meta.preview_url, /model_3d-preview\.png/);
    assert.deepEqual(f.objects.get(`participant-media/${A}/model_3d.glb`), { buf: GLB, type: 'model/gltf-binary' });

    assert.deepEqual(await tick(opts), []); // 다 만들었음
    assert.equal(f.seen.openai, 1);
    assert.equal(f.seen.tripoTasks, 1);
    // secret 키를 apikey·Authorization 둘 다에, since 로 거른 조회
    assert.deepEqual([...f.seen.apikey], ['sb_secret_test']);
    assert.deepEqual([...f.seen.auth], ['Bearer sb_secret_test']);
    assert.match(f.seen.listQueries[0], /created_at=gte\.2026-01-01/);
    assert.doesNotMatch(f.seen.listQueries[0], /select=[^&]*data/); // 목록에서는 사진 데이터를 받지 않음
  } finally { f.server.close(); }
});

test('OpenAI 실패는 failed 와 오류를 남기고, 기다린 뒤 다음 훑기에서 한 번 더 시도', async () => {
  const f = await fakeServer({ openaiStatus: 500, buckets: ['participant-media'] });
  const { master, mockModel } = await files();
  try {
    f.put({ participant_id: A, kind: 'photo', status: 'ready', data: PHOTO, meta: {} });
    const run = (job) => processJob(job, { store: f.store, cfg: f.cfg, mock: false, master, mockModel, log: () => {} });
    const opts = { store: f.store, since: null, inFlight: new Set(), concurrency: 1, plan: { maxAttempts: 2, retryMs: 0 }, run };
    await Promise.all(await tick(opts));
    let toy = f.media.get(`${A}:toy_2d`);
    assert.equal(toy.status, 'failed');
    assert.deepEqual(await tick({ ...opts, plan: { maxAttempts: 2 } }), []); // 기본값이면 실패 직후엔 다시 안 함
    assert.match(toy.error, /HTTP 500/);
    assert.equal(toy.meta.attempts, 1);
    await Promise.all(await tick(opts));
    toy = f.media.get(`${A}:toy_2d`);
    assert.equal(toy.meta.attempts, 2);
    assert.deepEqual(await tick(opts), []); // 2번 실패하면 멈춤
    assert.equal(f.seen.openai, 2);
  } finally { f.server.close(); }
});

test('Tripo 실패는 model_3d 만 failed, 토이 이미지는 그대로', async () => {
  const f = await fakeServer({ tripoState: 'failed', buckets: ['participant-media'] });
  const { master, mockModel } = await files();
  try {
    f.put({ participant_id: A, kind: 'photo', status: 'ready', data: PHOTO, meta: {} });
    const run = (job) => processJob(job, { store: f.store, cfg: f.cfg, mock: false, master, mockModel, log: () => {} });
    const opts = { store: f.store, since: null, inFlight: new Set(), concurrency: 2, plan: {}, run };
    await Promise.all(await tick(opts));
    await Promise.all(await tick(opts));
    assert.equal(f.media.get(`${A}:toy_2d`).status, 'ready');
    assert.equal(f.media.get(`${A}:model_3d`).status, 'failed');
    assert.match(f.media.get(`${A}:model_3d`).error, /Tripo 작업 failed.*bad image/);
  } finally { f.server.close(); }
});

test('모의 모드: OpenAI·Tripo 를 부르지 않고 마스터 이미지·robot.glb 로 저장', async () => {
  const f = await fakeServer({ buckets: ['participant-media'] });
  const { master, mockModel } = await files();
  try {
    f.put({ participant_id: B, kind: 'photo', status: 'ready', data: PHOTO, meta: {} });
    const run = (job) => processJob(job, { store: f.store, cfg: f.cfg, mock: true, master, mockModel, log: () => {} });
    const opts = { store: f.store, since: null, inFlight: new Set(), concurrency: 2, plan: {}, run };
    await Promise.all(await tick(opts));
    await Promise.all(await tick(opts));
    assert.equal(f.media.get(`${B}:toy_2d`).meta.mock, true);
    assert.equal(f.media.get(`${B}:model_3d`).status, 'ready');
    assert.deepEqual(f.objects.get(`participant-media/${B}/model_3d.glb`).buf, GLB);
    assert.equal(f.seen.openai, 0);
    assert.equal(f.seen.tripoTasks, 0);
  } finally { f.server.close(); }
});

test('동시 처리 수를 넘기지 않고, 진행 중인 것은 다시 잡지 않음', async () => {
  const f = await fakeServer({ buckets: ['participant-media'] });
  try {
    for (const id of [A, B]) f.put({ participant_id: id, kind: 'photo', status: 'ready', data: PHOTO, meta: {} });
    const inFlight = new Set();
    const gates = [];
    const run = () => new Promise((r) => gates.push(r));
    const opts = { store: f.store, since: null, inFlight, concurrency: 1, plan: {}, run };
    assert.equal((await tick(opts)).length, 1);
    assert.equal((await tick(opts)).length, 0); // 한 건 진행 중
    gates[0]();
    await new Promise((r) => setImmediate(r));
    assert.equal((await tick(opts)).length, 1);
  } finally { f.server.close(); }
});

test('3D 는 Draco 로 압축해 올리고, 압축할 수 없는 파일이면 원본을 올린다', async () => {
  const f = await fakeServer({ buckets: ['participant-media'] });
  const { master } = await files();
  const dir = await mkdtemp(path.join(os.tmpdir(), 'p2f-glb-'));
  const real = path.join(dir, 'real.glb'), broken = path.join(dir, 'broken.glb');
  await writeFile(real, await tinyGlb());
  await writeFile(broken, GLB);
  try {
    const cfg = { ...f.cfg, glbCompress: 'draco' };
    for (const [id, mockModel] of [[A, real], [B, broken]]) {
      f.put({ participant_id: id, kind: 'photo', status: 'ready', data: PHOTO, meta: {} });
      f.put({ participant_id: id, kind: 'toy_2d', status: 'ready', storage_path: `${id}/toy_2d.png`, meta: {} });
      f.objects.set(`participant-media/${id}/toy_2d.png`, { buf: PNG, type: 'image/png' });
      await processJob({ participantId: id, kind: 'model_3d', attempt: 1 }, { store: f.store, cfg, mock: true, master, mockModel, log: () => {} });
    }
    const ok = f.media.get(`${A}:model_3d`);
    assert.equal(ok.status, 'ready');
    assert.equal(ok.meta.compression, 'draco-hq');
    const up = f.objects.get(`participant-media/${A}/model_3d.glb`).buf;
    assert.equal(ok.meta.bytes, up.length);
    assert.equal(await countVertices(up), 3); // 압축본을 다시 풀 수 있고 정점 수 그대로

    const fallback = f.media.get(`${B}:model_3d`);
    assert.equal(fallback.status, 'ready'); // 압축 실패해도 3D 는 저장
    assert.equal(fallback.meta.compression, null);
    assert.ok(fallback.meta.compress_error);
    assert.deepEqual(f.objects.get(`participant-media/${B}/model_3d.glb`).buf, GLB);
  } finally { f.server.close(); }
});
