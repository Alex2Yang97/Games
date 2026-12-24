#!/bin/zsh
cd "$(dirname "$0")"
command -v node >/dev/null || { echo "Install Node.js from https://nodejs.org first, then open this again. / 请先安装 Node.js，再重新打开。"; read; exit 1; }
exec caffeinate -i node server.js --open
