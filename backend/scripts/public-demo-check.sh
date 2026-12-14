#!/usr/bin/env bash
# Phase 1 / P0-05：公网演示最小暴露面自检。
#
# 用法：
#   ./scripts/public-demo-check.sh https://demo.example.com
#
# 期望（public profile + 推荐 Nginx 配置）：
#   /admin/index.html          401/403/404（不可直接打开）
#   /api/admin/login           401/403/404（Nginx 或应用层拒绝）
#   /api/admin/configs         401/403/404
#   /api/pay/mock/callback     403/404（默认关闭）
#   /api/pay/wechat/notify     403/404（未启用真实支付）
#   /api/config/client         不返回 devMode / payChannel
#   陌生 Origin 预检           不返回 Access-Control-Allow-Origin
#   /api/health                200
set -uo pipefail

BASE_URL="${1:-}"
if [ -z "$BASE_URL" ]; then
  echo "用法：$0 https://demo.example.com" >&2
  exit 2
fi
BASE_URL="${BASE_URL%/}"

FAIL=0

status_of() {
  curl -k -sS -o /dev/null -w '%{http_code}' --max-time 10 "$@" || echo "000"
}

expect_not_2xx() {
  local label="$1"; shift
  local code
  code="$(status_of "$@")"
  if [ "$code" -ge 200 ] 2>/dev/null && [ "$code" -lt 300 ]; then
    echo "[FAIL] ${label} 返回 ${code}（公网不应可达）"
    FAIL=1
  else
    echo "[PASS] ${label} 返回 ${code}"
  fi
}

echo "=== 公网演示暴露面检查：${BASE_URL} ==="

expect_not_2xx "GET /admin/index.html" "${BASE_URL}/admin/index.html"
expect_not_2xx "POST /api/admin/login" -X POST -H 'Content-Type: application/json' -d '{"username":"admin","password":"x"}' "${BASE_URL}/api/admin/login"
expect_not_2xx "GET /api/admin/configs" "${BASE_URL}/api/admin/configs"
expect_not_2xx "POST /api/pay/mock/callback" -X POST -H 'Content-Type: application/json' -d '{"payNo":"x","result":"SUCCESS"}' "${BASE_URL}/api/pay/mock/callback"
expect_not_2xx "POST /api/pay/wechat/notify" -X POST -H 'Content-Type: application/json' -d '{}' "${BASE_URL}/api/pay/wechat/notify"

CLIENT_JSON="$(curl -k -sS --max-time 10 "${BASE_URL}/api/config/client" || true)"
if echo "$CLIENT_JSON" | grep -Eq '"devMode"|"payChannel"'; then
  echo "[FAIL] /api/config/client 泄露 devMode/payChannel"
  FAIL=1
else
  echo "[PASS] /api/config/client 未泄露 devMode/payChannel"
fi

CORS_HEADERS="$(curl -k -sS -D - -o /dev/null --max-time 10 \
  -X OPTIONS \
  -H 'Origin: https://evil.example' \
  -H 'Access-Control-Request-Method: POST' \
  "${BASE_URL}/api/order" || true)"
if echo "$CORS_HEADERS" | grep -qi '^access-control-allow-origin:'; then
  echo "[FAIL] 陌生 Origin 预检返回 Access-Control-Allow-Origin"
  FAIL=1
else
  echo "[PASS] 陌生 Origin 预检未返回允许头"
fi

HEALTH_CODE="$(status_of "${BASE_URL}/api/health")"
if [ "$HEALTH_CODE" = "200" ]; then
  echo "[PASS] GET /api/health 返回 200"
else
  echo "[FAIL] GET /api/health 返回 ${HEALTH_CODE}"
  FAIL=1
fi

echo
if [ "$FAIL" -ne 0 ]; then
  echo "自检未通过：请检查 SPRING_PROFILES_ACTIVE=public、Nginx 只反代 /api/、以及环境变量。"
  exit 1
fi
echo "自检通过。"
