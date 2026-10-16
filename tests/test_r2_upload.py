"""
tests/test_r2_upload.py
Map-It — core/r2_upload.py 단위 테스트 (실제 R2 호출 없이, _r2_client()만 가짜로)
"""

import core.r2_upload as r2_upload


class _FakeS3Client:
    def __init__(self):
        self.calls = []

    def put_object(self, **kwargs):
        self.calls.append(kwargs)


def test_upload_poster_image_builds_url_from_public_base(monkeypatch):
    monkeypatch.setenv("R2_BUCKET_NAME", "mapit-posters")
    monkeypatch.setenv("R2_PUBLIC_BASE_URL", "https://posters.example.com")

    fake_client = _FakeS3Client()
    monkeypatch.setattr(r2_upload, "_r2_client", lambda: fake_client)

    url = r2_upload.upload_poster_image(b"fake-bytes", "image/jpeg", "세미나 안내 2026-10-16")

    assert url.startswith("https://posters.example.com/posters/")
    assert url.endswith(".jpg")
    assert len(fake_client.calls) == 1
    call = fake_client.calls[0]
    assert call["Bucket"] == "mapit-posters"
    assert call["Body"] == b"fake-bytes"
    assert call["ContentType"] == "image/jpeg"


def test_upload_poster_image_same_subject_gives_same_key(monkeypatch):
    """같은 공지를 재처리해도 같은 R2 경로에 덮어써져서 중복이 안 쌓여야 함."""
    monkeypatch.setenv("R2_BUCKET_NAME", "mapit-posters")
    monkeypatch.setenv("R2_PUBLIC_BASE_URL", "https://posters.example.com")
    monkeypatch.setattr(r2_upload, "_r2_client", lambda: _FakeS3Client())

    url1 = r2_upload.upload_poster_image(b"bytes-1", "image/jpeg", "같은 제목")
    url2 = r2_upload.upload_poster_image(b"bytes-2", "image/png", "같은 제목")

    assert url1.rsplit(".", 1)[0] == url2.rsplit(".", 1)[0]  # 확장자 빼면 같은 경로
    assert url1.endswith(".jpg") and url2.endswith(".png")
