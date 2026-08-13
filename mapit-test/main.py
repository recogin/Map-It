from login import do_login
from crawl import crawl_seminars
from fetch_notices import fetch_this_week, save_markdown, save_json
#from parse import parse_events

# ── 날짜 설정 ────────────────────────────────────────────────────
# [테스트 모드] 학기 중 특정 날짜 지정 → 해당 주(월~일)가 대상
# [운영 모드]   None 으로 바꾸면 실행일 기준 이번 주 자동 계산
TEST_TARGET_DATE = "2026-04-14"
# ────────────────────────────────────────────────────────────────

driver = do_login()
crawl_seminars(driver, TEST_TARGET_DATE)
driver.quit()

candidates = fetch_this_week(target_date=TEST_TARGET_DATE)
save_markdown(candidates, target_date=TEST_TARGET_DATE)
save_json(candidates)

#parse_events()
