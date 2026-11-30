# 체험자 사진 → 토이 이미지 → Tripo 3D 모델

- 관련 이슈: #23
- 기존 #17의 "사진으로 미리 만든 아바타 꾸미기" 방식을 대체할 후보입니다.

## 검증할 질문

1. 체험자 사진 한 장과 마스터 토이 이미지로, 같은 컬렉션의 피규어처럼 보이는 전신 이미지를 GPT 이미지 API로 만들 수 있는가?
2. 그 이미지를 Tripo 이미지→3D로 변환해 전시에 쓸 만한 `.glb`가 나오는가?
3. 두 단계를 합쳐 면접 질문 시간(약 1–3분) 안에 끝나는가? 1인당 비용은 얼마인가?

## 흐름

```
체험자 사진 (Image 2) ─┐
마스터 토이 (Image 1) ─┼─▶ OpenAI 이미지 편집 (/v1/images/edits, prompt.txt) ─▶ figure.png (1024×1536)
                       ┘                                                          │
                     Tripo: 업로드(/v3/files) → 작업 생성(/v3/generation/image-to-model) → 상태 확인(/v3/tasks/{id}) ─▶ model.glb
```

- 사진 순서가 곧 프롬프트의 Image 1, Image 2입니다. 마스터를 먼저 보냅니다.
- OpenAI 호출은 두 방식 중 고릅니다 (아래 "이미지 생성 방식").
- Tripo 모델 URL은 5분 뒤 만료되므로 작업이 끝나면 바로 내려받습니다.
- 각 단계 시간, OpenAI 토큰 사용량, Tripo 크레딧을 `report.json`에 남깁니다.

## 준비

Node 22 이상. 이 폴더에서 `npm install`을 한 번 합니다(3D 압축용 glTF Transform·Draco, `package-lock.json`에 버전 고정). 3D를 만들지 않거나 압축을 끄면(`FIGURE_GLB_COMPRESS=none`) 없어도 됩니다.

```sh
cd experiments/photo-to-figure && npm install
```

1. **API 키**: 이 폴더의 `.env.example`을 `.env`로 복사하고 키를 넣습니다. `.env`는 git에 올라가지 않습니다. 키는 채팅·이슈·PR·코드에 붙여 넣지 않습니다.
   - **OpenAI** (`OPENAI_API_KEY`, `sk-…`): [platform.openai.com](https://platform.openai.com)에 로그인 → Settings → Billing에서 결제 수단 등록·충전(ChatGPT 구독과 별개) → Settings → Organization → General에서 **Verify Organization**(GPT 이미지 모델에 필요할 수 있음, 신분증 인증·반영까지 시간이 걸림) → API keys → Create new secret key. 키는 만들 때 한 번만 보입니다. Billing → Limits에서 월 사용 한도를 걸어 두면 실수로 많이 쓰는 것을 막을 수 있습니다.
   - **Tripo** (`TRIPO_API_KEY`, `tsk_…`): [platform.tripo3d.ai](https://platform.tripo3d.ai)에 로그인 → API Keys → Create Key. 역시 한 번만 보입니다. 크레딧제이며 작업을 만들 때 크레딧이 잡히고 실패·취소하면 돌려받습니다. 첫 키 발급 때 무료 크레딧이 있었으나(2024 공지) 지금 조건은 콘솔에서 확인합니다.
   - **Supabase** (`SUPABASE_SECRET_KEY`, `sb_secret_…`, 중앙 PC 생성기만): 팀 프로젝트 대시보드 → Project Settings → API Keys → Secret keys에서 새로 만들거나 Reveal. 이 키는 RLS를 건너뛰는 관리자 키입니다. 중앙 PC `.env`에만 두고, `app/config.js`(publishable 키)나 키오스크 URL(장치 키)에는 절대 넣지 않습니다. 유출되면 같은 화면에서 새 키를 만들고 옛 키를 지웁니다.
2. **마스터 이미지**: 저장소 루트의 `local-data/photo-to-figure/master.png`에 둡니다. `local-data/`는 git에 올라가지 않습니다. 출처·사용 범위를 확인하기 전에는 저장소에 넣지 않습니다.
3. **체험자 사진**: 팀원 사진처럼 공유 가능한 테스트 자료만 씁니다. 저장소에는 넣지 않습니다.

## 실행

저장소 루트에서:

```sh
# 전체 (이미지 + 3D)
node experiments/photo-to-figure/run.mjs --photo ~/Desktop/test-person.jpg

# 이미지만 (Tripo 크레딧 아끼며 프롬프트 다듬을 때)
node experiments/photo-to-figure/run.mjs --photo ~/Desktop/test-person.jpg --skip-3d

# 이미 만든 이미지로 3D만 (ChatGPT에서 만든 이미지와 비교할 때도)
node experiments/photo-to-figure/run.mjs --image ~/Desktop/figure.png
```

```sh
# ② 방식으로 (.env 의 OPENAI_ROUTE 보다 우선)
node experiments/photo-to-figure/run.mjs --photo ~/Desktop/test-person.jpg --skip-3d --route responses
```

결과는 `experiment-output/photo-to-figure/<시각>/`에 저장됩니다 (git 제외).

| 파일 | 내용 |
| --- | --- |
| `figure.png` | GPT가 만든 토이 이미지 |
| `model.glb` | Tripo 3D 모델 |
| `tripo-preview.png` | Tripo가 렌더한 미리보기 |
| `revised-prompt.txt` | ② 방식일 때 대화 모델이 이미지 모델에 넘긴 프롬프트 |
| `report.json` | 단계별 소요 시간, 토큰 사용량, 크레딧 |

설정은 `.env`에서 바꿉니다 (`.env.example` 참고).

| 변수 | 기본값 | 비고 |
| --- | --- | --- |
| `OPENAI_ROUTE` | `images` | `images`(①) 또는 `responses`(②) |
| `OPENAI_CHAT_MODEL` | `gpt-6.2-astra` | ②에서 프롬프트를 읽고 이미지 도구를 부르는 대화 모델 |
| `OPENAI_IMAGE_MODEL` | `gpt-image-2.6-sunburst` | API 문서의 현재 기본값. 가이드 예시는 `gpt-image-2.5-sunburst`. `gpt-image-1`은 2026-10-23 종료 |
| `OPENAI_IMAGE_QUALITY` | `high` | `low`·`medium`·`high`·`auto` |
| `TRIPO_MODEL` | `v3.1-20260211` | Tripo 문서 권장 최신 H 시리즈 |
| `TRIPO_TEXTURE_QUALITY` | `standard` | `fast`·`standard`·`detailed`·`extreme` (위로 갈수록 비쌈) |
| `TRIPO_TIMEOUT_SEC` | `300` | 이 시간 안에 안 끝나면 실패로 처리 |
| `TRIPO_FACE_LIMIT` | (없음) | 면(삼각형) 수 상한. 기본은 제한 없음(v3.1에서 약 75만 정점) — 품질을 유지하고 크기는 아래 압축으로 줄임. 문서 권장: 웹 10,000~50,000, v3.x는 20,000 아래 비권장 |
| `TRIPO_COMPRESS` | (없음) | `geometry` = Tripo 쪽 meshopt 압축. 받은 뒤 Draco로 압축하므로 보통 쓰지 않음 |
| `FIGURE_GLB_MAX_VERTS` | `300000` | 정점이 이보다 많으면 meshoptimizer로 줄여 저장(텍스처는 그대로). `0` = 줄이지 않음. 아래 "3D 정점 줄이기" |
| `FIGURE_GLB_COMPRESS` | `draco` | 받은 GLB를 Draco 고정밀(위치 16비트·법선 12비트·UV 14비트)로 압축해 저장. 면 수·텍스처는 그대로. `none` = 원본 저장. 실험 스크립트는 `model.glb`(압축)와 `model-original.glb`를 둘 다 남김 |

### 이미지 생성 방식

| | ① `images` (기본) | ② `responses` |
| --- | --- | --- |
| 호출 | `/v1/images/edits`에 이미지 모델 | `/v1/responses`에 대화 모델 + `image_generation` 도구 (도구 사용 강제) |
| 프롬프트 | 글자 그대로 이미지 모델에 들어감 | 대화 모델이 고쳐 써서 넘김. 고친 문장은 `revised-prompt.txt` |
| 구조 | 단순, 결과 예측 쉬움 | ChatGPT에서 이미지를 만들 때와 같은 구조 |
| 비용 | 이미지 토큰만 | 이미지 토큰 + 대화 모델 토큰 (1인당 약 $0.03~0.1 추가, 추정) |

- ②는 ChatGPT에 사진 2장을 첨부하고 프롬프트를 입력한 순서(마스터 → 체험자 → 프롬프트)로 보냅니다.
- ②는 `store: false`로 보내 체험자 사진이 든 요청을 OpenAI에 대화로 보관하지 않게 합니다.
- ②의 `report.json` `usage`에는 대화 모델 토큰이 들어갑니다. 이미지 도구 비용이 같이 잡히는지는 실제 응답으로 확인해야 합니다.
- 비교 방법: 같은 사진으로 ①과 ②를 각각 몇 번 돌려 결과와 `revised-prompt.txt`를 모읍니다. ②가 매번 비슷하게 덧붙이는 표현이 있으면 `prompt.txt`에 반영해 ①로 다시 비교합니다.

테스트 (가짜 서버 사용, 실제 API·크레딧을 쓰지 않음):

```sh
cd experiments/photo-to-figure && node --test
```

## 앱 연동: 배지 얼굴을 AI 이미지로 (`server.mjs`)

면접 앱(`app/`)에서 촬영하면 그 사진으로 토이 이미지를 만들어, 섹션 화면 오른쪽 위 지원자 배지 얼굴을 바꿉니다.

```
촬영(photocaptured) ──▶ POST /api/figure { photo: data URL } ──▶ server.mjs → OpenAI ──▶ { image: data URL }
배지에 촬영 사진 착지 (변환 중: 얼굴 테두리에 초록 빛이 돎) ──▶ 완료되면 토이 이미지로 교체 (figureready)
```

- `server.mjs`는 저장소 루트의 정적 파일(앱·에셋)과 `/api/figure`를 함께 서빙합니다. `.env`·`local-data/`·`experiment-output/`·`node_modules/`는 서빙하지 않습니다.
- 사진은 서버 메모리에서만 쓰고 저장하지 않습니다.
- 실패하거나 서버가 없으면 촬영 사진을 그대로 둡니다. 다시 찍거나 처음으로 가면 이전 요청 결과는 버립니다.
- 배지 원 안에 머리가 오도록 전신 이미지(2:3)를 확대해 자릅니다. 마스터 이미지 구도 기준 값이며 `app/index.html`의 `--fig-zoom`(135%), `--fig-y`(13%)로 조정합니다.

```sh
# 저장소 루트에서
node experiments/photo-to-figure/server.mjs                # 실제 OpenAI (.env 키 필요, OPENAI_ROUTE 따름)
FIGURE_MOCK=1 node experiments/photo-to-figure/server.mjs  # 키 없이: 5초 뒤 마스터 이미지
# → http://localhost:8137/app/  (PORT, FIGURE_MOCK_DELAY_MS 로 바꿀 수 있음)
```

## 중앙 PC 생성기: 등록 사진 → 토이 이미지·3D를 DB에 (`worker.mjs`)

입구(`/entrance`)에서 등록하면 사진이 팀 DB `participant_media`에 `photo`로 들어갑니다. 중앙 PC에서 생성기를 켜 두면 새 사진을 찾아 차례로 만들고 저장합니다.

```
입구 등록 (kiosk_register) ──▶ participant_media: photo(ready)
                                   │  생성기가 5초마다 확인 (오늘 0시 이후 사진만)
                                   ▼
toy_2d: pending ─▶ OpenAI 토이 이미지 ─▶ Storage participant-media/<체험자 id>/toy_2d.png ─▶ toy_2d: ready
                                                                                               │
model_3d: pending ─▶ Tripo 3D (토이 이미지로) ─▶ …/model_3d.glb (+ model_3d-preview.png) ─▶ model_3d: ready
```

- **저장 위치**: Supabase Storage 비공개 버킷 `participant-media`(없으면 처음 실행 때 만듦). `participant_media` 행에는 `storage_path`와 `meta.url`(서명 URL, 기본 30일 유효)·`meta.url_expires_at`·`seconds`·`attempts`·토큰/크레딧이 들어갑니다.
- **키오스크·관리자 페이지에서 쓰기**: 기존 `Participants.media(id, 'toy_2d')`(`kiosk_media_get`)가 `meta`를 돌려주므로 `meta.url`을 `<img>`·3D 뷰어에 그대로 쓰면 됩니다. DB 함수나 장치 키는 바꾸지 않았습니다. `status`가 `pending`이면 만드는 중, `failed`면 `error`에 이유가 있습니다.
- **실패**: 실패하면 `failed`로 남기고 2분 뒤(`FIGURE_RETRY_SEC`) 한 번 더 시도합니다(`FIGURE_MAX_ATTEMPTS`, 기본 2회). 횟수를 다 쓴 건은 원인(예: Tripo 크레딧 부족)을 해결한 뒤 `FIGURE_MAX_ATTEMPTS=3`처럼 올려 실행하면 한 번 더 시도합니다. 생성기가 도중에 꺼져 `pending`으로 남은 것은 10분 뒤 다시 시도합니다. 3D가 실패해도 토이 이미지는 그대로 씁니다.
- **비용 보호**: 기본으로 오늘 0시 이후 등록한 사진만 만듭니다. 예전 사진까지 만들려면 `--since 2026-11-25`. 돌리기 전에 `--dry-run`으로 무엇을 만들지 먼저 봅니다.
- **키**: OpenAI·Tripo·Supabase secret 키 모두 이 PC의 `.env`에만 있습니다. 사진은 DB에서 읽어 메모리에서만 쓰고 이 PC에 파일로 남기지 않습니다.

```sh
# 저장소 루트에서 (.env 에 SUPABASE_URL·SUPABASE_SECRET_KEY 필요)
node experiments/photo-to-figure/worker.mjs --dry-run           # 만들 목록만 보기 (아무것도 쓰지 않음)
FIGURE_MOCK=1 node experiments/photo-to-figure/worker.mjs --once # OpenAI·Tripo 없이 연결만: 마스터 이미지·robot.glb 를 저장
node experiments/photo-to-figure/worker.mjs --skip-3d            # 토이 이미지만 (Tripo 키 없을 때)
node experiments/photo-to-figure/worker.mjs                      # 전시 중: 켜 두기 (Ctrl+C 한 번이면 진행 중인 것을 끝내고 종료)
```

추천 확인 순서: ① Supabase secret 키만 넣고 `FIGURE_MOCK=1 … --once` → 입구에서 테스트 등록 → DB·Storage에 `toy_2d`·`model_3d`가 생기는지 확인 ② OpenAI 키를 넣고 `--skip-3d` → 토이 이미지 품질·시간·비용 ③ Tripo 키를 넣고 전체.

### 3D 압축 (`glb.mjs`)

면 수 제한 없이 만든 GLB는 43.6MB였습니다(2026-11-29, NO23). Supabase 무료 플랜 Storage는 전체 1GB·파일 하나 50MB라 그대로면 20여 명에서 찹니다. 면 수를 줄이면 품질이 떨어지므로, 면 수·텍스처는 그대로 두고 형상 데이터만 압축합니다. 같은 NO23 원본으로 비교했습니다(같은 카메라로 렌더해 원본과 밝기 차이가 10 넘는 픽셀 비율).

| 방식 | 크기 | 정점 | 원본과 다른 픽셀 (전신 / 얼굴 확대) |
| --- | --- | --- | --- |
| 원본 | 43.6MB | 750,297 | — |
| meshopt (`TRIPO_COMPRESS=geometry`와 같은 방식) | 9.2MB | 750,297 | 0.06% / 0.38% |
| Draco 기본 | 5.3MB | 750,297 | 0.06% / 0.37% |
| **Draco 고정밀 (기본값)** | **6.6MB** | 750,297 | **0.01% / 0.03%** |

- 생성기는 받은 GLB를 Draco 고정밀로 압축해 올립니다(NO23 기준 1.4초). `meta.compression`(`draco-hq`)·`meta.original_bytes`가 남습니다. 압축이 실패하면 원본을 올리고 `meta.compress_error`에 이유를 남깁니다.
- 1GB면 약 150명분입니다. 더 필요하면 플랜을 올리거나 `TRIPO_TEXTURE_QUALITY`를 조정합니다.
- **보는 쪽**: three.js `GLTFLoader`에 `DRACOLoader`(디코더 경로 지정)를 연결해야 압축본을 열 수 있습니다. 면접 결과 화면(#74)은 연결해 두었습니다.

### 3D 정점 줄이기

Draco는 파일 크기만 줄이고 그릴 정점 수는 그대로라, 75만 정점 모델은 라즈베리파이 키오스크 결과 화면에서 랙이 심했습니다(2026-11-30 중간전시). 사람·로봇 두 벌을 겹쳐 그리므로 매 프레임 150만 정점입니다. 같은 NO23(NO00) 원본을 meshoptimizer(`simplify`, 오차 한도 0.02)로 줄여 결과 화면과 같은 카메라·조명·크기(520×780)로 비교했습니다.

| 정점 | Draco 고정밀 크기 | 원본과 다른 픽셀 (정면 / 측면, 밝기 차 10↑) | 눈으로 본 차이 |
| --- | --- | --- | --- |
| 750,297 (원본) | 6.6MB | — | — |
| **308,924 (기본값)** | **4.2MB** | **0.51% / 0.48%** | 거의 같음 |
| 160,534 | 3.2MB | 1.30% / 1.26% | 반바지 밑단·소매 끝 등 옷 색 경계에 작은 깨짐 |
| 85,329 | 2.7MB | 3.30% / 2.34% | 다리·셔츠 밑단에 털처럼 삐죽한 자국 |

- 생성기는 받은 GLB를 30만 정점 이하로 줄인 뒤 Draco로 압축합니다(NO23 기준 1.5초). `meta.vertices`·`meta.original_vertices`가 남습니다.
- 이미 Draco로 압축된 파일도 정점이 많으면 다시 줄입니다(기존 Storage 모델 교체용).
- 실험 스크립트는 줄이거나 압축했으면 받은 그대로를 `model-original.glb`로 남깁니다.

## 관찰 결과

| 항목 | 결과 |
| --- | --- |
| 요청 형식·흐름 (가짜 서버: 사진 순서, 업로드→작업→상태 확인→내려받기, 실패·시간 초과·HTTP 오류) | `node --test` 통과 |
| ② 요청 형식 (가짜 서버: 사진·프롬프트 순서, 도구 강제, `store: false`, 고친 프롬프트 저장, 도구 미호출 시 오류) | `node --test` 통과 (전체 9개) |
| 키·사진이 없을 때 안내 후 종료 | 통과 |
| 앱 배지 교체 (모의 모드, 가짜 카메라): 촬영 → 착지 → 변환 중 표시 → 토이 이미지로 교체 | 통과 (Chromium, 1920×1080) |
| 서버 없음(python 서버)일 때 촬영 사진 유지 | 통과 |
| 서버가 `.env`·`local-data/`·상위 경로를 막는지 | 통과 (404) |
| 생성기 (가짜 Supabase REST·Storage + 가짜 OpenAI·Tripo): 할 일 고르기, pending→ready 저장, 서명 URL, 실패 재시도·횟수 제한, 오래된 pending 재시도, 동시 처리 제한, 모의 모드 | `node --test` 통과 (압축 포함 전체 22개) |
| 생성기 실행 파일 (가짜 Supabase): 키 없을 때 안내, `--dry-run`, 모의 `--once`로 버킷 생성→업로드→ready, 오늘 이전 사진 건너뜀 | 통과 |
| 팀 Supabase에 실제 연결 (secret 키, Storage 버킷·서명 URL) | 2026-11-29 통과 — 입구 등록 → 모의·실제 `toy_2d` 저장, 서명 URL 로그인 없이 200, 서명 없는 공개 경로 400 |
| 실제 OpenAI 이미지 생성 (① `images`, `gpt-image-2.6-sunburst`, high, 생성기 경유) | 2026-11-29 통과 — 33.4초, 1024×1536 PNG 1.7MB. 토큰: 입력 2,825(이미지 2,244·글자 581), 출력 이미지 1,372. 마스터의 얼굴·재질·배경을 유지하고 체험자 머리·옷·이어폰을 반영함. 비용은 OpenAI 사용량 화면에서 확인 |
| ChatGPT 결과와 ①·② 결과 비교 | **미검증** |
| ②에서 `gpt-image-2.6-sunburst`를 도구 모델로 쓸 수 있는지 | **미검증** — API 참조에는 있으나 도구 가이드에는 2.5까지만 나옴. 오류 나면 `OPENAI_IMAGE_MODEL=gpt-image-2.5-sunburst` |
| 실제 Tripo 변환·`.glb` 품질 (`v3.1-20260211`, 텍스처·PBR, `standard`, 면 수 제한 없음) | 2026-11-29 통과 — 102.3초, **30크레딧**, GLB 43.6MB(정점 약 75만, 텍스처 3장 약 2MB). 토이 이미지의 얼굴·옷·이어폰이 그대로 입체로 나옴. 웹 구독 크레딧은 API에 못 씀(API 크레딧 따로 충전) |
| 3D 압축 (NO23 원본, 같은 카메라 렌더 비교) | 2026-11-29 통과 — Draco 고정밀 43.6MB → 6.6MB, 정점 수 같음, 다른 픽셀 0.01%/0.03%로 기본값 채택. 생성기 코드로 다시 압축한 결과가 비교 때 파일과 바이트까지 같음 |
| Draco 압축본을 키오스크(Pi) 브라우저에서 여는 속도 | **미검증** — 3D 뷰어 만들 때 확인 |
| 소요 시간·1인당 비용 | 1인당 약 2분 20초(토이 33초 + 3D 102초). Tripo 30크레딧(약 $0.3), OpenAI는 이미지 1장 토큰(입력 2,825·출력 1,372) — 금액은 OpenAI 사용량 화면에서 확인 |

## 한계 / 다음 결정

- 마스터 이미지가 356×509로 작습니다. 고해상도 원본이 있으면 결과가 좋아질 수 있습니다.
- 마스터 토이 디자인의 출처를 확인해야 합니다. 기존 상품이라면 전시 전 팀 오리지널 캐릭터로 바꾸는 것을 검토합니다.
- 체험자 사진이 외부 서비스(OpenAI, Tripo)로 전송됩니다. 전시장 안내 문구와 삭제 원칙이 필요합니다.
- 실제 전시에서는 API 키를 키오스크(브라우저)에 두지 않고 중앙 PC 생성기(`worker.mjs`)에서만 호출합니다.
- 면접 결과 화면 왼쪽 인물을 `model_3d`로 보여 줍니다(#74, `app/README.md`). `toy_2d`와 관리자 화면 표시는 아직 없습니다.
- 생성된 모델은 뼈대가 없습니다. 로봇 부위 전환(#17)과 연결하려면 Tripo 리깅 또는 부위 분리 방식을 따로 검토해야 합니다.
- 인터넷이 끊기거나 생성이 실패하면 기본 캐릭터로 넘어가는 대체 흐름이 필요합니다.
