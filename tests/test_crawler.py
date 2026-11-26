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


def test_dismiss_new_device_notice_reads_url_before_click(monkeypatch):
    """
    2026-10-12 회귀 — EC.url_changes()의 기준 URL을 클릭 *후*에 읽으면, 클릭이
    즉시 navigate해버리는 경우(location.replace()가 execute_script보다 빨리
    끝남) "변화"를 영원히 감지 못 한다. 기준 URL은 클릭 *전*에 읽어야 한다.
    """
    import selenium.webdriver.support.expected_conditions as EC
    import selenium.webdriver.support.ui as ui

    captured = {}

    class _FakeWait:
        def __init__(self, driver, timeout):
            self.driver = driver

        def until(self, condition):
            return condition(self.driver)

    def fake_element_to_be_clickable(locator):
        return lambda d: object()

    def fake_url_changes(before_url):
        captured["before_url"] = before_url
        return lambda d: d.current_url != before_url

    monkeypatch.setattr(ui, "WebDriverWait", _FakeWait)
    monkeypatch.setattr(EC, "element_to_be_clickable", fake_element_to_be_clickable)
    monkeypatch.setattr(EC, "url_changes", fake_url_changes)

    class _FakeDriver:
        def __init__(self):
            self.current_url = "https://sso.kaist.ac.kr/auth/kaist/user/device/view"

        def execute_script(self, script, element):
            # "Do Not Register" 클릭이 location.replace()로 즉시 navigate함을 시뮬레이션
            self.current_url = "https://portal.kaist.ac.kr/"

    driver = _FakeDriver()
    assert crawler._dismiss_new_device_notice(driver) is True
    # 기준 URL이 클릭 전 URL이어야 한다 — 클릭 후 URL이면 버그 재발.
    assert captured["before_url"] == "https://sso.kaist.ac.kr/auth/kaist/user/device/view"


def test_extract_poster_image_url_finds_first_img_src():
    """2026-10-16, 사용자 요청 — 공개 게시판 공지는 포스터가 자체 서버 공개
    URL(상대 경로)로 박혀있어서 재호스팅 없이 도메인만 붙이면 됨."""
    html = '<p>안내</p><img src="/_prog/download/?editor_image=/images/000140/poster.jpg">'
    assert crawler.extract_poster_image_url(html) == (
        "https://www.kaist.ac.kr/_prog/download/?editor_image=/images/000140/poster.jpg"
    )


def test_extract_poster_image_url_keeps_absolute_url_as_is():
    html = '<img src="https://cdn.example.com/poster.jpg">'
    assert crawler.extract_poster_image_url(html) == "https://cdn.example.com/poster.jpg"


def test_extract_poster_image_url_returns_none_when_no_image():
    assert crawler.extract_poster_image_url("<p>이미지 없는 공지</p>") is None
    assert crawler.extract_poster_image_url("") is None


# ── 인스타그램 게시글 fetch (2026-11-18, 사용자 요청) ───────────────────────


def test_fetch_notice_text_routes_instagram_urls_to_instagram_fetcher(monkeypatch):
    called = {}

    def fake_fetch(url, timeout):
        called["url"] = url
        return "ok"

    monkeypatch.setattr(crawler, "_fetch_instagram_text", fake_fetch)
    assert crawler.fetch_notice_text("https://www.instagram.com/p/DfybHSyEora/?img_index=3") == "ok"
    assert called["url"] == "https://www.instagram.com/p/DfybHSyEora/?img_index=3"


class _FakeImg:
    def __init__(self, width, alt, src):
        self.size = {"width": width}
        self._alt = alt
        self._src = src

    def get_attribute(self, name):
        return {"alt": self._alt, "src": self._src}.get(name)


class _FakeElement:
    def __init__(self, text):
        self.text = text


class _FakeDriver:
    def __init__(self, body_text, imgs, article_text=None):
        self._body_text = body_text
        self._imgs = imgs
        self._article_text = article_text

    def find_element(self, by, value):
        if (by, value) == ("tag name", "article"):
            if self._article_text is None:
                raise Exception("no such element: article")  # Selenium NoSuchElementException 흉내
            return _FakeElement(self._article_text)
        assert (by, value) == ("tag name", "body")
        return _FakeElement(self._body_text)

    def find_elements(self, by, value):
        assert (by, value) == ("tag name", "img")
        return self._imgs


def test_extract_instagram_body_and_images_filters_small_and_profile_images():
    """2026-11-18 실측 — 게시물 이미지는 ~3260px, 프로필 사진 150px, 피드
    썸네일 ~480~512px. 폭 1000 미만이거나 프로필 사진이면 제외."""
    driver = _FakeDriver(
        body_text="캡션 본문",
        imgs=[
            _FakeImg(3260, "Photo by KAIST ... 포스터", "https://cdn/post1.jpg"),
            _FakeImg(3260, "Photo by KAIST ... 포스터", "https://cdn/post2.jpg"),
            _FakeImg(150, "imgeffect.kaist님의 프로필 사진", "https://cdn/profile.jpg"),
            _FakeImg(480, "Photo by KAIST ... on Nov 16", "https://cdn/thumbnail.jpg"),
        ],
    )
    body_text, image_urls = crawler._extract_instagram_body_and_images(driver)
    assert body_text == "캡션 본문"
    assert image_urls == ["https://cdn/post1.jpg", "https://cdn/post2.jpg"]


def test_extract_instagram_body_and_images_prefers_article_over_body():
    """2026-11-26 F29 실제 테스트 제보 재현 — body 전체를 쓰면 로그인 유도
    네비게이션 바("Log In")가 캡션보다 먼저 와서 제목으로 잘못 잡혔음.
    <article>이 있으면 그 안의 캡션만 쓰고, 로그인 유도 문구가 섞인 body
    전체는 무시해야 한다."""
    driver = _FakeDriver(
        body_text="Log In\nSign up\n실제 캡션 내용",
        imgs=[],
        article_text="실제 캡션 내용",
    )
    body_text, _ = crawler._extract_instagram_body_and_images(driver)
    assert body_text == "실제 캡션 내용"


def test_build_instagram_text_combines_body_and_ocr(monkeypatch):
    def fake_get(url, **kwargs):
        class _Resp:
            content = b"fake-bytes-" + url.encode()

            def raise_for_status(self):
                pass

        return _Resp()

    monkeypatch.setattr(crawler.requests, "get", fake_get)
    monkeypatch.setattr("core.ocr.ocr_image_bytes", lambda data: f"OCR:{data.decode()}")

    text = crawler._build_instagram_text(
        "https://www.instagram.com/p/x/", "캡션 본문", ["https://cdn/a.jpg", "https://cdn/b.jpg"], timeout=10
    )
    assert "캡션 본문" in text
    assert "OCR:fake-bytes-https://cdn/a.jpg" in text
    assert "OCR:fake-bytes-https://cdn/b.jpg" in text


def test_build_instagram_text_continues_when_one_image_fails(monkeypatch):
    def fake_get(url, **kwargs):
        if "bad" in url:
            raise crawler.requests.exceptions.RequestException("다운로드 실패")

        class _Resp:
            content = b"ok-bytes"

            def raise_for_status(self):
                pass

        return _Resp()

    monkeypatch.setattr(crawler.requests, "get", fake_get)
    monkeypatch.setattr("core.ocr.ocr_image_bytes", lambda data: "OCR 텍스트")

    text = crawler._build_instagram_text(
        "https://www.instagram.com/p/x/", "캡션", ["https://cdn/bad.jpg", "https://cdn/good.jpg"], timeout=10
    )
    assert "캡션" in text
    assert "OCR 텍스트" in text


def test_build_instagram_text_raises_when_nothing_extracted(monkeypatch):
    with pytest.raises(crawler.NoticeFetchError):
        crawler._build_instagram_text("https://www.instagram.com/p/x/", "   ", [], timeout=10)


def test_is_instagram_login_wall_detects_known_markers():
    assert crawler._is_instagram_login_wall("이 계정은 비공개 계정입니다")
    assert crawler._is_instagram_login_wall("Log in to see photos and videos.")
    assert not crawler._is_instagram_login_wall("정상 캡션 본문")


def test_fetch_instagram_text_raises_with_clear_reason_on_login_wall(monkeypatch):
    """비공개 계정은 수집 안 함(사용자 결정, 2026-11-26) — 대신 사유를 정확히 알림."""
    driver = _FakeDriver(body_text="이 계정은 비공개 계정입니다", imgs=[])

    class _FakeChrome:
        def __init__(self, *a, **kw):
            pass

        def get(self, url):
            pass

        def quit(self):
            pass

    monkeypatch.setattr(crawler.time, "sleep", lambda s: None)
    monkeypatch.setattr(
        crawler, "_extract_instagram_body_and_images", lambda d: (driver._body_text, [])
    )

    import selenium.webdriver as webdriver_module
    monkeypatch.setattr(webdriver_module, "Chrome", _FakeChrome)
    monkeypatch.setattr(
        "webdriver_manager.chrome.ChromeDriverManager.install", lambda self: "fake-path"
    )

    with pytest.raises(crawler.NoticeFetchError, match="비공개 계정이거나 로그인이 필요"):
        crawler._fetch_instagram_text("https://www.instagram.com/p/x/", timeout=10)
