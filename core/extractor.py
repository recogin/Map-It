"""
core/extractor.py
Map-It — 엔티티 추출기 인터페이스

EXTRACTOR_MODE 환경변수(.env)로 구현체를 스위치한다:
  - "regex"  (기본값, 지금 이 스프린트에서 쓰는 모드)
             → extractor_regex.py, Claude API 없이 정규식으로 동작
  - "claude" (API 키 발급을 막고 있던 재정 문제 해결되면 전환)
             → extractor_claude.py, Claude 구조화 출력 사용

둘 다 core/schema.py의 Event 모델과 extract_events(text) -> list[Event]
시그니처를 따르기 때문에, 백엔드(core/crawler.py 이후 파이프라인)는
어떤 모드인지 몰라도 됨 — .env의 EXTRACTOR_MODE 한 줄만 바꾸면 교체 끝.
"""

import os

from .schema import Event


def extract_events(
    text: str,
    mode: str | None = None,
    source_url: str | None = None,
    image_url: str | None = None,
) -> list[Event]:
    """
    source_url: 크롤러/API가 원본 공지 링크를 알고 있을 때 넘긴다. ttl_manager의
    중복 저장 방지 키(Event.source_url)로 쓰인다 (Day 5, api/main.py POST /analyze).
    image_url: 크롤러가 공지에서 포스터 이미지 URL을 이미 찾아 넘길 때(2026-10-16,
    사용자 요청) — 본문 텍스트에서 정규식으로 뽑는 값이 아니라 크롤러가 HTML
    구조에서 직접 찾은 값을 그대로 통과시키는 것뿐이라 source_url과 같은 자리.
    """
    mode = mode or os.getenv("EXTRACTOR_MODE", "regex")

    if mode == "regex":
        from .extractor_regex import extract_events_regex
        return extract_events_regex(text, source_url=source_url, image_url=image_url)

    if mode == "claude":
        from .extractor_claude import extract_events_claude
        return extract_events_claude(text, source_url=source_url)

    raise ValueError(f"알 수 없는 EXTRACTOR_MODE: {mode!r} (regex 또는 claude만 가능)")
