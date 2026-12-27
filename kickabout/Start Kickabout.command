#!/bin/zsh
cd "$(dirname "$0")"
command -v node >/dev/null || { echo "请先从 https://nodejs.org 安装 Node.js，然后重新打开。Install Node.js from https://nodejs.org, then open this again."; read; exit 1; }
[ -d node_modules/ws ] && [ -d node_modules/three ] || npm install --no-fund --no-audit || { echo "依赖安装失败，请检查网络。Could not install dependencies; check your internet connection."; read; exit 1; }
exec caffeinate -di node server.js --open
