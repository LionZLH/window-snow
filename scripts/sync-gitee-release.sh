#!/usr/bin/env bash
# 本地兜底脚本：将指定 GitHub Release 镜像同步至 Gitee
# 用法：bash scripts/sync-gitee-release.sh <TAG> [GITEE_TOKEN]
# 例如：bash scripts/sync-gitee-release.sh v0.2.0

set -euo pipefail

TAG="${1:-}"
if [ -z "$TAG" ]; then
  echo "用法：bash scripts/sync-gitee-release.sh <TAG> [GITEE_TOKEN]"
  echo "例如：bash scripts/sync-gitee-release.sh v0.2.0"
  exit 1
fi

TOKEN="${2:-${GITEE_TOKEN:-}}"
HERE="$(cd "$(dirname "$0")" && pwd)"
TOKEN_FILE="$(cd "$HERE/../.." && pwd)/gitee-update-test/.token"

if [ -z "$TOKEN" ] && [ -s "$TOKEN_FILE" ]; then
  TOKEN="$(tr -d ' \r\n' < "$TOKEN_FILE")"
fi

if [ -z "$TOKEN" ]; then
  echo "找不到 Gitee 令牌。请在命令行传入、设置 GITEE_TOKEN 环境变量，或存入 $TOKEN_FILE"
  exit 1
fi

DETECTED_GH="$(git -C "$HERE/.." remote get-url origin 2>/dev/null | sed -E 's#^(git@github\.com:|https://github\.com/)##; s#\.git$##' || true)"
GH_REPO="${GITHUB_REPOSITORY:-${DETECTED_GH:-LionZLH/window-snow}}"
OWNER="${GITEE_OWNER:-EvanWorks}"
REPO="${GITEE_REPO:-window-snow-releases}"
API="https://gitee.com/api/v5"

TMP_DIR=$(mktemp -d -t windowsnow-sync-XXXXXX)
trap 'rm -rf "$TMP_DIR"' EXIT

echo "== 1. 验证 Gitee 令牌身份"
USER_INFO=$(curl -sS -G --data-urlencode "access_token=$TOKEN" "$API/user")
LOGIN=$(echo "$USER_INFO" | grep -o '"login":"[^"]*"' | head -1 | cut -d'"' -f4)
if [ -z "$LOGIN" ]; then
  echo "令牌无效或网络失败"
  exit 1
fi
echo "   已登录 Gitee: $LOGIN"
if [ "$LOGIN" != "$OWNER" ]; then
  echo "   提示: 当前登录用户为 $LOGIN，目标仓库所属人为 $OWNER"
fi

echo "== 2. 下载 GitHub Release ($GH_REPO @ $TAG) 产物"
gh release download "$TAG" --dir "$TMP_DIR" --repo "$GH_REPO"

echo "== 3. 改写 latest.json 为 Gitee 下载链接"
if [ ! -f "$TMP_DIR/latest.json" ]; then
  echo "未在 Release 附件中找到 latest.json"
  exit 1
fi

sed -E "s#https://github.com/[^/]+/[^/]+/releases/(latest/download|download/[^/]+)/#https://gitee.com/$OWNER/$REPO/releases/download/$TAG/#g" "$TMP_DIR/latest.json" > "$TMP_DIR/latest.gitee.json"
mv "$TMP_DIR/latest.gitee.json" "$TMP_DIR/latest.json"

echo "== 4. 检查/创建 Gitee 发行版"
REPO_INFO=$(curl -sS -G --data-urlencode "access_token=$TOKEN" "$API/repos/$OWNER/$REPO" || true)
DEFAULT_BRANCH=$(echo "$REPO_INFO" | grep -o '"default_branch":"[^"]*"' | head -1 | cut -d'"' -f4 || true)
TARGET_BRANCH="${DEFAULT_BRANCH:-master}"
echo "   Gitee 目标分支: $TARGET_BRANCH"

RELEASE_INFO=$(curl -sS -G --data-urlencode "access_token=$TOKEN" "$API/repos/$OWNER/$REPO/releases/tags/$TAG" || true)
RELEASE_ID=$(echo "$RELEASE_INFO" | grep -o '"id":[0-9]*' | head -1 | cut -d: -f2 || true)

if [ -z "$RELEASE_ID" ]; then
  echo "   创建 Release $TAG (target_commitish: $TARGET_BRANCH)..."
  CREATE_RES=$(curl -sS -X POST "$API/repos/$OWNER/$REPO/releases" \
    -d "access_token=$TOKEN" \
    -d "tag_name=$TAG" \
    -d "target_commitish=$TARGET_BRANCH" \
    -d "name=窗边四季 $TAG" \
    -d "body=窗边四季 $TAG 国内镜像下载源" \
    -d "prerelease=false")
  RELEASE_ID=$(echo "$CREATE_RES" | grep -o '"id":[0-9]*' | head -1 | cut -d: -f2 || true)
  if [ -z "$RELEASE_ID" ]; then
    echo "创建 Gitee Release 失败: $CREATE_RES" >&2
    exit 1
  fi
  echo "   创建成功，ID: $RELEASE_ID"
else
  echo "   已存在，ID: $RELEASE_ID"
fi

echo "== 5. 上传附件到 Gitee Release"
EXISTING_ATTACH=$(curl -sS -G --data-urlencode "access_token=$TOKEN" -d "per_page=100" "$API/repos/$OWNER/$REPO/releases/$RELEASE_ID/attach_files" || echo "[]")
for f in "$TMP_DIR"/*; do
  [ -f "$f" ] || continue
  fname=$(basename "$f")
  OLD_ID=$(EXISTING_JSON="$EXISTING_ATTACH" TARGET_NAME="$fname" node -e '
    try {
      const list = JSON.parse(process.env.EXISTING_JSON || "[]");
      const hit = Array.isArray(list) && list.find((x) => x && x.name === process.env.TARGET_NAME);
      if (hit && hit.id) process.stdout.write(String(hit.id));
    } catch {}
  ')
  if [ -n "$OLD_ID" ]; then
    curl -sS -X DELETE "$API/repos/$OWNER/$REPO/releases/$RELEASE_ID/attach_files/$OLD_ID" \
      -G --data-urlencode "access_token=$TOKEN" -o /dev/null || true
  fi
  printf "   上传: %-45s " "$fname"
  CODE=$(curl -sS -X POST "$API/repos/$OWNER/$REPO/releases/$RELEASE_ID/attach_files" \
    -F "access_token=$TOKEN" \
    -F "file=@$f" \
    -o /tmp/gitee_upload_local.resp -w "%{http_code}")
  if [ "$CODE" -lt 200 ] || [ "$CODE" -ge 300 ]; then
    echo "HTTP $CODE [failed]"
    cat /tmp/gitee_upload_local.resp >&2
    echo "" >&2
    exit 1
  fi
  echo "HTTP $CODE [ok]"
done

echo "== 6. 更新仓库根目录 latest.json (raw $TARGET_BRANCH 兜底源)"
CONTENT_B64=$(base64 -w 0 < "$TMP_DIR/latest.json" 2>/dev/null || base64 < "$TMP_DIR/latest.json" | tr -d '\n')
FILE_INFO=$(curl -sS -G --data-urlencode "access_token=$TOKEN" --data-urlencode "ref=$TARGET_BRANCH" "$API/repos/$OWNER/$REPO/contents/latest.json" || true)
FILE_SHA=$(echo "$FILE_INFO" | grep -o '"sha":"[^"]*"' | head -1 | cut -d'"' -f4 || true)

if [ -n "$FILE_SHA" ]; then
  CODE=$(curl -sS -X PUT "$API/repos/$OWNER/$REPO/contents/latest.json" \
    -d "access_token=$TOKEN" \
    -d "branch=$TARGET_BRANCH" \
    -d "content=$CONTENT_B64" \
    -d "sha=$FILE_SHA" \
    -d "message=release: update latest.json for $TAG" \
    -o /tmp/gitee_raw_local.resp -w "%{http_code}")
  if [ "$CODE" -lt 200 ] || [ "$CODE" -ge 300 ]; then
    echo "   更新 raw latest.json 失败 (HTTP $CODE):" >&2
    cat /tmp/gitee_raw_local.resp >&2
    echo "" >&2
    exit 1
  fi
  echo "   更新 raw: HTTP $CODE [ok]"
else
  CODE=$(curl -sS -X POST "$API/repos/$OWNER/$REPO/contents/latest.json" \
    -d "access_token=$TOKEN" \
    -d "branch=$TARGET_BRANCH" \
    -d "content=$CONTENT_B64" \
    -d "message=release: add latest.json for $TAG" \
    -o /tmp/gitee_raw_local.resp -w "%{http_code}")
  if [ "$CODE" -lt 200 ] || [ "$CODE" -ge 300 ]; then
    echo "   创建 raw latest.json 失败 (HTTP $CODE):" >&2
    cat /tmp/gitee_raw_local.resp >&2
    echo "" >&2
    exit 1
  fi
  echo "   创建 raw: HTTP $CODE [ok]"
fi

echo "同步完成。"
