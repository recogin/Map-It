from selenium.webdriver.common.by import By
from selenium.webdriver.support.ui import WebDriverWait
from selenium.webdriver.support import expected_conditions as EC
import time
from datetime import datetime, timedelta

def get_this_week_dates():
    today = datetime.today()
    monday = today - timedelta(days=today.weekday())
    return [(monday + timedelta(days=i)).strftime("%Y-%m-%d") for i in range(7)]

def scrape_panel(driver, wait):
    """클릭 후 뜨는 패널에서 바로 추출"""
    info = {}
    try:
        wait.until(EC.presence_of_element_located((By.CSS_SELECTOR, ".dv-tbl-detail-info")))
        for dl in driver.find_elements(By.CSS_SELECTOR, ".dv-tbl-detail-info dl"):
            try:
                dt = dl.find_element(By.TAG_NAME, "dt").text.strip()
                dd = dl.find_element(By.TAG_NAME, "dd").text.strip()
                if "Period"   in dt: info["period"]   = dd
                elif "Location" in dt: info["location"] = dd
            except:
                continue
    except:
        pass

    try:
        info["body"] = driver.find_element(By.CSS_SELECTOR, "pre.pre-basic").text.strip()
    except:
        info["body"] = ""

    return info

def crawl_seminars(driver):
    wait = WebDriverWait(driver, 20)
    time.sleep(2)

    # 1) 더보기 클릭
    more_btn = wait.until(EC.presence_of_element_located(
        (By.CSS_SELECTOR, "a.btn-icon-more[href='/kaist/portal/board/ntc/23']")
    ))
    driver.execute_script("arguments[0].click();", more_btn)
    time.sleep(2)
    calendar_url = driver.current_url
    print("✅ 캘린더 진입:", calendar_url)

    this_week = get_this_week_dates()
    print(f"📅 이번 주: {this_week[0]} ~ {this_week[-1]}\n")

    results = []

    for date in this_week:
        driver.get(calendar_url)
        time.sleep(1.5)

        cell_els = driver.find_elements(By.CSS_SELECTOR, f"td.fc-daygrid-day[data-date='{date}']")
        if not cell_els:
            continue
        cell = cell_els[0]

        has_more = bool(cell.find_elements(By.CSS_SELECTOR, "a.fc-daygrid-more-link"))

        if has_more:
            driver.execute_script("arguments[0].click();",
                cell.find_element(By.CSS_SELECTOR, "a.fc-daygrid-more-link"))
            time.sleep(1)
            count    = len(driver.find_elements(By.CSS_SELECTOR, ".fc-popover a.fc-event.fc-event-start"))
            selector = ".fc-popover a.fc-event.fc-event-start"
        else:
            count    = len(cell.find_elements(By.CSS_SELECTOR, "a.fc-event.fc-event-start"))
            selector = f"td.fc-daygrid-day[data-date='{date}'] a.fc-event.fc-event-start"
        if count == 0:
            continue

        for i in range(count):
            # 매번 캘린더로 돌아와 요소 새로 찾기 (stale 방지)
            driver.get(calendar_url)
            time.sleep(1.5)

            if has_more:
                cell = driver.find_element(By.CSS_SELECTOR, f"td.fc-daygrid-day[data-date='{date}']")
                driver.execute_script("arguments[0].click();",
                    cell.find_element(By.CSS_SELECTOR, "a.fc-daygrid-more-link"))
                time.sleep(1)

            ev    = driver.find_elements(By.CSS_SELECTOR, selector)[i]
            title = ev.get_attribute("title") or ev.text.strip()
            try:
                time_text = ev.find_element(By.CSS_SELECTOR, ".fc-event-time").text.strip()
            except:
                time_text = "N/A"

            # 클릭 → 패널 뜸 → 바로 스크래핑
            driver.execute_script("arguments[0].click();", ev)
            info          = scrape_panel(driver, wait)
            info["date"]  = date
            info["time"]  = time_text
            info["title"] = title
            results.append(info)
            print(f"✅ [{date} {time_text}] {title}")

    # 요일 매핑
    day_names = ["월", "화", "수", "목", "금", "토", "일"]

    # 날짜별 그룹핑
    from collections import defaultdict
    grouped = defaultdict(list)
    for r in results:
        grouped[r["date"]].append(r)

    # 마크다운 생성
    lines = ["# 이번 주 세미나/행사\n"]
    for date in sorted(grouped.keys()):
        weekday = datetime.strptime(date, "%Y-%m-%d").weekday()
        lines.append(f"## {date} ({day_names[weekday]})\n")
        for r in grouped[date]:
            lines.append(f"### {r.get('title', 'N/A')}")
            lines.append(f"- **시간**: {r.get('time', 'N/A')}")
            lines.append(f"- **기간**: {r.get('period', 'N/A')}")
            lines.append(f"- **장소**: {r.get('location', 'N/A')}")
            if r.get("body"):
                lines.append(f"- **내용**:\n{r['body'][:200]}...")
            lines.append("")

    md_path = "weekly_events.md"
    with open(md_path, "w", encoding="utf-8") as f:
        f.write("\n".join(lines))
    print(f"✅ 저장 완료: {md_path}")

    return results