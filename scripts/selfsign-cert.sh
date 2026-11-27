#!/usr/bin/env bash
# 生成免费的「自签名代码签名证书」，安装到本机登录钥匙串，供 macOS CI/本地一致签名。
#   bash scripts/selfsign-cert.sh
set -euo pipefail
NAME="Window Snow Self-Signed"
DIR="$HOME/.window-snow-signing"
mkdir -p "$DIR" && chmod 700 "$DIR"
cd "$DIR"

if [ ! -f cert.p12 ]; then
  cat > cert.cnf <<EOF
[req]
distinguished_name = dn
x509_extensions = ext
prompt = no
[dn]
CN = $NAME
O = Evan
[ext]
basicConstraints = critical, CA:false
keyUsage = critical, digitalSignature
extendedKeyUsage = critical, codeSigning
subjectKeyIdentifier = hash
EOF
  /usr/bin/openssl req -x509 -newkey rsa:2048 -nodes -keyout key.pem -out cert.pem -days 3650 -config cert.cnf
  PW="$(/usr/bin/openssl rand -hex 16)"
  printf '%s' "$PW" > p12-password.txt
  /usr/bin/openssl pkcs12 -export -inkey key.pem -in cert.pem -name "$NAME" -out cert.p12 -passout "pass:$PW"
  rm -f key.pem
  chmod 600 cert.p12 p12-password.txt
  echo "[ok] 已生成证书：$DIR/cert.p12（密码保存在 p12-password.txt）"
fi
PW="$(cat p12-password.txt)"

KC="$HOME/Library/Keychains/login.keychain-db"
if ! security find-certificate -c "$NAME" "$KC" >/dev/null 2>&1; then
  security import cert.p12 -k "$KC" -P "$PW" -T /usr/bin/codesign -T /usr/bin/security
  echo "[ok] 已导入登录钥匙串"
fi
if ! security find-identity -v -p codesigning | grep -q "$NAME"; then
  echo "接下来可能需要输入开机密码，以信任该代码签名证书："
  security add-trusted-cert -r trustRoot -p codeSign -k "$KC" cert.pem
fi
security find-identity -v -p codesigning | grep "$NAME" && echo "[ok] 签名证书就绪：$NAME"
