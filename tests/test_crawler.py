"""
tests/test_crawler.py
Map-It — core/crawler.py 공개 게시판 수집의 재시도·전체 실패 처리 테스트.

네트워크를 실제로 안 타도록 fetch_board를 가짜로 바꾸고, 재시도 대기(sleep)도 없앰.
"""

import pytest

import core.crawler as crawler


@pytest.fixture(autouse=True)
def _no_sleep(monkeypatch):
    monkeypatch.setattr(crawler.time, "sleep", lambda _s: None)


def test_all_boards_failing_raises_instead_of_returning_empty(monkeypatch):
    """전부 실패를 0건으로 삼키면 워크플로가 초록불로 끝남(2026-10-06 실제 사례)."""
    calls = []

    def always_fail(code, *a, **kw):
        calls.append(code)
        raise TimeoutError("timed out")

    monkeypatch.setattr(crawler, "fetch_board", always_fail)
    with pytest.raises(RuntimeError, match="공개 게시판 전부 실패"):
        crawler.crawl_public_boards()
    # 게시판당 FETCH_RETRIES번씩 재시도했는지
    assert len(calls) == len(crawler.BOARDS) * crawler.FETCH_RETRIES


def test_retry_recovers_after_transient_failure(monkeypatch):
    attempts = {"n": 0}

    def flaky(code, *a, **kw):
        attempts["n"] += 1
        if attempts["n"] == 1:
            raise TimeoutError("timed out")
        return []

    monkeypatch.setattr(crawler, "fetch_board", flaky)
    # 첫 호출만 실패하고 재시도로 살아남 → 전부 실패가 아니므로 예외 없이 빈 리스트
    assert crawler.crawl_public_boards() == []


def test_one_board_failing_does_not_raise_when_other_succeeds(monkeypatch):
    def half_fail(code, *a, **kw):
        if code == crawler.BOARDS["알림사항"]["code"]:
            raise TimeoutError("timed out")
        return []

    monkeypatch.setattr(crawler, "fetch_board", half_fail)
    assert crawler.crawl_public_boards() == []
