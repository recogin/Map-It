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
