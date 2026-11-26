"""
core/llm_ts.py
Map-It — 분류/요약/사후검증용 LLM 클라이언트 (제목 가공 + 종류 분류 + 내용 요약)

원래 학과(TS/융인) fablab 서버(KVPN 전용, OpenAI 호환 chat/completions) 전용이었음 —
GitHub Actions(클라우드 러너)에서 호출 불가 확인됨(2026-10-12, DNS는 풀리는데 TCP
연결이 10초 타임아웃으로 막힘). 2026-11-04, 그 서버가 며칠째(비 때문에 추정) 복구
안 되자 사용자 결정으로 Google Gemini API 경로를 추가함 — 공지가 전부 공개
행사 정보라 외부 서버로 나가도 문제없다고 확인함. 요청 실패 시 자동 전환이 아니라
환경변수에 따라 제공자를 선택한다.

`_chat()`이 환경변수를 보고 제공자를 고른다: `GOOGLE_API_KEY`가 있으면 Gemini를 쓰고,
없으면 기존 TS 서버로 간다 — 융인 서버 복구되면 .env에서 GOOGLE_API_KEY만 지우면
코드 안 건드리고 원래대로 돌아감. scripts/enrich_categories.py는 여전히 CI가 아니라
사용자 PC에서 도는데, 이제 Gemini 경로일 땐 KVPN이 필요 없어서 CI로 옮길 수도
있음(아직 안 옮김 — TS 서버 복구 가능성이 남아있어서 보류).

.env (TS 서버 경로):
  TS_BASE_URL   예: http://chat.융인.서버.한국/api (TS_ID/TS_PW는 API_KEY를 처음
                발급받을 때만 필요했던 것 — 발급 후엔 TS_API_KEY만으로 Bearer 인증)
  TS_API_KEY
  TS_MODEL      예: Qwen3.8-Flash-Next-NVFP4

.env (Gemini 경로):
  GOOGLE_API_KEY
  GOOGLE_MODEL  선택, 기본값 gemini-3.5-flash-lite(무료 티어, 2026-11-04 확인 —
                2.x 세대는 신규 발급 키엔 전부 404 "no longer available to
                new users", 3.8-flash는 503 과부하만 계속 나서 가벼운
                flash-lite로 정착함)

TS 서버는 추론형(thinking) 모델이라 기본 reasoning_effort가 서버 쪽 기본값
"xhigh"라 짧은 공지 하나에도 reasoning만 3000토큰 넘게 썼었음(2026-10-16 실측,
174초). 이 작업(제목 정리+분류+요약)엔 그 정도 추론이 필요 없어서
`reasoning_effort="low"`로 낮춤 — 같은 공지가 reasoning 1500토큰대·78초로 줄고
결과 품질도 그대로. `_MAX_TOKENS`가 모자라면 reasoning 중간에 끊겨 답이 통째로
비니, 이 값은 줄일 때 `reasoning_effort`를 더 낮추지 않는 한 같이 줄이지 말 것.
Gemini(gemini-2.0-flash)는 추론형이 아니라 이 설정들이 적용 안 됨.
"""

import json
import os
import time

import requests

SYSTEM_PROMPT = """당신은 KAIST 캠퍼스 공지를 보고 행사 정보를 정리합니다. 공지 본문에 없는 내용은 절대 만들지 마세요.

1. title: "[주최 짧은 이름] 핵심 행사명" 형식.
   - 날짜·시간·장소·이모지·홍보 문구·"참가자 모집"·연사 소속은 뺍니다.
   - 한국어 부제가 있으면 그것을 씁니다. 영어 주제가 길면 "○○○ 교수 초청 강연"처럼 연사를 제목에 둡니다.
   - 연사도 없고 주제만 길면(영어든 한국어든), 주제의 핵심 명사구만 추려 짧게 씁니다. 문장 전체나
     부제 전체를 그대로 옮기지 않습니다 — 예: "Skin-interfaced microfluidic devices towards
     personalized evaluation of stress, nutrient, and fitness"는 "Skin-interfaced Microfluidic
     Devices"처럼 핵심만. 번역은 하지 않되(원문 언어 유지), 줄이는 것은 항상 합니다.
   - 대괄호 뒤는 25자 안팎(영어는 단어 2~4개 정도). 이 길이를 넘기지 않도록 반드시 줄입니다.
2. category: 학술, 강연, 공연, 행사, 학과 설명회, 공사/통제, 비행사 중 정확히 하나.
   - 정해진 일시·장소에 모이는 자리가 있으면 "모집"이 붙어 있어도 행사로 봅니다(아래 세부 분류 중 하나).
   - 모이는 일시·장소가 없는 모집 공고·수강신청·행정 공지, 온라인으로만 열리는 행사는 비행사.
   - **학술 vs 강연은 발표자 신분이 아니라 내용으로 가릅니다.** 연구 성과·학술 담론(논문·실험·이론
     발표, 심포지엄, 콜로키움, 연구 세미나)이면 학술. 교육·커리어·대담·토크처럼 연구 발표가 아니면
     강연 — 발표자가 교수·연구자라도 내용이 학술적이지 않으면(예: 보건 교육, 금융 특강, 에세이 대담,
     창업 경험 토크) 강연입니다.
   - 공연: 관람이 목적인 것만(음악회·연주회·전시·상영 등). "토크 콘서트"처럼 이름에 "콘서트"가 있어도
     실제 내용이 발표·대담이면 공연이 아니라 강연/학술입니다.
   - 행사: 위 다섯 범주에 안 들어가는 참가형 모임(박람회, 대회, 설명회, 간담회, 네트워킹 등). 동아리
     주최 행사도 여기 포함됩니다(별도 범주 없음).
   - 학과 설명회: 특정 학과·전공을 소개하고 지원 방법을 안내하는 설명회(KAIST는 2학년 진입 시 전공을
     정하므로 이 시즌에 많이 올라옵니다). 제목·본문에 "학과 설명회", "전공 설명회", "학부 설명회" 류
     표현이 있으면 이 값을 씁니다(일반 "행사"보다 우선).
   - 공사/통제: 공사·보수·점검으로 건물·구역 출입이나 통행이 제한되는 공지.
3. summary: 줄바꿈으로 나눈 짧은 줄들. 비행사는 null. 쓸 내용이 없으면 null.
   - 날짜·시간·장소는 쓰지 않습니다(화면에 따로 나옵니다).
   - 첫 줄: 행사가 무엇인지(세미나는 연사 또는 주제, 행사는 한 줄 개요). 첫 줄은 ## 이나 시각으로 시작하지 않습니다.
   - 연사는 "**이름** · 직함 · 소속" 한 가지 형식. 직함이 없으면 "**이름** · 소속". 구분 기호는 " · "만 씁니다.
   - 신청·등록이 필요하면 둘째 줄.
   - Zoom 등 온라인으로도 진행하면 "- 온라인 병행" 한 줄. 접속 주소가 본문에 있으면 "- 온라인 병행 · [Zoom](주소)".
   - "주제 :", "연사 :", "기타 사항 :" 같은 라벨은 쓰지 않습니다.
   - 쓸 수 있는 표기는 아래뿐입니다. 다른 마크다운(#, ###, *, 1., 표)은 쓰지 않습니다.
     **이름**   연사 이름·공연팀·프로그램명에만. 한 줄에 하나.
     ==글자==   사전등록·선착순·마감·무료 제공·영어 진행에만. 전체에서 1~2개.
     ## 제목    덩어리가 둘 이상일 때(1부·2부, 오전·오후, 참고).
     - 항목     참고 사항 등 대등한 정보.
     HH:MM 글   순서가 있는 프로그램이 둘 이상일 때만. 24시간제.
     [글](주소) 본문에 있는 신청서·Zoom 주소에만.
   - 내용이 짧으면 빈 줄을 넣지 않습니다.
4. is_event: category가 비행사면 false, 아니면 true.

예시 (학술 — 연구 세미나):
{"title": "[원자력및양자공학과 콜로키움] 광자 물리에서 출발하는 의료영상의 진화", "category": "학술", "summary": "**권순일** · 교수 · UC Davis\\nRevisiting Photon Interactions in Advanced Biomedical Imaging\\n- 관심 있는 대학원생 참여 권장", "is_event": true}

예시 (강연 — 교수지만 연구 발표 아님, 비학술 교육):
{"title": "[KAIST 클리닉] 올바른 피임과 성병 예방 교육", "category": "강연", "summary": "**김유진** · 임상교수 · 충남대학교병원 산부인과\\n피임과 성병 예방에 대한 건강 교육", "is_event": true}

예시 (행사):
{"title": "[KAIST 문지책방] 여섯 번째 저자 초대", "category": "행사", "summary": "의과학대학원이 주최하는 저자 초청 책 이야기 자리\\n16:00 1부 **저자 강연**\\n17:30 2부 **저자와의 티타임**", "is_event": true}

예시 (학과 설명회):
{"title": "[전산학부] 2026 학과 설명회", "category": "학과 설명회", "summary": "전산학부 교육과정·진로·연구실 소개 및 질의응답\\n- 2학년 진입생 대상", "is_event": true}

예시 (공연 — 동아리, 인스타그램 캡션 출처): 주최가 계정명이나 라벨이 아니라
"안녕하세요, ○○입니다!" 같은 자기소개 문장에만 있고, 제목 줄 앞뒤에 이모지
장식(💛🍂🌙 등)이 붙어 있어도 핵심 주최명·행사명만 추립니다. "로그인"·"가입"
같은 SNS 로그인 유도 문구가 캡션 앞에 섞여 있으면 완전히 무시합니다(캡션 자체가
아니라 사이트 UI 텍스트입니다).
{"title": "[MUSE] 26 가을 정기공연", "category": "공연", "summary": "KAIST 보컬 동아리 뮤즈의 가을학기 정기공연\\n- 합·중창곡 및 스페셜 무대 13곡", "is_event": true}

JSON 한 줄로만 답하세요. summary 안의 줄바꿈은 \\n으로 씁니다.
형식: {"title": "...", "category": "...", "summary": "..." 또는 null, "is_event": true}"""

_RETRIES = 3
# reasoning_effort="low"로 낮춰서 reasoning 토큰 소모를 크게 줄임(모듈 docstring
# 참고, 2026-10-16). 그래도 추론형 모델이라 max_tokens가 모자라면 reasoning 중간에
# 끊겨 content가 통째로 빈 문자열("") → json.loads("")가 "Expecting value" 에러로
# 터짐(서버 장애처럼 보이지만 실은 토큰 예산 부족) — 여유 있게 둠.
# 연사 여럿인 복잡한 공지는 low effort로도 완성 토큰이 더 필요해서(실측 2026-10-16,
# 연사 4명 공지가 120초·2000토큰 안에서 실패) 120→240초, 2000→3000으로 올림 —
# 간단한 공지는 어차피 몇십 초 안에 끝나니 느려지지 않고, 복잡한 것만 여유가 생김.
_TIMEOUT_SEC = 240
_MAX_TOKENS = 3000
_REASONING_EFFORT = "low"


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


def _chat_ts(system_prompt: str, user_content: str) -> dict:
    """원래 경로 — 학과(TS/융인) 서버."""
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
                        {"role": "system", "content": system_prompt},
                        {"role": "user", "content": user_content},
                    ],
                    "temperature": 0,
                    "max_tokens": _MAX_TOKENS,
                    "reasoning_effort": _REASONING_EFFORT,
                },
                timeout=_TIMEOUT_SEC,
            )
            resp.raise_for_status()
            choice = resp.json()["choices"][0]
            content = choice["message"]["content"]
            if not content and choice.get("finish_reason") == "length":
                raise LlmTsError(
                    f"max_tokens={_MAX_TOKENS} 안에서 reasoning을 못 끝내서 답이 비었음 — max_tokens를 올릴 것"
                )
            return json.loads(_strip_code_fence(content))
        except Exception as e:  # noqa: BLE001 — 타임아웃/HTTP 오류/JSON 파싱 오류 전부 재시도 대상
            last_error = e
            print(f"[llm_ts] TS 서버 호출 실패(시도 {attempt + 1}/{_RETRIES}): {e}")

    raise LlmTsError(str(last_error))


def _chat_gemini(system_prompt: str, user_content: str) -> dict:
    """Google Gemini API provider 경로(2026-11-04, TS 서버 장기 장애 대응).
    responseMimeType을 json으로 고정해서 코드블록으로 감싸 보내는 일이 거의
    없지만, 그래도 안전하게 _strip_code_fence를 그대로 거친다."""
    api_key = os.environ["GOOGLE_API_KEY"]
    model = os.environ.get("GOOGLE_MODEL", "gemini-3.5-flash-lite")

    url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
    last_error: Exception | None = None
    for attempt in range(_RETRIES):
        try:
            resp = requests.post(
                url,
                params={"key": api_key},
                json={
                    "system_instruction": {"parts": [{"text": system_prompt}]},
                    "contents": [{"role": "user", "parts": [{"text": user_content}]}],
                    "generationConfig": {
                        "temperature": 0,
                        "maxOutputTokens": _MAX_TOKENS,
                        "responseMimeType": "application/json",
                        # thinkingConfig로 reasoning을 끄려 했는데 이 모델에서
                        # 400 Bad Request만 남(2026-11-04 확인) — 안 끄고 둠.
                        # 응답 자체엔 문제 없이 나옴, thoughtSignature가 같이
                        # 오지만 text 파싱엔 안 걸림.
                    },
                },
                timeout=_TIMEOUT_SEC,
            )
            resp.raise_for_status()
            candidate = resp.json()["candidates"][0]
            content = candidate["content"]["parts"][0]["text"]
            parsed = json.loads(_strip_code_fence(content))
            # responseMimeType="application/json"은 문법만 보장하고 모양은 안
            # 보장해서, 스키마 없이 단일 객체를 요청해도 Gemini가 가끔 배열로
            # 감싸서 돌려줌(2026-11-04 실사례 — "NVIDIA Robotics Day" 공지가
            # [{...}]로 와서 호출부의 isinstance(result, dict) 검사에 걸림).
            # 길이 1 배열이면 그 안의 객체로 풀어준다.
            if isinstance(parsed, list) and len(parsed) == 1 and isinstance(parsed[0], dict):
                parsed = parsed[0]
            return parsed
        except Exception as e:  # noqa: BLE001 — 타임아웃/HTTP 오류/JSON 파싱 오류 전부 재시도 대상
            last_error = e
            print(f"[llm_ts] Gemini 호출 실패(시도 {attempt + 1}/{_RETRIES}): {e}")
            # 무료 티어 분당 호출 제한이 TS 서버보다 빡빡해서 429가 자주 남
            # (2026-11-04, scripts/verify_event_datetime.py 백로그 처리 중
            # 50건 중 8건이 재시도 3번 다 429로 스킵됨 — 호출 사이 기본 간격
            # (REQUEST_INTERVAL_SEC=2)으로는 안 부족함). 429만 지수 백오프로
            # 더 기다렸다가 재시도.
            if "429" in str(e) and attempt < _RETRIES - 1:
                time.sleep(10 * (attempt + 1))

    raise LlmTsError(str(last_error))


def _chat(system_prompt: str, user_content: str) -> dict:
    """system/user 메시지 한 쌍을 보내고 JSON 응답을 돌려준다.
    classify_and_summarize()·verify_datetime()·verify_location() 전부 쓰는
    공용 호출부(2026-10-25, 날짜/시간 사후 검증 추가하며 분리). GOOGLE_API_KEY가
    있으면 Gemini, 없으면 TS 서버로 — 모듈 docstring 참고."""
    if os.environ.get("GOOGLE_API_KEY"):
        return _chat_gemini(system_prompt, user_content)
    return _chat_ts(system_prompt, user_content)


# Gemini가 가끔 category를 한글 enum 대신 영어로 번역해서 돌려줌(2026-11-04
# 실사례 — 발레 공연 공지에 "공연"이 아니라 "performances"). SYSTEM_PROMPT가
# 한글로만 답하라고 못박아도 가끔 새는 거라, enrich_categories.py의
# "알 수 없는 category" 검증에 걸리기 전에 여기서 되돌린다. TS 서버는 이런
# 적이 없었지만 있어도 무해함(매칭 안 되면 그대로 통과).
_CATEGORY_EN_TO_KO = {
    "academic": "학술", "lecture": "강연", "talk": "강연",
    "performance": "공연", "performances": "공연", "concert": "공연",
    "event": "행사", "department briefing": "학과 설명회",
    "construction": "공사/통제", "not an event": "비행사", "non-event": "비행사",
}


def classify_and_summarize(raw_text: str) -> dict:
    """
    공지 원문(raw_text)을 TS 서버에 보내서 {"title", "category", "summary",
    "is_event"}를 받는다. 재시도 소진 후에도 실패하면 LlmTsError.
    """
    result = _chat(SYSTEM_PROMPT, raw_text)
    category = result.get("category") if isinstance(result, dict) else None
    if isinstance(category, str):
        normalized = _CATEGORY_EN_TO_KO.get(category.strip().lower())
        if normalized:
            result["category"] = normalized
    return result


# 날짜/시간 사후 검증(2026-10-25, 사용자 제보 — "정규식 못 믿겠다"). 정규식을
# LLM으로 통째로 바꾸면 날짜/시간처럼 지도 렌더링에 필수인 필드가 KVPN 전용
# 로컬 LLM이 돌 때까지 기다려야 해서(§ 모듈 docstring) "수집 즉시 지도에 뜸"
# 구조가 깨짐 — 그래서 정규식은 1차 추출 그대로 두고, LLM은 "원문 기준으로
# 이 값이 맞는지"만 사후 검증한다(교정은 안 함, 의심되면 사람이 admin에서
# 확인). scripts/verify_event_datetime.py가 이 함수를 씀.
VERIFY_DATETIME_SYSTEM_PROMPT = """당신은 KAIST 캠퍼스 공지 원문과, 정규식으로 이미 추출된 행사 날짜/시간이
서로 맞는지 검증합니다. 추출값을 더 좋은 값으로 고치려 하지 말고, 원문 기준으로
틀렸는지 판정만 하세요. 서로 다른 두 종류의 문제를 따로 판정합니다 — 섞지 마세요.

[1. 날짜/시간 자체가 틀렸는지]
특히 아래 패턴을 주의해서 보세요:
- 신청/접수/등록 마감일이 행사 날짜로 잘못 들어간 경우(행사일이 더 늦은 날짜인데
  마감일 때문에 범위가 넓어짐)
- 한 공지에 서로 다른 여러 행사/세션이 있어서 범위가 실제보다 넓게 잡힌 경우
- 시작 시각은 맞는데 종료 시각이 비어있거나 틀린 경우(원문에 종료 시각이 있는데 빠졌으면 틀림)
- 원문에 날짜/시간이 전혀 없거나 애매해서 추출값이 맞는지 판단 불가능한 경우는
  틀렸다고 하지 마세요(ok: true) — 검증 불가는 오류가 아닙니다.

[2. "여러 날에 걸친 하나의 연속 행사" vs "매일 같은 시간에 반복하는 행사" 구분]
is_multiday가 true인 행사는 두 종류가 있고, 반드시 구별해야 합니다:
- 연속형: 컨퍼런스·학회처럼 날짜 1 오전부터 날짜 2 저녁까지 쭉 이어지는 하나의 행사.
  이땐 daily_recurring이 false여야 맞습니다.
- 매일반복형: "13:00~16:00 Daily", "매일 같은 시간", "10.26.-10.27. 13:00~16:00"처럼
  여러 날에 걸쳐 똑같은 시간대가 매일 반복되는 행사(박람회, 전시, 부스 운영 등에 흔함).
  이땐 daily_recurring이 true여야 맞고, false면 틀린 것입니다 — "하루 반나절 이어지는
  단일 행사"처럼 잘못 보일 수 있어서 틀리면 반드시 알려야 합니다.
is_multiday가 false면 daily_recurring 판정은 항상 ok(해당 없음 — 하루짜리 행사엔
의미 없는 값).

사용자 메시지는 "원문:", "추출값:"(date/time), "is_multiday:", "daily_recurring:"
네 블록으로 옵니다.

JSON 한 줄로만 답하세요, 두 판정 다 포함:
{"ok": true, "daily_recurring_ok": true}
또는 섞어서, 예:
{"ok": false, "reason": "...", "daily_recurring_ok": false, "daily_recurring_reason": "..."}
reason/daily_recurring_reason은 각각 ok/daily_recurring_ok가 false일 때만 채우고, 원문 근거를
들어 한 문장으로."""


def verify_datetime(
    raw_text: str,
    date_start: str,
    date_end: str | None,
    time_start: str | None,
    time_end: str | None,
    is_multiday: bool = False,
    daily_recurring: bool = False,
) -> dict:
    """
    정규식이 뽑은 날짜/시간이 raw_text와 맞는지, 그리고 "연속 행사" vs "매일
    반복 행사" 구분(daily_recurring)이 맞는지 TS 서버에 물어본다.
    {"ok": bool, "reason"?: str, "daily_recurring_ok": bool, "daily_recurring_reason"?: str}.
    재시도 소진 후에도 실패하면 LlmTsError(호출부가 "검증 실패"로 건너뛰고
    다음 실행에 재시도).
    """
    user_content = (
        f"원문:\n{raw_text}\n\n"
        f"추출값: date_start={date_start}, date_end={date_end}, "
        f"time_start={time_start}, time_end={time_end}\n"
        f"is_multiday: {is_multiday}\n"
        f"daily_recurring: {daily_recurring}"
    )
    return _chat(VERIFY_DATETIME_SYSTEM_PROMPT, user_content)


# 장소 상세정보 사후 검증(2026-10-29, 사용자 제보 — "건물 이름만 있고 세부
# 장소가 없는 행사들"). 날짜/시간 사후 검증과 같은 이유로 별도 LLM 호출로
# 뗌 — 한 번에 여러 판정을 욱여넣으면 "low" reasoning_effort에서 판단 품질이
# 떨어질 위험(모듈 docstring 참고)이 있고, 장소는 날짜/시간과 무관한 별개
# 판단이라 프롬프트를 깔끔하게 유지하는 쪽을 택함. scripts/verify_event_datetime.py가
# verify_datetime()과 같이 호출한다.
VERIFY_LOCATION_SYSTEM_PROMPT = """당신은 KAIST 캠퍼스 공지 원문과, 정규식으로 이미 추출된 행사 장소 정보가
충분히 구체적인지 검증합니다. 더 좋은 값으로 고치려 하지 말고, 판정만 하세요.

먼저 건물 자체가 비어있는지 확인하세요(building_name이 None/빈 값). 원문에 건물·장소
이름이 분명히 있는데(영문 건물명 표기, 신축 건물, buildings.json에 없는 별칭 등으로
정규식이 못 찾았을 수 있음) 추출값에 건물이 전혀 없으면 틀린 것입니다(ok: false,
reason에 원문에서 찾은 건물/장소 표현을 그대로 인용). 원문에 장소 정보가 정말 없는
경우(온라인 행사 등)는 ok: true입니다.

건물이 있는 경우엔, 원문에 건물 이름보다 더 구체적인 장소 정보(호실·층·강의실/세미나실/
오디토리움/홀 같은 공간 이름, 또는 "1층 로비"처럼 위치 설명)가 있는데 추출값(room,
location_raw)이 건물 이름뿐이거나 비어있으면 틀린 것입니다(ok: false). 아래는 틀렸다고
보지 마세요(ok: true):
- 원문에 건물 이름 외의 장소 정보가 원래 없는 경우(온라인 행사, 외부 링크로만
  접수받는 행사, 캠퍼스 전역 행사 등) — 없는 정보를 지어내라는 뜻이 아닙니다.
- 추출값이 원문의 세부 장소 정보를 이미 담고 있는 경우(표현이 원문과 똑같지
  않아도 괜찮습니다).

사용자 메시지는 "원문:"과 "추출값:"(building_name/room/location_raw) 두 블록으로 옵니다.

JSON 한 줄로만 답하세요: {"ok": true} 또는 {"ok": false, "reason": "원문에 있는
어떤 건물/세부 장소 정보가 빠졌는지 한 문장"}"""


def verify_location(
    raw_text: str,
    building_name: str | None,
    room: str | None,
    location_raw: str | None,
) -> dict:
    """
    정규식이 뽑은 장소 정보(room/location_raw)가 raw_text에 있는 세부 장소를
    충분히 담고 있는지 TS 서버에 물어본다. {"ok": bool, "reason"?: str}.
    재시도 소진 후에도 실패하면 LlmTsError.
    """
    user_content = (
        f"원문:\n{raw_text}\n\n"
        f"추출값: building_name={building_name}, room={room}, location_raw={location_raw}"
    )
    return _chat(VERIFY_LOCATION_SYSTEM_PROMPT, user_content)


# 시간 보완(2026-11-11, 사용자 제보 — "시간 정보 없는 행사들이 계속 나온다").
# verify_datetime()과는 역할이 다름 — verify는 정규식 값이 "맞는지"만 판정하고
# 교정은 안 하는데, 여긴 정규식이 애초에 time_start를 못 찾았을 때만(둘 다 null)
# 불려서 값을 "채워서" 돌려준다. scripts/fill_missing_time.py가 이 함수의
# 결과를 그대로 PATCH까지 보냄 — 사람 확인 없이 라이브로 나가므로, 원문에 없는
# 시각은 절대 지어내지 말라고 프롬프트에 못박고, 호출부가 Slack으로 채운 내역을
# 전부 알린다(사후 확인용, 사전 승인은 아님).
FILL_MISSING_TIME_SYSTEM_PROMPT = """당신은 KAIST 캠퍼스 공지에서 행사 시작/종료 시각을 찾습니다. 정규식 기반
추출기가 날짜는 찾았지만 시각은 하나도 못 찾았을 때만 호출됩니다.

원문에 구체적인 시각이 명시돼 있으면(예: "16:00", "오후 2시", "14시부터", "오전
10시~12시") time_start로 답하세요. 원문에 종료 시각도 명시돼 있으면 time_end도
채우고, 없으면 time_end는 null입니다.

원문에 "오전"·"종일"·"오후"처럼 구체적 시(時)·분(分)이 없는 막연한 표현만 있거나,
시각 자체가 전혀 없으면 time_start를 null로 답하세요 — 짐작해서 만들어내면
절대 안 됩니다. 모르면 null이 정답입니다.

JSON 한 줄로만 답하세요: {"time_start": "HH:MM" 또는 null, "time_end": "HH:MM" 또는 null}
(24시간제, 콜론 포함)"""


def fill_missing_time(raw_text: str, date_start: str | None) -> dict:
    """
    정규식이 time_start/time_end를 둘 다 못 찾았을 때만 쓴다(호출부가 그 조건을
    거름). {"time_start": "HH:MM"|None, "time_end": "HH:MM"|None}. 재시도 소진
    후에도 실패하면 LlmTsError.
    """
    user_content = f"원문:\n{raw_text}\n\n이미 찾은 날짜: date_start={date_start}"
    return _chat(FILL_MISSING_TIME_SYSTEM_PROMPT, user_content)


# 중복 판정(2026-11-11, 사용자 제보 — "출처 다양해서 핀이 겹쳐서 섬"). core/dedup.py
# find_duplicate()가 날짜·시작시각·장소는 전부 같은데 제목이 안 겹치는(번역·표기
# 차이) 애매한 경우에만 이 함수를 부른다 — 제목이 겹치는 확실한 경우는 LLM 없이
# 바로 처리하므로 여기까지 안 옴.
VERIFY_DUPLICATE_SYSTEM_PROMPT = """당신은 KAIST 캠퍼스 공지 두 건을 보고 같은 행사를 가리키는지 판정합니다.
둘 다 날짜·시작 시각·장소가 이미 같다고 확인된 상태이고, 제목만 서로 다르게
표기돼 있습니다(예: 한글/영문 번역 차이, 주최 측이 다르게 부르는 경우, 포털
공지와 메일 공지가 같은 행사를 다르게 적은 경우). 연사·주제·주최·내용을 보고
정말 같은 하나의 행사인지, 아니면 같은 시간·장소에서 열리는 완전히 다른
두 행사인지 판단하세요.

JSON 한 줄로만 답하세요: {"same_event": true 또는 false, "reason": "한 문장"}"""


def verify_duplicate(raw_text_a: str, raw_text_b: str) -> dict:
    """
    {"same_event": bool, "reason"?: str}. 재시도 소진 후에도 실패하면
    LlmTsError(호출부가 "중복 아님"으로 보수적으로 처리).
    """
    user_content = f"공지 A:\n{raw_text_a}\n\n공지 B:\n{raw_text_b}"
    return _chat(VERIFY_DUPLICATE_SYSTEM_PROMPT, user_content)


# 대전 캠퍼스 판정(2026-11-14, 사용자 제보 — "'대강당' 같은 범용 명칭은 다른
# 캠퍼스에도 있을 수 있어서 building_code 있으면 무조건 대전이라는 기존 판정이
# 위험함"). scripts/purge_non_daejeon.py가 location_raw에 비대전 지명 키워드가
# 걸린 후보에 대해서만 이 함수를 부른다 — building_code가 있어도 더 이상 자동
# 면제하지 않고 LLM이 원문 전체를 보고 최종 판단한다.
VERIFY_DAEJEON_SYSTEM_PROMPT = """당신은 KAIST 캠퍼스 공지를 보고 그 행사가 실제로 대전(유성구 KAIST 본원
캠퍼스)에서 열리는지 판정합니다. 정규식으로 뽑은 장소 필드에 서울·경기·포항
같은 비대전 지명이 섞여 있어서 호출된 것이므로, 아래를 구분하세요:

- 행사 자체가 대전이 아닌 곳(서울캠퍼스·홍릉캠퍼스·성남연구센터·타 대학·
  외부 기관 등)에서 열리면 in_daejeon: false.
- 행사 장소 자체는 대전 KAIST 본원인데, 연사 소속·주최 기관·내용 설명 등
  장소와 무관한 문맥에서 다른 지역 지명이 같이 언급된 것뿐이면(예: 서울예술의
  전당 사장이 대전 KAIST에 와서 강연) in_daejeon: true.
- 건물 이름이 "대강당"·"학생회관"처럼 여러 캠퍼스가 같이 쓸 법한 범용 명칭이면,
  문맥(캠퍼스 명시, 주최 학과, 접근 방법 안내 등)으로 어느 캠퍼스인지 판단하고,
  판단 근거가 전혀 없으면 in_daejeon: true로 두세요(지우는 쪽이 비가역적이라
  애매하면 남기는 쪽이 안전).

JSON 한 줄로만 답하세요: {"in_daejeon": true 또는 false, "reason": "한 문장"}"""


def verify_daejeon_location(raw_text: str) -> dict:
    """
    {"in_daejeon": bool, "reason"?: str}. 재시도 소진 후에도 실패하면
    LlmTsError(호출부가 "대전으로" 보수적으로 처리 — 지우지 않음).
    """
    return _chat(VERIFY_DAEJEON_SYSTEM_PROMPT, f"원문:\n{raw_text}")


# 블라인드 추출(2026-11-22, eval 하니스 교차검증 실험용). verify_datetime/
# verify_location은 정규식 값을 먼저 보여주고 "맞아?"만 물어서 앵커링(이미 준
# 답에 끌려가는 편향)이 걸림 — 이 함수는 정규식 값을 전혀 안 보여주고 원문만으로
# 독립적으로 추출시킨다. 아직 운영 스크립트가 쓰지 않음 — eval/run.py에서
# regex 결과와 diff해서 어느 쪽이 맞는지 먼저 실측하는 중.
#
# v1(2026-11-22) 첫 비교에서 실패 3건 발견, 전부 여기서 고침(2026-11-24):
#   1. 연도 환각 — 원문에 "11.20.(금)"처럼 연도가 없으면 모델이 임의로 연도를
#      찍었음(2026년 공지를 2025년으로). "오늘 날짜" 기준점을 안 줘서 생긴 문제라
#      user_content에 KST 기준 오늘 날짜를 박아준다.
#   2. room/건물코드 자리 바뀜 — "KAIST 대강당(E15)"에서 "E15"를 room에, "KAIST
#      대강당"을 건물명에 넣는 식으로 뒤섞었음. 괄호 안 알파벳+숫자 코드는
#      건물코드라고 명시.
#   3. 건물명 자유생성 — "YBS Building"(영문 약칭), "강의동"(캠퍼스 이름 빠짐)처럼
#      building_aliases.json에 없는 표현을 그대로 뽑아서 resolve_building()이
#      전혀 못 찾았음. 자유 텍스트 대신 Building Dictionary 목록을 프롬프트에
#      직접 주고 거기서 code를 고르게 해서, 느슨한 의미 매칭을 모델이 하게 함
#      (문자열 매칭보다 영문 약칭·부분 표기에 강함).
def _building_dictionary_listing() -> str:
    """maps/<env>/buildings.json을 "코드: 이름 | 영문명 | 별칭" 한 줄씩으로 압축.
    resolve_building()의 사후 문자열 매칭 대신, 모델이 직접 코드를 고르게 해서
    영문 약칭·부분 표기 같은 사전에 없는 변형도 의미로 맞출 수 있게 한다."""
    from core.geocoder import _load_buildings_db

    lines = []
    for code, b in sorted(_load_buildings_db().items()):
        parts = [b.get("name") or ""]
        if b.get("name_en"):
            parts.append(b["name_en"])
        if b.get("aliases"):
            parts.append("/".join(b["aliases"]))
        lines.append(f"{code}: {' | '.join(parts)}")
    return "\n".join(lines)


EXTRACT_DATETIME_LOCATION_SYSTEM_PROMPT = """당신은 KAIST 캠퍼스 공지 원문에서 행사 날짜/시간/장소를 뽑습니다. 다른 추출
결과는 참고하지 말고, 원문만 보고 처음부터 직접 판단하세요.

날짜는 YYYY-MM-DD, 시각은 HH:MM(24시간)입니다. 원문에 명시 안 된 값은 절대
추측하지 말고 null로 답하세요. 연도가 원문에 없으면("11.20.(금)"처럼 월일만
있는 경우) 사용자 메시지의 "오늘 날짜" 기준으로 가장 가까운 미래 날짜로
계산하세요 — 임의로 다른 연도를 찍지 마세요.

date_end는 행사가 date_start와 다른 날까지 이어질 때만 채우세요. 행사가
하루짜리면(날짜가 하나뿐이면) date_end는 null입니다 — date_start와 같은 날짜를
또 넣지 마세요(date_end=null은 "date_start와 같은 날"을 뜻하는 값입니다).

건물 이름 뒤에 괄호로 코드가 붙어 있으면(예: "학술문화관(E9)", "KAIST
대강당(E15)") 그 괄호 안 값은 building_code이고, room이 아닙니다. room은
건물코드와는 별개로, 호실 번호나 세부 공간 이름(예: "#207", "2층 양승택
오디토리움")만 넣습니다.

building_code는 사용자 메시지의 "Building Dictionary" 목록에서만 고르세요 —
목록의 이름·영문명·별칭 중 하나라도 원문과 뜻이 통하면 그 코드를 쓰고,
목록에 없는 건물이거나 장소 정보가 전혀 없으면 null입니다. 목록에 없는
이름을 지어내지 마세요.

JSON 한 줄로만 답하세요:
{"date_start": "YYYY-MM-DD" 또는 null, "date_end": "YYYY-MM-DD" 또는 null,
"time_start": "HH:MM" 또는 null, "time_end": "HH:MM" 또는 null,
"building_code": "Building Dictionary의 코드" 또는 null,
"room": "원문에 쓰인 호실/세부 장소 표현 그대로" 또는 null,
"is_multiday": true 또는 false}"""


# 공사/통제 전용 추출(2026-11-26, 대전 전체 확장 검토 중 실험). extract_datetime_location()은
# "행사" 프레임이 프롬프트에 박혀있어서 공사 공고를 넣으면 "행사가 아니다"고
# 판단해 전부 null로 답함(core.regex_utils.is_map_worthy가 공사 공고를 일부러
# 거르는 것과 같은 벽을 LLM이 암묵적으로 다시 만남) — building_code도 KAIST
# Building Dictionary 한정이라 대전 시내 도로구간엔 고를 게 없음. 이 함수는
# "행사냐 아니냐" 판단을 아예 안 시키고, 공사 프로젝트 하나와 그 안의 통제구간
# 여러 개(날짜가 서로 다를 수 있음)를 그대로 구조화만 시킨다. 아직 운영 스크립트
# 없음 — 이 소스용 수집기 자체가 아직 없어서 실험 중(docs/OPEN_ITEMS.md 참고).
EXTRACT_CONSTRUCTION_SYSTEM_PROMPT = """당신은 대전시 공사/통제 공고 원문에서 공사 프로젝트 정보를 구조화합니다.
이게 "행사"인지 아닌지는 판단하지 마세요 — 공사 공고라는 전제로 보이는 그대로
뽑으면 됩니다.

project_name: 공사명(예: "1공구", "대덕대교 교량개축공사" 등 원문에 쓰인 그대로).
location_description: 공사 위치/구간을 원문 표현 그대로(도로명, 지역, "A~B" 구간
표기 포함). KAIST 건물코드 같은 개념이 없으니 지어내지 말고 원문 그대로만.
date_start/date_end: 전체 공사기간(YYYY-MM-DD). 연도가 "΄24"처럼 2자리거나
아포스트로피가 붙어도 20XX년으로 해석하세요. 일(day)이 안 쓰여 있으면
date_end는 그 달의 말일이 아니라 null입니다(day 없는 날짜를 지어내지 마세요).

segments: 통제구간/통제기간이 공사 전체기간과 별도로 여러 개 있으면 각각을
{"location_description", "date_start", "date_end"}로 나눠 담으세요(날짜가
전체 공사기간과 같거나 구간이 하나뿐이면 segments는 빈 배열).

JSON 한 줄로만 답하세요:
{"project_name": "..." 또는 null, "location_description": "..." 또는 null,
"date_start": "YYYY-MM-DD" 또는 null, "date_end": "YYYY-MM-DD" 또는 null,
"segments": [{"location_description": "...", "date_start": "..." 또는 null, "date_end": "..." 또는 null}]}"""


def extract_construction_info(raw_text: str) -> dict:
    """
    공사/통제 공고 원문에서 프로젝트명·구간·기간·하위 통제구간을 뽑는다.
    extract_datetime_location()과 달리 "행사" 프레임이 없고 KAIST Building
    Dictionary에 묶이지 않는다. {"project_name", "location_description",
    "date_start", "date_end", "segments"}. 재시도 소진 후에도 실패하면 LlmTsError.
    """
    return _chat(EXTRACT_CONSTRUCTION_SYSTEM_PROMPT, f"원문:\n{raw_text}")


def extract_datetime_location(raw_text: str, today: str | None = None) -> dict:
    """
    정규식 값과 무관하게 원문만 보고 독립적으로 날짜/시간/장소를 추출한다.
    today(YYYY-MM-DD)를 안 주면 KST 기준 오늘로 계산 — 연도 없는 날짜 표현의
    기준점. {"date_start", "date_end", "time_start", "time_end",
    "building_code", "room", "is_multiday"}. 재시도 소진 후에도 실패하면
    LlmTsError.
    """
    if today is None:
        from datetime import datetime
        from zoneinfo import ZoneInfo

        today = datetime.now(ZoneInfo("Asia/Seoul")).strftime("%Y-%m-%d")

    user_content = (
        f"오늘 날짜: {today}\n\n"
        f"Building Dictionary:\n{_building_dictionary_listing()}\n\n"
        f"원문:\n{raw_text}"
    )
    return _chat(EXTRACT_DATETIME_LOCATION_SYSTEM_PROMPT, user_content)
