#!/usr/bin/env bash
# Phase 0 / BL-02：恢复 mysqldump 备份。
#
# 安全约束：默认只允许恢复到名称以 _test 结尾的库，避免误覆盖演示库。
#   DB_NAME=anxineat_test ./scripts/db-restore.sh backups/backup_anxineat_test_xxx.sql
# 确需恢复演示库时显式确认：
#   ALLOW_NON_TEST=1 DB_NAME=anxineat ./scripts/db-restore.sh backups/xxx.sql
set -euo pipefail

if [ $# -lt 1 ]; then
  echo "用法：DB_NAME=<库名> $0 <backup.sql>" >&2
  exit 1
fi
BACKUP_FILE="$1"
DB_HOST="${DB_HOST:-127.0.0.1}"
DB_PORT="${DB_PORT:-3306}"
DB_NAME="${DB_NAME:-anxineat}"
DB_USERNAME="${DB_USERNAME:-root}"

if [ ! -f "$BACKUP_FILE" ]; then
  echo "[db-restore] 备份文件不存在：$BACKUP_FILE" >&2
  exit 1
fi

case "$DB_NAME" in
  *_test) ;;
  *)
    if [ "${ALLOW_NON_TEST:-0}" != "1" ]; then
      echo "[db-restore] 拒绝恢复到非测试库 ${DB_NAME}。" >&2
      echo "[db-restore] 如确认要覆盖，请设置 ALLOW_NON_TEST=1。" >&2
      exit 1
    fi
    ;;
esac

# mysqldump --databases 的备份内含 CREATE DATABASE/USE，库名以备份文件为准。
echo "[db-restore] host=${DB_HOST}:${DB_PORT} user=${DB_USERNAME} file=${BACKUP_FILE}"
export MYSQL_PWD="${DB_PASSWORD:-}"
mysql \
  --host="$DB_HOST" \
  --port="$DB_PORT" \
  --user="$DB_USERNAME" \
  --default-character-set=utf8mb4 < "$BACKUP_FILE"

echo "[db-restore] 完成。请用 scripts/db-baseline.sh 核对表数量与健康检查。"
