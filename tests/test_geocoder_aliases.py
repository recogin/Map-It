"""
tests/test_geocoder_aliases.py
core/geocoder.py의 _apply_aliases_overrides() 좌표 갱신 회귀 테스트(2026-12-02).
N13 "북측 운동장"→"태울관" 재배정 때 이름만 바뀌고 centroid는 안 바뀌던 버그.
"""

import json

import core.geocoder as geocoder


def test_existing_code_centroid_updates_when_override_has_lat_lng(monkeypatch):
    monkeypatch.setattr(
        geocoder,
        "_load_aliases_overrides",
        lambda: {
            "N13": {
                "manual": True,
                "name": "태울관 (N13)",
                "osm_way_id": None,
                "lat": 36.373,
                "lng": 127.3598,
                "aliases": ["태울관"],
            }
        },
    )
    db = {
        "N13": {
            "name": "북측 운동장",
            "centroid": {"lat": 1.0, "lon": 2.0},
            "entrances": [{"lat": 1.0, "lon": 2.0}],
            "osm_way_id": "WAY999",
            "aliases": [],
        }
    }

    geocoder._apply_aliases_overrides(db, verbose=False)

    assert db["N13"]["name"] == "태울관 (N13)"
    assert db["N13"]["centroid"] == {"lat": 36.373, "lon": 127.3598}
    assert db["N13"]["entrances"] == []
    assert db["N13"]["osm_way_id"] is None


def test_existing_code_without_lat_lng_override_keeps_centroid(monkeypatch):
    monkeypatch.setattr(
        geocoder,
        "_load_aliases_overrides",
        lambda: {"N3": {"aliases": ["스포츠컴플렉스"]}},
    )
    db = {
        "N3": {
            "name": "N3",
            "centroid": {"lat": 1.0, "lon": 2.0},
            "entrances": [{"lat": 1.0, "lon": 2.0}],
            "osm_way_id": "WAY1",
            "aliases": [],
        }
    }

    geocoder._apply_aliases_overrides(db, verbose=False)

    assert db["N3"]["centroid"] == {"lat": 1.0, "lon": 2.0}
    assert db["N3"]["entrances"] == [{"lat": 1.0, "lon": 2.0}]


def test_apply_aliases_only_adds_manual_building_without_touching_others(monkeypatch, tmp_path):
    buildings_json = tmp_path / "buildings.json"
    aliases_json = tmp_path / "building_aliases.json"
    buildings_json.write_text(
        json.dumps({"E3": {"name": "E3", "centroid": {"lat": 1.0, "lon": 2.0}, "aliases": []}}),
        encoding="utf-8",
    )
    aliases_json.write_text(
        json.dumps({"W14": {"manual": True, "name": "W14 테스트", "lat": 36.1, "lng": 127.1}}),
        encoding="utf-8",
    )
    monkeypatch.setattr(geocoder, "BUILDINGS_JSON", buildings_json)
    monkeypatch.setattr(geocoder, "BUILDING_ALIASES_JSON", aliases_json)

    before = json.loads(buildings_json.read_text(encoding="utf-8"))["E3"]
    count = geocoder.apply_aliases_only(verbose=False)

    db = json.loads(buildings_json.read_text(encoding="utf-8"))
    assert "W14" in db
    assert db["E3"] == before
    assert count == 2
