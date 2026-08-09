# mapit-test/ — 초기 실험 스크립트 (참고용)

이 폴더의 스크립트들은 Day 1 리팩터링을 통해 `core/` 패키지로 통합되었습니다.
앞으로 실제 개발은 `core/` 아래에서 진행하고, 이 폴더는 원본 실험 코드 및
샘플 데이터(`parsed_weekly_events.json` 등) 참고용으로 남겨둡니다.

| 원본 파일 | 이전된 위치 |
|---|---|
| `fetch_notices.py` | `core/crawler.py` (공개 API 크롤러) + `core/regex_utils.py` |
| `login.py` | `core/crawler.py` (`login_and_get_driver`) |
| `crawl.py` | `core/crawler.py` (`crawl_portal_seminars`) |
| `osm_fetcher.py` | `core/geocoder.py` |
| `parse.py` | `core/extractor_claude.py` (+ `core/schema.py`) |
