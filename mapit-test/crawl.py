from selenium.webdriver.common.by import By
from selenium.webdriver.support.ui import WebDriverWait
from selenium.webdriver.support import expected_conditions as EC
import time
from datetime import datetime, timedelta

def get_this_week_dates():
    today = datetime.today()
    monday = today - timedelta(days=today.weekday())
    return [(monday + timedelta(days=i)).strftime("%Y-%m-%d") for i in range(7)]

def scrape_detail(driver, wait):
    """상세 페이지에서 정보 추출 (배너 우선, 없으면 본문 보완)"""
    info = {}

    # 배너 (3-1) 에서 추출
    try:
        dls = driver.find_elements(By.CSS_SELECTOR, ".dv-tbl-detail-header dl")
        for dl in dls:
            dt = dl.find_element(By.TAG_NAME, "dt").text.strip()
            dd = dl.find_element(By.TAG_NAME, "dd").text.strip()
            if "Period" in dt:
                info["period"] = dd
            elif "Location" in dt:
                info["location"] = dd
    except:
        pass

    # 본문 (3-2) 에서 추출 — location 없을 때 보완용
    try:
        body = driver.find_element(By.CSS_SELECTOR, "pre.pre-basic")
        info["body"] = body.text.strip()
    except:
        info["body"] = ""

    return info

def crawl_seminars(driver):
    wait = WebDriverWait(driver, 20)
    time.sleep(2)

    # 1) 세미나/행사 더보기 클릭
    more_btn = wait.until(EC.presence_of_element_located(
        (By.CSS_SELECTOR, "a.btn-icon-more[href='/kaist/portal/board/ntc/23']")
    ))
    driver.execute_script("arguments[0].click();", more_btn)
    time.sleep(2)
    calendar_url = driver.current_url
    print("✅ 캘린더 페이지 진입:", calendar_url)

    # 2) 이번 주 날짜 목록
    this_week = get_this_week_dates()
    print(f"📅 이번 주: {this_week[0]} ~ {this_week[-1]}\n")

    # 3) Phase 1 — 이번 주 이벤트 URL 수집
    event_urls = []  # [(date, title, url), ...]

    for date in this_week:
        driver.get(calendar_url)
        time.sleep(1.5)

        day_cell = driver.find_elements(By.CSS_SELECTOR, f"td.fc-daygrid-day[data-date='{date}']")
        if not day_cell:
            continue

        # 이벤트 개수만 먼저 파악
        cell = day_cell[0]
        has_more = bool(cell.find_elements(By.CSS_SELECTOR, "a.fc-daygrid-more-link"))

        if has_more:
            driver.execute_script("arguments[0].click();",
                cell.find_element(By.CSS_SELECTOR, "a.fc-daygrid-more-link"))
            time.sleep(1)
            count = len(driver.find_elements(By.CSS_SELECTOR, ".fc-popover a.fc-event"))
            selector = ".fc-popover a.fc-event"
        else:
            count = len(cell.find_elements(By.CSS_SELECTOR, "a.fc-event"))
            selector = f"td.fc-daygrid-day[data-date='{date}'] a.fc-event"

        # 인덱스로 매번 새로 찾기 (stale 방지)
        for i in range(count):
            driver.get(calendar_url)
            time.sleep(1.5)

            if has_more:
                cell = driver.find_element(By.CSS_SELECTOR, f"td.fc-daygrid-day[data-date='{date}']")
                driver.execute_script("arguments[0].click();",
                    cell.find_element(By.CSS_SELECTOR, "a.fc-daygrid-more-link"))
                time.sleep(1)

            ev = driver.find_elements(By.CSS_SELECTOR, selector)[i]
            title = ev.get_attribute("title") or ev.text.strip()
            driver.execute_script("arguments[0].click();", ev)
            time.sleep(1.5)
            event_urls.append((date, title, driver.current_url))
            print(f"  🔗 [{date}] {title}")

    print(f"\n📋 총 {len(event_urls)}개 행사 발견\n")

    # 4) Phase 2 — 각 URL 방문하여 상세 정보 수집
    results = []
    for date, title, url in event_urls:
        driver.get(url)
        time.sleep(1.5)
        info = scrape_detail(driver, wait)
        info["date"] = date
        info["title"] = title
        results.append(info)
        print(f"✅ 수집 완료: [{date}] {title}")

    # 5) 결과 출력
    print("\n" + "=" * 60)
    print("📅 이번 주 세미나/행사 목록")
    print("=" * 60)

    for r in results:
        print(f"\n📌 {r.get('title', 'N/A')}")
        print(f"   날짜   : {r.get('date', 'N/A')}")
        print(f"   기간   : {r.get('period', 'N/A')}")
        print(f"   장소   : {r.get('location', '정보 없음')}")
        if not r.get("location") and r.get("body"):
            print(f"   본문미리보기: {r['body'][:80]}...")
        print("-" * 40)

    return results