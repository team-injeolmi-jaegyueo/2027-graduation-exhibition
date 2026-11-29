# app

관객이 사용하는 통합 프로그램을 두는 폴더입니다.

촬영, 질문·답변, 로봇화 상태, 결과 표시, 초기화 흐름을 연결합니다. 웹캠 인식과 로봇 표현은 각각 모듈로 구분하고 서로의 내부 구현 대신 명시적인 입력·출력으로 연결합니다.

화면을 여러 개 사용하더라도 동일한 관객 세션 상태를 기준으로 동작하도록 설계합니다.

## 현재 상태

Figma 시안 기반의 **면접 흐름 웹 프로토타입**(단일 `index.html`)과 **디자인 시스템 스타일**(`ds/`)을 통합 프로그램의 출발점으로 둡니다. 프레임워크는 아직 정하지 않았으며, 빌드·의존성 없이 정적 파일로 실행합니다.

- 관련 이슈: #20 (이전 #13·#15의 작업을 다시 정리해 올림)
- 관련 실험: #11 웹캠 정지 이미지와 부위별 로봇 표현 연동 (`experiments/webcam-robot/`), #17 인간 모델과 로봇 부위 전환

## 실행

### 운영 사이트 (전시·시연)

로컬 서버 없이 배포 주소를 엽니다. 짧은 주소는 `vercel.json`에서 각 모드로 이동시키며, 붙인 쿼리는 그대로 넘어갑니다(#53).

| 기기 | 주소 | 이동하는 곳 |
| --- | --- | --- |
| 입구 등록 (맥) | `https://2027-graduation-exhibition.vercel.app/entrance` | `/app/?mode=register` |
| 면접 키오스크 (파이) | `https://2027-graduation-exhibition.vercel.app/kiosk` | `/app/?mode=kiosk` |

- 기기마다 처음 한 번은 장치 키를 붙여 엽니다: `…/entrance?kiosk=<입구 키>`, `…/kiosk?kiosk=<키오스크 키>`. 이후에는 브라우저가 기억합니다.
- 리더기 없는 입구는 고정 카드를 붙입니다: `…/entrance?card=0000790572`.

### 로컬 서버 (개발)

이미지·모델·영상을 `assets/`에서 불러오므로 **저장소 루트**에서 서버를 실행합니다.

```bash
# 저장소 루트에서
python3 -m http.server 8137
# 브라우저에서 http://localhost:8137/app/ 접속
```

**AI 토이 이미지로 배지 얼굴 바꾸기**(#23): 위 대신 Node 서버로 실행하면, 촬영 직후 사진을 토이 피규어 스타일 2D 이미지로 바꿔 지원자 배지 얼굴에 띄웁니다. API 키는 이 서버에만 둡니다. 설정은 [experiments/photo-to-figure](../experiments/photo-to-figure/README.md)를 봅니다.

```bash
# 저장소 루트에서 — 실제 OpenAI 호출 (experiments/photo-to-figure/.env 에 키 필요)
node experiments/photo-to-figure/server.mjs
# 키 없이 화면 흐름만 확인 — 5초 뒤 마스터 이미지를 돌려줌
FIGURE_MOCK=1 node experiments/photo-to-figure/server.mjs
```

python 서버로 열면 `/api/figure`가 없어 촬영 사진이 그대로 유지됩니다(콘솔 경고 1줄).

- 웹캠은 `localhost` 또는 https에서만 동작합니다. `file://`로 열면 카메라와 에셋 경로가 동작하지 않습니다.
- 외부 CDN: Pretendard·three.js(jsDelivr), Saira·Noto Sans KR(Google Fonts). 3D 로봇은 three.js를 CDN에서 받으므로 인터넷 연결이 필요합니다.
- **넥슨 폰트(선택)**: 라이선스 확인 전이라 저장소에 포함하지 않았습니다. [넥슨 폰트](https://brand.nexon.com/brand/fonts)에서 받아 `app/fonts/`에 아래 이름으로 넣습니다. 없으면 Pretendard로 대체되고 콘솔에 폰트 404가 표시됩니다. (`fonts/`는 `.gitignore`로 제외)
  - `NEXONFootballGothicB.otf`, `NEXONLv2GothicLight.otf`, `NEXONLv2GothicRegular.otf`, `NEXONLv2GothicMedium.otf`, `NEXONLv2GothicBold.otf`

## 폴더 구조

```text
app/
├── index.html          면접 흐름 전체 (화면·데이터·스크립트)
├── sfx.js              버튼·효과음 (Web Audio 합성, 음원 파일 없음)
├── bgm.js              배경음악 반복 재생 (assets/audio/bgm.mp3)
├── card-reader.js      NFC 리더기(키보드 입력형) 태그 감지 → 'cardtag' 이벤트
├── config.js           Supabase URL·anon 키 (비우면 localStorage만 사용)
├── participants.js     카드별 체험자 정보 Supabase 저장·불러오기
└── ds/                 디자인 시스템 스타일
    ├── tokens.css      색·글자·라운드·행간 토큰 (Figma 변수와 같은 이름)
    └── components.css  컴포넌트 (.ds-*)
assets/                 이미지·모델·영상 (assets/README.md 참고)
```

## 디자인 시스템

Figma `design system › component` 섹션의 컴포넌트 이름과 코드 클래스가 1:1로 같습니다. 예: Figma `btn/admin` → `.ds-btn-admin`, variant는 `data-*` 속성(`data-state="live"`).

- 새 UI는 먼저 같은 Figma 컴포넌트가 있는지 보고 `.ds-*` 클래스를 씁니다. 화면 CSS에는 위치·등장 애니메이션·섹션 톤 변수만 둡니다.
- 컴포넌트별 설명·variant·사용 규칙은 Figma `PASS Design System Docs` 섹션에서 확인합니다.

## 화면 흐름

0. 시작 로고 인트로 — 클릭·키 입력으로 건너뛰고, 동작 줄이기 설정에서는 재생하지 않음
1. 홈 — 면접 시작하기
2. 면접대기실 — 면접 도우미 로봇 등장, 대화창(클릭·Enter·스크롤로 넘김)
3. 직무 선택 — 6개 직무, 선택 시 패널 이동·직무 캐릭터 등장·직무 설명 표시
4. 선택하기 → 면접진행안내 팝업(평가 영역 칩 호버 시 설명)
5. 확인 → 사진촬영안내 → 촬영하기: 팝업 안쪽이 촬영 영역, 바깥은 어둡게
6. 셔터 → 3·2·1 → 촬영 확정 → 사진이 지원자 배지로 이동
7. SECTION 01 인성 → 질문 3개(4지선다) → SECTION 02 직무적합성 → 직무별 실무 과제 → SECTION 03 가치관 → 질문 3개(4지선다) + 최종 질문과 답변별 꼬리 질문 (문항당 20초)
8. 면접 완료 → **엔딩**: "오늘 귀하는 얼마나 솔직한 답변을 하였나요?" 인트로 → 사용자 3D 모델 발끝부터 스캔선이 올라가며 n%만큼 로봇으로 → 로봇화 %·획득 태그 → 머리 위 직함 카드(직무 × 개성 태그) → 처음으로
   - **체험자 3D 모델**(#74): 카드로 들어온 체험자에게 중앙 PC 생성기(#23)가 만든 `model_3d`가 있으면, 왼쪽 인물 그림 대신 그 3D 모델이 약간 위에서 본 정면을 0도로 -75도~75도 사이를 천천히 오갑니다(왕복 16초). 로봇화는 발끝부터 같은 높이까지 흰·하늘색 금속 재질과 패널 선으로 바뀌고, 스캔 선은 모델을 자르는 높이에 놓인 빛의 고리로 그려 모델 경계와 맞습니다. 카드 태그·섹션이 끝날 때마다 미리 받아 두고, 결과 화면에서는 최대 2.5초만 더 기다립니다. 3D가 없거나(만드는 중·실패·장치 키 없는 로컬 모드) 불러오지 못하면 지금 그림을 그대로 씁니다(콘솔 `[figure3d]`).
   - **배지 얼굴**(#81): 키오스크에서 카드를 찍은 체험자에게 생성기가 만든 `toy_2d`가 있으면, 배지 얼굴이 촬영 사진 대신 AI 토이 이미지(머리 부분)로 바뀝니다. 없거나 불러오지 못하면 촬영 사진 그대로입니다.
   - 확인용: localhost에서 `?figure3d=<GLB 주소>`를 붙이면 체험자 없이 그 모델로 띄웁니다. 예: 저장소 루트를 서버로 열고 `/app/?figure3d=/local-data/figure-test/no23.glb` → DEV → 면접 완료. (`local-data/`는 git에 올라가지 않음)

## 관리자 설정

홈·면접대기실의 **관리자설정** → 운영자 PIN(`1004`, 키보드 숫자·Backspace·Enter 가능) → 설정 패널.

- **진행 중인 면접자**: 번호·이름·직무·현재 단계·처음 시작한 시간·카드 번호·응답 개수. 이름을 입력해 저장할 수 있음. 카드 안에서 섹션(홈·인성·직무적합성·가치관·면접 완료)을 고르고 **반영하기**를 누르면 그 단계로 바로 이동
- **면접자 목록**: 처음 시작한 시간 순. '진행 중으로 변경'으로 현재 면접자 바꾸기, '삭제'(두 번 눌러 확정)
- 면접자는 NFC 카드를 태그하거나 홈에서 '면접 시작하기'를 누를 때 생기며(NO01부터, 화면에는 두 자리로), 직무·단계·응답은 진행에 따라 자동 기록. 사진은 저장하지 않음
- `config.js`에 Supabase를 설정하고 키오스크 URL에 장치 키를 붙이면 카드별로 Supabase에 저장돼 어느 키오스크에서 태그해도 같은 정보가 나옴. 설정이 없으면 그 브라우저의 localStorage(`pass-users`)에만 저장. → [NFC 카드별 체험자 정보](../docs/nfc-participants.md)

좌하단 **DEV** 버튼으로 19개 단계에 바로 이동할 수 있습니다.

## 효과음·배경음악

`sfx.js`가 Web Audio로 짧은 UI 효과음을 직접 만들고, `bgm.js`가 `assets/audio/bgm.mp3`를 배경음악으로 반복 재생합니다.

- 브라우저 정책상 첫 클릭·키 입력 전에는 소리가 나지 않습니다. 키오스크 Chromium을 `--autoplay-policy=no-user-gesture-required`로 띄우면 화면이 뜨자마자 BGM이 나옵니다.
- **M 키**로 효과음과 배경음악을 같이 끄고 켭니다(브라우저에 기억).
- BGM 볼륨은 `bgm.js`의 `VOLUME`(기본 0.03)에서 고칩니다. 콘솔에서 `BGM.volume = 0.05`로 바로 들어볼 수 있습니다. 곡 끝 2초 무음은 건너뛰고 처음으로 돌아갑니다(`LOOP_END`).
- 콘솔에서 `SFX.test()`를 실행하면 모든 효과음을 차례로 들을 수 있습니다.
- 전체 볼륨은 `sfx.js`의 `VOLUME`, 소리별 모양은 `SOUNDS`에서 고칩니다. 코드에서는 `SFX.play('confirm')`처럼 부릅니다.

### 직무별 실무 과제

| 직무 | 과제 |
| --- | --- |
| 디자인 | 원본 시안과 같은 색으로 3D 로봇 칠하기 |
| 개발 | 사옥 디지털 트윈에서 오작동한 운반 로봇을 블록 코딩으로 목적지까지 이동시키기 |
| 마케팅 | 신제품 광고 문구를 게시하고 소비자 반응을 보며 조율하기 |
| 인사 | 프로젝트 인원을 지키며 직원들의 휴가 조정하기 |
| 경영 | 생산 능력 안에서 이익을 남기는 대량 계약 체결하기 |

## 데이터와 출력

`index.html` 스크립트에서 관리합니다.

| 이름 | 내용 |
| --- | --- |
| `DIALOG` | 면접대기실 대사 |
| `JOBS` | 직무·캐릭터 이미지·설명·과제전형 안내 |
| `SECTIONS` | 섹션 안내 문구·진행 방식 카드 |
| `QUESTIONS` | 섹션별 질문·선택지·제한 시간 |
| `ARCADE` | 개발·마케팅·인사·경영 과제 정의(공통 틀 `startArcade`) |
| `DT_ROUNDS` | 디자인 과제 합격 기준·제한 시간 |
| `DEV_STEPS` | DEV 메뉴 단계 |

다른 모듈과의 연결 지점은 `#stage` 요소에서 발생하는 이벤트입니다. 입력·출력 형식은 확정 전입니다.

| 이벤트 | detail |
| --- | --- |
| `jobconfirm` | 선택한 직무 id |
| `photocaptured` | 촬영 이미지 data URL (세션 메모리에서만 사용) |
| `figureready` | AI 토이 이미지 blob URL. 배지 얼굴이 바뀔 때 발생 (`/api/figure` 성공 시에만) |
| `answer` | `{ section, choice }` |
| `interviewend` | 섹션별 선택 결과 |

## 자료

이미지·모델·영상은 모두 `assets/`에 있습니다. 출처와 용량은 [assets/README.md](../assets/README.md)를 봅니다. 관객 사진은 저장하지 않으며 새로고침·처음으로 시 사라집니다.

## 검증 현황 (2026-11-12, #20)

- macOS + Chrome 계열 브라우저, 저장소 루트 서버에서 `/app/` 실행
- DEV 메뉴 19단계를 모두 열어 `assets/` 이미지, `assets/models/robot/robot.glb`, `assets/video/robot.webm` 로딩 확인. 404는 넥슨 폰트 3건뿐(저장소 미포함)
- **미검증**: 실제 웹캠 촬영(미리보기 환경에서 카메라 차단), 전시 PC 환경

## 한계와 다음 작업

- 섹션당 질문 1개의 임시 문항. 문항·선택지 수 확정 필요
- 답변이 로봇화 가중치·최종 판정과 아직 연결되지 않음
- 촬영 이미지를 #11 부위 인식·로봇 표현에 넘길 입력 형식 결정 필요
- `assets/images/robot.gif` 약 21MB — 전시 PC 로딩 확인, WebM 등 경량 형식 검토
- 넥슨 폰트 라이선스(파일 재배포 허용 여부) 확인 후 포함 여부 결정
