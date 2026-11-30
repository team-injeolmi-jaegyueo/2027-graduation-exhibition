#!/usr/bin/env node
// 중앙 PC 생성기: 입구에서 등록된 체험자 사진을 팀 Supabase에서 가져와
//   ① 토이 이미지(toy_2d, OpenAI) → ② 3D 모델(model_3d, Tripo) 을 만들고 Storage + participant_media 에 저장합니다.
// API 키(OpenAI·Tripo·Supabase secret)는 이 PC의 .env 에만 있습니다. 실행 방법은 README.md "중앙 PC 생성기".
//
//   node experiments/photo-to-figure/worker.mjs               # 계속 돌며 새 사진을 처리
//   node experiments/photo-to-figure/worker.mjs --once        # 지금 있는 것만 처리하고 끝
//   node experiments/photo-to-figure/worker.mjs --dry-run     # 무엇을 만들지 목록만 (아무것도 쓰지 않음)
//   FIGURE_MOCK=1 node …/worker.mjs                           # OpenAI·Tripo 대신 마스터 이미지·robot.glb (DB·Storage 연결만 확인)
// 3D 압축(glb.mjs)에 패키지가 필요합니다: 이 폴더에서 npm install 한 번
import { parseArgs } from 'node:util';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config, generateFigureImage, fromDataUrl, imageFile, loadPrompt, makeModel } from './pipeline.mjs';
import { storeConfig, createStore } from './store.mjs';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const KINDS = { toy: 'toy_2d', model: 'model_3d' };
const OBJECT = { toy_2d: 'toy_2d.png', model_3d: 'model_3d.glb' };

// ---------- 무엇을 만들지 정하기 (DB 행 → 할 일 목록) ----------
// rows: participant_media 행 (data 제외). 반환: [{ participantId, kind, attempt }] 사진이 먼저 등록된 순서
export function planJobs(rows, { now = Date.now(), staleMs = 10 * 60_000, retryMs = 2 * 60_000, maxAttempts = 2, with3d = true } = {}) {
  const byId = new Map();
  for (const r of rows) {
    if (!byId.has(r.participant_id)) byId.set(r.participant_id, {});
    byId.get(r.participant_id)[r.kind] = r;
  }
  // 만들어야 하면 이번이 몇 번째 시도인지, 아니면 0
  const due = (row) => {
    if (!row) return 1;
    const attempts = Number(row.meta?.attempts) || 1;
    // 실패는 바로 다시 하지 않고 retryMs 뒤에 (크레딧 부족·일시 장애가 5초 만에 풀리지는 않으므로)
    if (row.status === 'failed') return attempts < maxAttempts && now - Date.parse(row.updated_at) >= retryMs ? attempts + 1 : 0;
    // 생성기가 도중에 꺼져 pending 으로 남은 것은 오래되면 다시
    if (row.status === 'pending') return now - Date.parse(row.updated_at) > staleMs && attempts < maxAttempts ? attempts + 1 : 0;
    return 0;
  };
  const jobs = [];
  for (const [participantId, m] of byId) {
    if (m.photo?.status !== 'ready') continue;
    const order = Date.parse(m.photo.created_at) || 0;
    const toyAttempt = due(m[KINDS.toy]);
    if (toyAttempt) jobs.push({ participantId, kind: KINDS.toy, attempt: toyAttempt, order });
    else if (with3d && m[KINDS.toy]?.status === 'ready') {
      const modelAttempt = due(m[KINDS.model]);
      if (modelAttempt) jobs.push({ participantId, kind: KINDS.model, attempt: modelAttempt, order });
    }
  }
  // 토이 이미지가 먼저(키오스크 배지에 빨리 필요), 같은 종류면 먼저 등록한 사람부터
  return jobs.sort((a, b) => (a.kind === b.kind ? a.order - b.order : a.kind === KINDS.toy ? -1 : 1));
}

// ---------- 한 건 처리 ----------
export async function processJob(job, { store, cfg, mock, master, mockModel, mockDelayMs = 0, log = console.log }) {
  const { participantId: id, kind, attempt } = job;
  const tag = `[${id.slice(0, 8)} ${kind}]`;
  const t0 = Date.now();
  await store.putMedia(id, kind, { status: 'pending', meta: { attempts: attempt, started_at: new Date().toISOString() } });
  try {
    let buf, type, meta;
    if (kind === KINDS.toy) {
      const photoUrl = await store.photo(id);
      if (!photoUrl) throw new Error('사진 데이터가 없습니다.');
      log(`${tag} 토이 이미지 생성 중 (${mock ? 'mock' : `${cfg.openaiRoute}:${cfg.imageModel}`}, ${attempt}번째)`);
      let out;
      if (mock) { await sleep(mockDelayMs); out = { png: (await imageFile(master)).buf, usage: null }; }
      else out = await generateFigureImage({ master: await imageFile(master), person: fromDataUrl(photoUrl), prompt: await loadPrompt(), cfg });
      buf = out.png; type = 'image/png';
      meta = { model: mock ? 'mock' : cfg.imageModel, route: mock ? 'mock' : cfg.openaiRoute, usage: out.usage ?? null };
    } else {
      const toyPath = `${id}/${OBJECT.toy_2d}`;
      const png = await store.download(toyPath);
      log(`${tag} 3D 변환 중 (${mock ? 'mock' : cfg.tripoModel}, ${attempt}번째)`);
      let out;
      if (mock) { await sleep(mockDelayMs); out = { glb: await readFile(mockModel), preview: null, taskId: null, credits: null }; }
      else out = await makeModel(png, cfg, (line) => log(`${tag}${line}`));
      type = 'model/gltf-binary';
      meta = { model: mock ? 'mock' : cfg.tripoModel, texture_quality: mock ? undefined : cfg.tripoTextureQuality, face_limit: mock ? undefined : cfg.tripoFaceLimit, task_id: out.taskId, credits: out.credits };
      // 정점이 많으면 줄이고(텍스처 그대로) 형상을 Draco 로 압축. 실패해도 3D 는 버리지 않고 원본을 올린다
      try {
        const { compressGlb } = await import('./glb.mjs');
        const c = await compressGlb(out.glb, cfg.glbCompress, { maxVertices: cfg.glbMaxVertices });
        buf = c.glb; meta.compression = c.compression; meta.original_bytes = c.originalBytes;
        meta.vertices = c.vertices; meta.original_vertices = c.originalVertices;
        if (buf !== out.glb) log(`${tag} 줄이기·압축 ${c.compression ?? '없음'}: ${(c.originalBytes / 1e6).toFixed(1)}MB → ${(buf.length / 1e6).toFixed(1)}MB, 정점 ${c.originalVertices.toLocaleString()} → ${c.vertices.toLocaleString()}`);
      } catch (e) {
        buf = out.glb; meta.compression = null; meta.compress_error = String(e.message).slice(0, 300);
        log(`${tag} 압축 실패, 원본으로 저장: ${e.message}`);
      }
      if (out.preview) {
        const previewPath = `${id}/model_3d-preview.png`;
        await store.upload(previewPath, out.preview, 'image/png');
        meta.preview_url = (await store.signedUrl(previewPath)).url;
      }
    }
    const objectPath = `${id}/${OBJECT[kind]}`;
    await store.upload(objectPath, buf, type);
    const { url, expiresAt } = await store.signedUrl(objectPath);
    const seconds = (Date.now() - t0) / 1000;
    await store.putMedia(id, kind, {
      status: 'ready', storagePath: objectPath,
      meta: { ...meta, attempts: attempt, seconds, bytes: buf.length, url, url_expires_at: expiresAt, mock: mock || undefined },
    });
    log(`${tag} 완료 ${seconds.toFixed(1)}초, ${(buf.length / 1024).toFixed(0)}KB`);
    return { ok: true, seconds };
  } catch (e) {
    log(`${tag} 실패: ${e.message}`);
    await store.putMedia(id, kind, { status: 'failed', meta: { attempts: attempt, seconds: (Date.now() - t0) / 1000 }, error: e.message })
      .catch((e2) => log(`${tag} 실패 기록도 못 함: ${e2.message}`));
    return { ok: false, error: e.message };
  }
}

// ---------- 계속 돌기 ----------
// 한 번 훑어 할 일을 시작합니다. inFlight 에 있는 것은 건너뜁니다. 시작한 작업들의 Promise 를 돌려줍니다.
export async function tick({ store, since, inFlight, concurrency, plan, run }) {
  const rows = await store.listMedia(since);
  const started = [];
  for (const job of planJobs(rows, plan)) {
    if (inFlight.size >= concurrency) break;
    const key = `${job.participantId}:${job.kind}`;
    if (inFlight.has(key)) continue;
    // 같은 사람의 3D는 토이 이미지가 끝난 뒤 다음 훑기에서 잡힘
    inFlight.add(key);
    started.push(run(job).finally(() => inFlight.delete(key)));
  }
  return started;
}

function startOfToday() {
  const d = new Date(); d.setHours(0, 0, 0, 0);
  return d.toISOString();
}

async function main() {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const root = path.resolve(here, '../..');
  const envFile = path.join(here, '.env');
  if (existsSync(envFile)) process.loadEnvFile(envFile);

  const { values: a } = parseArgs({
    options: {
      once: { type: 'boolean', default: false },
      'dry-run': { type: 'boolean', default: false },
      'skip-3d': { type: 'boolean', default: false },
      since: { type: 'string' }, // 이 시각 이후 등록된 사진만 (기본: 오늘 0시). 예전 사진까지 돈 들여 만들지 않게
    },
  });
  const stop = (msg) => { console.error(`\n${msg}\n`); process.exit(1); };

  const cfg = config();
  const sc = storeConfig();
  const mock = process.env.FIGURE_MOCK === '1';
  const master = process.env.FIGURE_MASTER || path.join(root, 'local-data/photo-to-figure/master.png');
  const mockModel = path.join(root, 'assets/models/robot/robot.glb');
  const with3d = !a['skip-3d'] && process.env.FIGURE_SKIP_3D !== '1';
  const concurrency = Math.max(1, Number(process.env.FIGURE_CONCURRENCY || 2));
  const pollMs = Math.max(1000, Number(process.env.FIGURE_POLL_SEC || 5) * 1000);
  const plan = {
    with3d,
    maxAttempts: Math.max(1, Number(process.env.FIGURE_MAX_ATTEMPTS || 2)),
    retryMs: Math.max(0, Number(process.env.FIGURE_RETRY_SEC ?? 120)) * 1000,
  };
  const since = a.since ? new Date(a.since).toISOString() : startOfToday();

  if (!sc.url || !sc.key) stop(`SUPABASE_URL 과 SUPABASE_SECRET_KEY 가 필요합니다. ${path.relative(process.cwd(), envFile)} 에 넣으세요 (.env.example 참고).`);
  if (!existsSync(master)) stop(`마스터 이미지가 없습니다: ${path.relative(process.cwd(), master)}`);
  if (!mock && !a['dry-run']) {
    if (!cfg.openaiKey) stop('OPENAI_API_KEY 가 없습니다. 키 없이 연결만 보려면 FIGURE_MOCK=1');
    if (with3d && !cfg.tripoKey) stop('TRIPO_API_KEY 가 없습니다. 토이 이미지만 만들려면 --skip-3d');
  }

  if (with3d && (cfg.glbCompress !== 'none' || cfg.glbMaxVertices > 0)) {
    try { await import('./glb.mjs'); }
    catch (e) { stop(`3D 압축 패키지를 불러오지 못했습니다(${e.code || e.message}). ${path.relative(process.cwd(), here) || '.'} 에서 npm install 을 한 번 하세요. 줄이기·압축 없이 돌리려면 FIGURE_GLB_COMPRESS=none FIGURE_GLB_MAX_VERTS=0`); }
  }
  if (!['draco', 'none'].includes(cfg.glbCompress)) stop(`FIGURE_GLB_COMPRESS 는 draco·none 중 하나여야 합니다: ${cfg.glbCompress}`);
  if (!(Number.isInteger(cfg.glbMaxVertices) && cfg.glbMaxVertices >= 0)) stop(`FIGURE_GLB_MAX_VERTS 는 0 이상의 정수여야 합니다(0 = 줄이지 않음): ${process.env.FIGURE_GLB_MAX_VERTS}`);

  const store = createStore(sc);
  console.log(`생성기: ${sc.url} · ${since} 이후 사진 · ${mock ? '모의(mock)' : `이미지 ${cfg.openaiRoute}:${cfg.imageModel}${with3d ? ` · 3D ${cfg.tripoModel}${cfg.tripoFaceLimit ? ` 면 ${cfg.tripoFaceLimit}` : ''} → ${cfg.glbMaxVertices ? `정점 ${cfg.glbMaxVertices.toLocaleString()} 이하 · ` : ''}${cfg.glbCompress === 'none' ? '압축 안 함' : 'Draco 고정밀'}` : ' · 3D 안 함'}`} · 동시 ${concurrency}건`);

  if (a['dry-run']) {
    const jobs = planJobs(await store.listMedia(since), plan);
    console.log(jobs.length ? jobs.map((j) => `  ${j.participantId} ${j.kind} (${j.attempt}번째)`).join('\n') : '  만들 것 없음');
    console.log('(dry-run: 3D는 토이 이미지가 끝나야 목록에 나옵니다)');
    return;
  }

  if (await store.ensureBucket()) console.log(`Storage 버킷 ${sc.bucket} 을(를) 비공개로 만들었습니다.`);
  const inFlight = new Set();
  const mockDelayMs = Number(process.env.FIGURE_MOCK_DELAY_MS || 4000); // 모의 모드에서도 만드는 동안(pending)을 볼 수 있게
  const run = (job) => processJob(job, { store, cfg, mock, master, mockModel, mockDelayMs });

  if (a.once) {
    // 토이 이미지 → 3D 까지 할 일이 없어질 때까지
    while (true) {
      const started = await tick({ store, since, inFlight, concurrency, plan, run });
      if (!started.length && !inFlight.size) break;
      await Promise.race([...started, new Promise((r) => setTimeout(r, pollMs))]);
    }
    console.log('끝: 더 만들 것이 없습니다.');
    return;
  }

  let stopping = false;
  process.on('SIGINT', () => {
    if (stopping) process.exit(1);
    stopping = true;
    console.log(`\n멈추는 중… 진행 중 ${inFlight.size}건이 끝나면 종료합니다 (한 번 더 누르면 바로 종료, 남은 건은 다음 실행 때 10분 뒤 다시 시도).`);
  });
  while (!stopping) {
    try { await tick({ store, since, inFlight, concurrency, plan, run }); }
    catch (e) { console.error(`[생성기] DB 확인 실패 (다시 시도): ${e.message}`); }
    await new Promise((r) => setTimeout(r, pollMs));
  }
  while (inFlight.size) await new Promise((r) => setTimeout(r, 500));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => { console.error(e); process.exit(1); });
}
