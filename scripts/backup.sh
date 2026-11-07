#!/usr/bin/env bash
# 立刻備份一次（設了物件儲存就上傳，否則寫到 BACKUP_DIR）。用法：./scripts/backup.sh
# 日常不用跑這支，server 每天 BACKUP_HOUR 點會自動備份。
set -euo pipefail
cd "$(dirname "$0")/.."
exec docker compose exec -T web node scripts/backup.mjs
