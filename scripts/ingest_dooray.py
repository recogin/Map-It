"""
scripts/ingest_dooray.py
Map-It — Dooray 메일 → Gmail 프리페치 (이슈 #14)

Dooray 계정 단위 "메일전달"(설정 > 메일 > 메일전달, 조건 없이 전체 전달)로
Map-It 전용 Gmail 계정에 모든 Dooray 메일이 쌓인다. Gmail 필터가 행사성
메일만 걸러 라벨 `dooray`를 붙이고 받은편지함을 건너뛰게 해두면(설계는
docs/IMPLEMENTATION.md §4-9-1), 이 스크립트는 그 라벨이 붙고 아직 처리 안 된
메일만 가져와 기존 core.extractor.extract_events() 파이프라인에 태운다.

ingest_public_boards.py와 같은 패턴 — 본문 정리·추출·저장(ingest_mail_candidates)을
IMAP 접속에서 분리해서 IMAP 없이 단위 테스트할 수 있게 한다.

환경변수 (.env):
  GMAIL_USER          Map-It 전용 Gmail 주소
  GMAIL_APP_PASSWORD  Gmail 앱 비밀번호 (2단계 인증 켠 뒤 발급)

실행 (레포 루트에서, venv 활성화 상태로):
  python -m scripts.ingest_dooray
"""

import email
import html
import imaplib
import os
import re
from email.header import decode_header
from email.message import Message

from bs4 import BeautifulSoup
from dotenv import load_dotenv

from core.extractor import extract_events
from core.regex_utils import is_map_worthy
from core.telemetry import record_extraction
from core.ttl_manager import save_event

load_dotenv()

IMAP_HOST = "imap.gmail.com"
IMAP_PORT = 993
# X-GM-RAW는 Gmail 확장 검색 문법 — 라벨 mapit이 붙었고 아직 mapit-done도
# mapit-failed도 안 붙은 메일만 찾는다. 상태를 따로 저장하지 않고 라벨 자체를
# 처리 여부 마커로 쓴다(ingest_public_boards.py의 DB 기반 중복 방지와 다른
# 지점). mapit-failed만 빼먹으면 추출 실패한 메일을 매번 재시도하게 된다
# (2026-09-30, 실행 후 라벨 카운트 확인하다 발견·수정).
SEARCH_QUERY = 'X-GM-RAW "label:mapit -label:mapit-done -label:mapit-failed"'
# Gmail 필터의 "받은편지함 건너뛰기"가 매칭 메일을 INBOX 밖(전체보관함)으로
# 옮기므로 INBOX가 아니라 전체보관함을 선택해야 한다. 폴더명이 한국어 등
# 로케일별로 Modified UTF-7로 인코딩돼 있어(예: "전체보관함") 고정 문자열로
# 못 쓰고, IMAP 표준 \\All 특수 플래그로 찾는다(RFC 6154, 로케일 무관).

_SUBJECT_PREFIX_RE = re.compile(r"^(fwd?:|회신:|답장:|\[dooray\])\s*", re.IGNORECASE)
_QUOTE_LINE_RE = re.compile(r"^>.*$", re.MULTILINE)
# Gmail 자체 수동 전달은 "Forwarded message", Dooray 웹메일 "전달" 버튼은
# "Original Message" 스타일(From/Sent/To/Subject 헤더가 줄바꿈 없이 한 줄로
# 뭉쳐 나옴, HTML→텍스트 변환 과정에서 그렇게 됨)을 씀 — 2026-09-30, 이 헤더의
# Sent: 날짜가 실제 행사 날짜로 잘못 추출되는 버그를 보고 추가.
_FORWARD_HEADER_RE = re.compile(
    r"-{2,}\s*(forwarded message|original message|전달된 메시지|원본 메시지|원본 메일)\s*-{2,}.*?(?=\n\n|\Z)",
    re.IGNORECASE | re.DOTALL,
)


def _decode_header_value(value: str) -> str:
    parts = decode_header(value or "")
    return "".join(
        part.decode(enc or "utf-8", errors="replace") if isinstance(part, bytes) else part
        for part, enc in parts
    )


def _extract_body(msg: Message) -> str:
    """text/plain을 우선 쓰고, 없으면 text/html을 텍스트로 변환한다."""
    plain, html_body = None, None
    parts = msg.walk() if msg.is_multipart() else [msg]

    for part in parts:
        if part.is_multipart() or part.get_content_disposition() == "attachment":
            continue
        charset = part.get_content_charset() or "utf-8"
        payload = part.get_payload(decode=True)
        if payload is None:
            continue
        text = payload.decode(charset, errors="replace")
        if part.get_content_type() == "text/plain" and plain is None:
            plain = text
        elif part.get_content_type() == "text/html" and html_body is None:
            html_body = text

    # text/plain 파트를 HTML에서 기계적으로 만든 메일은 "&nbsp;"같은 엔티티를
    # 디코딩 안 하고 그대로 남겨두는 경우가 있다 — 그러면 "2026년&nbsp;10월"
    # 처럼 숫자 사이에 실제 공백이 아니라 6글자 리터럴이 끼어서 날짜 정규식이
    # 못 잡는다(2026-09-30, PIM반도체설계연구센터 세미나 메일에서 발견 — 시각/
    # 건물코드는 콜론·괄호로 안 끊겨서 정상 추출됐는데 날짜만 실패했음). html
    # 파트는 BeautifulSoup이 이미 엔티티를 풀어주지만, 순수 텍스트에 unescape를
    # 걸어도 원래 엔티티가 없으면 그대로라 안전하다.
    if plain:
        return html.unescape(plain)
    if html_body:
        return BeautifulSoup(html_body, "html.parser").get_text("\n")
    return ""


def clean_body(body: str) -> str:
    """포워딩 헤더·인용 답장을 걷어내고 빈 줄을 정리한다."""
    body = _FORWARD_HEADER_RE.sub("", body)
    body = _QUOTE_LINE_RE.sub("", body)

    cleaned_lines = []
    prev_blank = False
    for line in body.splitlines():
        line = line.rstrip()
        if line == "":
            if prev_blank:
                continue
            prev_blank = True
        else:
            prev_blank = False
        cleaned_lines.append(line)
    return "\n".join(cleaned_lines).strip()


def clean_subject(subject: str) -> str:
    """Fwd:/회신: 같은 제목 접두어를 반복 제거한다."""
    prev = None
    while prev != subject:
        prev = subject
        subject = _SUBJECT_PREFIX_RE.sub("", subject).strip()
    return subject


def parse_message(raw: bytes) -> dict:
    """RFC822 원본 바이트를 {"subject", "body"}로 파싱한다. IMAP 없이 테스트 가능."""
    msg = email.message_from_bytes(raw)
    subject = clean_subject(_decode_header_value(msg.get("Subject", "")))
    body = clean_body(_extract_body(msg))
    return {"subject": subject, "body": body}


def ingest_mail_candidates(candidates: list[dict]) -> dict:
    """
    parse_message()가 만든 결과 리스트를 받아 추출 → 저장까지 실행하고,
    {"total": N, "saved": N, "failed": [subject, ...]} 요약을 반환한다.

    IMAP 없이 이 함수만 따로 단위 테스트할 수 있게 main()에서 분리함
    (ingest_public_boards.ingest_board_candidates()와 같은 패턴).
    """
    saved_ids = []
    failed = []

    for item in candidates:
        subject = item.get("subject") or "제목 미상"
        text = f"{subject}\n{item.get('body', '')}"
        # 공개 게시판 크롤러와 같은 1차 필터 — Gmail 필터를 통과한 뉴스레터·행정 공지 거름.
        if not is_map_worthy(text):
            failed.append(subject)
            record_extraction("ingest_dooray", text, [], error="not map-worthy")
            continue

        events = extract_events(text)

        if not events:
            failed.append(subject)
            record_extraction("ingest_dooray", text, [], error="no events extracted")
            continue

        item_ids = []
        for event in events:
            event.id = save_event(event)
            item_ids.append(event.id)
        saved_ids.extend(item_ids)
        record_extraction("ingest_dooray", text, events, saved_ids=item_ids)

    return {"total": len(candidates), "saved": len(saved_ids), "failed": failed}


def _select_all_mail(imap: imaplib.IMAP4_SSL) -> None:
    """RFC 6154 \\All 플래그로 전체보관함을 찾아 선택한다(로케일 무관)."""
    _, folders = imap.list()
    for entry in folders:
        if rb"\All" in entry:
            folder = entry.split(b' "/" ')[-1].strip()
            imap.select(folder)
            return
    raise RuntimeError("전체보관함(All Mail) 폴더를 못 찾았습니다.")


def process_mailbox(imap: imaplib.IMAP4_SSL) -> dict:
    """
    이미 로그인된 imap 연결로 라벨 mapit 메일을 찾아 처리하고 완료 라벨을 붙인다.
    ingest_mail_candidates()의 반환값을 그대로 돌려준다.

    imap 접속(login/select)을 main()에서 분리해서, 가짜 imap 객체로도 테스트할
    수 있게 함 — search()/fetch()는 시퀀스 번호를 쓰지만 라벨을 붙이는 STORE는
    UID 커맨드라, 뒤에서 그 시퀀스 번호를 UID인 것처럼 넘기면 라벨이 아무 데도
    안 붙는 버그가 있었다(2026-09-30, mapit-done이 전혀 안 쌓여서 발견). 그래서
    처음부터 uid 커맨드로 통일해서 같은 값을 끝까지 쓴다.
    """
    _select_all_mail(imap)
    _, data = imap.uid("search", None, SEARCH_QUERY)
    uids = data[0].split()

    candidates = []
    for uid in uids:
        _, msg_data = imap.uid("fetch", uid, "(RFC822)")
        candidates.append(parse_message(msg_data[0][1]))

    print(f"신규 메일 {len(candidates)}건을 찾았습니다. 마커로 변환 중...")
    summary = ingest_mail_candidates(candidates)

    failed_subjects = set(summary["failed"])
    for uid, item in zip(uids, candidates):
        label = "mapit-failed" if item["subject"] in failed_subjects else "mapit-done"
        imap.uid("STORE", uid, "+X-GM-LABELS", f"({label})")

    return summary


def main() -> None:
    user = os.environ["GMAIL_USER"]
    password = os.environ["GMAIL_APP_PASSWORD"]

    print("Dooray 포워딩 메일(Gmail 라벨 mapit)을 수집합니다...")
    with imaplib.IMAP4_SSL(IMAP_HOST, IMAP_PORT) as imap:
        imap.login(user, password)
        summary = process_mailbox(imap)

    print(f"\n완료: {summary['saved']}/{summary['total']}건 저장됨.")
    if summary["failed"]:
        print(f"추출 실패 ({len(summary['failed'])}건, 마커가 만들어지지 않음):")
        for subject in summary["failed"]:
            print(f"  - {subject}")


if __name__ == "__main__":
    main()
