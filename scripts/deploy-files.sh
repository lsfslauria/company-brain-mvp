#!/bin/bash
# Gera base64 + sha1 + tamanho de cada arquivo para upload via Vercel MCP (upload_file + create_deployment)
set -euo pipefail
cd "$(dirname "$0")/.." && mkdir -p .b64
for f in package.json vercel.json api/chat.mjs api/status.mjs api/probe.mjs lib/gateway.mjs lib/rag.mjs lib/erp.mjs data/erp_seed.sql scripts/build-index.mjs data/chunks.json public/index.html public/viewer.html; do
  n=$(echo "$f" | tr / _)
  base64 < "$f" | tr -d '\n' > ".b64/$n"
  sha=$(python3 -c 'import hashlib,sys;print(hashlib.sha1(open(sys.argv[1],"rb").read()).hexdigest())' "$f")
  sz=$(wc -c < "$f" | tr -d ' ')
  echo "$f $sha $sz .b64/$n"
done
