#!/usr/bin/env bash
# 测试 Gitee 作为自动更新下载源的匿名可用性与下载完整性。
#   bash scripts/test-gitee-update.sh prepare
#   bash scripts/test-gitee-update.sh check <owner> <repo> [tag=test-1] [branch=master]
set -u
DIR="${GITEE_TEST_DIR:-$(cd "$(dirname "$0")/../.." && pwd)/gitee-update-test}"
UA_BROWSER="Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15"

sha() {
  if command -v shasum >/dev/null 2>&1; then
    shasum -a 256 "$1" | awk '{print $1}'
  else
    sha256sum "$1" | awk '{print $1}'
  fi
}

prepare() {
  mkdir -p "$DIR"
  cat >"$DIR/latest.json" <<EOF
{
  "version": "0.0.1",
  "notes": "Gitee update probe",
  "pub_date": "$(date -u +%Y-%m-%dT%H:%M:%SZ)",
  "platforms": {}
}
EOF
  head -c 10485760 /dev/urandom >"$DIR/bigtest.bin"
  echo "测试文件生成完毕：$DIR"
}

check_one() {
  local label=$1 url=$2 want_file=$3
  local tmp err code
  tmp="$(mktemp)"
  err="$(mktemp)"
  code=$(curl -sS -L --connect-timeout 15 --max-time 180 -o "$tmp" -w '%{http_code}' -A "$UA_BROWSER" "$url" 2>"$err" || echo "000")
  if [ "$code" = "200" ] && [ -f "$want_file" ] && [ "$(sha "$tmp")" = "$(sha "$want_file")" ]; then
    echo "  [OK] $label -> HTTP 200 (sha256 match)"
  else
    echo "  [FAIL] $label -> HTTP $code $(tr '\n' ' ' < "$err")"
  fi
  rm -f "$tmp" "$err"
}

case "${1:-}" in
  prepare)
    prepare
    ;;
  check)
    OWNER="${2:?需要 Gitee 用户名}"
    REPO="${3:-window-snow-releases}"
    TAG="${4:-test-1}"
    BRANCH="${5:-master}"
    check_one "raw latest.json" "https://gitee.com/$OWNER/$REPO/raw/$BRANCH/latest.json" "$DIR/latest.json"
    if [ -f "$DIR/bigtest.bin" ]; then
      check_one "release bigtest.bin" "https://gitee.com/$OWNER/$REPO/releases/download/$TAG/bigtest.bin" "$DIR/bigtest.bin"
    fi
    ;;
  *)
    echo "用法："
    echo "  bash scripts/test-gitee-update.sh prepare"
    echo "  bash scripts/test-gitee-update.sh check <owner> <repo> [tag] [branch]"
    exit 1
    ;;
esac
