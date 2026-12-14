#!/usr/bin/env bash
# 启动后端 jar，并自动加载 backend/.env.local 中的环境变量（数据库/JWT/OSS 等）。
#
# 运行模式（与 BL-01 对应）：
#   本地模式（默认）：SERVER_ADDRESS=127.0.0.1，SPRING_PROFILES_ACTIVE=local
#   局域网模式：    SERVER_ADDRESS=0.0.0.0，手机与电脑同一 WiFi，后台仍只在本机开
#   公网演示模式：  SERVER_ADDRESS=127.0.0.1 + SPRING_PROFILES_ACTIVE=public，只由 Nginx 反代 /api/**
#
# 用法：cd backend && ./run.sh
set -euo pipefail
cd "$(dirname "$0")" || exit 1

if [ -f .env.local ]; then
  set -a
  # shellcheck disable=SC1091
  . ./.env.local
  set +a
  echo "[run.sh] 已加载 .env.local"
else
  echo "[run.sh] 未找到 .env.local，使用环境变量与 profile 默认值"
fi

# 忘记指定 profile 时默认 local；公网部署必须显式 public。
: "${SPRING_PROFILES_ACTIVE:=local}"
export SPRING_PROFILES_ACTIVE

if [ ! -f target/anxineat-backend.jar ]; then
  echo "[run.sh] 未找到 target/anxineat-backend.jar，请先执行：./mvn.sh -DskipTests package" >&2
  exit 1
fi

echo "[run.sh] profile=${SPRING_PROFILES_ACTIVE} server.address=${SERVER_ADDRESS:-127.0.0.1}"
# shellcheck disable=SC2086
exec java ${JAVA_OPTS:-} -jar target/anxineat-backend.jar "$@"
