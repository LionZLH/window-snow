#!/usr/bin/env bash
# 通过 Gitee OpenAPI 初始化/校验 window-snow-releases 公开镜像仓库并验证匿名下载。
#   bash scripts/gitee-api-setup.sh [仓库名，默认 window-snow-releases] [标签，默认 test-1]
# 私人令牌从 万物皆可vibecode/gitee-update-test/.token 读取，不会打印出来。

set -u
HERE="$(cd "$(dirname "$0")" && pwd)"
DIR="${GITEE_TEST_DIR:-$(cd "$HERE/../.." && pwd)/gitee-update-test}"
REPO="${1:-window-snow-releases}"
TAG="${2:-test-1}"
API="https://gitee.com/api/v5"
TOKEN_FILE="$DIR/.token"

if [ ! -s "$TOKEN_FILE" ]; then
  echo "找不到令牌文件：$TOKEN_FILE"
  exit 1
fi
TOKEN="$(tr -d ' \r\n' <"$TOKEN_FILE")"
for f in latest.json bigtest.bin; do
  if [ ! -f "$DIR/$f" ]; then
    echo "缺少测试文件 $DIR/$f，请先运行：bash scripts/test-gitee-update.sh prepare"
    exit 1
  fi
done

redact() { sed "s/$TOKEN/***/g"; }
json_str() { printf '%s' "$BODY" | grep -o "\"$1\":\"[^\"]*\"" | head -1 | cut -d'"' -f4; }
json_raw() { printf '%s' "$BODY" | grep -oE "\"$1\":(true|false|null|[0-9]+)" | head -1 | cut -d: -f2; }

call() {
  local method=$1 path=$2 out
  shift 2
  if [ "$method" = GET ]; then
    out=$(curl -sS --max-time 300 -G -w '\n%{http_code}' --data-urlencode "access_token=$TOKEN" "$@" "$API$path" 2>&1)
  else
    out=$(curl -sS --max-time 300 -X "$method" -w '\n%{http_code}' "$@" "$API$path" 2>&1)
  fi
  CODE=${out##*$'\n'}
  BODY=${out%$'\n'*}
  printf '   %-6s %s -> HTTP %s\n' "$method" "$path" "$CODE"
  case "$CODE" in
    2??) ;;
    *) printf '   %s\n' "$(printf '%s' "$BODY" | head -c 500 | redact)" ;;
  esac
}

echo "时间：$(date '+%Y-%m-%d %H:%M:%S %z')"
echo
echo "-- 1. 验证令牌身份"
call GET /user
if [ "${CODE:0:1}" != 2 ]; then
  echo "令牌无效或缺少 projects 权限"
  exit 1
fi
OWNER=$(json_str login)
echo "   账号：$OWNER"

echo "-- 2. 仓库 $OWNER/$REPO"
call GET "/repos/$OWNER/$REPO"
if [ "$CODE" = 404 ]; then
  call POST /user/repos \
    --data-urlencode "access_token=$TOKEN" \
    --data-urlencode "name=$REPO" \
    --data-urlencode "description=窗边四季（WindowSnow）发行版与自动更新下载源" \
    -d "private=false" -d "auto_init=true" -d "has_issues=false" -d "has_wiki=false"
  [ "${CODE:0:1}" = 2 ] || exit 1
  call GET "/repos/$OWNER/$REPO"
fi
BRANCH=$(json_str default_branch)
BRANCH=${BRANCH:-master}
echo "   默认分支：$BRANCH    private=$(json_raw private) public=$(json_raw public)"

echo "-- 3. 上传测试 latest.json 到根目录"
CONTENT=$(base64 <"$DIR/latest.json" | tr -d '\n')
call GET "/repos/$OWNER/$REPO/contents/latest.json" --data-urlencode "ref=$BRANCH"
SHA=""
[ "${CODE:0:1}" = 2 ] && SHA=$(json_str sha)
if [ -n "$SHA" ]; then
  call PUT "/repos/$OWNER/$REPO/contents/latest.json" \
    --data-urlencode "access_token=$TOKEN" \
    --data-urlencode "content=$CONTENT" \
    --data-urlencode "sha=$SHA" \
    --data-urlencode "branch=$BRANCH" \
    --data-urlencode "message=test: update latest.json"
else
  call POST "/repos/$OWNER/$REPO/contents/latest.json" \
    --data-urlencode "access_token=$TOKEN" \
    --data-urlencode "content=$CONTENT" \
    --data-urlencode "branch=$BRANCH" \
    --data-urlencode "message=test: add latest.json"
fi

echo "-- 4. 匿名可达性检查"
bash "$HERE/test-gitee-update.sh" check "$OWNER" "$REPO" "$TAG" "$BRANCH"
