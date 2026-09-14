"""
scripts/push_kapo_venues.py
Map-It — 카포전(POKA WAR 2026, POSTECH 개최) 손 큐레이션 마커 → D1 업로드

POSTECH은 Building Dictionary(maps/kaist/) 대상이 아니라서 크롤러·지오코딩
파이프라인을 안 탄다. 공식 사이트(pokawar.postech.ac.kr) 시간표 + OSM Overpass로
직접 찾은 POSTECH 캠퍼스 지명 좌표를 손으로 입력해서 D1에 바로 올린다.
(`docs/DEPLOYMENT.md` 카포전 스코프, `KAPO WAR/` 참고 자료)

좌표 출처:
  - 2026-09-14, 카카오 로컬 API(키워드 검색, `KAKAO_REST_API_KEY`)로 전체
    재확인·교체함. OSM보다 실제 명칭·좌표가 더 정확했음(특히 e-Sports COLOSSEUM은
    OSM 대비 20m 이상 차이). 전부 "포항공과대학교 XXX" 형태로 정식 등록된 POI.
  - **대운동장은 더 이상 추정치가 아님** — 카카오에 "포항공과대학교 운동장"으로
    정식 등록돼 있었고(청암로 77), 기존 OSM 기반 추정 좌표(36.0130, 129.3194,
    학생회관 옆 트랙+필드로 짐작했던 것)와 거의 정확히 일치해서 그대로 확정.
  - (참고, 이전 출처였음) OSM Overpass — POSTECH 캠퍼스 bbox
    (36.0076,129.3103,36.0284,129.3290) 내 named way/node. OSM Nominatim — 포항야구장.

같은 장소(POSPLEX 앞)에서 열리는 여러 행사는 natural_key만 다르고 좌표가 같아서
Worker가 "핀 겹침" 처리(개수 뱃지 → 목록)로 자동 묶는다.

실행 (레포 루트, .env 에 MAPIT_WORKER_URL/MAPIT_INGEST_SECRET 필요):
  python -m scripts.push_kapo_venues
"""

import os
import sys
from datetime import datetime

import requests
from dotenv import load_dotenv

load_dotenv()

# 장소: (표시 이름, 위치 상세, lat, lng) — 전부 카카오 로컬 API 좌표(2026-09-14 확정)
POSPLEX = ("POSPLEX", None, 36.0192115, 129.3242901)
ESPORTS = ("e-Sports COLOSSEUM", None, 36.0156900, 129.3227316)
LIBRARY = ("박태준학술정보관 (T.J. Park Digital Library)", None, 36.0127974, 129.3251707)
GYM = ("대학체육관 (POSTECH Gymnasium)", None, 36.0187932, 129.3231864)
BASEBALL = ("포항야구장", None, 36.0077145, 129.3593577)
FIELD = ("포항공과대학교 운동장", None, 36.0130063, 129.3194101)

# (제목, 날짜, 시작, 종료, 장소튜플, 세부위치)
SCHEDULE = [
    ("개막식", "2026-09-18", "12:00", "13:40", POSPLEX, "앞 무대"),
    ("AI e-Sports 결승", "2026-09-18", "14:00", "15:00", ESPORTS, None),
    ("해킹", "2026-09-18", "14:00", "22:00", LIBRARY, None),
    ("e-Sports", "2026-09-18", "15:00", "17:30", ESPORTS, None),
    ("학생 부스 (1일차)", "2026-09-18", "16:30", "21:30", POSPLEX, "앞 광장"),
    ("교류공연 및 영상제", "2026-09-18", "18:15", "20:15", POSPLEX, "앞 무대"),
    ("축구", "2026-09-18", "21:00", "23:00", FIELD, None),
    ("야구", "2026-09-19", "10:00", "12:30", BASEBALL, None),
    ("학생 부스 (2일차)", "2026-09-19", "12:00", "17:00", POSPLEX, "앞 광장"),
    ("과학퀴즈", "2026-09-19", "14:00", "15:30", POSPLEX, "앞 무대"),
    ("농구", "2026-09-19", "16:00", "18:00", GYM, None),
    ("폐막식", "2026-09-19", "19:00", "22:00", POSPLEX, "앞 광장"),
]


def build_markers() -> list[dict]:
    now = datetime.utcnow().isoformat()
    markers = []
    for title, date, t_start, t_end, (venue_name, venue_note, lat, lng), sub in SCHEDULE:
        nk = f"kapowar-2026-{date}-{title}".replace(" ", "_")
        room = sub or venue_note
        markers.append({
            "natural_key": nk,
            "title": f"[포카전] {title}",
            "date_start": date,
            "date_end": None,
            "time_start": t_start,
            "time_end": t_end,
            "is_multiday": False,
            "building_code": None,
            "building_name": venue_name,
            "room": room,
            "location_raw": f"{venue_name}{(' · ' + room) if room else ''}",
            "location_changed": False,
            "summary": "제23회 포스텍-카이스트 학생대제전(POKA WAR 2026), POSTECH 개최",
            "lat": lat,
            "lng": lng,
            "geocode_source": "kakao_local_20260914",
            "source_url": "https://pokawar.postech.ac.kr/pokawar/index.do",
            "expires_at": f"{date}T{t_end}:00",  # 로컬 파이프라인과 동일하게 naive 타임스탬프 (OPEN_ITEMS: KST/UTC 혼용 이슈)
            "created_at": now,
            "updated_at": now,
        })
    return markers


def main() -> None:
    worker_url = os.getenv("MAPIT_WORKER_URL", "").rstrip("/")
    secret = os.getenv("MAPIT_INGEST_SECRET", "")
    if not worker_url or not secret:
        print("MAPIT_WORKER_URL / MAPIT_INGEST_SECRET 를 .env 에 채워주세요.")
        sys.exit(1)

    markers = build_markers()
    print(f"{len(markers)}개 카포전 마커를 {worker_url}/admin/ingest 로 업로드 중...")
    resp = requests.post(
        f"{worker_url}/admin/ingest",
        json={"markers": markers},
        headers={"Authorization": f"Bearer {secret}"},
        timeout=30,
    )
    if resp.ok:
        print(f"완료: {resp.json()}")
    else:
        print(f"실패 ({resp.status_code}): {resp.text[:300]}")
        sys.exit(1)


if __name__ == "__main__":
    main()
