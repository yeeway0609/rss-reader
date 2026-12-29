#!/bin/sh
# 把 .env 的 READ_LATER_API_BASE 與 Cloudflare Access service token 注入 Chrome 擴充功能，輸出到 build/extension。
# 注意：輸出內含 service token，不要分享給別人。.gitignore 已排除 build/。
# 用法: sh scripts/build-extension.sh，然後在 chrome://extensions「載入未封裝項目」選 build/extension
# （之後改了 extension/ 再跑一次，到 chrome://extensions 按重新載入就好）
set -e
cd "$(dirname "$0")/.."

ENV=".env"
OUT="build/extension"

read_env() { grep -E "^$1=" "$ENV" 2>/dev/null | head -1 | cut -d= -f2- || true; }
API_BASE=$(read_env READ_LATER_API_BASE)
API_BASE=${API_BASE%/}
CF_ID=$(read_env CF_ACCESS_CLIENT_ID)
CF_SECRET=$(read_env CF_ACCESS_CLIENT_SECRET)
if [ -z "$API_BASE" ] || [ -z "$CF_ID" ] || [ -z "$CF_SECRET" ]; then
  echo "❌ .env 還沒填 READ_LATER_API_BASE（rss-reader 的網址）／CF_ACCESS_CLIENT_ID／CF_ACCESS_CLIENT_SECRET"
  exit 1
fi

# 只清掉裡面的檔案、不刪資料夾本身，Chrome 載入的路徑才不會失效
mkdir -p "$OUT"
rm -rf "${OUT:?}"/*
cp -R extension/ "$OUT/"
# 用 | 當 sed 分隔字元，避免和網址裡的 / 衝突
sed -i.bak -e "s|__API_BASE__|$API_BASE|" "$OUT/manifest.json" "$OUT/config.js"
sed -i.bak -e "s|__CF_ACCESS_CLIENT_ID__|$CF_ID|" -e "s|__CF_ACCESS_CLIENT_SECRET__|$CF_SECRET|" "$OUT/config.js"
rm -f "$OUT"/*.bak

echo "✅ 完成：${OUT}（網址 ${API_BASE}）"
