#!/usr/bin/env bash
# 启动后端 jar，并自动加载 backend/.env.local 中的环境变量（OSS 密钥等）。
# 用法：cd backend && ./run.sh
cd "$(dirname "$0")" || exit 1

if [ -f .env.local ]; then
  set -a
  # shellcheck disable=SC1091
  . ./.env.local
  set +a
  echo "[run.sh] 已加载 .env.local"
else
  echo "[run.sh] 未找到 .env.local，使用默认配置（OSS 将不可用）"
fi

exec java -jar target/anxineat-backend.jar "$@"
