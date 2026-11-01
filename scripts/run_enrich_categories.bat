@echo off
rem Wrapper for Windows Task Scheduler. enrich_categories.py must call the
rem KVPN-only TS server, so it runs on this PC instead of GitHub Actions.
rem Paths are relative to this file (%~dp0) so it works under any account
rem or drive letter. ASCII-only comments on purpose: Korean text in a .bat
rem file can get misread by cmd.exe's codepage and break REM parsing
rem (reproduced 2026-10-13 - cmd tried to execute pieces of a Korean
rem comment as commands). See docs/OPERATOR_ONBOARDING.md for details.
cd /d "%~dp0.."
"%~dp0..\venv\Scripts\python.exe" -m scripts.enrich_categories >> logs\enrich_categories.log 2>&1
rem 2026-10-25: date/time post-hoc verification piggybacks on this same
rem scheduled task (same KVPN dependency, no need for a separate Task
rem Scheduler entry).
"%~dp0..\venv\Scripts\python.exe" -m scripts.verify_event_datetime >> logs\verify_event_datetime.log 2>&1
rem 2026-10-30: expires_at drift check (no LLM/KVPN needed, pure date math) -
rem piggybacks here for now, could move to GitHub Actions later.
"%~dp0..\venv\Scripts\python.exe" -m scripts.verify_marker_expiry >> logs\verify_marker_expiry.log 2>&1
