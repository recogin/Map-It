# Map-It — 카포전(POKA 2026) 프론트엔드 빌드 스펙

> 개발 세션이 그대로 따라 쓰는 구현 문서. 배포 아키텍처·백엔드는 [`DEPLOYMENT.md`](./DEPLOYMENT.md),
> 디자인은 Figma **`Map-It — 카포전 (POKA 2026)`**
> <https://www.figma.com/design/C4leDQBwBYIQ4p9sIvJft3> (페이지: Foundations / Components / Screens).
>
> **이벤트:** 제23회 포스텍-카이스트 학생대제전(POKA 2026), 2026-09-18~19, **POSTECH(포항) 개최.**
> Map-It 지오 자산은 KAIST 전용 → 카포전 장소는 **손으로 큐레이션한 마커 세트**를 D1에 올려서 쓴다
> (경기장은 텍스트, 부스는 인스타 약도 기준 추정 좌표). 추출·지오코딩 파이프라인은 이번 배포에서 안 탐.

---

## 0. 지금 = 1차 배포 (라이브 URL 확보)

목표: `frontend`가 빌드되어 Cloudflare Pages에 뜨고, 공유 가능한 `*.pages.dev` URL이 나온다.
기능 완성은 Phase 1~3에서.

**Worker + D1 는 이미 라이브:** `https://mapit-api.dlszing13.workers.dev` (2026-09-11,
6개 엔드포인트 검증됨, 테스트 마커 12개 들어있음 — `DEPLOYMENT.md` §4). 바로 붙이면 된다.

### 0-1. `frontend/src/api.js` — BASE 교체

```js
const BASE = import.meta.env.VITE_API_BASE ?? '/api'
```

- 로컬 개발: `.env` 없으면 `/api` → 기존 Vite 프록시(→ FastAPI) 그대로.
- 배포: Pages 환경변수 `VITE_API_BASE = https://mapit-api.dlszing13.workers.dev`.
- 응답 형태는 Worker(`deploy/worker/src/index.js`)가 FastAPI와 1:1로 맞춰둠 (`id`, `ended_reports` 포함). 프론트 파싱 변경 불필요.
- CORS: 현재 Worker `ALLOWED_ORIGIN = "*"` → 로컬·배포 다 통과. 안정화 후 Pages 도메인으로 좁힘.

### 0-2. 입력 화면 숨김 플래그

`POST /analyze`는 Worker에 없음 → "+ 공지 등록" 버튼이 배포판에서 404를 유발한다. 지금 가린다.

`frontend/src/App.jsx`:

```js
const ENABLE_INPUT = import.meta.env.VITE_ENABLE_INPUT === 'true'
// ...
<MapView key={mapKey} onAddClick={ENABLE_INPUT ? () => setScreen('input') : null} />
```

`MapView.jsx`의 `+ 공지 등록` FAB는 `onAddClick`이 falsy면 렌더하지 않도록:

```jsx
{onAddClick && <button className="map-fab" ...>+ 공지 등록</button>}
```

`InputScreen.jsx`·`updateMarkerLocation`·`analyze`는 코드에 그대로 둔다(로컬 개발용, 카포전 후 복구).

### 0-3. 토큰 CSS 연결

`frontend/src/styles/tokens.css` 는 이미 커밋돼 있음. `frontend/src/main.jsx` 최상단:

```js
import './styles/tokens.css'
import './index.css'
```

App.css는 이번 스프린트에 통째로 갈아엎지 말 것 — Phase별로 새 UI만 토큰으로 짓고 점진 이관.

### 0-4. 잡정리

- `frontend/index.html` `<title>` → `Map-It` (또는 `Map-It · 포카전`). `lang="ko"`.
- `frontend/.env.example`에 아래 추가:
  ```
  VITE_API_BASE=
  VITE_ENABLE_INPUT=false
  VITE_ENDED_THRESHOLD=2
  ```

### 0-5. Cloudflare Pages 배포

| 항목 | 값 |
| --- | --- |
| Framework preset | Vite |
| Root directory | `frontend` |
| Build command | `npm run build` |
| Build output | `frontend/dist` (Root가 `frontend`면 `dist`) |
| 환경변수 | `VITE_API_BASE`, `VITE_KAKAO_JS_KEY`, `VITE_ENABLE_INPUT=false` |

Node 20+ (`NODE_VERSION=20`).

### 0-6. 배포 후 (사용자/백엔드 세션과 조율)

- [ ] **Kakao Developers 콘솔 → 내 앱 → 플랫폼 → Web** 에 `https://<프로젝트>.pages.dev` 등록 (안 하면 `401 domain mismatched`로 지도 안 뜸).
- [ ] Worker `deploy/worker/wrangler.toml` 의 `ALLOWED_ORIGIN` 을 그 Pages URL로 (안정화 전까진 `*` 유지 가능).
- [ ] 폰에서 URL 열어 지도 렌더 확인.

---

## 1. 디자인 시스템 적용 + 제보 UI (목표 9/13)

### 1-1. 토큰 사용 규칙

- 색·간격·라운드·그림자는 **전부 `var(--…)`**. 하드코딩 hex 금지.
- 폰트: 유틸 클래스(`.t-title` `.t-body` …) 또는 `var(--font-size-*)` 직접.
- 스크림: `var(--color-bg-scrim)`.
- 컴포넌트 규격은 아래 §4 참고(Figma Components 페이지와 1:1).

### 1-2. 사용자 제보 — `MarkerDetailSheet.jsx` (이슈 #19)

`SheetDetail` 하단, `길찾기` 위에 **제보 액션** 블록:

```
[ 여기 벌써 끝났어요 ]  [ 위치가 바뀌었어요 ]     ← Button/Subtle 2개, 가로 FILL 분할
```

- 클릭 → `reportMarker(event.id, kind)` (`kind`: `"ended"` | `"moved"`).
- `api.js`에 추가:
  ```js
  export function reportMarker(markerId, kind) {
    return fetch(`${BASE}/markers/${markerId}/report`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind }),
    }).then(handle)
  }
  ```
- 성공 시:
  - `localStorage['mapit:reported:' + id + ':' + kind] = '1'` → 해당 버튼 비활성("제보함").
  - **Success 토스트** ("제보 완료. 고마워요!").
  - 응답의 `expired === true` 이거나 `ended_reports` 가 임계값 이상이면 → 상위(MapView)에 알려 `GET /markers` 재요청 (마커 색 갱신용). `onReported()` 콜백 프로퍼티 추가.
- 페이지 재방문 시 localStorage로 버튼 상태 복원.

### 1-3. 배지

- `ended_reports >= 1` → 상세·목록에 **`⚠ 종료 제보 N건`** (Badge/Warn). 카운트는 `ended_reports` 값.
- `event.location_changed === true` → **`⚠ 장소변경`** (Badge/LocationChanged) — 기존 로직 재활용.
- `ended_reports >= THRESHOLD`(기본 2, `VITE_ENDED_THRESHOLD`) → 마커·상세를 **종료 상태**로 취급: 회색 + **`종료됨`** 배지(Badge/Ended). §3-1 참고. **지도에서 제거하지 않는다.**

### 1-4. 의견 보내기 (별도 버튼)

- 지도 우하단 컨트롤에 **의견 버튼**(Map Control Button / Feedback) 추가 — §2-3.
- 클릭 → **Feedback 바텀시트**(Bottom Sheet / Mode=Feedback): 제목 "의견 보내기" + 안내 + textarea + `보내기`(Button/Primary).
- `api.js`:
  ```js
  export function sendFeedback(message) {
    return fetch(`${BASE}/feedback`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message }),
    }).then(handle)
  }
  ```
- 전송 후: 시트 닫고 Success 토스트. 빈 값이면 버튼 비활성.

---

## 2. 내 위치 + 거리 + 가까운 순 (목표 9/14, 이슈 #20)

### 2-1. geo 유틸 — 신규 `frontend/src/geo.js`

```js
export function haversine(a, b) {
  const R = 6371000
  const toRad = (d) => (d * Math.PI) / 180
  const dLat = toRad(b.lat - a.lat)
  const dLng = toRad(b.lng - a.lng)
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(s)) // meters
}

export function formatDistance(m) {
  if (m == null) return null
  if (m < 1000) return `${Math.round(m / 10) * 10}m`
  return `${(m / 1000).toFixed(1)}km`
}
```

### 2-2. 내 위치 상태 (MapView)

- `const [me, setMe] = useState(null)` — `{ lat, lng }` 또는 null.
- "내 위치" 버튼 클릭 → `navigator.geolocation.getCurrentPosition(...)`, **one-shot**.
  - 성공: `setMe(...)`, `map.panTo(LatLng)`, 파란 점 오버레이 갱신, 버튼은 "새로고침"으로 재요청 가능.
  - 거부/미지원: **Error 토스트** "위치 권한이 필요해요.", 지도는 POSTECH 기본 중심 유지.
- 파란 점: CustomOverlay — halo(`--color-mylocation-halo`, ø40) + dot(`--color-mylocation-dot`, ø16, 3px 흰 링). 맥동은 CSS `@keyframes` 선택.
- HTTPS 필요 → Pages 기본 충족, 로컬 `localhost` 허용.

### 2-3. 지도 컨트롤 버튼 클러스터

기존 단일 FAB 자리(우하단)를 세로 스택으로:

```
( 내 위치 )   ← Map Control Button / Location
( 의견 )      ← Map Control Button / Feedback
( + 공지 )    ← Location=Add, ENABLE_INPUT 일 때만
```

- 규격: 원형 48, `--color-bg-surface`, `1px --color-border-default`, `--shadow-fab`, 아이콘 22.
- `aria-label` 필수(아이콘 온리).

### 2-4. 거리 표시 / 가까운 순

- `me` 있으면 각 event에 `dist = haversine(me, {lat,lng})` 계산(좌표 있는 것만).
- **상세 시트**: `거리` 행 추가 — `내 위치에서 {formatDistance(dist)}` (me 없으면 행 자체 숨김).
- **검색 결과**(`SearchPanel.jsx`): 항목 meta에 거리 추가.
- **"가까운 순" 토글**: 검색 패널 상단. `me` 없으면 disabled. 켜면 결과를 `dist` 오름차순(좌표 없는 것 뒤로).

---

## 3. 마커 렌더 리팩터 + 폴리싱 (목표 9/15)

### 3-1. 모든 마커를 CustomOverlay 핀으로 통일

현재 `MapView.jsx`는 단일 이벤트에 `new kakao.maps.Marker`(기본 핀 이미지) → **색을 못 바꿈**.
활성/종료(회색)/선택을 CSS로 제어하려면 단일 마커도 CustomOverlay로 바꾼다 (겹침 핀은 이미 그럼).

핀 상태(Figma `Marker Pin` 컴포넌트와 1:1):

| 상태 | 조건 | 스타일 |
| --- | --- | --- |
| Active | 기본 | ø36, `--color-marker-active`, 3px 흰 링, `--shadow-marker`, 중앙 흰 점 ø10 |
| Selected | 열려있는 마커 | ø44, `--color-accent`, 4px `--color-accent-pressed` 링 |
| Ended | `ended_reports >= THRESHOLD` | ø36, `--color-marker-ended`(회색), 흰 점 opacity .7. **클릭 시 상세 열림**(제보 버튼은 비활성, "종료됨" 배지) |
| Cluster | 같은 좌표 2건+ | ø40, `--color-marker-cluster`, 흰 `.t-badge` 카운트 |

- 그룹이 1건이고 종료 상태면 Ended, 아니면 Active. 그룹이 2건+ 여도 **전원 종료면 회색 Cluster** 고려(선택).
- 앵커: `xAnchor: 0.5, yAnchor: 0.5` (기존 `cluster-pin`과 동일).
- `groupEventsByLocation` / `renderMarkerGroups` 확장. 마커 인스턴스에 상태 클래스만 갈아끼우면 되게.

### 3-2. 카포전 톤

- 지도 첫 화면 상단 라벨 칩(Event Date Chip): 초록 점 + `포스텍·카이스트 학생대제전 · 9/18–19`. `--shadow-card`, pill.
- 검색바 placeholder: `행사 · 건물 · 부스 검색`.
- "행사 N곳 표시 중" 상태 필: `--color-marker-cluster` 배경, 흰 `.t-badge`.

### 3-3. 반응형

- 360–430px 폭 기준. `.app-shell` `max-width: 480px` 유지, 양옆 gutter ≥ 16px.
- 바텀시트: 폭 100%, 상단 라운드 `--radius-lg`, `--shadow-sheet`, 하단 safe-area(`env(safe-area-inset-bottom)`).
- 버튼/입력 터치 타깃 ≥ 44.

### 3-4. 빈 상태 / 토스트

- 빈 상태: 지도 중앙 카드(`지금 표시할 행사가 없어요` / 안내). Screens `05 빈 상태`.
- 토스트: 하단에서 슬라이드 업. Success(점 `--color-accent`) / Error(점 `--color-status-danger` + `다시 시도`). Screens `06`.

---

## 4. 컴포넌트 규격 (Figma Components 페이지)

| 컴포넌트 | 핵심 스펙 |
| --- | --- |
| **Marker Pin** | §3-1 표 |
| **Bottom Sheet** | top-radius `--radius-lg`, `--shadow-sheet`, padding `20 / 12(top) / 24(bottom)`, grabber 36×4 `--color-border-strong`. Mode=Detail/List/Feedback |
| **Button** | padding `--spacing-md --spacing-lg`, `--radius-md`, gap `--spacing-xs`, **min-height 44**. Primary=`--color-accent`/`--color-text-on-accent`, Secondary=투명+`1px --color-border-default`/`--color-text-body`, Subtle=`--color-bg-sunken`/`--color-text-body` |
| **Badge** | pill, padding `2 / 8`, gap 4, `.t-badge`. Warn/LocationChanged=`--color-status-warn-*`, Ended=`--color-bg-sunken` + `--color-marker-ended-text` |
| **Toast** | `--color-bg-surface`, `--radius-md`, `--shadow-card`, padding `12 / 16`, gap 8, 앞 점 ø8 |
| **Search Bar** | height 48, `--radius-pill`, `--color-bg-surface`, `1px --color-border-default`, `--shadow-card`, padding `12 / 16` |
| **Map Control Button** | ø48, `--radius-pill`, `--color-bg-surface`, `1px --color-border-default`, `--shadow-fab`, 아이콘 22 |
| **Event Date Chip** | pill, `--color-bg-surface`, `--shadow-card`, 초록 점 ø7 + `.t-caption` |

---

## 5. 백엔드 조율 항목 (Worker — 백엔드 세션)

1. **`postReport`의 자동 만료 제거** — `deploy/worker/src/index.js`에서 `kind === "ended"` 시
   `ended_reports >= threshold` → `UPDATE markers SET expires_at = now` 하는 블록을 **삭제**.
   종료 표시는 클라이언트가 `ended_reports` 카운트로 회색 처리(§3-1). 마커는 실제 TTL(행사 종료 시각)까지 유지.
   응답의 `ended_reports`는 계속 내려주면 됨(`expired`는 항상 false가 됨 — 프론트는 카운트로 판단).
2. `DEPLOYMENT.md` §2 "N ≥ 2면 `expires_at = now`로 자동 만료" 문구 정정.
3. `ALLOWED_ORIGIN` → Pages 도메인.
4. `GET /markers` 는 그대로(실 TTL만 필터) — 종료 제보된 마커가 계속 내려오는 게 정상.

---

## 6. 환경변수 정리

| 변수 | 로컬 | 배포(Pages) |
| --- | --- | --- |
| `VITE_API_BASE` | 없음(→ `/api` 프록시) | `https://mapit-api.<계정>.workers.dev` |
| `VITE_KAKAO_JS_KEY` | Kakao JS 키 | 동일 |
| `VITE_ENABLE_INPUT` | `true`(원하면) | `false` |
| `VITE_ENDED_THRESHOLD` | `2` | `2` |

---

## 7. 작업 순서 체크리스트

- [ ] **P0** api.js BASE / 입력 숨김 플래그 / tokens.css 연결 / title·env.example / **Pages 배포 → 라이브 URL**
- [ ] P0 배포 후: Kakao 도메인 등록 · Worker CORS
- [ ] **P1** 제보 버튼 + `reportMarker` + localStorage 중복방지 / 배지(⚠종료제보·⚠장소변경·종료됨) / 의견 시트 + `sendFeedback`
- [ ] **P2** `geo.js` / 내 위치 버튼 + 파란 점 / 컨트롤 버튼 클러스터 / 거리 표시 + 가까운 순 토글
- [ ] **P3** 마커 CustomOverlay 통일(활성/회색/선택/겹침) / 카포전 칩·문구 / 반응형·safe-area / 빈 상태·토스트 폴리싱
- [ ] 백엔드: Worker 자동만료 제거(§5)
