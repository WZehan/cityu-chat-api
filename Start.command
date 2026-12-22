#!/bin/bash
set -e
cd "$(dirname "$0")"
if [[ -x runtime/node ]]; then exec ./runtime/node src/start.mjs; fi
command -v node >/dev/null || { echo '请下载对应系统的完整启动包，或安装 Node.js 24。'; exit 1; }
[[ -f node_modules/playwright-core/package.json ]] || npm ci --ignore-scripts --no-audit --no-fund
exec node src/start.mjs
