def do_login():
    from selenium import webdriver
    from selenium.webdriver.chrome.service import Service
    from selenium.webdriver.common.by import By
    from selenium.webdriver.support.ui import WebDriverWait
    from selenium.webdriver.support import expected_conditions as EC
    from webdriver_manager.chrome import ChromeDriverManager

    KAIST_ID = "REDACTED"

    driver = webdriver.Chrome(service=Service(ChromeDriverManager().install()))
    wait = WebDriverWait(driver, 20)

    # 1) 포털 로딩
    driver.get("https://portal.kaist.ac.kr")

    # 2) 로그인 버튼 클릭
    wait.until(EC.element_to_be_clickable((By.ID, "btn-sso-login"))).click()

    # 3) 아이디 입력
    wait.until(EC.presence_of_element_located((By.ID, "login_id_mfa"))).send_keys(KAIST_ID)

    # 제출 버튼 클릭 (수정됨)
    driver.find_element(By.CLASS_NAME, "btn_login").click()

    # 4) 인증 번호 수집 후 cmd 출력
    print("\n⏳ 인증 번호 대기 중...")
    wait.until(EC.presence_of_element_located((By.CLASS_NAME, "nember_wrap")))

    spans = driver.find_elements(By.CSS_SELECTOR, ".nember_wrap span")
    auth_number = "".join([s.text for s in spans])
    print(f"\n📱 핸드폰에서 이 번호를 선택하세요 → 【 {auth_number} 】\n")

    # 5) 핸드폰 승인 대기 → 로그인 완료 감지
    print("⏳ 핸드폰 승인 대기 중...")
    wait.until(EC.url_changes("https://portal.kaist.ac.kr"))
    print("✅ 로그인 성공!")

    # 6) '새로운 환경 로그인 알림' 창 → 등록 안함 클릭
    try:
        no_register = wait.until(EC.element_to_be_clickable((By.CSS_SELECTOR, "a.btn_basic.btn_easy.bg_dgray.mt5")))
        no_register.click()
        print("✅ 등록 안함 클릭 완료")
    except:
        print("ℹ️ 등록 알림 창 없음 — 건너뜀")
    
    return driver  # ← 이 줄 추가