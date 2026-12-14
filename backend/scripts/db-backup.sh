#!/usr/bin/env bash
# Phase 0 / BL-02：改表或跑破坏性验证前先做可恢复备份。
#
# 用法：
#   DB_PASSWORD=xxx ./scripts/db-backup.sh
#   DB_NAME=anxineat_test ./scripts/db-backup.sh
#
# 输出：backend/backups/backup_<db>_<timestamp>.sql（默认权限 600）
set -euo pipefail

DB_HOST="${DB_HOST:-127.0.0.1}"
DB_PORT="${DB_PORT:-3306}"
DB_NAME="${DB_NAME:-anxineat}"
DB_USERNAME="${DB_USERNAME:-root}"
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
BACKUP_DIR="${BACKUP_DIR:-${SCRIPT_DIR}/../backups}"

mkdir -p "$BACKUP_DIR"
OUT="${BACKUP_DIR}/backup_${DB_NAME}_$(date +%Y%m%d_%H%M%S).sql"

# 使用 MYSQL_PWD 避免密码出现在进程参数中。
export MYSQL_PWD="${DB_PASSWORD:-}"

echo "[db-backup] host=${DB_HOST}:${DB_PORT} db=${DB_NAME} user=${DB_USERNAME}"
mysqldump \
  --host="$DB_HOST" \
  --port="$DB_PORT" \
  --user="$DB_USERNAME" \
  --default-character-set=utf8mb4 \
  --single-transaction \
  --routines \
  --triggers \
  --databases "$DB_NAME" > "$OUT"

chmod 600 "$OUT"
echo "[db-backup] 完成：$OUT"
echo "[db-backup] 备份含手机号/openid，仅保存在本地，不要提交到 Git。"
