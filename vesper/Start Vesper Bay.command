#!/bin/zsh
cd "$(dirname "$0")"
command -v node >/dev/null || { echo "请先从 https://nodejs.org 安装 Node.js，然后重新打开。"; read; exit 1; }
[ -d node_modules/three ] || npm install --no-fund --no-audit || { echo "依赖安装失败，请检查网络。"; read; exit 1; }
exec caffeinate -di node server.js --open
