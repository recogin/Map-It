import json
import os
import anthropic
from pydantic import BaseModel
from typing import Optional


class Event(BaseModel):
    title: str
    date: str                   # YYYY-MM-DD
    time_start: Optional[str]   # HH:MM (24h), None if unknown
    time_end: Optional[str]     # HH:MM (24h), None if unknown
    location_raw: Optional[str]
    building_code: Optional[str]  # e.g. E6-2, E11, N1, W8
    summary: Optional[str]


class EventList(BaseModel):
    events: list[Event]


SYSTEM_PROMPT = """당신은 KAIST 행사 정보 파서입니다.
주어진 마크다운에서 각 세미나/행사의 정보를 정확히 추출하세요.

추출 규칙:
- title: 행사명만 추출. 날짜·시간·괄호 안 부가 정보는 제거.
- date: YYYY-MM-DD 형식.
- time_start: HH:MM 24시간 형식. "2p" → "14:00", "10a" → "10:00". 없으면 null.
- time_end: HH:MM 24시간 형식. 없으면 null.
- location_raw: 장소 원문 그대로.
- building_code: KAIST 건물 코드만 (예: E6-2, E11, N1, W8, KI빌딩). 없으면 null.
- summary: 행사 내용 1~2문장 요약. 없으면 null."""


def parse_events(md_path: str = "weekly_events.md") -> list[dict]:
    if not os.path.exists(md_path):
        print(f"❌ {md_path} 파일이 없습니다. 먼저 크롤링을 실행하세요.")
        return []

    with open(md_path, "r", encoding="utf-8") as f:
        content = f.read()

    if not content.strip():
        print("❌ weekly_events.md가 비어 있습니다.")
        return []

    client = anthropic.Anthropic()  # ANTHROPIC_API_KEY 환경 변수 사용

    print("🤖 Claude API로 엔티티 파싱 중...")

    response = client.messages.parse(
        model="claude-opus-4-7",
        max_tokens=4096,
        system=SYSTEM_PROMPT,
        messages=[{
            "role": "user",
            "content": f"다음 주간 행사 마크다운에서 모든 행사 정보를 추출하세요:\n\n{content}"
        }],
        output_format=EventList,
    )

    events = response.parsed_output.events
    result = [e.model_dump() for e in events]

    out_path = "events_parsed.json"
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(result, f, ensure_ascii=False, indent=2)

    print(f"✅ 파싱 완료: {len(events)}개 행사 → {out_path}")
    for e in events:
        print(f"  [{e.date} {e.time_start or '?'}] {e.title} | 건물: {e.building_code or 'N/A'}")

    return result
