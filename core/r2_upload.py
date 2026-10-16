"""
core/r2_upload.py
Map-It — Dooray/메일 첨부 포스터 이미지를 Cloudflare R2에 업로드 (2026-10-16)

Gmail 첨부는 메일함 안에만 있는 비공개 파일이라, 지도에 공개 URL로 보여주려면
어딘가에 올려야 함 — 사용자 결정으로 Cloudflare R2(이미 Workers+D1로 Cloudflare
생태계라 그대로 추가, 무료 티어 월 10GB 저장+무제한 egress — Cloudflare Images와
달리 egress 비용 없음).

R2는 S3 호환 API라 deploy/worker 쪽 바인딩 없이 이 모듈이 boto3로 직접 올린다
(scripts/ingest_dooray.py에서만 쓰는 자동화 전용 경로라 Worker를 거칠 이유가 없음).

.env (버킷은 Cloudflare 대시보드에서 한 번만 만들면 됨 — R2 > Create bucket,
Settings에서 Public access 켜거나 커스텀 도메인 연결):
  R2_ACCOUNT_ID        Cloudflare 계정 ID
  R2_ACCESS_KEY_ID     R2 API 토큰(S3 호환) access key
  R2_SECRET_ACCESS_KEY
  R2_BUCKET_NAME       예: mapit-posters
  R2_PUBLIC_BASE_URL   버킷 공개 접근 도메인(r2.dev 서브도메인 또는 커스텀 도메인,
                       마지막 "/" 없이) — 업로드 후 이 값 + 객체 키로 공개 URL을 만듦.
"""

import hashlib
import os

import boto3

_EXT_BY_CONTENT_TYPE = {"image/jpeg": "jpg", "image/png": "png", "image/gif": "gif", "image/webp": "webp"}


def _r2_client():
    return boto3.client(
        "s3",
        endpoint_url=f"https://{os.environ['R2_ACCOUNT_ID']}.r2.cloudflarestorage.com",
        aws_access_key_id=os.environ["R2_ACCESS_KEY_ID"],
        aws_secret_access_key=os.environ["R2_SECRET_ACCESS_KEY"],
        region_name="auto",
    )


def upload_poster_image(data: bytes, content_type: str, natural_key: str) -> str:
    """
    이미지 바이트를 R2에 올리고 공개 URL을 반환한다.

    객체 키는 natural_key(마커 중복 방지 키 — source_url 또는 title+date 해시,
    scripts/push_to_d1.py의 _natural_key()와 같은 개념)를 그대로 해시해서 쓴다 —
    같은 공지를 재처리해도 같은 경로에 덮어써져서 R2에 중복이 안 쌓인다.
    """
    ext = _EXT_BY_CONTENT_TYPE.get(content_type, "jpg")
    key = f"posters/{hashlib.sha256(natural_key.encode('utf-8')).hexdigest()}.{ext}"
    _r2_client().put_object(
        Bucket=os.environ["R2_BUCKET_NAME"],
        Key=key,
        Body=data,
        ContentType=content_type,
    )
    base = os.environ["R2_PUBLIC_BASE_URL"].rstrip("/")
    return f"{base}/{key}"
