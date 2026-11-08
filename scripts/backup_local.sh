#!/usr/bin/env bash
# Back up git-ignored local-only files (CLAUDE.md files, internal docs, .env,
# markers.db, Claude Code auto-memory) into one zip.
# Codespaces are deleted after 30 days of inactivity, and these files are not in git,
# so run this regularly and download the zip (Explorer > right-click > Download).
#
# Usage: bash scripts/backup_local.sh [output.zip]
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"

out="${1:-mapit-backup-$(TZ=Asia/Seoul date +%Y%m%d).zip}"
rm -f "$out"

# Every ignored file, minus rebuildable/heavy dirs and previous backups.
# -a: some names (copied from Windows) are CP949 bytes, not UTF-8; without it grep
# treats the stream as binary and silently drops every path after the first one.
# ponytail: list comes from .gitignore, so new private docs are picked up automatically.
git ls-files --others --ignored --exclude-standard -z \
  | grep -azvE '(^|/)(venv|node_modules|__pycache__|\.pytest_cache|\.wrangler|dist)/|^mapit-backup-.*\.zip$' \
  | xargs -0 zip -q "$out"

# Claude Code auto-memory lives outside the repo.
mem="$HOME/.claude/projects/-workspaces-Map-It/memory"
if [ -d "$mem" ]; then
  (cd "$mem/.." && zip -qr "$OLDPWD/$out" memory)
fi

echo "$out ($(du -h "$out" | cut -f1))"

# 마지막 백업 날짜 기록 — scripts/backup_reminder.sh(SessionStart 훅)가 읽음.
mkdir -p logs && TZ=Asia/Seoul date +%F > logs/.last_backup
