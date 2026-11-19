"""Poll and process user submissions while this Windows computer is logged in."""

import ctypes
import os
import time
import traceback
from contextlib import redirect_stderr, redirect_stdout
from pathlib import Path

from dotenv import load_dotenv

from scripts.process_submissions import process_once

REPO_ROOT = Path(__file__).parent.parent
load_dotenv(REPO_ROOT / ".env")

POLL_SECONDS = 10
LOW_BATTERY_SKIP_PERCENT = 40
LOG_PATH = REPO_ROOT / "logs" / "submission_watcher.log"


class _SystemPowerStatus(ctypes.Structure):
    _fields_ = [
        ("ac_line_status", ctypes.c_ubyte),
        ("battery_flag", ctypes.c_ubyte),
        ("battery_life_percent", ctypes.c_ubyte),
        ("system_status_flag", ctypes.c_ubyte),
        ("battery_life_time", ctypes.c_uint32),
        ("battery_full_life_time", ctypes.c_uint32),
    ]


_windll = getattr(ctypes, "WinDLL", None)
if _windll is not None:
    _kernel32 = _windll("kernel32", use_last_error=True)
    _get_system_power_status = _kernel32.GetSystemPowerStatus
    _get_system_power_status.argtypes = [ctypes.POINTER(_SystemPowerStatus)]
    _get_system_power_status.restype = ctypes.c_int
else:
    _get_system_power_status = None


def _is_below_battery_threshold(ac_line_status: int, battery_percent: int) -> bool:
    return ac_line_status == 0 and battery_percent < LOW_BATTERY_SKIP_PERCENT


def should_skip_for_low_battery() -> bool:
    if _get_system_power_status is None:
        return False

    status = _SystemPowerStatus()
    if not _get_system_power_status(ctypes.byref(status)):
        raise ctypes.WinError(ctypes.get_last_error())

    return _is_below_battery_threshold(status.ac_line_status, status.battery_life_percent)


def main() -> None:
    LOG_PATH.parent.mkdir(parents=True, exist_ok=True)
    with LOG_PATH.open("a", encoding="utf-8", buffering=1) as log:
        print(f"제보 폴러 시작: {POLL_SECONDS}초 간격", file=log)
        worker_url = os.getenv("MAPIT_WORKER_URL")
        secret = os.getenv("MAPIT_INGEST_SECRET")
        if not worker_url or not secret:
            message = "MAPIT_WORKER_URL / MAPIT_INGEST_SECRET 가 .env에 필요합니다."
            print(message, file=log)
            raise RuntimeError(message)
        battery_paused = False
        while True:
            try:
                if should_skip_for_low_battery():
                    if not battery_paused:
                        print("배터리 40% 미만·전원 미연결: 제보 처리를 일시 중지합니다.", file=log)
                    battery_paused = True
                else:
                    if battery_paused:
                        print("배터리 조건 해제: 제보 처리를 재개합니다.", file=log)
                    battery_paused = False
                    with redirect_stdout(log), redirect_stderr(log):
                        process_once(worker_url, secret, claim_limit=1, enrich=True)
            except Exception:
                traceback.print_exc(file=log)
            time.sleep(POLL_SECONDS)


if __name__ == "__main__":
    main()
