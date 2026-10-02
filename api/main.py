"""
api/main.py
Map-It — FastAPI 백엔드 (로컬 개발·파이프라인 테스트 전용)

core/ 파이프라인(crawler → extractor → geocoder → ttl_manager)을 HTTP로
노출한다. **실제 프로덕션 API는 이게 아니라 Cloudflare Worker**
(`deploy/worker/src/index.js`, JS로 별도 구현)이고, 그쪽이
`https://mapit-api.dlszing13.workers.dev`로 라이브 운영 중이다 — 이 FastAPI
서버는 로컬에서 `core/` 파이프라인(특히 POST /analyze 경로)을 손으로 찔러보며
개발·디버깅할 때만 쓴다.

엔드포인트:
  GET  /                       — 헬스 체크
  GET  /markers                — 활성 마커 전체 조회 (TTL 만료 제외)
  GET  /markers/search?q=...   — 활성 마커 중 텍스트 검색 (레이어 토글 대신 검색 기반, v2 설계)
  POST /analyze                — URL 또는 raw text를 받아 파이프라인 실행 후 마커 저장.
                                  url만 있으면 페이지를 fetch, text만 있으면 그대로 추출, 둘
                                  다 있으면 text로 추출하되 url을 source_url(중복방지 키)로 씀.

에러 응답 정책:
  모든 에러는 FastAPI 표준 형식 {"detail": "사람이 읽을 수 있는 한국어 메시지"}로
  통일한다. 상태 코드는 "누구 책임인가"로 나눈다:
    400 — 요청 자체가 잘못됨 (필수 값 누락 등, 사용자가 고치면 됨)
    422 — 요청은 형식상 맞지만 처리 결과가 없음(pydantic 자동 검증 포함) — 값을
          다시 확인하면 됨 (예: URL 형식 오류, 날짜 추출 실패)
    502 — 외부 자원(공지 페이지) 접근 실패 — 우리 쪽 문제가 아니라 대상 URL 문제
    500 — 서버(우리 코드) 쪽에서 예상 못 한 오류 — 클라이언트에는 내부 구현을
          노출하지 않고 일반 메시지만 반환, 서버 로그에는 원본 예외를 남긴다.

실행:
  uvicorn api.main:app --reload
"""

import logging
from typing import Optional

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel, HttpUrl

from core.crawler import NoticeFetchError, fetch_notice_text
from core.extractor import extract_events
from core.geocoder import geocode_building_code, resolve_building
from core.schema import Event
from core.telemetry import configure_logging, record_extraction
from core.ttl_manager import get_active_markers, save_event, update_marker_location

configure_logging()
logger = logging.getLogger("mapit.api")

app = FastAPI(
    title="Map-It API",
    description="공지 텍스트/URL → 지도 마커 변환 엔진 (KAIST MVP)",
    version="0.5.0",
)

# 프론트(Vite dev server 기본 포트)에서 로컬 개발 중 바로 붙일 수 있게. 이
# 서버 자체는 로컬 전용이라(위 모듈 docstring 참고) 배포용 도메인 화이트리스트는
# 필요 없음 — 프로덕션 CORS 설정은 deploy/worker/src/index.js 쪽에 있음.
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    ],
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(Exception)
async def unhandled_exception_handler(request: Request, exc: Exception) -> JSONResponse:
    """
    HTTPException으로 명시적으로 처리하지 않은 예외(DB 락, 지오코더/추출기 내부
    버그 등)가 새어나갈 때의 최종 방어선. 클라이언트에는 내부 스택트레이스 대신
    일반 메시지만 주고, 실제 원인은 서버 콘솔(uvicorn 로그)에 남겨서 디버깅은
    가능하게 한다.
    """
    logger.exception("처리되지 않은 예외: %s %s", request.method, request.url)
    return JSONResponse(
        status_code=500,
        content={"detail": "서버 내부 오류가 발생했습니다. 잠시 후 다시 시도해주세요."},
    )


@app.get("/")
def health_check() -> dict:
    return {"status": "ok", "service": "map-it-api"}


@app.get("/markers", response_model=list[Event])
def list_markers() -> list[Event]:
    """만료되지 않은 마커 전체를 date_start/time_start 순으로 반환한다 (FR-08)."""
    try:
        return get_active_markers()
    except Exception as e:
        # DB 파일 락, 권한 문제 등 — 여기서 명시적으로 잡아서 500 detail을 좀 더
        # 구체적으로 남긴다 (글로벌 핸들러보다 먼저 잡히므로 메시지가 더 친절함).
        logger.exception("GET /markers 실패")
        raise HTTPException(status_code=500, detail=f"마커 조회 중 오류가 발생했습니다: {e}") from e


@app.get("/markers/search", response_model=list[Event])
def search_markers(q: str) -> list[Event]:
    """
    활성 마커 중 title / building_name / room / location_raw에 q가 (대소문자 무시,
    부분 일치로) 포함된 것만 반환한다.

    PRD 원안은 카테고리별 레이어 On/Off 토글(FR-09)이었는데, 방학 스프린트 계획
    단계에서 검색 기반으로 바꾸기로 한 v2 설계를 그대로 따른다 — 지금 마커 수
    규모(캠퍼스 하나, 주간 단위)에서는 토글 UI보다 검색이 구현/사용 둘 다 더
    간단하고, 나중에 필요하면 이 엔드포인트 위에 카테고리 필터를 얹기도 쉽다.

    q 파라미터 자체가 없으면 FastAPI가 요청을 받기도 전에 422로 자동 거부한다
    (필수 쿼리 파라미터라서). 여기서는 "q=   " 같은 공백뿐인 값만 400으로 처리.
    """
    q = q.strip()
    if not q:
        raise HTTPException(status_code=400, detail="검색어(q)가 비어 있습니다.")

    q_lower = q.lower()

    def matches(event: Event) -> bool:
        fields = [event.title, event.building_name, event.room, event.location_raw]
        return any(f and q_lower in f.lower() for f in fields)

    try:
        active = get_active_markers()
    except Exception as e:
        logger.exception("GET /markers/search 실패")
        raise HTTPException(status_code=500, detail=f"마커 검색 중 오류가 발생했습니다: {e}") from e

    return [e for e in active if matches(e)]


class MarkerLocationUpdate(BaseModel):
    # S4-b(Day 8) — 추출기가 building_code를 못 찾아 lat/lng가 비어서 지도에 안
    # 뜨는 마커를, 사용자가 건물 이름이나 코드를 직접 입력해서 고칠 때 쓴다.
    location: str


@app.patch("/markers/{marker_id}", response_model=Event)
def patch_marker_location(marker_id: int, payload: MarkerLocationUpdate) -> Event:
    """
    지오코딩 실패로 좌표가 비어있던 마커에 사용자가 입력한 건물명/코드를 적용한다.
    resolve_building()/geocode_building_code()는 POST /analyze와 동일한 로직이라
    ("E11" 같은 정식 코드든 "창의학습관" 같은 이름이든) 같은 방식으로 처리된다.
    """
    location = payload.location.strip()
    if not location:
        raise HTTPException(status_code=400, detail="location이 비어 있습니다.")

    building_code, building_name = resolve_building(location)
    geo = geocode_building_code(building_code) if building_code else None
    if not geo:
        raise HTTPException(
            status_code=422,
            detail=f"'{location}'에 해당하는 건물을 찾지 못했습니다. 건물 이름이나 코드를 다시 확인해주세요.",
        )

    updated = update_marker_location(
        marker_id,
        building_code=building_code,
        building_name=building_name,
        lat=geo["lat"],
        lng=geo["lng"],
        geocode_source=geo["source"],
    )
    if updated is None:
        raise HTTPException(status_code=404, detail=f"id={marker_id} 마커를 찾을 수 없습니다.")

    return updated


class AnalyzeRequest(BaseModel):
    # HttpUrl로 받으면 "http(s):// 로 시작하는 올바른 URL 형식인가"를 pydantic이
    # 요청 파싱 단계에서 자동 검증해준다 — 잘못된 형식이면 우리 코드가 실행되기도
    # 전에 FastAPI가 422 + 어떤 필드가 왜 틀렸는지까지 자동으로 응답해준다.
    url: Optional[HttpUrl] = None    # 공지 상세 페이지 링크
    text: Optional[str] = None       # 원문 텍스트 직접 붙여넣기


@app.post("/analyze", response_model=list[Event])
def analyze(payload: AnalyzeRequest) -> list[Event]:
    """
    URL 또는 raw text를 받아 crawler(URL일 때만) → extractor → (extractor 내부에서
    이미 지오코딩까지 완료) → ttl_manager.save_event()까지 한 번에 실행하고, 저장된
    마커 목록(id 포함)을 반환한다.

    - text만 있으면: 그 텍스트를 그대로 추출기에 넘긴다. source_url은 없음(수동
      입력 취급 — ttl_manager가 (title, date_start) 조합으로 upsert).
    - url만 있으면: fetch_notice_text(url)로 본문을 가져온 뒤 그 텍스트로 추출.
      url이 source_url로 저장돼서 같은 링크를 나중에 다시 /analyze해도 마커가
      중복 생성되지 않고 갱신된다.
    - 둘 다 있으면: text로 추출하되 url은 source_url로만 쓴다 (예: 사용자가 공지
      본문을 직접 복사-붙여넣기 하면서 원본 링크도 같이 준 경우).
    """
    if not payload.text and not payload.url:
        raise HTTPException(status_code=400, detail="url 또는 text 중 하나는 반드시 있어야 합니다.")

    # HttpUrl은 str이 아니라 pydantic 자체 타입이라, DB(String 컬럼)/extractor에
    # 넘기기 전에 일반 문자열로 변환해둔다.
    url_str = str(payload.url) if payload.url else None

    if payload.text:
        text = payload.text
    else:
        try:
            text = fetch_notice_text(url_str)
        except NoticeFetchError as e:
            # 우리 서버 문제가 아니라 "그 URL에 접근할 수 없었다"는 외부 자원
            # 문제라서 502(Bad Gateway)로 구분한다 — 클라이언트가 URL을 다시
            # 확인해보게 유도.
            raise HTTPException(status_code=502, detail=str(e)) from e

    src = "analyze_text" if payload.text else "analyze_url"

    try:
        events = extract_events(text, source_url=url_str)
    except Exception as e:
        # extractor/geocoder 내부에서 예상 못 한 예외 — 입력 자체는 유효했으니
        # 400계열이 아니라 500으로 분류하고, 원인은 로그에만 남긴다.
        logger.exception("POST /analyze — extract_events 실패")
        record_extraction(src, text, None, error=f"extract: {e}", meta={"url": url_str})
        raise HTTPException(status_code=500, detail=f"엔티티 추출 중 오류가 발생했습니다: {e}") from e

    if not events:
        # date_start는 렌더링 엔진 필수 필드라, 날짜를 못 찾으면 애초에 마커를 못 만든다
        # (extractor_regex.extract_events_regex 참고). 이건 버그가 아니라 "이 텍스트엔
        # 우리가 인식할 수 있는 날짜 정보가 없었다"는 정상적인 처리 결과라 422로 분류.
        record_extraction(src, text, [], error="no events extracted", meta={"url": url_str})
        raise HTTPException(
            status_code=422,
            detail="텍스트에서 행사 정보를 추출하지 못했습니다 (날짜 필드가 필수인데 찾지 못함).",
        )

    try:
        saved: list[Event] = []
        for event in events:
            event.id = save_event(event)
            saved.append(event)
    except Exception as e:
        logger.exception("POST /analyze — save_event 실패")
        record_extraction(src, text, events, error=f"save: {e}", meta={"url": url_str})
        raise HTTPException(status_code=500, detail=f"마커 저장 중 오류가 발생했습니다: {e}") from e

    record_extraction(
        src, text, saved, saved_ids=[e.id for e in saved], meta={"url": url_str}
    )
    return saved
