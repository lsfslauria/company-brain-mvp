#!/bin/bash
# Gera base64 + sha1 + tamanho de cada arquivo para upload via Vercel MCP (upload_file + create_deployment)
cd "$(dirname "$0")/.." && mkdir -p .b64
for f in package.json vercel.json api/chat.mjs api/status.mjs api/probe.mjs lib/gateway.mjs lib/rag.mjs lib/erp.mjs data/erp_seed.sql scripts/build-index.mjs data/chunks.json public/index.html public/viewer.html; do
  n=$(echo $f | tr / _); base64 -w0 $f > .b64/$n; echo "$f $(sha1sum $f|cut -c1-40) $(stat -c%s $f) .b64/$n"; done
