"""
core/llm_ts.py
Map-It — 학과(TS/융인) fablab 서버 LLM 클라이언트 (제목 가공 + 종류 분류 + 내용 요약)

OpenAI 호환 chat/completions API. KVPN 전용 내부망 서버라 GitHub Actions
(클라우드 러너)에서 호출 불가 확인됨(2026-10-12, DNS는 풀리는데 TCP 연결이
10초 타임아웃으로 막힘) — 그래서 scripts/enrich_categories.py는 CI가 아니라
사용자 PC에서 Windows 작업 스케줄러로 주기 실행한다(core/extractor_regex.py의
수집·추출 자체는 그대로 CI에서 돈다 — 분류/요약만 로컬 전용).

.env:
  TS_BASE_URL   예: http://chat.융인.서버.한국/api (TS_ID/TS_PW는 API_KEY를 처음
                발급받을 때만 필요했던 것 — 발급 후엔 TS_API_KEY만으로 Bearer 인증)
  TS_API_KEY
  TS_MODEL      예: Qwen3.8-Flash-Next-NVFP4

응답 속도가 들쭉날쭉해서(map-it-c8 실측 — 30초 넘는 요청 있었음) 타임아웃을
90초로 넉넉히 두고, 실패하면 재시도한다.
"""

import json
import os
import time

import requests

SYSTEM_PROMPT = """당신은 KAIST 캠퍼스 공지를 보고 세 가지를 판단합니다.
1. title: 괄호 속 날짜/시간/장소/영문 중복 등을 빼고, 핵심 행사명만 간결하게.
2. category: 아래 중 정확히 하나.
   - 세미나/강연
   - 행사/공연
   - 동아리 행사 (학생 동아리가 주최하는 공연·행사)
   - 비행사 (수강신청, 모집 공고, 행정 공지 등 특정 날짜·장소의 "행사"가 아닌 글)
3. summary: category에 따라 형식이 다릅니다.
   - "세미나/강연": 연사가 여러 명이면 각자 블록을 반복합니다.
     주제 : 주제 1
     연사 : 연사 1 (소속)

     주제 : 주제 2
     연사 : 연사 2 (소속)

     기타 사항 : (있을 때만 — 다과·등록 방법 등)
   - "행사/공연": 내용 : 행사 개요 1~2문장 / 기타 사항 : (있을 때만)
   - "동아리 행사": null (요약 안 함)
   - "비행사": null
   본문에 없는 내용은 만들어내지 말 것. 해당 사항 없는 줄은 통째로 뺄 것(빈 값으로 채우지 말 것).
4. is_event: category가 "비행사"면 false, 아니면 true.

공지 본문만 보고 JSON 한 줄로만 답하세요.
형식: {"title": "...", "category": "...", "summary": "..." 또는 null, "is_event": true}"""

_RETRIES = 3
_TIMEOUT_SEC = 90


class LlmTsError(Exception):
    pass


def _strip_code_fence(content: str) -> str:
    """모델이 지시(JSON만 답하라)를 무시하고 ```json ... ``` 코드블록으로 감싸는
    경우가 있어서, 있으면 벗겨낸다."""
    content = content.strip()
    if content.startswith("```"):
        content = content.split("\n", 1)[1] if "\n" in content else content[3:]
        if content.rstrip().endswith("```"):
            content = content.rstrip()[:-3]
    return content.strip()


def classify_and_summarize(raw_text: str) -> dict:
    """
    공지 원문(raw_text)을 TS 서버에 보내서 {"title", "category", "summary",
    "is_event"}를 받는다. 재시도 소진 후에도 실패하면 LlmTsError.
    """
    base_url = os.environ["TS_BASE_URL"].rstrip("/")
    api_key = os.environ["TS_API_KEY"]
    model = os.environ["TS_MODEL"]

    last_error: Exception | None = None
    for attempt in range(_RETRIES):
        try:
            resp = requests.post(
                f"{base_url}/chat/completions",
                headers={"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"},
                json={
                    "model": model,
                    "messages": [
                        {"role": "system", "content": SYSTEM_PROMPT},
                        {"role": "user", "content": raw_text},
                    ],
                    "temperature": 0,
                },
                timeout=_TIMEOUT_SEC,
            )
            resp.raise_for_status()
            content = resp.json()["choices"][0]["message"]["content"]
            return json.loads(_strip_code_fence(content))
        except Exception as e:  # noqa: BLE001 — 타임아웃/HTTP 오류/JSON 파싱 오류 전부 재시도 대상
            last_error = e
            print(f"[llm_ts] 호출 실패(시도 {attempt + 1}/{_RETRIES}): {e}")

    raise LlmTsError(str(last_error))
