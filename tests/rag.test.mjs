import test from 'node:test';
import assert from 'node:assert/strict';
import { tokenize, packVec, cos, noTables, bm25Debug } from '../lib/rag.mjs';
import { withChain, clearBlockedModels, remainingTimeout } from '../lib/gateway.mjs';

test('tokenize preserva códigos LMI e remove acentos/stopwords', () => {
  const toks = tokenize('Qual o kit RPM-842 da bomba PD74 1-927 para hipoclorito de sódio?');
  assert.ok(toks.includes('rpm-842'));
  assert.ok(toks.includes('842'));
  assert.ok(toks.includes('pd74'));
  assert.ok(toks.includes('pd'));
  assert.ok(toks.includes('74'));
  assert.ok(toks.includes('1-927'));
  assert.ok(toks.includes('sodio'));
  assert.ok(!toks.includes('para'));
});

test('cos lida com vetores normais e vetores nulos sem gerar NaN', () => {
  assert.equal(cos([1, 0], [1, 0]), 1);
  assert.equal(cos([0, 0], [1, 0]), 0);
  assert.equal(Number.isNaN(cos([0, 0], [0, 0])), false);
});

test('packVec preserva precisão Float32 em base64', () => {
  const b64 = packVec([0.5, -0.25, 1.0]);
  const buf = Buffer.from(b64, 'base64');
  const arr = new Float32Array(buf.buffer, buf.byteOffset, buf.byteLength / 4);
  assert.equal(arr.length, 3);
  assert.ok(Math.abs(arr[0] - 0.5) < 1e-6);
  assert.ok(Math.abs(arr[1] + 0.25) < 1e-6);
});

test('noTables converte tabelas markdown em lista de tópicos', () => {
  const md = [
    '| Pedido | Status |',
    '| --- | --- |',
    '| PV-26-0128 | aberto |',
  ].join('\n');
  const out = noTables(md);
  assert.ok(!out.includes('---'));
  assert.equal(out, '- Pedido · Status\n- PV-26-0128 · aberto');
});

test('bm25Debug encontra trechos relevantes no data/chunks.json', () => {
  const hits = bm25Debug('PD74 RPM-842', 3);
  assert.ok(hits.length > 0);
});

test('withChain faz fallback em erro de acesso e respeita deadline', async () => {
  clearBlockedModels();
  const tried = [];
  const res = await withChain('fast', async (model) => {
    tried.push(model);
    if (tried.length === 1) throw new Error('/v1/chat/completions 403: free tier');
    return { ok: true };
  });
  assert.equal(tried.length, 2);
  assert.deepEqual(res.result, { ok: true });

  assert.throws(() => remainingTimeout(Date.now() - 10, 5000), /tempo limite/);
});
