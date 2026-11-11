@echo off
rem Wrapper for Windows Task Scheduler. The selected LLM provider may be Gemini
rem or the KVPN-only TS server; enrichment remains scheduled on this PC.
rem Paths are relative to this file (%~dp0) so it works under any account
rem or drive letter. ASCII-only comments on purpose: Korean text in a .bat
rem file can get misread by cmd.exe's codepage and break REM parsing
rem (reproduced 2026-10-13 - cmd tried to execute pieces of a Korean
rem comment as commands). See docs/OPERATOR_ONBOARDING.md for details.
cd /d "%~dp0.."
rem 2026-11-05: Task Scheduler has no battery-percentage condition, only an
rem on/off "disallow on battery" switch - that switch was skipping every run
rem whenever the laptop was unplugged (2026-11-04/05 incident, 23 missed
rem runs). Replaced with this 40%% floor check instead, task-level battery
rem restriction removed.
powershell -NoProfile -Command "Add-Type -AssemblyName System.Windows.Forms; $p = [System.Windows.Forms.SystemInformation]::PowerStatus; if ($p.PowerLineStatus -eq 'Offline' -and ($p.BatteryLifePercent * 100) -lt 40) { exit 1 } else { exit 0 }"
if errorlevel 1 (
  echo %date% %time% - skipped: on battery and below 40%% >> logs\enrich_categories.log
  exit /b 0
)
"%~dp0..\venv\Scripts\python.exe" -m scripts.enrich_categories >> logs\enrich_categories.log 2>&1
rem 2026-10-25: date/time post-hoc verification piggybacks on this same
rem scheduled task (same KVPN dependency, no need for a separate Task
rem Scheduler entry).
"%~dp0..\venv\Scripts\python.exe" -m scripts.verify_event_datetime >> logs\verify_event_datetime.log 2>&1
rem 2026-10-30: expires_at drift check (no LLM/KVPN needed, pure date math) -
rem piggybacks here for now, could move to GitHub Actions later.
"%~dp0..\venv\Scripts\python.exe" -m scripts.verify_marker_expiry >> logs\verify_marker_expiry.log 2>&1
rem 2026-11-09: building_code resolved but lat/lng missing (pin never shows) -
rem no LLM needed either, same reason as above.
"%~dp0..\venv\Scripts\python.exe" -m scripts.verify_marker_geocode >> logs\verify_marker_geocode.log 2>&1
rem 2026-11-11: regex found no time at all - LLM fills it in directly (PATCH),
rem unlike verify_event_datetime.py which only flags, never writes.
"%~dp0..\venv\Scripts\python.exe" -m scripts.fill_missing_time >> logs\fill_missing_time.log 2>&1
rem 2026-11-11: regex found no location at all but a poster image exists -
rem OCR it and retry location extraction, then a "gather here" last resort.
"%~dp0..\venv\Scripts\python.exe" -m scripts.fill_missing_location >> logs\fill_missing_location.log 2>&1
rem 2026-11-11: markers located outside Daejeon (no building_code match
rem possible by design) don't belong on this campus map - delete them.
"%~dp0..\venv\Scripts\python.exe" -m scripts.purge_non_daejeon >> logs\purge_non_daejeon.log 2>&1
