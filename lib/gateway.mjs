// Cliente mínimo do Vercel AI Gateway (OpenAI-compatible + Cohere rerank). Sem dependências.
const BASE = 'https://ai-gateway.vercel.sh';

export function tokenFrom(request) {
  return process.env.AI_GATEWAY_API_KEY || request?.headers?.get?.('x-vercel-oidc-token') || process.env.VERCEL_OIDC_TOKEN || null;
}

async function post(path, body, token, timeoutMs = 60000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const r = await fetch(BASE + path, {
      method: 'POST', signal: ctrl.signal,
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const txt = await r.text();
    if (!r.ok) throw new Error(`${path} ${r.status}: ${txt.slice(0, 300)}`);
    return JSON.parse(txt);
  } finally { clearTimeout(t); }
}

const list = (env, def) => (process.env[env] ? process.env[env].split(',') : def).map(x => x.trim()).filter(Boolean);
export const CHAINS = {
  answer: list('ANSWER_MODELS', ['anthropic/claude-sonnet-5.5', 'openai/gpt-6.1-sol', 'openai/gpt-5.2', 'openai/gpt-5', 'google/gemini-2.5-flash', 'openai/gpt-4.1']),
  fast: list('FAST_MODELS', ['anthropic/claude-haiku-5.5', 'openai/gpt-4.1-mini', 'google/gemini-2.5-flash-lite', 'openai/gpt-5-mini']),
  embed: list('EMBED_MODELS', ['cohere/embed-v5.0-fast', 'openai/text-embedding-3-large', 'openai/text-embedding-3-small', 'google/gemini-embedding-001', 'alibaba/qwen3-embedding-8b', 'mistral/mistral-embed', 'amazon/titan-embed-text-v2', 'perplexity/pplx-embed-v1-0.6b']),
  // geração de SQL (texto→SQL): modelo diferente do de resposta para dividir o limite de 5 req/min por modelo do plano free
  sql: list('SQL_MODELS', ['anthropic/claude-sonnet-5.5', 'openai/gpt-4.1', 'openai/gpt-5-mini', 'google/gemini-2.5-flash', 'openai/gpt-4.1-mini']),
  rerank: list('RERANK_MODELS', ['cohere/rerank-v5-fast', 'cohere/rerank-v4-fast', 'cohere/rerank-v3.5', 'voyage/rerank-2.5-lite', 'voyage/rerank-3-lite']),
};
export const MODELS = { answer: CHAINS.answer[0], fast: CHAINS.fast[0], sql: CHAINS.sql[0], embed: CHAINS.embed[0], rerank: CHAINS.rerank[0] };
export const EMBED_DIM = 1536;
// modelos que falharam por permissão/plano ficam marcados por 10 min nesta instância para não repetir a tentativa
export const BLOCKED_TTL_MS = 10 * 60 * 1000;
const blocked = new Map();
const isBlocked = m => {
  const ts = blocked.get(m);
  if (!ts) return false;
  if (Date.now() - ts >= BLOCKED_TTL_MS) { blocked.delete(m); return false; }
  return true;
};
export function clearBlockedModels() { blocked.clear(); }
export function remainingTimeout(deadlineAt, capMs) {
  if (!deadlineAt) return capMs;
  const rem = deadlineAt - Date.now();
  if (rem <= 0) throw new Error('tempo limite da requisição excedido');
  return Math.min(capMs, rem);
}
const isAccessError = m => / 40[0-4]:|free tier|not have access|customer_verification|not found|unsupported|invalid model/i.test(m);
export async function withChain(role, fn, { deadlineAt = null } = {}) {
  let last;
  for (const model of CHAINS[role]) {
    if (isBlocked(model)) continue;
    if (deadlineAt && Date.now() >= deadlineAt) break;
    try { return { model, result: await fn(model) }; }
    catch (e) { last = e; if (isAccessError(e.message)) blocked.set(model, Date.now()); else if (!/resposta vazia| 429:|rate limit/i.test(e.message)) throw e; }
  }
  throw last || new Error(`nenhum modelo disponível para ${role}`);
}

export async function embed(texts, token, model = MODELS.embed) {
  const out = [];
  const extra = model.startsWith('openai/text-embedding-3') ? { dimensions: EMBED_DIM } : {};
  for (let i = 0; i < texts.length; i += 96) {
    const j = await post('/v1/embeddings', { model, input: texts.slice(i, i + 96), ...extra }, token, 90000);
    for (const d of j.data.sort((a, b) => a.index - b.index)) out.push(d.embedding);
  }
  return out;
}

export async function rerank(query, docs, topN, token, model = MODELS.rerank, timeoutMs = 20000) {
  const j = await post('/v2/rerank', { model, query, documents: docs, top_n: topN }, token, timeoutMs);
  return j.results.map(r => ({ index: r.index, score: r.relevance_score }));
}

export async function probe(token, extra = []) {
  const out = {};
  if (extra.length) { await Promise.all(extra.map(async m => { const t = Date.now(); try { await chat(m, [{ role: 'user', content: 'Responda só: ok' }], token, { maxTokens: 5 }); out[m] = `ok ${Date.now() - t}ms`; } catch (e) { out[m] = e.message.slice(0, 120); } })); return out; }
  const tryIt = async (k, f) => { const t = Date.now(); try { await f(); out[k] = `ok ${Date.now() - t}ms`; } catch (e) { out[k] = e.message.slice(0, 160); } };
  await Promise.all([
    ...CHAINS.embed.map(m => tryIt(m, () => embed(['teste'], token, m))),
    ...CHAINS.rerank.map(m => tryIt(m, () => rerank('pump', ['metering pump', 'cat'], 1, token, m))),
    ...[...new Set([...CHAINS.answer, ...CHAINS.fast, ...CHAINS.sql])].map(m => tryIt(m, () => chat(m, [{ role: 'user', content: 'Responda só: ok' }], token, { maxTokens: 5 }))),
  ]);
  return out;
}

const REASONING = m => /^openai\/(gpt-5|o\d)/.test(m) || /gemini-2\.5/.test(m);
export async function chat(model, messages, token, { maxTokens = 1500, temperature = 0.1, timeoutMs = 60000 } = {}) {
  const body = { model, messages, max_tokens: maxTokens, temperature };
  if (REASONING(model)) { body.max_tokens = maxTokens + 6000; body.reasoning_effort = 'low'; delete body.temperature; }
  const j = await post('/v1/chat/completions', body, token, timeoutMs);
  const text = j.choices?.[0]?.message?.content || '';
  if (!text.trim()) throw new Error(`resposta vazia de ${model}`);
  return { text, model: j.model || model, usage: j.usage };
}
