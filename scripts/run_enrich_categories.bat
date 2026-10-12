@echo off
rem Windows 작업 스케줄러용 래퍼(2026-10-12) — scripts/enrich_categories.py가
rem KVPN 전용 TS 서버를 호출해야 해서 GitHub Actions가 아니라 이 PC에서
rem 주기 실행해야 함. 콘솔 창 없이(스케줄러 "Run whether user is logged on
rem or not" 옵션) 돌 때도 작업 디렉터리/venv가 고정되도록 cd+전체 경로 사용.
rem 경로는 이 파일 위치 기준 상대경로(%%~dp0)라 계정/드라이브가 달라도 그대로
rem 동작함 — 보안 점검(2026-10-12)에서 개인 경로 하드코딩 지적받아 고침.
cd /d "%~dp0.."
"%~dp0..\venv\Scripts\python.exe" -m scripts.enrich_categories >> logs\enrich_categories.log 2>&1
