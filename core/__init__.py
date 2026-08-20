"""
core/__init__.py

Windows 콘솔(cmd/PowerShell)의 기본 인코딩이 cp949(한글)라서, 이모지가 섞인
print()가 UnicodeEncodeError로 통째로 죽는 경우가 있었다(예: core/crawler.py의
SSO 로그인 안내, core/geocoder.py의 건물 수집 요약). core는 api/scripts 양쪽의
공통 진입점이라 여기서 한 번만 UTF-8로 맞춰두면 어디서 실행하든 안전하다.
"""

import sys

if sys.platform == "win32":
    sys.stdout.reconfigure(encoding="utf-8")
    sys.stderr.reconfigure(encoding="utf-8")
