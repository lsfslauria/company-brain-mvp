// Etapa de build: gera os vetores (embeddings) de todos os trechos e grava data/index.json.
// Na Vercel usa o token OIDC do build; sem token, grava o índice sem vetores (a API calcula no 1º acesso).
import fs from 'node:fs';
import { embed, withChain } from '../lib/gateway.mjs';
import { embedText, packVec } from '../lib/rag.mjs';

const src = JSON.parse(fs.readFileSync(new URL('../data/chunks.json', import.meta.url)));
const token = process.env.AI_GATEWAY_API_KEY || process.env.VERCEL_OIDC_TOKEN;
let vectors = null, embedModel = null;
if (token) {
  for (let attempt = 1; attempt <= 3 && !vectors; attempt++) try {
    const t0 = Date.now();
    const { model, result: v } = await withChain('embed', m => embed(src.chunks.map(c => embedText(c, src.docs)), token, m));
    vectors = v.map(packVec); embedModel = model;
    console.log(`[build-index] ${v.length} embeddings (${model}, ${v[0].length}d) em ${Date.now() - t0} ms`);
  } catch (e) {
    console.warn(`[build-index] tentativa ${attempt} falhou:`, e.message.slice(0, 200));
    if (/ 429:|rate limit/i.test(e.message) && attempt < 3) await new Promise(r => setTimeout(r, 62000)); else break;
  }
} else console.warn('[build-index] sem token no build; embeddings serão gerados em tempo de execução');
const out = { ...src, embedModel, vectors, builtAt: new Date().toISOString() };
fs.writeFileSync(new URL('../data/index.json', import.meta.url), JSON.stringify(out));
console.log('[build-index] data/index.json gravado', vectors ? 'com vetores' : 'SEM vetores');
