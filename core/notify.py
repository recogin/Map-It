"""
core/notify.py
Map-It — Slack 알림 공용 헬퍼

SLACK_WEBHOOK_URL이 있으면 보내고, 없으면 조용히 건너뛴다(로컬 개발 중엔
보통 비어 있음 — scripts/process_submissions.py의 이메일 알림과 같은 관례).
호출부 흐름을 막으면 안 되는 부가 기능이라 실패해도 예외를 삼킨다.

원래 core/crawler.py에만 있던 걸(2026-10-01, 포털 로그인 2단계 인증 번호
전송용) 분리함 — 2026-10-02, 마커 미생성 사유 알림(ingest_* 스크립트)에서도
같은 걸 쓰게 되면서 공유 모듈이 필요해짐.
"""

import os

import requests


def notify_slack(message: str) -> None:
    webhook = os.getenv("SLACK_WEBHOOK_URL")
    if not webhook:
        return
    try:
        requests.post(webhook, json={"text": message}, timeout=10)
    except Exception:
        pass
