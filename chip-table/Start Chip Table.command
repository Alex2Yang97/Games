#!/bin/zsh
cd "$(dirname "$0")"
command -v node >/dev/null || { echo "Install Node.js from https://nodejs.org first, then open this again."; read; exit 1; }
(sleep 1; open http://localhost:4242) &
exec caffeinate -i node server.js
