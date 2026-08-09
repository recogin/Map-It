"""
core/extractor.py
Map-It — 엔티티 추출기 인터페이스

EXTRACTOR_MODE 환경변수(.env)로 구현체를 스위치한다:
  - "regex"  (기본값, 지금 이 스프린트에서 쓰는 모드)
             → extractor_regex.py, Claude API 없이 정규식으로 동작
  - "claude" (개강 후 생일 지나서 API 제한 풀리면 전환)
             → extractor_claude.py, Claude 구조화 출력 사용

둘 다 core/schema.py의 Event 모델과 extract_events(text) -> list[Event]
시그니처를 따르기 때문에, 백엔드(core/crawler.py 이후 파이프라인)는
어떤 모드인지 몰라도 됨 — .env의 EXTRACTOR_MODE 한 줄만 바꾸면 교체 끝.
"""

import os

from .schema import Event


def extract_events(text: str, mode: str | None = None) -> list[Event]:
    mode = mode or os.getenv("EXTRACTOR_MODE", "regex")

    if mode == "claude":
        from .extractor_claude import extract_events_claude
        return extract_events_claude(text)

    if mode == "regex":
        from .extractor_regex import extract_events_regex
        return extract_events_regex(text)

    raise ValueError(f"알 수 없는 EXTRACTOR_MODE: {mode!r} (regex 또는 claude만 가능)")
