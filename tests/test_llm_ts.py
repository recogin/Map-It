"""
tests/test_llm_ts.py
Map-It — core/llm_ts.py의 응답 파싱 분기 테스트. 실제 TS 서버 호출은 안 하고
requests.post를 가짜로 바꿔서 검증한다(추론형 모델이 max_tokens 안에서 reasoning을
못 끝내면 content가 비는 실제 장애 패턴, 2026-10-16 실측).
"""

import pytest

import core.llm_ts as llm_ts
from core.llm_ts import LlmTsError, classify_and_summarize


class _FakeResponse:
    def __init__(self, content, finish_reason="stop"):
        self._content = content
        self._finish_reason = finish_reason

    def raise_for_status(self):
        pass

    def json(self):
        return {
            "choices": [{"finish_reason": self._finish_reason, "message": {"content": self._content}}],
        }


@pytest.fixture(autouse=True)
def _env(monkeypatch):
    monkeypatch.setenv("TS_BASE_URL", "http://fake")
    monkeypatch.setenv("TS_API_KEY", "fake-key")
    monkeypatch.setenv("TS_MODEL", "fake-model")
    # _chat()은 GOOGLE_API_KEY가 있으면 Gemini로 가므로(2026-11-04 provider 추가),
    # 이 파일의 테스트는 전부 TS 경로 전제라 실제 .env에 있을 수 있는 값을 지움.
    monkeypatch.delenv("GOOGLE_API_KEY", raising=False)


def test_valid_json_content_is_parsed(monkeypatch):
    body = '{"title": "제목", "category": "세미나/강연", "summary": null, "is_event": true}'
    monkeypatch.setattr(llm_ts.requests, "post", lambda *a, **kw: _FakeResponse(body))
    result = classify_and_summarize("공지 본문")
    assert result == {"title": "제목", "category": "세미나/강연", "summary": None, "is_event": True}


def test_empty_content_with_length_finish_raises_clear_error(monkeypatch):
    """reasoning이 max_tokens를 다 쓰고 답을 못 낸 경우(실측 패턴) — 애매한
    json.loads("") 에러 대신 원인이 드러나는 메시지로 재시도 3번 다 실패해야 함."""
    monkeypatch.setattr(llm_ts.requests, "post", lambda *a, **kw: _FakeResponse("", finish_reason="length"))
    with pytest.raises(LlmTsError, match="max_tokens"):
        classify_and_summarize("공지 본문")


class _FakeGeminiResponse:
    def __init__(self, text):
        self._text = text

    def raise_for_status(self):
        pass

    def json(self):
        return {"candidates": [{"content": {"parts": [{"text": self._text}]}}]}


def test_google_api_key_present_routes_to_gemini(monkeypatch):
    """2026-11-04 — GOOGLE_API_KEY가 있으면 TS 서버가 아니라 Gemini로 가야 함
    (TS 서버 장기 장애 폴백). TS용 가짜 응답을 세팅해도 안 쓰여야 증명됨."""
    monkeypatch.setenv("GOOGLE_API_KEY", "fake-google-key")
    body = '{"title": "제목", "category": "행사", "summary": null, "is_event": true}'

    def _fake_post(url, *a, **kw):
        assert "generativelanguage.googleapis.com" in url
        return _FakeGeminiResponse(body)

    monkeypatch.setattr(llm_ts.requests, "post", _fake_post)
    result = classify_and_summarize("공지 본문")
    assert result == {"title": "제목", "category": "행사", "summary": None, "is_event": True}


def test_gemini_array_wrapped_single_object_is_unwrapped(monkeypatch):
    """2026-11-04 실사례 — "NVIDIA Robotics Day" 공지에서 Gemini가 단일 객체를
    [{...}]로 감싸서 돌려줘서 enrich_categories.py의 isinstance(result, dict)
    검사에 걸렸음(responseMimeType="application/json"은 문법만 보장, 모양은
    보장 안 함)."""
    monkeypatch.setenv("GOOGLE_API_KEY", "fake-google-key")
    body = '[{"title": "제목", "category": "행사", "summary": null, "is_event": true}]'
    monkeypatch.setattr(llm_ts.requests, "post", lambda *a, **kw: _FakeGeminiResponse(body))
    result = classify_and_summarize("공지 본문")
    assert result == {"title": "제목", "category": "행사", "summary": None, "is_event": True}


def test_gemini_english_category_is_normalized_to_korean(monkeypatch):
    """2026-11-04 실사례 — 발레 공연 공지에 category가 "공연"이 아니라 영어
    "performances"로 샘(SYSTEM_PROMPT가 한글 enum만 쓰라고 못박아도 가끔 샘)."""
    monkeypatch.setenv("GOOGLE_API_KEY", "fake-google-key")
    body = '{"title": "제목", "category": "performances", "summary": null, "is_event": true}'
    monkeypatch.setattr(llm_ts.requests, "post", lambda *a, **kw: _FakeGeminiResponse(body))
    result = classify_and_summarize("공지 본문")
    assert result["category"] == "공연"
