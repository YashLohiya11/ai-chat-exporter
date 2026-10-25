#!/usr/bin/env bash
# Packages the extension. No transpiling, bundling or minifying happens here: the add-on is just the files in
# extension/ zipped together. (On Windows without bash, use `npm run build` instead.)
set -euo pipefail
cd "$(dirname "$0")/extension"
OUT="../dist/chat-exporter-addon.zip"
mkdir -p ../dist
rm -f "$OUT"
zip -r -q -X "$OUT" manifest.json background.js print.html print.js icons src README.md
echo "Built $(cd .. && pwd)/dist/chat-exporter-addon.zip"
