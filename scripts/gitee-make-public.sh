#!/usr/bin/env bash
# 将 Gitee 发行版仓库设为公开（使用 API 新建的仓库默认可能是私有）。
#   bash scripts/gitee-make-public.sh [仓库名，默认 window-snow-releases]
set -u
HERE="$(cd "$(dirname "$0")" && pwd)"
DIR="${GITEE_TEST_DIR:-$(cd "$HERE/../.." && pwd)/gitee-update-test}"
REPO="${1:-window-snow-releases}"
API="https://gitee.com/api/v5"
TOKEN="$(tr -d ' \r\n' <"$DIR/.token")"
redact() { sed "s/$TOKEN/***/g"; }

OWNER=$(curl -sS -G --data-urlencode "access_token=$TOKEN" "$API/user" | grep -o '"login":"[^"]*"' | head -1 | cut -d'"' -f4)
echo "账号：$OWNER"

curl -sS -X PATCH -w '\nHTTP %{http_code}\n' \
  --data-urlencode "access_token=$TOKEN" --data-urlencode "name=$REPO" -d "private=false" \
  "$API/repos/$OWNER/$REPO" | grep -oE '"(private|public|internal|message)":("[^"]*"|true|false)|^HTTP [0-9]+' | redact

for u in "https://gitee.com/$OWNER/$REPO" "https://gitee.com/$OWNER/$REPO/raw/master/latest.json"; do
  curl -sS -o /dev/null -w "%{http_code}  $u\n" --max-time 20 "$u"
done
