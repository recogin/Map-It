#!/usr/bin/env bash
# Claude Code SessionStart 훅 — 주간 백업(scripts/backup_local.sh) 알림.
# Codespace는 꺼져 있으면 cron이 안 돌아서, 시간 예약 대신 세션 시작 때 확인한다.
# 알림 조건(KST): 오늘이 수요일인데 오늘 백업 안 함, 또는 마지막 백업 후 7일 이상.
# 등록: .claude/settings.json → hooks.SessionStart → "bash scripts/backup_reminder.sh"
set -euo pipefail
cd "$(git -C "$(dirname "$0")" rev-parse --show-toplevel)"

STAMP_FILE="logs/.last_backup"   # backup_local.sh가 YYYY-MM-DD(KST)로 기록
today="$(TZ=Asia/Seoul date +%F)"
dow="$(TZ=Asia/Seoul date +%u)"   # 3 = 수요일
last="$(cat "$STAMP_FILE" 2>/dev/null || true)"

if [ -n "$last" ]; then
  days=$(( ( $(date -d "$today" +%s) - $(date -d "$last" +%s) ) / 86400 ))
else
  days=9999
fi

reason=""
if [ "$dow" = 3 ] && [ "$last" != "$today" ]; then
  reason="오늘은 수요일 백업 날"
elif [ "$days" -ge 7 ]; then
  reason="마지막 백업 ${last:-없음} (${days}일 전)"
fi
[ -z "$reason" ] && exit 0

msg="💾 주간 백업 필요 — ${reason}. 'bash scripts/backup_local.sh' 실행 후 루트의 mapit-backup-*.zip 다운로드."
printf '{"systemMessage":"%s","hookSpecificOutput":{"hookEventName":"SessionStart","additionalContext":"%s 사용자에게 첫 응답에서 이 알림을 한 줄로 전달할 것."}}\n' "$msg" "$msg"
