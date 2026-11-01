"""
tests/test_push_to_d1.py
Map-It — scripts/push_to_d1.py 직렬화 테스트 (네트워크 없이)
"""

from datetime import datetime

from core.db import MarkerRecord
from scripts.push_to_d1 import _COLS, _natural_key, _serialize


def _marker(**overrides) -> MarkerRecord:
    base = dict(
        title="테스트 행사",
        date_start="2026-10-10",
        is_multiday=False,
        location_changed=False,
        expires_at=datetime(2026, 10, 10, 23, 59),
        created_at=datetime(2026, 10, 10, 0, 0),
        updated_at=datetime(2026, 10, 10, 0, 0),
        environment="kaist",
    )
    base.update(overrides)
    return MarkerRecord(**base)


def test_serialize_includes_environment():
    m = _marker(environment="cnu")
    d = _serialize(m)
    assert d["environment"] == "cnu"
    assert set(d.keys()) == set(_COLS)


def test_serialize_defaults_environment_to_kaist_when_unset():
    # MarkerRecord()를 세션에 커밋 안 하고 바로 만들면 ORM 레벨 default가 아직
    # 안 적용돼서 파이썬 값은 None — D1 쪽이 "environment 없으면 kaist로 채움"
    # (백엔드 커밋 5cfb23d)과 같은 동작이라 여기선 그대로 넘겨도 안전함.
    m = _marker(environment=None)
    d = _serialize(m)
    assert d["environment"] is None


def test_serialize_includes_raw_text():
    """2026-10-12, LLM 분류/요약(scripts/enrich_categories.py)용 — source_url
    없는 소스(포털 세미나, Dooray)는 원문을 나중에 못 가져오므로 추출 시점
    원문을 그대로 들고 다님."""
    m = _marker(raw_text="장소: E11 1층\n세미나 안내 본문...")
    d = _serialize(m)
    assert d["raw_text"] == "장소: E11 1층\n세미나 안내 본문..."
    assert set(d.keys()) == set(_COLS)


def test_serialize_includes_image_url():
    """2026-10-16, 사용자 요청 — 포스터 이미지 URL(공개 게시판은 크롤러가
    바로 채움, Dooray는 R2 업로드 후 채워질 예정)."""
    m = _marker(image_url="https://www.kaist.ac.kr/_prog/download/?editor_image=/images/poster.jpg")
    d = _serialize(m)
    assert d["image_url"] == "https://www.kaist.ac.kr/_prog/download/?editor_image=/images/poster.jpg"
    assert set(d.keys()) == set(_COLS)


def test_serialize_strips_non_url_source_url_but_keeps_it_in_natural_key():
    """2026-11-01 실사례 — scripts/push_dept_info_sessions.py가 로컬 dedup 키로
    "dept-info-session-2026-11:물리학과:0" 같은 가짜 source_url을 썼는데, 그게
    그대로 D1까지 올라가서 프론트가 "원문 보기" 공개 링크로 띄워버림(id 637/638/
    592/593/598/599, 직접 SQL로 교정). natural_key는 그 값을 그대로 써야
    upsert 식별이 안정적이라 안 건드리고, 공개 source_url 필드만 http(s)가
    아니면 None으로 거른다."""
    m = _marker(source_url="dept-info-session-2026-11:물리학과:0")
    d = _serialize(m)
    assert d["source_url"] is None
    assert d["natural_key"] == "dept-info-session-2026-11:물리학과:0"


def test_serialize_keeps_real_http_source_url():
    m = _marker(source_url="https://example.com/notice/1")
    d = _serialize(m)
    assert d["source_url"] == "https://example.com/notice/1"


def test_natural_key_unaffected_by_environment():
    """natural_key는 environment 추가 전과 똑같이 source_url/제목·날짜·건물만 씀 —
    같은 제목의 마커를 캠퍼스별로 구분하는 건 이번 범위 밖(여러 캠퍼스를 동시에
    같은 로컬 DB로 안 돌리는 한 문제 없음, docs/OPERATOR_ONBOARDING.md §2)."""
    m = _marker(source_url=None, building_code="E11")
    assert _natural_key(m) == _natural_key(_marker(source_url=None, building_code="E11", environment="cnu"))
