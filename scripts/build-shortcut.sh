#!/bin/sh
# 把 .env 的網址與 Cloudflare Access service token 注入 iOS 捷徑，編譯到 build/Folo 稍後閱讀.shortcut。
# 用法: sh scripts/build-shortcut.sh
#
# 注意：編譯出的 .shortcut 內含 service token，不要分享給別人。.gitignore 已排除 build/。
set -e
cd "$(dirname "$0")/.."

BUILD="build"
SRC="shortcut/read-later.cherri"
ENV=".env"

read_env() { grep -E "^$1=" "$ENV" 2>/dev/null | head -1 | cut -d= -f2- || true; }
API_BASE=$(read_env READ_LATER_API_BASE)
CF_ID=$(read_env CF_ACCESS_CLIENT_ID)
CF_SECRET=$(read_env CF_ACCESS_CLIENT_SECRET)

# 網址結尾的 / 拿掉，捷徑裡是 {API_BASE}/api/service/read-later
API_BASE=${API_BASE%/}

if [ -z "$API_BASE" ] || [ -z "$CF_ID" ] || [ -z "$CF_SECRET" ]; then
  echo "⚠️  .env 還沒填好 READ_LATER_API_BASE / CF_ACCESS_CLIENT_ID / CF_ACCESS_CLIENT_SECRET。"
  echo "    會先用佔位字串編譯；填好後再跑一次，捷徑才能真的連到 folo-lite。"
  : "${API_BASE:=__API_BASE__}" "${CF_ID:=__CF_ACCESS_CLIENT_ID__}" "${CF_SECRET:=__CF_ACCESS_CLIENT_SECRET__}"
fi

mkdir -p "$BUILD"
echo "→ 編譯捷徑（注入 API 設定）"
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT
# 用 | 當 sed 分隔字元，避免和網址裡的 / 衝突
sed -e "s|__API_BASE__|$API_BASE|" \
    -e "s|__CF_ACCESS_CLIENT_ID__|$CF_ID|" \
    -e "s|__CF_ACCESS_CLIENT_SECRET__|$CF_SECRET|" \
    "$SRC" > "$TMP/read-later.cherri"
cherri "$TMP/read-later.cherri" --share=anyone --no-ansi --output="$PWD/$BUILD/Folo 稍後閱讀.shortcut" \
  | grep -v -e 'same as the default' -e '^### ' -e '^$' || true

[ -f "$BUILD/Folo 稍後閱讀.shortcut" ] || { echo "❌ 編譯失敗"; exit 1; }
echo "✅ 完成：$BUILD/Folo 稍後閱讀.shortcut（用 AirDrop 傳到 iPhone 加入）"
