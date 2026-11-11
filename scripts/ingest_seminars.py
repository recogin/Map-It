"""
scripts/ingest_seminars.py
Map-It — 세미나 캘린더 프리페치 (Day 5 확장, 2026-08-16)

portal.kaist.ac.kr의 세미나/행사 캘린더는 개별 행사를 클릭해도 브라우저 주소창
URL이 안 바뀌는 팝업(FullCalendar) UI라, POST /analyze의 url 입력 모드로는
애초에 가져올 방법이 없다는 걸 오늘 확인했다 (알림사항/학사공지가 올라오는
공개 사이트 www.kaist.ac.kr에는 세미나 자체가 안 올라옴 — 2주_방학_개발_계획.md
"재점검" 절 참고). 그래서 이 소스는 사용자가 링크를 붙여넣게 시키는 대신,
미리 크롤링해서 지도에 깔아두는 방식으로 간다.

하는 일:
  1. SSO 로그인 (2단계 인증은 실행할 때마다 휴대폰에서 수동 승인 필요 — 자동화
     불가, PRD 8절 제약사항에 명시된 부분이라 이 스크립트도 사람이 직접 실행하는
     걸 전제로 한다. 그래서 백엔드 API 엔드포인트가 아니라 커맨드라인 스크립트로
     분리함 — HTTP 요청 하나가 몇 분씩 로그인 대기 상태로 걸려있는 게 이상해서.)
  2. crawl_portal_seminars()로 이번 주 캘린더의 모든 행사를 클릭해서 상세 패널
     (제목/기간/장소/본문) 긁기 (core/crawler.py, Day 1에 이미 구현됨)
  3. 각 결과를 "제목\n기간: ...\n장소: ...\n본문" 형태 합성 텍스트로 조립해서
     core.extractor.extract_events()에 그대로 태운다 (Day 3 정규식 추출기 재사용
     — 새 파서를 또 만들 필요 없음).
  4. portal 상세 패널의 'period' 필드는 KAIST 쪽이 어떤 포맷으로 주는지 확인이
     안 된 상태라(영어 표기일 수도 있음), 우리 정규식이 못 읽으면 1차 실패로
     끝내지 않고 FullCalendar day cell이 이미 확정해 둔 'date'(YYYY-MM-DD, 확실히
     파싱되는 포맷)로 합성 텍스트를 다시 만들어서 한 번 더 시도한다.
  5. 성공한 이벤트는 core.ttl_manager.save_event()로 저장 (source_url이 없는
     소스라 (title, date_start) 조합으로 upsert — 같은 주에 여러 번 돌려도
     중복 마커가 안 생긴다).

실행 (레포 루트에서, venv 활성화 상태로):
  python -m scripts.ingest_seminars                  # 이번 주
  python -m scripts.ingest_seminars 2026-08-24        # 그 날짜가 속한 주 (Day 8 —
                                                       # 방학 중이라 이번 주엔 실제
                                                       # 행사가 거의 없어서 검증용으로 추가)
"""

import os
import sys
from datetime import datetime
from pathlib import Path

from dotenv import load_dotenv

from core.crawler import crawl_portal_seminars, login_and_get_driver
from core.dedup import find_duplicate, load_existing_markers
from core.extractor import extract_events
from core.llm_ts import verify_duplicate
from core.telemetry import record_extraction
from core.ttl_manager import save_event

load_dotenv()


def _compose_notice_text(info: dict, *, use_calendar_date: bool = False) -> str:
    """
    crawl_portal_seminars()가 준 단일 행사 dict(title/period/location/body/date/time)를
    core.extractor가 이해하는 "기간:"/"장소:" 라벨 텍스트로 조립한다.

    use_calendar_date=True면 portal 상세 패널의 'period' 텍스트 대신 FullCalendar
    day cell에서 이미 확정된 'date'+'time'으로 기간을 다시 조립한다 — 1차 시도
    (period)가 우리 정규식으로 안 읽혔을 때 쓰는 폴백 경로.
    """
    title = info.get("title") or "제목 미상"
    lines = [title]

    if use_calendar_date:
        date_part = info.get("date", "")
        time_part = info.get("time", "")
        period = f"{date_part} {time_part}".strip()
    else:
        period = info.get("period") or ""

    if period:
        lines.append(f"기간: {period}")
    if info.get("location"):
        lines.append(f"장소: {info['location']}")
    if info.get("body"):
        lines.append(info["body"])

    return "\n".join(lines)


def ingest_seminar_results(results: list[dict], existing: list[dict] | None = None) -> dict:
    """
    crawl_portal_seminars()의 결과 리스트를 받아 추출 → 저장까지 실행하고,
    {"total": N, "saved": N, "failed": [title, ...], "duplicates": [...]} 요약을
    반환한다.

    Selenium/로그인 없이도 이 함수만 따로 단위 테스트할 수 있게 main()에서 분리함
    (테스트는 crawl_portal_seminars()가 반환할 법한 dict를 직접 만들어서 검증).

    source_url이 없어 save_event()가 title+date_start로만 매칭하는 경로라(모듈
    docstring), 포털 세미나가 Dooray로도 똑같이 전달되는 경우 중복이 생기기
    쉬움 — core.dedup.find_duplicate()로 저장 전에 한 번 더 거른다(2026-11-11).
    """
    saved_ids = []
    failed = []
    duplicates = []
    existing = list(existing or [])

    for info in results:
        title = info.get("title") or "제목 미상"

        text = _compose_notice_text(info)
        events = extract_events(text)

        if not events:
            # 1차 실패 — portal 상세 패널 period 텍스트 포맷을 우리 정규식이
            # 못 읽었을 가능성. 캘린더가 이미 확정한 날짜로 재시도.
            text = _compose_notice_text(info, use_calendar_date=True)
            events = extract_events(text)

        if not events:
            failed.append(title)
            record_extraction("ingest_seminars", text, [], error="no events extracted")
            continue

        dup = next((d for e in events if (d := find_duplicate(e, text, existing, verify_fn=verify_duplicate))), None)
        if dup:
            duplicates.append((title, dup.get("title")))
            record_extraction("ingest_seminars", text, events, error=f"duplicate of: {dup.get('title')}")
            continue

        item_ids = []
        for event in events:
            event.id = save_event(event)
            item_ids.append(event.id)
            existing.append(event.model_dump())
        saved_ids.extend(item_ids)
        record_extraction("ingest_seminars", text, events, saved_ids=item_ids)

    return {"total": len(results), "saved": len(saved_ids), "failed": failed, "duplicates": duplicates}


DIAG_DIR = Path("logs/portal_failure")


def _dump_failure(driver) -> None:
    """수집 실패 시 현재 URL·스크린샷·HTML을 남긴다 — CI에선 이걸 artifact로 올려서
    포털 화면이 어떻게 바뀌었는지 확인함(2026-10-06, 셀렉터 실패 원인을 로그만으로는
    못 봤음). 진단이 원래 예외를 가리면 안 되므로 여기서 실패해도 삼킨다."""
    try:
        DIAG_DIR.mkdir(parents=True, exist_ok=True)
        stamp = datetime.now().strftime("%Y%m%d-%H%M%S")
        (DIAG_DIR / f"{stamp}.txt").write_text(f"url: {driver.current_url}\n", encoding="utf-8")
        driver.save_screenshot(str(DIAG_DIR / f"{stamp}.png"))
        (DIAG_DIR / f"{stamp}.html").write_text(driver.page_source, encoding="utf-8")
        print(f"[ingest_seminars] 실패 진단 저장: {DIAG_DIR}/{stamp}.*")
    except Exception as e:
        print(f"[ingest_seminars] 진단 저장 실패(무시): {e}")


def main() -> None:
    kaist_id = os.getenv("KAIST_ID")
    if not kaist_id:
        print("KAIST_ID가 .env에 없습니다. .env.example을 참고해서 채워주세요.")
        sys.exit(1)

    target_date = sys.argv[1] if len(sys.argv) > 1 else None

    print("KAIST 포털 로그인을 시작합니다 (2단계 인증은 휴대폰에서 수동 승인 필요)...")
    driver = login_and_get_driver(kaist_id)
    try:
        week_label = f"{target_date}가 속한 주" if target_date else "이번 주"
        print(f"{week_label} 세미나 캘린더를 수집합니다...")
        try:
            results = crawl_portal_seminars(driver, target_date=target_date)
        except Exception:
            _dump_failure(driver)
            raise
        print(f"캘린더에서 {len(results)}건의 행사를 찾았습니다. 마커로 변환 중...")
        summary = ingest_seminar_results(results, load_existing_markers() if results else [])
    finally:
        driver.quit()

    print(f"\n완료: {summary['saved']}/{summary['total']}건 저장됨.")
    if summary["duplicates"]:
        print(f"중복으로 건너뜀 ({len(summary['duplicates'])}건):")
        for title, existing_title in summary["duplicates"]:
            print(f"  - {title} (기존: {existing_title})")
    if summary["failed"]:
        print(f"추출 실패 ({len(summary['failed'])}건, 마커가 만들어지지 않음):")
        for title in summary["failed"]:
            print(f"  - {title}")


if __name__ == "__main__":
    main()
