#!/usr/bin/env bash
# Phase 0 / BL-02：记录一次干净基线（表数量 + 数据库连通性 + /api/health）。
#
# 用法：
#   DB_PASSWORD=xxx ./scripts/db-baseline.sh
#   BASE_URL=http://127.0.0.1:8080 DB_NAME=anxineat_test ./scripts/db-baseline.sh
set -euo pipefail

DB_HOST="${DB_HOST:-127.0.0.1}"
DB_PORT="${DB_PORT:-3306}"
DB_NAME="${DB_NAME:-anxineat}"
DB_USERNAME="${DB_USERNAME:-root}"
BASE_URL="${BASE_URL:-http://127.0.0.1:8080}"
EXPECTED_TABLES="${EXPECTED_TABLES:-37}"

export MYSQL_PWD="${DB_PASSWORD:-}"

echo "=== 基线信息 ==="
echo "时间：$(date '+%Y-%m-%d %H:%M:%S %z')"
echo "数据库：${DB_HOST}:${DB_PORT}/${DB_NAME}"
echo "后端：${BASE_URL}"

TABLE_COUNT="$(mysql \
  --host="$DB_HOST" --port="$DB_PORT" --user="$DB_USERNAME" -N -B \
  -e "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema='${DB_NAME}'")"
echo "表数量：${TABLE_COUNT}（期望 ${EXPECTED_TABLES}）"

if [ "$TABLE_COUNT" != "$EXPECTED_TABLES" ]; then
  echo "[db-baseline] 表数量与基线不一致，请检查 schema/seed/enhancement/marketing_activity 是否按顺序执行。" >&2
  exit 1
fi

echo -n "/api/health："
curl -fsS --max-time 5 "${BASE_URL}/api/health"
echo
echo "[db-baseline] 基线检查通过。"
