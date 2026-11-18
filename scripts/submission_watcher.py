"""Poll and process user submissions while this Windows computer is logged in."""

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
LOG_PATH = REPO_ROOT / "logs" / "submission_watcher.log"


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
        while True:
            try:
                with redirect_stdout(log), redirect_stderr(log):
                    process_once(worker_url, secret)
            except Exception:
                traceback.print_exc(file=log)
            time.sleep(POLL_SECONDS)


if __name__ == "__main__":
    main()
