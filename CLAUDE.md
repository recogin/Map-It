# Map-It — Claude Code 작업 메모

이 프로젝트는 KAIST 캠퍼스 행사 공지를 자동으로 파싱해서 지도 마커로 띄우는
1년짜리 학교 프로젝트 수업 과제다. 2026년 여름방학 2주(평일 10일 × 4시간)
집중 개발 스프린트 중이며, Day 1~5는 Cowork에서 진행했고 Day 6부터 이 저장소에서
Claude Code로 이어간다. 상세 이력·설계 결정 배경은 `docs/PROJECT_LOG.md` 참고
(매일 업데이트할 것 — 다음 세션이 여기만 읽고 이어갈 수 있게).

## 핵심 제약 (절대 잊지 말 것)

- 개발자(정인지)가 만 17세라 **Anthropic API를 아직 못 씀** — 개강 후 생일이 지나야
  됨. 그래서 LLM 엔티티 추출(`core/extractor_claude.py`) 대신 정규식 기반 추출기
  (`core/extractor_regex.py`)를 쓴다. `.env`의 `EXTRACTOR_MODE=regex`로 고정
  — 이 값을 절대 `claude`로 바꾸지 말 것 (바꾸면 `ANTHROPIC_API_KEY` 없이 호출 시도해서
  에러남, 그리고 애초에 이번 스프린트 범위 밖).
- **배포는 이번 스프린트 범위 밖.** 목표 배포 시점은 가을학기 중간고사 이후 —
  방학 중엔 로컬 개발/데모까지만 완성하면 된다. Render/Vercel 같은 배포 작업을
  먼저 제안하지 말 것.
- git 커밋은 매일 직접(사람이) cmd에서 실행하는 걸 선호함 — 커밋 메시지 초안을
  만들어주는 것까지는 좋지만, 먼저 물어보지 않고 임의로 커밋/푸시하지 말 것.

## 지금까지 진행 상황 (Day 1~5 완료, 전부 git 커밋+푸시됨)

- **Day 1** — `core/` 패키지 구조 정리 (`crawler.py`, `geocoder.py`, `extractor.py` 등),
  `mapit-test/`의 실험 스크립트를 통합.
- **Day 2** — Building Dictionary 구축. `maps/kaist/buildings.json`(80~150개 건물,
  OSM Overpass 기반), `maps/kaist/building_aliases.json`(수작업 별칭 오버라이드 —
  `buildings.json` 재생성해도 안 날아가는 영구 저장소, **절대 `buildings.json`을
  손으로 고치지 말고 `building_aliases.json`을 고칠 것**).
- **Day 3** — 정규식 기반 엔티티 추출기 (`core/extractor_regex.py`, `core/regex_utils.py`).
  날짜(연도 이어받기 포함 범위), 시간, room/호실, building_code→이름 해석까지.
  실제 KAIST 공지로 검증 완료.
- **Day 4** — 지오코더 연동(`building_code`→lat/lng, entrance 우선/centroid fallback) +
  SQLAlchemy/SQLite 마커 저장소 (`core/db.py`, `core/ttl_manager.py` — save_event
  upsert, get_active_markers TTL 필터링).
- **Day 5** — FastAPI 백엔드 (`api/main.py`: `GET /markers`, `GET /markers/search?q=`,
  `POST /analyze`), 에러 응답 구조화(400/422/502/500 + 전역 예외 핸들러). 추가로
  **세미나 캘린더는 URL 입력으로 수집이 불가능하다는 걸 발견**(`portal.kaist.ac.kr`
  캘린더가 팝업 UI라 개별 공지 URL이 없음)해서 `scripts/ingest_seminars.py`
  (SSO 로그인 → 크롤링 → 합성 텍스트 조립 → 기존 추출기 재사용 → 저장) 프리페치
  스크립트를 만들었고, 실사용 검증 중 "이번 주" 날짜 범위 버그(이미 지난 요일까지
  긁어서 저장 즉시 만료되던 문제)도 발견·수정함.

## 다음 작업: Day 6부터 (남은 5일, `docs/PROJECT_LOG.md`에 개정 계획 상세 있음)

- **Day 6** — React+Vite 프론트 스캐폴딩 + Kakao Maps SDK 연동. 입력 화면은
  **텍스트 붙여넣기를 기본 탭으로**(URL 탭은 보조) — KAIST 소스는 URL 입력이
  거의 안 통한다는 Day 5 발견 반영. 지도 화면은 첫 로드부터 프리페치된 마커가
  깔려있는 상태로 시작(빈 지도로 시작 안 함). *Kakao Developers 키 필요 — 아직
  발급 안 했으면 먼저 신청.*
- **Day 7** — 마커 상세 팝업 + 검색 UI (`/markers/search` 연동), ⚠ 장소변경 배지.
- **Day 8** — E2E 통합 테스트(실제 KAIST 공지 5~10건) + 알림사항/학사공지 프리페치
  연결(`core/crawler.py`의 `crawl_public_boards()` 재사용 — 로그인 불필요라
  완전 자동화 가능, 엔드포인트로 만들지 스크립트로 만들지는 이때 결정).
- **Day 9** — TTL/멀티데이 검증 + UI 폴리싱.
- **Day 10** — 로컬 데모 완결 + 다음 학기 인수인계 문서화 (실배포 아님).

## 실행 방법

```
cd C:\Users\jeong\Map-It
venv\Scripts\activate
pip install -r requirements.txt

uvicorn api.main:app --reload        # 백엔드 (http://127.0.0.1:8000/docs)
python -m scripts.ingest_seminars    # 세미나 프리페치 (SSO 2FA 수동 승인 필요)
python -m scripts.debug_db           # markers.db 진단 (TTL 필터링 전 원본 확인)
```

## 참고 문서
- `docs/PROJECT_LOG.md` — Day별 상세 이력, 설계 결정과 그 배경, 발견한 버그와 수정 내용
- `Map-It_PRD.md` — 제품 요구사항 (FR/NFR, MoSCoW 우선순위)
- `README.md` — 프로젝트 개요
