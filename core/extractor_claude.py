"""
core/extractor_claude.py
Map-It — Claude API 기반 엔티티 추출기 (LLM 파서)

⚠ 현재 비활성 상태 — Anthropic API 키 발급에 필요한 재정(결제) 문제가 아직
해결되지 않아서 이번 방학 스프린트에서는 호출하지 않음 (.env의 EXTRACTOR_MODE=regex로
둔 채 진행).

ANTHROPIC_API_KEY를 발급받으면:
  1. .env에 키 채우기
  2. EXTRACTOR_MODE=claude 로 변경
그러면 core/extractor.py가 자동으로 이 모듈을 쓰게 됨 — 다른 코드는 안 건드려도 됨.

원본: mapit-test/parse.py (스키마를 core/schema.py의 Event로 맞춤).
"""

import anthropic

from .schema import Event, EventList

SYSTEM_PROMPT = """당신은 KAIST 행사 정보 파서입니다.
주어진 텍스트에서 각 세미나/행사의 정보를 정확히 추출하세요.

추출 규칙:
- title: 행사명만 추출. 날짜·시간·괄호 안 부가 정보는 제거.
- date_start / date_end: YYYY-MM-DD 형식. 단일 날짜 행사는 둘 다 같은 값.
- time_start / time_end: HH:MM 24시간 형식. "2p" → "14:00". 없으면 null.
- building_code: KAIST 건물 코드만 (예: E6-2, E11, N1, W8). 없으면 null.
- building_name: 건물 한글명 (예: 정보전자공학동). 없으면 null.
- room: 호실/층 정보 원문 그대로 (예: "2201호 (우리별세미나실)", "#1501", "4층 1433호").
- location_raw: 장소 관련 원문 전체.
- location_changed: 본문에 ★장소변경★ 류 표시가 있으면 true, 최신 장소를 채택.
- summary: 행사 내용 1~2문장 요약. 없으면 null."""


def extract_events_claude(text: str, source_url: str | None = None) -> list[Event]:
    client = anthropic.Anthropic()  # ANTHROPIC_API_KEY 환경 변수 사용

    response = client.messages.parse(
        model="claude-opus-4-7",
        max_tokens=4096,
        system=SYSTEM_PROMPT,
        messages=[{
            "role": "user",
            "content": f"다음 텍스트에서 모든 행사 정보를 추출하세요:\n\n{text}",
        }],
        output_format=EventList,
    )
    events = response.parsed_output.events
    for e in events:
        e.source_url = source_url
    return events
