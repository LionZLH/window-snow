#!/usr/bin/env bash
# 一次性准备发版所需密钥，写入 GitHub Secrets。
#   npm run release:setup
# 需要：已安装并登录 GitHub CLI（brew install gh && gh auth login）。
set -euo pipefail
cd "$(dirname "$0")/.."

DETECTED_REPO="$(git remote get-url origin 2>/dev/null | sed -E 's#^(git@github\.com:|https://github\.com/)##; s#\.git$##' || true)"
REPO="${GITHUB_REPO:-${DETECTED_REPO:-LionZLH/window-snow}}"
KEY="$HOME/.tauri/window-snow.key"
CERT_DIR="$HOME/.window-snow-signing"
HAS_GH=0
command -v gh >/dev/null 2>&1 && gh auth status >/dev/null 2>&1 && HAS_GH=1

put() {
  if [ "$HAS_GH" = 1 ]; then
    printf '%s' "$2" | gh secret set "$1" -R "$REPO" >/dev/null && echo "  [ok] $1 -> $REPO"
  else
    echo "  [manual] 请在 GitHub ($REPO) Settings -> Secrets -> Actions 添加 $1"
  fi
}

echo "目标 GitHub 仓库: $REPO"
echo
echo "== 1/3 自动更新签名密钥 =="
if [ ! -f "$KEY" ]; then
  echo "生成新的更新签名密钥（会提示设置密钥密码，请妥善保存）："
  mkdir -p "$HOME/.tauri"
  npx tauri signer generate -w "$KEY"
fi
PUB="$(cat "$KEY.pub")"
node -e '
const fs = require("fs");
const p = "src-tauri/tauri.release.conf.json";
const c = JSON.parse(fs.readFileSync(p, "utf8"));
c.plugins.updater.pubkey = process.argv[1];
fs.writeFileSync(p, JSON.stringify(c, null, 2) + "\n");
' "$PUB"
echo "  公钥已写入 src-tauri/tauri.release.conf.json"
put TAURI_SIGNING_PRIVATE_KEY "$(cat "$KEY")"
read -r -s -p "  输入更新密钥密码（无密码直接回车）：" PW
echo
put TAURI_SIGNING_PRIVATE_KEY_PASSWORD "$PW"
echo "  提示：请务必备份 $KEY 及其密码，丢失后已安装用户将无法接收后续自动更新。"

echo
echo "== 2/3 macOS 自签名证书（免费，用于跨版本保持签名标识一致） =="
read -r -p "  现在生成并上传吗？[Y/n] " YN
if [ "${YN:-Y}" != "n" ] && [ "${YN:-Y}" != "N" ]; then
  bash scripts/selfsign-cert.sh
  put MAC_SELF_CERT "$(openssl base64 -A -in "$CERT_DIR/cert.p12")"
  put MAC_SELF_CERT_PASSWORD "$(cat "$CERT_DIR/p12-password.txt")"
  echo "  提示：请备份 $CERT_DIR/ 目录。"
fi

echo
echo "== 3/3 Windows 代码签名证书（可选） =="
read -r -p "  .pfx 文件路径（回车跳过）：" PFX
if [ -n "$PFX" ]; then
  read -r -s -p "  .pfx 密码：" PFXPW
  echo
  put WINDOWS_CERTIFICATE "$(openssl base64 -A -in "$PFX")"
  put WINDOWS_CERTIFICATE_PASSWORD "$PFXPW"
fi

echo
echo "完成。请提交 src-tauri/tauri.release.conf.json 后运行 npm run release <版本号> 发版。"
