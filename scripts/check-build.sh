#!/usr/bin/env bash
# 本地检查编译环境与前后端构建
#   bash scripts/check-build.sh
cd "$(dirname "$0")/.." || exit 1
LOG="$PWD/build-check.log"
: >"$LOG"

step() {
  echo
  echo "===== $1 ====="
}

{
  echo "时间：$(date '+%Y-%m-%d %H:%M:%S %z')"

  step "工具链版本"
  rustc --version 2>&1
  cargo --version 2>&1
  node --version 2>&1
  npm --version 2>&1

  step "1. cargo check (default)"
  (cd src-tauri && cargo check --color never 2>&1)
  echo "退出码：$?"

  step "2. cargo check --features updater"
  (cd src-tauri && cargo check --features updater --color never 2>&1)
  echo "退出码：$?"

  step "3. npm run build"
  npm run build 2>&1
  echo "退出码：$?"
} >>"$LOG" 2>&1

echo "编译检查完成，日志保存在：$LOG"
