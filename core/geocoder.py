"""
core/geocoder.py
Map-It — 건물 좌표 지오코더

building_code → GPS 좌표 변환. 두 계층으로 동작:
  1. maps/<env>/buildings.json 조회 (이미 수집된 건물이면 즉시 반환, entrance 우선)
     — <env>는 .env의 MAPIT_ENV(기본값 kaist). 다른 캠퍼스 데이터를 쓰려면
     MAPIT_ENV를 바꾸면 됨(2026-10-10, 다중 캠퍼스 대비 — docs/OPERATOR_ONBOARDING.md §1-B).
  2. 없으면 OSM Overpass API로 실시간 조회 (find_building → get_entrances)

Kakao Map API 키 없이도 동작 (OSM만으로 MVP 지오코딩 커버).
Day 2에서 buildings.json을 80~150개 규모로 일괄 채워 넣을 예정 — 그러면
대부분의 요청이 1번 계층(로컬 조회)에서 끝나서 훨씬 빨라짐.

원본: mapit-test/osm_fetcher.py
"""

import json
import os
import re
import time
from pathlib import Path

import requests

OVERPASS_URL = "https://overpass-api.de/api/interpreter"
OVERPASS_MIRROR = "https://overpass.kumi.systems/api/interpreter"

KAIST_BBOX = "36.358,127.348,36.380,127.375"  # min_lat,min_lon,max_lat,max_lon
HEADERS = {"User-Agent": "Map-It/0.1 (KAIST campus mapping project)"}

# 어느 캠퍼스 데이터를 읽고 쓸지 — .env의 MAPIT_ENV로 전환(기본값 kaist).
# maps/<env>/ 밑에 buildings.json 등이 있다는 전제(docs/OPERATOR_ONBOARDING.md §1
# 경로 B). 모듈 임포트 시점에 한 번 읽으므로, core.* 임포트 전에 .env가 이미
# 로드돼 있어야 함 — core/db.py의 DATABASE_URL과 같은 관례.
MAPIT_ENV = os.getenv("MAPIT_ENV", "kaist")
_MAPS_DIR = Path(__file__).parent.parent / "maps" / MAPIT_ENV

BUILDINGS_JSON = _MAPS_DIR / "buildings.json"

# 손으로 관리하는 보완 파일 — fetch_all_buildings()가 buildings.json을 통째로
# 새로 만들 때마다 이 파일 내용을 "병합"해서 반영한다. buildings.json을 직접
# 고치면 다음 실행 때 사라지지만, 이 파일에 적어두면 안 사라짐.
# 용도 세 가지:
#   1. 이미 있는 건물에 학생 은어(별칭) 추가: {"E11": {"aliases": ["창의관"]}}
#   2. OSM에 아직 없는 새 건물을 좌표 직접 입력으로 추가:
#      {"E23": {"manual": true, "name": "...", "lat": 36.xx, "lng": 127.xx}}
#   3. skipped_buildings.json에서 발견한, 정식 코드는 없지만 학생들이 실제로
#      쓰는 편의시설(카페/약국/생활관지원실 등) 추가 — 코드 자리에 "POI-이름"
#      형식의 임시 코드를 쓰고 category를 "amenity"로 표시:
#      {"POI-PHARMACY": {"manual": true, "category": "amenity",
#                          "name": "카이스트약국", "lat": 36.xx, "lng": 127.xx}}
#      (category를 안 쓰면 기본값 "building"으로 들어감)
BUILDING_ALIASES_JSON = _MAPS_DIR / "building_aliases.json"

# 코드가 없거나(KAIST 건물인지 확신할 수 없어서) 저장에서 제외된 건물들을
# 수동 검토용으로 따로 모아두는 파일. buildings.json에는 아예 안 들어가고,
# 이 파일만 봐서 "이거 진짜 KAIST 건물인데 코드가 없어서 빠졌네" 싶은 게 있으면
# building_aliases.json에 manual:true로 직접 추가하면 됨.
BUILDINGS_SKIPPED_JSON = _MAPS_DIR / "skipped_buildings.json"

# OSM alt_name 태그에 실제 별칭이 아니라 "신축"/"신신축" 같은 공사 시기 표시가
# 들어있는 경우가 있어서, 이런 값은 별칭으로 자동 채택하지 않는다.
# aliases 목록뿐 아니라 alt_name 필드 자체도 이 값이면 None으로 비운다
# (필드에 그대로 남아있으면 결국 JSON에서 "신축"이 계속 보이게 되기 때문).
_BAD_ALT_NAMES = {"신축", "신신축", "구신축", "구관", "신관"}


# ── 로컬 Building Dictionary 조회 ──────────────────────────────
def _load_buildings_db() -> dict:
    if BUILDINGS_JSON.exists() and BUILDINGS_JSON.stat().st_size > 0:
        with open(BUILDINGS_JSON, encoding="utf-8") as f:
            return json.load(f)
    return {}


def geocode_building_code(building_code: str) -> dict | None:
    """
    building_code로 buildings.json을 조회해서 좌표를 반환한다.
    우선순위: entrance 노드 첫 번째 > centroid.
    반환 형식: {"lat": ..., "lng": ..., "source": "osm_entrance"|"osm_centroid"} 또는 None.
    """
    if not building_code:
        return None

    db = _load_buildings_db()
    entry = db.get(building_code)
    if not entry:
        return None

    entrances = entry.get("entrances") or []
    if entrances:
        e = entrances[0]
        return {"lat": e["lat"], "lng": e["lon"], "source": "osm_entrance"}

    centroid = entry.get("centroid")
    if centroid:
        return {"lat": centroid["lat"], "lng": centroid["lon"], "source": "osm_centroid"}

    return None


def get_building_name(building_code: str) -> str | None:
    """
    building_code로 buildings.json을 조회해서 정식 건물명(name)을 반환한다.
    extractor가 정규식으로 뽑은 코드(예: "E3-2")를 사람이 읽는 이름
    ("정보전자공학동")으로 바꿔서 Event.building_name에 채우는 용도.
    buildings.json에 없는 코드면 None (정규식이 오탐한 코드일 수도 있음).
    """
    if not building_code:
        return None
    db = _load_buildings_db()
    entry = db.get(building_code)
    return entry.get("name") if entry else None


_TRAILING_CODE_PAREN_RE = re.compile(r"\s*\([^)]*\)\s*$")


def _norm(s: str) -> str:
    """
    공백 제거 + 끝에 붙은 '(E11)' 같은 코드 괄호 제거 + 마지막 마침표 제거해서
    비교용으로 정규화. 마침표 제거는 "Bldg."처럼 정규식이 약어의 마침표를 그대로
    캡처해오는 경우("KI Bldg." vs alias "KI Bldg")를 흡수하기 위함 — 실제로
    "KI Bldg." 케이스에서 마침표 때문에 매칭 실패하는 걸 확인함.
    """
    s = _TRAILING_CODE_PAREN_RE.sub("", s).strip().rstrip(".")
    return s.replace(" ", "")


def resolve_building(raw: str) -> tuple[str | None, str | None]:
    """
    extractor_regex._BUILDING_RE가 뽑아낸 문자열을 buildings.json과 대조해서
    (정식 코드, 건물명) 쌍으로 정규화한다.

    _BUILDING_RE는 "E3-2" 같은 정식 코드뿐 아니라, 코드가 따로 없는 몇몇 이름
    ("KI 빌딩", "창의학습관", "대강당" 등)도 그대로 하드코딩해서 매칭하기 때문에,
    raw 값이 buildings.json의 진짜 코드 키가 아닐 수 있다 (예: "KI 빌딩"은 실제
    코드 키 "E4"의 alias일 뿐). 그래서 세 단계로 매칭을 시도한다:
      1) raw가 코드 키 자체와 일치 (가장 흔한 경우, 예: "E3-2")
      2) raw가 어느 건물의 name과 일치 (예: "창의학습관")
      3) raw가 어느 건물의 aliases 목록에 포함 (예: "KI 빌딩" → E4의 alias)
    공백 유무 차이("KI빌딩" vs "KI 빌딩")는 흡수해서 비교하고, OSM name 태그가
    "창의학습관 (E11)"처럼 끝에 코드를 괄호로 달고 있는 경우도 그 괄호를 떼고
    비교한다 (실제로 다수의 건물 name이 이 형태라 떼지 않으면 거의 매칭 안 됨 —
    E11/E4로 직접 확인함).
    셋 다 실패하면 (raw, None) — 코드 추출 자체가 틀렸을 수도 있어서 원래
    문자열은 그대로 보존해 둔다 (디버깅/수동 검토용).
    """
    if not raw:
        return None, None

    db = _load_buildings_db()

    # 1) 코드로 직접 매칭
    entry = db.get(raw)
    if entry:
        return raw, entry.get("name")

    # 2) name / 3) aliases 대조
    normalized = _norm(raw)
    for code, entry in db.items():
        candidates = [entry.get("name"), *(entry.get("aliases") or [])]
        for cand in candidates:
            if cand and _norm(cand) == normalized:
                return code, entry.get("name")

    return raw, None


# ── OSM 실시간 조회 (buildings.json에 없는 건물) ────────────────
def find_building(name: str) -> dict:
    """건물 이름으로 OSM way를 검색해 way_id, 건물 코드(ref), 태그 전체를 반환."""
    query = f"""
    [out:json][bbox:{KAIST_BBOX}];
    (
      way["building"]["name"="{name}"];
      way["building"]["name:en"="{name}"];
      way["building"]["name"~"{name}"];
    );
    out body;
    """
    resp = _overpass(query)
    elements = resp.get("elements", [])
    if not elements:
        raise ValueError(f"건물을 찾을 수 없습니다: '{name}'")

    best = next(
        (el for el in elements if el.get("tags", {}).get("name") == name),
        elements[0],
    )
    tags = best.get("tags", {})
    return {
        "way_id": best["id"],
        "building_code": tags.get("ref") or tags.get("old_name", "UNKNOWN"),
        "name": tags.get("name", name),
        "alt_name": tags.get("alt_name"),
        "name_en": tags.get("name:en"),
        "levels": tags.get("building:levels"),
        "tags": tags,
    }


def get_entrances(way_id: int) -> list[dict]:
    """way ID로 entrance 태그가 붙은 노드를 모두 가져옴."""
    query = f"""
    [out:json];
    way({way_id});
    node(w)["entrance"];
    out body;
    """
    resp = _overpass(query)
    return [
        {"id": el["id"], "type": el.get("tags", {}).get("entrance", "yes"),
         "lat": el["lat"], "lon": el["lon"]}
        for el in resp.get("elements", [])
        if el["type"] == "node"
    ]


def save_to_json(building_info: dict, entrances: list[dict], centroid: dict | None = None) -> dict:
    """buildings.json에 해당 건물 코드 항목을 upsert."""
    db = _load_buildings_db()
    code = building_info["building_code"]
    db[code] = {
        "name": building_info["name"],
        "alt_name": building_info["alt_name"],
        "name_en": building_info["name_en"],
        "osm_way_id": building_info["way_id"],
        "entrances": entrances,
        "centroid": centroid,  # Day 2에서 way geometry 평균으로 채울 예정
    }
    BUILDINGS_JSON.parent.mkdir(parents=True, exist_ok=True)
    with open(BUILDINGS_JSON, "w", encoding="utf-8") as f:
        json.dump(db, f, ensure_ascii=False, indent=2)
    return db[code]


def fetch_and_save(building_name: str) -> dict:
    """건물 이름 하나로 검색 → entrance 추출 → buildings.json 저장까지 한 번에."""
    info = find_building(building_name)
    entrances = get_entrances(info["way_id"])
    return save_to_json(info, entrances)


# KAIST 대전캠퍼스 실제 건물 분포(1차 실행 결과로 확인된 좌표 범위)에 맞춘 타이트한 bbox.
# 기존 KAIST_BBOX(캠퍼스 조회용, find_building/get_entrances에서 씀)보다 좁게 잡아서
# 홈플러스·아파트단지·교회·구청·기상청·국립중앙과학관 같은 캠퍼스 밖 건물이
# 애초에 덜 잡히게 함. (그래도 100% 걸러지진 않아서 아래 필터링도 같이 씀)
KAIST_CAMPUS_BBOX = "36.362,127.353,36.379,127.372"

# 문지캠퍼스(대전 유성구 문지로 193 일대) — 본원과 별개 구역이라 KAIST_CAMPUS_BBOX
# 안에 안 들어감(2026-11-01, 사용자 지시 — "문지캠퍼스도 KAIST 범주"). NAVER API HUB
# 지역검색으로 확인한 건물 5개(학부동·강의동·식당동·기숙사 등) 좌표 클러스터
# (36.3916~36.3945, 127.3989~127.4006)에 여유를 두고 잡음 — 본원보다 훨씬 작은
# 위성 캠퍼스라 bbox도 좁음.
MUNJI_CAMPUS_BBOX = "36.388,127.395,36.399,127.405"

# 이름에 이 단어가 들어있으면 코드 유무와 상관없이 무조건 캠퍼스 밖 건물로 취급.
# "충남대"는 실제로 (N4), (N2), (E9), (E10-1) 처럼 KAIST 코드와 똑같은 패턴을
# 이름에 달고 있는 경우가 있어서, ref/코드 추출보다 먼저 걸러야 함 — 안 그러면
# 진짜 KAIST 건물 좌표를 충남대 건물 좌표로 덮어써버리는 사고가 남
# (실제로 확인된 케이스). 이 목록의 단어들은 KAIST 정식 건물 이름에는 절대
# 섞여 나올 일이 없다고 판단되는 것들만 넣는다.
_NON_KAIST_KEYWORDS_STRICT = [
    "충남대", "KISTI", "한국과학기술정보연구원", "기상청", "구청", "구의회",
    "행정복지센터", "지구대", "안전센터", "우체국", "교회", "성당",
    "고등학교", "초등학교", "중학교", "보건환경연구원", "환경청",
    "생명공학연구원", "홈플러스", "트레이더스", "마트", "은행",
]

# "아파트"/"원룸"/"빌라"는 캠퍼스 밖 일반 주거 건물에 흔하지만, KAIST가 공식
# 운영하는 시설 이름에도 똑같이 들어감 — 예: "외국인교수아파트 (W11)"이 실제로
# 스킵되던 케이스가 있었음. 이 단어들이 걸렸다고 바로 제외하면 이런 진짜 KAIST
# 건물까지 놓치게 되므로, ref/코드 추출을 먼저 시도해보고 코드가 실제로 발견되면
# (= KAIST가 정식으로 번호를 매긴 자기 건물일 가능성이 높으므로) 제외하지 않는다.
# 코드가 끝까지 안 나오면 그때 캠퍼스 밖 건물로 간주해서 거른다.
_NON_KAIST_KEYWORDS_AMBIGUOUS = ["아파트", "원룸", "빌라"]

# OSM "ref" 태그가 비어있어도, 건물 이름 자체에 "(E7)", "(N6)" 처럼 코드가 괄호로
# 붙어있는 경우가 많음 (예: "산업경영학동(E2)", "홍&박 KI빌딩 (E4)"). 이걸 이름에서
# 뽑아낸다. 괄호가 여러 개면 마지막 것을 코드로 취급(관찰된 명명 규칙상 코드가
# 맨 뒤에 옴). 한밭대처럼 "(S3동)"으로 "동"이 코드 뒤에 붙는 학교도 있어서
# (2026-10-17, 3차 검증 준비 — docs/FIELD_SITES.md §4 한밭대 메모) 괄호를
# 닫기 전 "동"은 선택적으로 허용(그룹 1엔 코드만 캡처되게).
_CODE_IN_NAME_RE = re.compile(r"\(([ENSW]\d{1,2}(?:-\d+)?)동?\)")


def _resolve_building_code(tags: dict) -> tuple[str | None, str]:
    """
    (건물코드 또는 None, 코드를 알아낸 방법) 반환.
    방법: "ref" | "name" | None(코드 없음 — buildings.json에 저장 안 함)
    """
    name = tags.get("name") or ""
    name_en = tags.get("name:en") or ""

    if any(kw in name or kw in name_en for kw in _NON_KAIST_KEYWORDS_STRICT):
        return None, "excluded"

    if tags.get("ref"):
        return tags["ref"], "ref"

    matches = _CODE_IN_NAME_RE.findall(name) or _CODE_IN_NAME_RE.findall(name_en)
    if matches:
        return matches[-1], "name"

    # ref도 없고 이름 속 코드 패턴도 없는데, "아파트"/"원룸"/"빌라" 같은 애매한
    # 키워드까지 걸리면 그제서야 캠퍼스 밖 건물로 판단한다 (코드가 있었다면
    # 위에서 이미 "ref"/"name"으로 return 됐을 것이므로 여기까지 안 옴).
    if any(kw in name or kw in name_en for kw in _NON_KAIST_KEYWORDS_AMBIGUOUS):
        return None, "excluded"

    return None, "no_code"


def _load_aliases_overrides() -> dict:
    if BUILDING_ALIASES_JSON.exists() and BUILDING_ALIASES_JSON.stat().st_size > 0:
        with open(BUILDING_ALIASES_JSON, encoding="utf-8") as f:
            return json.load(f)
    return {}


def _apply_aliases_overrides(db: dict, verbose: bool = True) -> None:
    """
    building_aliases.json 내용을 db에 병합한다 (in-place).
      - 코드가 이미 db에 있으면: aliases를 합치고, name이 지정돼 있으면 표시 이름도 바꿈.
        "remove_aliases"에 적힌 값은 (OSM alt_name 등에서 자동으로 붙었더라도) 뺀다.
      - 코드가 db에 없고 "manual": true 이면: 새 건물로 추가 (OSM에 없는 신축 건물용).
      - 코드가 db에 없고 manual도 아니면: 오타일 가능성이 높으므로 경고만 하고 무시.
    """
    overrides = _load_aliases_overrides()
    for code, override in overrides.items():
        if code in db:
            entry = db[code]
            aliases = list(entry.get("aliases") or [])
            for alias in override.get("aliases", []):
                if alias not in aliases:
                    aliases.append(alias)
            # resolve_building()은 별칭이 정확히 일치하는 첫 건물을 돌려주는데, dict
            # 순회 순서가 OSM 응답 순서라 사실상 랜덤함 — "학생회관"처럼 두 건물이
            # 같은 OSM alt_name을 공유하면 어느 쪽이 걸릴지 안정적으로 보장이 안 됨
            # (2026-11-01, "장영신학생회관" 공지가 N12로 잘못 찍히던 버그 — 실제
            # 행사는 거의 다 N13-1에서 열림). 애매한 별칭은 한쪽에서 명시적으로 빼서
            # 아예 하나만 남게 한다.
            aliases = [a for a in aliases if a not in override.get("remove_aliases", [])]
            entry["aliases"] = aliases
            if override.get("name"):
                entry["name"] = override["name"]
            # 코드 재배정(건물 A → B, 2026-11-26 N13 "북측 운동장"→"태울관" 사례)
            # 땐 좌표도 override 값으로 갈아치워야 함 — 위 aliases/name 갱신만
            # 하면 OSM에서 받은 옛 건물 좌표가 그대로 남는다. overrides에 lat/lng가
            # 있으면 그게 새 건물의 진짜 좌표라는 뜻이므로 centroid·entrances·
            # osm_way_id를 전부 override 기준으로 덮어쓴다.
            if "lat" in override and "lng" in override:
                entry["centroid"] = {"lat": override["lat"], "lon": override["lng"]}
                entry["entrances"] = []
                entry["osm_way_id"] = override.get("osm_way_id")
        elif override.get("manual"):
            db[code] = {
                "name": override.get("name", code),
                "alt_name": None,
                "name_en": override.get("name_en"),
                "osm_way_id": override.get("osm_way_id"),
                "entrances": [],
                "centroid": {"lat": override["lat"], "lon": override["lng"]},
                "aliases": override.get("aliases", []),
                # "building"(정식 건물) | "amenity"(코드는 없지만 학생들이 실제로
                # 쓰는 카페/약국 등 편의시설) — skipped_buildings.json에서 찾은
                # 편의시설을 추가할 때 "category": "amenity"로 표시해두면 나중에
                # 지도 표시나 검색에서 정식 건물과 구분해서 다룰 수 있다.
                "category": override.get("category", "building"),
                "source": "manual_override",
            }
        elif verbose:
            print(f'[geocoder]   ⚠ building_aliases.json의 "{code}" 항목이 OSM 조회 결과에 없고 '
                  f'manual 표시도 없어서 무시함 (코드 오타인지 확인해볼 것)')


# ── Day 2: 건물 일괄 조회 (bbox 안 전체) ────────────────────────
def fetch_all_buildings(bbox: str | list[str] = KAIST_CAMPUS_BBOX, verbose: bool = True) -> dict:
    """
    KAIST 캠퍼스 bbox 안의 이름 있는 건물을 한 번에 조회해서 buildings.json 전체를 새로 만든다.

    bbox에 리스트를 주면 여러 구역(본원 + 문지캠퍼스 등)을 한 번에 합쳐서 처리한다
    (2026-11-01, 문지캠퍼스 추가 — 떨어진 두 구역이라 bbox 하나로 못 묶음). 전체
    buildings.json을 다시 쓰는 함수라, 본원만 다시 돌리고 싶다고 bbox를
    KAIST_CAMPUS_BBOX 하나로만 주면 문지캠퍼스 건물이 전부 날아간다 — 재생성할 땐
    항상 [KAIST_CAMPUS_BBOX, MUNJI_CAMPUS_BBOX]로 같이 줄 것.

    fetch_and_save()를 건물마다 반복하면 건물 1개당 Overpass 요청이 2번씩 나가서
    (find_building + get_entrances) 건물 수가 많아질수록 느려지고 요청 제한에도
    걸리기 쉬움. 이 함수는 딱 2번의 Overpass 요청으로 끝냄:

      ① way["building"]["name"] 전체 + geometry(polygon 꼭짓점 좌표들)
      ② bbox 안 entrance 노드 전체

    entrance 노드는 보통 건물 way의 꼭짓점 중 하나이기 때문에, ①에서 받은 geometry
    좌표와 ②에서 받은 entrance 노드 좌표를 소수점 6자리(~10cm) 오차로 매칭해서
    "이 entrance가 어느 건물 것인지"를 알아낸다. 매칭되는 entrance가 없는 건물은
    way geometry 전체 좌표의 평균을 centroid로 써서 fallback 좌표를 만든다.

    건물코드는 ref 태그 → 이름 속 "(E7)" 같은 패턴 순서로 시도하고, 둘 다 없거나
    KAIST가 아닌 것으로 보이면(_NON_KAIST_KEYWORDS) buildings.json에 아예 저장하지
    않는다 — WAY<id>로 임시 저장해서 수동 검토 목록을 만드는 대신, 코드가 없는
    건물은 처음부터 걸러서 캠퍼스 밖 건물이 섞이는 걸 막는 방식으로 바꿨다.
    """
    bboxes = [bbox] if isinstance(bbox, str) else bbox

    ways: list[dict] = []
    entrance_nodes: list[dict] = []
    for one_bbox in bboxes:
        ways_query = f"""
        [out:json][timeout:60][bbox:{one_bbox}];
        way["building"]["name"];
        out geom;
        """
        ways_resp = _overpass(ways_query)
        ways.extend(el for el in ways_resp.get("elements", []) if el.get("type") == "way")

        entrances_query = f"""
        [out:json][timeout:60][bbox:{one_bbox}];
        node["entrance"];
        out body;
        """
        entrances_resp = _overpass(entrances_query)
        entrance_nodes.extend(el for el in entrances_resp.get("elements", []) if el.get("type") == "node")

    EPS = 1e-6  # 위경도 소수점 6자리 ≈ 10cm 오차까지 같은 점으로 취급

    db: dict = {}
    collisions: list[str] = []
    skipped: list[dict] = []
    n_with_entrance = 0
    n_from_ref = 0
    n_from_name = 0

    for way in ways:
        tags = way.get("tags", {})
        name = tags.get("name")
        if not name:
            continue

        geometry = way.get("geometry") or []
        centroid = None
        if geometry:
            centroid = {
                "lat": sum(p["lat"] for p in geometry) / len(geometry),
                "lon": sum(p["lon"] for p in geometry) / len(geometry),
            }

        code, method = _resolve_building_code(tags)
        if code is None:
            # method는 "excluded"(_NON_KAIST_KEYWORDS에 걸림) 또는
            # "no_code"(ref도 없고 이름 속 코드 패턴도 없음) 둘 중 하나.
            # 둘 다 buildings.json에는 안 들어가지만, 수동 검토용으로
            # skipped_buildings.json에는 남겨서 나중에 확인할 수 있게 함.
            skipped.append({
                "name": name,
                "name_en": tags.get("name:en"),
                "reason": method,
                "osm_way_id": way["id"],
                "osm_url": f"https://www.openstreetmap.org/way/{way['id']}",
                "centroid": centroid,
            })
            continue
        if method == "ref":
            n_from_ref += 1
        elif method == "name":
            n_from_name += 1

        matched_entrances = []
        for node in entrance_nodes:
            for pt in geometry:
                if abs(pt["lat"] - node["lat"]) < EPS and abs(pt["lon"] - node["lon"]) < EPS:
                    matched_entrances.append({
                        "id": node["id"],
                        "type": node.get("tags", {}).get("entrance", "yes"),
                        "lat": node["lat"],
                        "lon": node["lon"],
                    })
                    break
        if matched_entrances:
            n_with_entrance += 1

        if code in db and db[code]["name"] != name:
            collisions.append(f'{code}: 기존 "{db[code]["name"]}" vs 새로 발견 "{name}" — 나중 것 무시, 기존 값 유지 '
                               f'(같은 건물을 두 이름으로 나눠 등록한 경우일 수 있음 — building_aliases.json에 별칭으로 추가할 것)')
            continue  # 먼저 찾은 걸 우선하고, 충돌은 나중에 수동으로 확인

        alt_name = tags.get("alt_name")
        if alt_name in _BAD_ALT_NAMES:
            alt_name = None  # "신축" 같은 공사시기 표시는 필드 자체를 비움
        aliases = [alt_name] if alt_name else []

        db[code] = {
            "name": name,
            "alt_name": alt_name,
            "name_en": tags.get("name:en"),
            "osm_way_id": way["id"],
            "entrances": matched_entrances,
            "centroid": centroid,
            "aliases": aliases,  # building_aliases.json으로 더 추가/보완 가능
            "category": "building",  # OSM에서 building=* 태그로 잡힌 것들이라 항상 "building"
        }

    _apply_aliases_overrides(db, verbose=verbose)

    BUILDINGS_JSON.parent.mkdir(parents=True, exist_ok=True)
    with open(BUILDINGS_JSON, "w", encoding="utf-8") as f:
        json.dump(db, f, ensure_ascii=False, indent=2)

    BUILDINGS_SKIPPED_JSON.parent.mkdir(parents=True, exist_ok=True)
    with open(BUILDINGS_SKIPPED_JSON, "w", encoding="utf-8") as f:
        json.dump(skipped, f, ensure_ascii=False, indent=2)

    if verbose:
        print(f"[geocoder] 건물 {len(db)}개 저장 완료 → {BUILDINGS_JSON}")
        print(f"[geocoder]   ref 태그로 코드 확인: {n_from_ref}개 / 이름에서 코드 추출: {n_from_name}개")
        print(f"[geocoder]   entrance 매칭됨: {n_with_entrance}개 (나머지는 centroid로 대체)")
        print(f"[geocoder]   코드 없음/KAIST 아님으로 판단해 저장 안 함: {len(skipped)}개 "
              f"→ {BUILDINGS_SKIPPED_JSON} 에서 확인 가능")
        if collisions:
            print(f"[geocoder]   ⚠ 코드 충돌 {len(collisions)}건 (수동 확인 필요):")
            for line in collisions:
                print(f"       - {line}")

    return db


def apply_aliases_only(verbose: bool = True) -> int:
    """
    buildings.json을 다시 받아오지(Overpass) 않고, 기존 buildings.json에
    building_aliases.json만 적용해서 다시 쓴다. aliases에 새로 추가한 manual
    건물을 Overpass 전체 재조회(`--all`) 없이 반영할 때 쓴다.
    반환값은 적용 후 건물 수.
    """
    db = _load_buildings_db()
    _apply_aliases_overrides(db, verbose=verbose)

    BUILDINGS_JSON.parent.mkdir(parents=True, exist_ok=True)
    with open(BUILDINGS_JSON, "w", encoding="utf-8") as f:
        json.dump(db, f, ensure_ascii=False, indent=2)

    if verbose:
        print(f"[geocoder] aliases 적용 완료, 건물 {len(db)}개 → {BUILDINGS_JSON}")

    return len(db)


# ── 내부 유틸 ─────────────────────────────────────────────────
def _overpass(query: str) -> dict:
    # 쿼리 자체가 "[timeout:60]"으로 서버에 60초를 요청하는데 HTTP timeout은
    # 15초로 더 짧게 잡혀 있어서, 서버가 정상 응답 중(그냥 60~90초 걸림)인데도
    # 클라이언트가 먼저 포기해 "엔드포인트 전부 실패"로 잘못 보고하는 문제가
    # 있었음(2026-11-01, 문지캠퍼스 bbox 추가 재생성 중 재현 — 직접 호출해보면
    # 90초 만에 200으로 정상 응답함). 쿼리 timeout과 맞춤.
    for url in [OVERPASS_URL, OVERPASS_MIRROR]:
        for attempt in range(3):
            try:
                resp = requests.get(url, params={"data": query}, headers=HEADERS, timeout=90)
                resp.raise_for_status()
                return resp.json()
            except requests.RequestException:
                if attempt < 2:
                    time.sleep(2 ** attempt)
    raise RuntimeError("모든 Overpass 엔드포인트 실패. 네트워크 연결을 확인하세요.")


if __name__ == "__main__":
    import sys

    if len(sys.argv) > 1 and sys.argv[1] == "--all":
        # 사용법: python -m core.geocoder --all
        fetch_all_buildings()
    elif len(sys.argv) > 1 and sys.argv[1] == "--apply-aliases":
        # 사용법: python -m core.geocoder --apply-aliases
        apply_aliases_only()
    else:
        # 사용법: python -m core.geocoder "건물이름"  (기본값: 창의학습관)
        name = sys.argv[1] if len(sys.argv) > 1 else "창의학습관"
        result = fetch_and_save(name)
        print(json.dumps(result, ensure_ascii=False, indent=2))
