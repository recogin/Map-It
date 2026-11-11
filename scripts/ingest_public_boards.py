"""
scripts/ingest_public_boards.py
Map-It — 알림사항/학사공지 프리페치 (Day 8)

core.crawler.crawl_public_boards()는 로그인이 필요 없는 공개 API(kaist.ac.kr
Open API)를 쓰기 때문에, 세미나 캘린더(ingest_seminars.py)와 달리 사람이 옆에서
2FA를 승인해줄 필요가 없어서 완전 자동화가 가능하다. 그래도 지금은 둘 다 같은
스크립트 형태로 유지한다. 2026-10-02부터 GitHub Actions가 매일 포털 세미나와
같은 시각에 승인 게이트 없이 따로 돌린다(.github/workflows/ingest-portal-seminars.yml
의 public-boards 잡).

하는 일: crawl_public_boards()로 이번 주 행사성 공지를 가져와 → 각 공지의
subject+본문을 core.extractor.extract_events()에 그대로 태워 파싱 → 성공한
이벤트를 core.ttl_manager.save_event()로 저장.

실행 (레포 루트에서, venv 활성화 상태로):
  python -m scripts.ingest_public_boards
"""

from core.crawler import crawl_public_boards
from core.dedup import find_duplicate, load_existing_markers
from core.extractor import extract_events
from core.llm_ts import verify_duplicate
from core.telemetry import record_extraction
from core.ttl_manager import save_event


def ingest_board_candidates(candidates: list[dict], existing: list[dict] | None = None) -> dict:
    """
    crawl_public_boards()의 결과 리스트를 받아 추출 → 저장까지 실행하고,
    {"total": N, "saved": N, "failed": [subject, ...], "duplicates": [...]} 요약을
    반환한다.

    크롤링 없이 이 함수만 따로 단위 테스트할 수 있게 main()에서 분리함
    (ingest_seminars.ingest_seminar_results()와 같은 패턴).

    existing(기존 마커 목록)은 core.dedup.find_duplicate()에 넘긴다(2026-11-11 —
    view_link가 있어서 같은 공지 재수집은 natural_key로 안 겹치지만, 같은 행사가
    Dooray로도 들어오는 경우(출처 다름)는 이것 없이는 못 잡음).
    """
    saved_ids = []
    failed = []
    duplicates = []
    existing = list(existing or [])

    for item in candidates:
        subject = item.get("subject") or "제목 미상"
        text = f"{subject}\n{item.get('contents_plain', '')}"
        # view_link(게시글 고유 URL)를 upsert 키로 — 없으면 제목+날짜 조합에만
        # 의존해서, 공지 제목이 수정되면 매일 cron마다 중복 마커가 생김.
        events = extract_events(text, source_url=item.get("view_link"), image_url=item.get("image_url"))

        if not events:
            failed.append(subject)
            record_extraction("ingest_public_boards", text, [], error="no events extracted")
            continue

        dup = next((d for e in events if (d := find_duplicate(e, text, existing, verify_fn=verify_duplicate))), None)
        if dup:
            duplicates.append((subject, dup.get("title")))
            record_extraction("ingest_public_boards", text, events, error=f"duplicate of: {dup.get('title')}")
            continue

        item_ids = []
        for event in events:
            event.id = save_event(event)
            item_ids.append(event.id)
            existing.append(event.model_dump())
        saved_ids.extend(item_ids)
        record_extraction("ingest_public_boards", text, events, saved_ids=item_ids)

    return {"total": len(candidates), "saved": len(saved_ids), "failed": failed, "duplicates": duplicates}


def main() -> None:
    print("알림사항/학사공지 게시판을 수집합니다 (로그인 불필요)...")
    candidates = crawl_public_boards()
    print(f"이번 주 행사성 공지 {len(candidates)}건을 찾았습니다. 마커로 변환 중...")
    summary = ingest_board_candidates(candidates, load_existing_markers() if candidates else [])

    print(f"\n완료: {summary['saved']}/{summary['total']}건 저장됨.")
    if summary["failed"]:
        print(f"추출 실패 ({len(summary['failed'])}건, 마커가 만들어지지 않음):")
        for subject in summary["failed"]:
            print(f"  - {subject}")
    if summary["duplicates"]:
        print(f"중복으로 건너뜀 ({len(summary['duplicates'])}건):")
        for subject, existing_title in summary["duplicates"]:
            print(f"  - {subject} (기존: {existing_title})")


if __name__ == "__main__":
    main()
