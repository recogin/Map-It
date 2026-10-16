"""
core/db.py
Map-It — SQLAlchemy 기반 마커 저장소 설정

지금은 SQLite(파일 하나, 설치 없이 바로 동작)로 시작하지만, DATABASE_URL
환경변수만 바꾸면 PostgreSQL 등 다른 DB로 코드 변경 없이 옮길 수 있도록
SQLAlchemy ORM으로 짰다. (연결 문자열 형식 예: "postgresql://user:pw@host/db")

왜 지금 당장 Postgres로 안 가냐면: 이 프로젝트 규모(캠퍼스 하나, 크롤러가
혼자 채워 넣는 마커 몇십~몇백 개)에서는 동시 쓰기 충돌 걱정이 거의 없고,
설치/서버 관리 없이 파일 하나로 끝나는 SQLite가 방학 스프린트 시간 내에
훨씬 빠르게 갈 수 있어서. 다만 배포 환경(Day 10)에 따라 SQLite 파일이 재시작
때마다 날아갈 수 있는 호스팅도 있어서(예: 무료 플랜의 휘발성 파일시스템),
그때 가서 DATABASE_URL만 Postgres로 바꾸면 되도록 지금부터 이렇게 짜둠.
"""

import os
from datetime import datetime
from pathlib import Path

from sqlalchemy import Boolean, Column, DateTime, Float, Integer, String, create_engine
from sqlalchemy import inspect as sa_inspect
from sqlalchemy import text
from sqlalchemy.orm import declarative_base, sessionmaker

# core/geocoder.py와 같은 관례(2026-10-10, 다중 캠퍼스 대비) — MAPIT_ENV로
# 로컬 markers.db도 캠퍼스별로 분리. 기본값 kaist라 기존 경로 그대로 유지됨.
MAPIT_ENV = os.getenv("MAPIT_ENV", "kaist")
DEFAULT_SQLITE_PATH = Path(__file__).parent.parent / "maps" / MAPIT_ENV / "markers.db"
DATABASE_URL = os.getenv("DATABASE_URL", f"sqlite:///{DEFAULT_SQLITE_PATH}")

# SQLite는 기본적으로 커넥션을 만든 스레드에서만 써야 함 — FastAPI는 요청마다
# 다른 스레드를 쓸 수 있어서 이 옵션 없으면 에러가 남. Postgres 등 다른 DB로
# DATABASE_URL을 바꾸면 이 분기를 안 타서 무시되니 그대로 둬도 안전함.
_connect_args = {"check_same_thread": False} if DATABASE_URL.startswith("sqlite") else {}

engine = create_engine(DATABASE_URL, connect_args=_connect_args)
SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False)

Base = declarative_base()


class MarkerRecord(Base):
    """
    마커 테이블. core.schema.Event(Pydantic — 추출 단계에서 쓰는 모델)와 필드가
    거의 1:1 대응하지만, 이건 저장 계층 전용 ORM 모델이라 별도로 둔다.
    (id/created_at/updated_at/expires_at처럼 저장할 때만 필요한 컬럼이 있어서.)
    """

    __tablename__ = "markers"

    id = Column(Integer, primary_key=True, autoincrement=True)

    title = Column(String, nullable=False)
    date_start = Column(String, nullable=False)   # YYYY-MM-DD
    date_end = Column(String, nullable=True)
    time_start = Column(String, nullable=True)     # HH:MM
    time_end = Column(String, nullable=True)
    is_multiday = Column(Boolean, default=False, nullable=False)

    building_code = Column(String, nullable=True)
    building_name = Column(String, nullable=True)
    room = Column(String, nullable=True)
    location_raw = Column(String, nullable=True)
    location_changed = Column(Boolean, default=False, nullable=False)
    summary = Column(String, nullable=True)

    lat = Column(Float, nullable=True)
    lng = Column(Float, nullable=True)
    geocode_source = Column(String, nullable=True)

    # 원본 공지 링크. 중복 저장 방지용 키로 씀 (같은 공지를 여러 번 크롤링해도
    # 마커가 중복 생성되지 않게 — ttl_manager.save_event가 이 값으로 기존 마커를
    # 찾아서 upsert함). 값이 없는 경우(수동 입력 등)를 위해 nullable=True로 두고,
    # unique 제약은 SQLite에서 NULL끼리는 서로 다르다고 보므로 여러 개 있어도 안전함.
    source_url = Column(String, nullable=True, unique=True)

    # 어느 캠퍼스 데이터인지(2026-10-10, 다중 캠퍼스 대비) — D1의 markers.environment
    # (커밋 5cfb23d, 백엔드)와 짝. scripts/push_to_d1.py가 이 값을 그대로 보냄.
    environment = Column(String, nullable=False, default=MAPIT_ENV)

    # 추출기 입력 원문(2026-10-12, LLM 분류/요약용) — D1의 markers.raw_text
    # (백엔드 커밋 4e6dd9f)와 짝. core/schema.py Event.raw_text 주석 참고.
    raw_text = Column(String, nullable=True)

    # 포스터 이미지 URL(2026-10-16, 사용자 요청). 공개 게시판은 크롤러가 KAIST
    # 자체 서버의 공개 URL을 바로 채움(core/crawler.py extract_poster_image_url).
    # Dooray/메일 첨부 쪽은 R2 업로드 후 URL이 채워질 예정(백엔드 조율 중) —
    # core/schema.py Event.image_url 계약은 2026-10-02부터 있었지만 저장 칼럼이
    # 없어서 여태 조용히 버려지고 있었음.
    image_url = Column(String, nullable=True)

    # FR-08 TTL 만료 판단용. date_end(없으면 date_start) + time_end(없으면 23:59)로
    # save_event()가 계산해서 저장 — 매번 문자열 파싱하는 대신 SQL WHERE절에서
    # 바로 "expires_at > now" 비교로 걸러낼 수 있게 하기 위함.
    expires_at = Column(DateTime, nullable=False)

    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow, nullable=False)


def init_db() -> None:
    """마커 테이블이 없으면 생성한다. 서버 시작 시 / save_event 첫 호출 시 부르면 됨."""
    DEFAULT_SQLITE_PATH.parent.mkdir(parents=True, exist_ok=True)
    Base.metadata.create_all(bind=engine)
    _migrate_add_missing_columns()


def _migrate_add_missing_columns() -> None:
    """create_all()은 없는 테이블만 만들고 기존 테이블에 새 칼럼은 안 더해준다 —
    environment 칼럼 추가(2026-10-10)처럼 모델에 칼럼이 늘었을 때 그 전부터
    있던 로컬 markers.db가 "no such column" 에러로 깨지지 않게 하는 최소한의
    가드. 과거 데이터는 MAPIT_ENV 도입 전이라 전부 kaist였던 게 맞으므로
    기본값을 하드코딩함(지금 프로세스의 MAPIT_ENV가 아니라)."""
    inspector = sa_inspect(engine)
    if "markers" not in inspector.get_table_names():
        return
    existing_cols = {c["name"] for c in inspector.get_columns("markers")}
    if "environment" not in existing_cols:
        with engine.begin() as conn:
            conn.execute(text("ALTER TABLE markers ADD COLUMN environment VARCHAR NOT NULL DEFAULT 'kaist'"))
    if "raw_text" not in existing_cols:
        with engine.begin() as conn:
            conn.execute(text("ALTER TABLE markers ADD COLUMN raw_text VARCHAR"))
    if "image_url" not in existing_cols:
        with engine.begin() as conn:
            conn.execute(text("ALTER TABLE markers ADD COLUMN image_url VARCHAR"))
