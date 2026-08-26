"""
tests/conftest.py
Map-It — pytest 공용 fixture

⚠ DB 격리: core/db.py의 engine/SessionLocal은 "모듈 임포트 시점에" DATABASE_URL
환경변수를 읽어서 생성된다. 그래서 이 파일 맨 위, 다른 어떤 core.* import보다도
먼저 환경변수를 임시 파일 경로로 바꿔치기해야 한다 — 안 그러면 테스트가 진짜
maps/kaist/markers.db를 오염시킨다 (docs/PRE_SEMESTER_TASKS.md 우선순위 1 참고,
지금까지 이 문제를 `git checkout -- maps/kaist/markers.db`로 수동 원복해왔음).

pytest는 테스트 파일을 수집(collect)하기 전에 conftest.py를 먼저 로드하므로,
여기서 설정한 환경변수는 이후 모든 테스트 파일의 `from core... import`보다 먼저 적용된다.
"""

import os
import tempfile

_tmp_db_fd, _tmp_db_path = tempfile.mkstemp(suffix=".db")
os.close(_tmp_db_fd)
os.environ["DATABASE_URL"] = f"sqlite:///{_tmp_db_path}"

import pytest  # noqa: E402  (환경변수 설정 이후에 import돼야 하는 건 core.*뿐이라 pytest는 순서 무관하지만, 위치 일관성을 위해 여기 둠)

from core.db import MarkerRecord, SessionLocal, init_db  # noqa: E402


@pytest.fixture(scope="session", autouse=True)
def _isolated_db_file():
    """세션 전체에서 임시 SQLite 파일 하나를 공유하고, 끝나면 지운다."""
    init_db()
    yield
    try:
        os.remove(_tmp_db_path)
    except OSError:
        pass


@pytest.fixture(autouse=True)
def _clean_markers_table():
    """테스트마다 markers 테이블을 비워서 서로 영향을 안 주게 한다."""
    with SessionLocal() as session:
        session.query(MarkerRecord).delete()
        session.commit()
    yield
