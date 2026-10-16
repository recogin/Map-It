"""
tests/test_db.py
Map-It — core/db.py 마이그레이션 가드 테스트

environment 칼럼 추가(2026-10-10)처럼 모델에 칼럼이 늘었을 때, create_all()이
손 못 대는 기존 테이블을 init_db()가 ALTER TABLE로 보강하는지 확인한다.
공용 테스트 DB(conftest.py)는 처음부터 새 스키마로 만들어져서 이 경로를 안
타므로, 별도 임시 파일에 "과거" 스키마를 직접 만들어서 검증한다.
"""

import os
import sqlite3
import tempfile
from pathlib import Path

from sqlalchemy import create_engine, inspect as sa_inspect, text

import core.db as db_module


def test_init_db_adds_environment_column_to_pre_existing_table(monkeypatch):
    fd, path = tempfile.mkstemp(suffix=".db")
    os.close(fd)
    test_engine = None
    try:
        # environment 칼럼이 없는 "과거"(2026-10-10 이전) 스키마를 흉내 낸다.
        conn = sqlite3.connect(path)
        conn.execute(
            "CREATE TABLE markers (id INTEGER PRIMARY KEY, title TEXT NOT NULL, "
            "date_start TEXT NOT NULL, is_multiday BOOLEAN NOT NULL, "
            "location_changed BOOLEAN NOT NULL, expires_at TEXT NOT NULL, "
            "created_at TEXT NOT NULL, updated_at TEXT NOT NULL)"
        )
        conn.execute(
            "INSERT INTO markers (title, date_start, is_multiday, location_changed, "
            "expires_at, created_at, updated_at) VALUES "
            "('옛날 마커', '2000-01-01', 0, 0, '2000-01-01', '2000-01-01', '2000-01-01')"
        )
        conn.commit()
        conn.close()

        test_engine = create_engine(f"sqlite:///{path}", connect_args={"check_same_thread": False})
        monkeypatch.setattr(db_module, "engine", test_engine)
        monkeypatch.setattr(db_module, "DEFAULT_SQLITE_PATH", Path(path))

        db_module.init_db()

        cols = {c["name"] for c in sa_inspect(test_engine).get_columns("markers")}
        assert "environment" in cols
        assert "raw_text" in cols  # 2026-10-12 추가분, 같은 "과거" 테이블에 같이 없었음
        assert "image_url" in cols  # 2026-10-16 추가분, 같은 이유

        with test_engine.connect() as conn2:
            row = conn2.execute(
                text("SELECT environment, raw_text, image_url FROM markers WHERE title = '옛날 마커'")
            ).fetchone()
        assert row[0] == "kaist"  # ALTER TABLE 기본값 — MAPIT_ENV 도입 전 데이터는 전부 kaist였음
        assert row[1] is None  # raw_text는 기본값 없이 NULL — 과거 데이터는 원문을 복구할 수 없음
        assert row[2] is None  # image_url도 마찬가지
    finally:
        if test_engine is not None:
            test_engine.dispose()  # Windows는 파일 핸들이 열려 있으면 삭제가 막힘
        os.remove(path)


def test_init_db_is_idempotent_once_column_exists():
    """이미 environment 칼럼이 있는(공용 테스트 DB) 상태에서 다시 불러도 안 터짐."""
    db_module.init_db()
    db_module.init_db()
