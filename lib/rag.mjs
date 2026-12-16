// Núcleo RAG: busca híbrida (vetorial + BM25), reordenação, resposta com citações validadas.
import fs from 'node:fs';
import path from 'node:path';
import { embed, rerank, chat, withChain, CHAINS, remainingTimeout } from './gateway.mjs';
import { SEMANTIC, SNAPSHOT, runSql, resultToText, erpStatus } from './erp.mjs';

export function embedText(c, docs) {
  const d = docs.find(x => x.id === c.doc);
  return `Documento: ${d?.title || c.doc} | Página ${c.page} | Seção: ${c.section}\n${c.text}`;
}
export function packVec(v) { return Buffer.from(new Float32Array(v).buffer).toString('base64'); }
function unpackVec(b64) { const b = Buffer.from(b64, 'base64'); return new Float32Array(b.buffer, b.byteOffset, b.byteLength / 4); }

// ---------- índice ----------
let IDX = null;
function loadIndex() {
  if (IDX) return IDX;
  let file = path.join(process.cwd(), 'data', 'index.json');
  if (!fs.existsSync(file)) file = path.join(process.cwd(), 'data', 'chunks.json');
  const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
  IDX = { docs: raw.docs, chunks: raw.chunks, vecs: raw.vectors ? raw.vectors.map(unpackVec) : null, vecSource: raw.vectors ? 'build' : null, embedModel: raw.vectors ? raw.embedModel : null };
  buildBM25(IDX);
  return IDX;
}
let vecPromise = null;
async function ensureVectors(token) {
  const idx = loadIndex();
  if (idx.vecs) return idx.vecs;
  if (!vecPromise) vecPromise = withChain('embed', m => embed(idx.chunks.map(c => embedText(c, idx.docs)), token, m))
    .then(({ model, result }) => { idx.vecs = result.map(x => Float32Array.from(x)); idx.vecSource = 'runtime'; idx.embedModel = model; return idx.vecs; })
    .catch(e => { vecPromise = null; throw e; });
  return vecPromise;
}

// ---------- BM25 com tokenização que preserva códigos (PD74, 1-927, RPM-842, DC4500) ----------
const STOP = new Set('a o e de da do das dos em no na nos nas um uma para por com que qual quais the and of to in for with is on or at by as be what which how does um'.split(' '));
export function tokenize(s) {
  s = s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const out = [];
  for (const m of s.matchAll(/[a-z0-9]+(?:[-./][a-z0-9]+)*/g)) {
    const t = m[0];
    if (!STOP.has(t) && (t.length > 1 || /\d/.test(t))) out.push(t);
    if (/[-./]/.test(t)) for (const p of t.split(/[-./]/)) if (p && (p.length > 1 || /\d/.test(p)) && !STOP.has(p)) out.push(p);
    // letras+números colados (pd74 -> pd, 74) ajudam a casar "PD 74"
    const lm = t.match(/^([a-z]+)(\d+)$/); if (lm) { out.push(lm[1], lm[2]); }
  }
  return out;
}
function buildBM25(idx) {
  const docs = idx.chunks.map(c => tokenize(`${c.section} ${c.text}`));
  const df = new Map(); let total = 0;
  const tfs = docs.map(toks => { total += toks.length; const tf = new Map(); for (const t of toks) tf.set(t, (tf.get(t) || 0) + 1); for (const t of tf.keys()) df.set(t, (df.get(t) || 0) + 1); return tf; });
  idx.bm25 = { tfs, df, lens: docs.map(d => d.length), avg: docs.length ? total / docs.length : 1, N: docs.length };
}
function bm25Search(idx, query, k = 30) {
  const { tfs, df, lens, avg, N } = idx.bm25; const k1 = 1.2, b = 0.75;
  const q = [...new Set(tokenize(query))];
  const scores = tfs.map((tf, i) => {
    let s = 0;
    for (const t of q) { const f = tf.get(t); if (!f) continue; const n = df.get(t); const idf = Math.log(1 + (N - n + 0.5) / (n + 0.5)); s += idf * (f * (k1 + 1)) / (f + k1 * (1 - b + b * lens[i] / avg)); }
    return [i, s];
  });
  return scores.filter(x => x[1] > 0).sort((a, b) => b[1] - a[1]).slice(0, k);
}
export function cos(a, b) {
  let d = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) { d += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; }
  const denom = Math.sqrt(na * nb);
  return denom ? d / denom : 0;
}
function vecSearch(vecs, qvecs, k = 30) {
  return vecs.map((v, i) => [i, Math.max(...qvecs.map(q => cos(v, q)))]).sort((a, b) => b[1] - a[1]).slice(0, k);
}

// ---------- 1) entendimento da pergunta + ROTEADOR (1 chamada ao modelo rápido) ----------
async function understand(question, history, token, deadlineAt = null) {
  const sys = `Você é o roteador do "Company Brain" de uma indústria. Há DUAS fontes:
(A) DOCUMENTOS técnicos em INGLÊS: catálogo LMI 2022 e data sheet LMI PD Series — especificações, vazão/pressão, materiais, compatibilidade química, códigos de pedido, kits RPM, acessórios, controladores, como funciona/serve.
(B) DADOS do ERP (base fictícia de exemplo): produtos/preços/custos, estoque por filial (Jundiaí, Betim, Camaçari), pedidos de venda e itens, clientes, ordens de produção, fornecedores, pedidos de compra, lista técnica (kit de reposição de cada bomba). Tudo que é quantidade, saldo, status, prazo, atraso, valor, cliente, vendedor, compra, faturamento.
Classifique a pergunta:
- "documento": só precisa dos documentos técnicos (ou é assunto fora das duas fontes, ex.: RH, salários, política).
- "dados": só precisa do ERP.
- "ambos": precisa cruzar ERP + documento (ex.: "o pedido PV-26-0128 usa a bomba PD74, qual kit de reposição e tem em estoque?", "temos em estoque bomba compatível com hipoclorito?", "a bomba do pedido X aceita 4-20 mA e temos os acessórios?").
Responda SOMENTE um JSON:
{"route": "documento" | "dados" | "ambos",
 "standalone": "pergunta autocontida em português, usando o histórico se for continuação",
 "en": "a parte técnica da pergunta traduzida para inglês técnico com termos de catálogo (ex.: sodium hypochlorite, liquid end, head material, RPM kit, analog input, pulse pacer); vazio se route=dados",
 "codes": ["códigos/números exatos citados, ex.: PD74, 1-927, RPM-842, DC4500, PV-26-0128"]}`;
  const h = (history || []).slice(-4).map(m => `${m.role === 'user' ? 'Usuário' : 'Assistente'}: ${String(m.content).slice(0, 500)}`).join('\n');
  try {
    const { result: r, model } = await withChain('fast', m => chat(m, [{ role: 'system', content: sys }, { role: 'user', content: `${h ? 'Histórico:\n' + h + '\n\n' : ''}Pergunta: ${question}` }], token, { maxTokens: 350, temperature: 0, timeoutMs: remainingTimeout(deadlineAt, 15000) }), { deadlineAt });
    const j = JSON.parse(r.text.slice(r.text.indexOf('{'), r.text.lastIndexOf('}') + 1));
    const route = ['documento', 'dados', 'ambos'].includes(j.route) ? j.route : 'documento';
    return { route, standalone: j.standalone || question, en: j.en || '', codes: Array.isArray(j.codes) ? j.codes : [], model };
  } catch (e) { return { route: 'documento', standalone: question, en: '', codes: [], error: e.message }; }
}

// ---------- 1b) texto → SQL (só leitura) com 1 nova tentativa ----------
const SQL_SYS = `Você escreve UMA consulta SQLite (somente SELECT) para responder perguntas de negócio usando o dicionário abaixo.
${SEMANTIC}

REGRAS:
- Uma única instrução SELECT (ou WITH ... SELECT). Proibido INSERT/UPDATE/DELETE/DDL/PRAGMA/ATTACH, CTE recursiva, comentários e ';'.
- Use só tabelas e colunas do dicionário. Siga as definições de métricas exatamente.
- Traga colunas de identificação (códigos, nomes, filial) e os números que justificam a resposta; use aliases claros em português.
- Sem agregação: termine com LIMIT 100. Use ORDER BY quando fizer sentido.
- NUNCA faça SUM/COUNT numa consulta que também faça JOIN com uma tabela 1:N extra (ex.: lista_tecnica, itens_pedido) — isso duplica valores; se precisar dos dois, agregue numa subconsulta separada.
- Evite JOINs que multiplicam linhas (ex.: lista_tecnica junto com estoque por filial). Para listas de produtos, prefira UMA linha por produto (GROUP BY) com SUM(qtd_fisica - qtd_reservada) e group_concat(cod_filial || ': ' || (qtd_fisica - qtd_reservada), ', ') para o detalhe por filial.
- Para códigos de produto use LIKE (ex.: cod_produto LIKE 'PD74%'); textos com LIKE e lower() para não depender de maiúsculas.
- Se a pergunta não puder ser respondida com estes dados ou estiver ambígua a ponto de mudar o resultado, não invente: marque "ambigua": true.
Responda SOMENTE um JSON: {"sql": "SELECT ...", "ambigua": false, "motivo": ""}`;
async function textToSql(u, token, deadlineAt = null) {
  const mixHint = u.route === 'ambos' ? `\nMODO COMBINADO: a parte técnica (compatibilidade química, especificação, vazão/pressão, qual kit/acessório o fabricante indica) será respondida pelos DOCUMENTOS, não pelo ERP. NÃO filtre por critérios técnicos que você não tem certeza; traga as colunas técnicas do ERP (cod_produto, descricao, cabecote, material_cabecote) junto com estoque/pedido para a resposta final filtrar. Só use lista_tecnica se a pergunta for sobre kit/acessório vinculado.` : '';
  const tries = []; let prev = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    const user = `PERGUNTA: ${u.standalone}${u.codes?.length ? `\nCÓDIGOS CITADOS: ${u.codes.join(', ')}` : ''}${mixHint}${prev ? `\n\nSUA CONSULTA ANTERIOR FALHOU:\n${prev.sql}\nERRO: ${prev.error}\nCorrija.` : ''}`;
    let j, model;
    try {
      const out = await withChain('sql', m => chat(m, [{ role: 'system', content: SQL_SYS }, { role: 'user', content: user }], token, { maxTokens: 700, temperature: 0, timeoutMs: remainingTimeout(deadlineAt, 20000) }), { deadlineAt });
      model = out.model; const t = out.result.text;
      j = JSON.parse(t.slice(t.indexOf('{'), t.lastIndexOf('}') + 1));
    } catch (e) { prev = { sql: '', error: `resposta inválida (${e.message.slice(0, 120)})` }; tries.push(prev); if (/nenhum modelo| 429:|rate limit/i.test(e.message)) break; continue; }
    if (j.ambigua || !j.sql) return { ok: false, ambiguous: true, reason: j.motivo || 'pergunta ambígua para os dados', model, tries };
    const r = await runSql(j.sql);
    tries.push({ sql: r.sql, error: r.ok ? null : r.error, ms: r.ms });
    if (r.ok) return { ...r, model, tries };
    prev = r;
  }
  return { ok: false, reason: prev?.error || 'falha ao gerar consulta', tries };
}

// ---------- 2) busca híbrida + rerank ----------
export async function retrieve(question, history, token, pre = null) {
  const idx = loadIndex(); const t = pre?.t || { start: Date.now() };
  const deadlineAt = pre?.deadlineAt || null;
  const vecP = pre?.vecP || ensureVectors(token).catch(e => { t.embedError = e.message.slice(0, 200); return null; });
  const [u, vecs] = await Promise.all([pre?.u || understand(question, history, token, deadlineAt), vecP]);
  t.understand ??= Date.now() - t.start;
  const queries = [u.standalone, u.en].filter(Boolean);
  let vec = [];
  if (vecs) {
    try { const qvecs = (await embed(queries, token, idx.embedModel)).map(x => Float32Array.from(x)); vec = vecSearch(vecs, qvecs, 30); }
    catch (e) { t.embedError = e.message.slice(0, 200); }
  }
  t.embedModel = vecs ? idx.embedModel : null;
  const kw = bm25Search(idx, `${expandPt(u.standalone)} ${u.en} ${u.codes.join(' ')} ${u.codes.join(' ')}`, 30);
  t.search = Date.now() - t.start;
  // Reciprocal Rank Fusion
  const rrf = new Map();
  vec.forEach(([i], r) => rrf.set(i, (rrf.get(i) || 0) + 1 / (60 + r)));
  kw.forEach(([i], r) => rrf.set(i, (rrf.get(i) || 0) + 1 / (60 + r)));
  let cand = [...rrf.entries()].sort((a, b) => b[1] - a[1]).slice(0, 40).map(([i]) => i);
  let ranked;
  try {
    const { result: rr, model: rm } = await withChain('rerank', m => rerank(`${u.standalone}\n${u.en}`, cand.map(i => embedText(idx.chunks[i], idx.docs).slice(0, 4000)), 12, token, m, remainingTimeout(deadlineAt, 20000)), { deadlineAt });
    t.rerankModel = rm;
    ranked = rr.map(r => ({ i: cand[r.index], score: r.score }));
  } catch (e) { ranked = cand.slice(0, 8).map((i, r) => ({ i, score: null })); t.rerankError = e.message; }
  t.rerank = Date.now() - t.start;
  return { u, ranked, t, idx };
}

// ---------- 3) resposta com citações validadas ----------
const MIN_SCORE = Number(process.env.MIN_RERANK_SCORE || 0.08);
const SYS = `Você é o "Company Brain", assistente técnico de uma indústria. Responda SEMPRE em português do Brasil, de forma direta e técnica.
REGRAS OBRIGATÓRIAS:
1. Use SOMENTE as informações dos trechos fornecidos [S1], [S2]... Nunca use conhecimento externo, nunca invente valores, códigos ou peças.
2. Cada afirmação factual deve terminar com a citação do trecho de onde veio, no formato [S1] ou [S1][S3]. Só cite trechos que realmente contêm a informação.
3. Os documentos estão em inglês: traduza termos, mas mantenha códigos, números, unidades e nomes de peça exatamente como no original (ex.: PD74 1-927 S M, RPM-842, 250 psi, 1.32 LPH). Pode mostrar a conversão de unidade quando útil.
4. Se os trechos não trouxerem a resposta, responda exatamente começando com "NAO_SEI:" seguido de uma frase curta dizendo o que não foi encontrado nos documentos e quem poderia saber (ex.: RH, engenharia, fornecedor). Se encontrar só parte da resposta, responda a parte encontrada e diga claramente o que falta.
5. Ao interpretar tabelas, leia o cabeçalho das colunas com cuidado (as colunas são separadas por "|"). Se houver ambiguidade, avise.
6. Formato: comece pela resposta em 1-2 frases; depois detalhes em tópicos curtos (use "- "). Sem títulos grandes. Máximo ~250 palavras.
7. Para temas de segurança, compatibilidade química ou liberação de equipamento, lembre que a decisão final segue o procedimento oficial / fabricante.
8. Em perguntas de compatibilidade química/material, se algum trecho trouxer a linha do produto químico na tabela do Guia de Resistência Química (classificações A/B/C por Material Code), use essa linha como base principal e cite-a, listando os materiais A (excelente) e C (não usar).`;

export async function answer(question, history, token) {
  const state = { standalone: question };
  try { return await answerCore(question, history, token, state); }
  catch (e) { if (/tempo limite| 40\d:|customer_verification|credit|insufficient|quota|free tier|nenhum modelo| 429:|rate limit/i.test(e.message)) return keywordFallback(state.standalone || question, e.message); throw e; }
}
async function answerCore(question, history, token, state = {}) {
  const start = Date.now();
  const deadlineAt = start + Number(process.env.REQUEST_DEADLINE_MS || 52000);
  const t = { start };
  const vecP = ensureVectors(token).catch(e => { t.embedError = e.message.slice(0, 200); return null; });
  const u = await understand(question, history, token, deadlineAt);
  state.standalone = u.standalone || question;
  t.understand = Date.now() - t.start; t.route = u.route; t.routerModel = u.model;
  if (u.route === 'dados' || u.route === 'ambos') return mixedAnswer(question, history, token, u, t, vecP, deadlineAt);
  return docAnswer(question, history, token, { u, t, vecP, deadlineAt });
}
async function docAnswer(question, history, token, pre) {
  const { u, ranked, t, idx } = await retrieve(question, history, token, pre);
  const good = ranked.filter(r => r.score === null || r.score >= MIN_SCORE).slice(0, 8);
  const sources = good.map((r, k) => { const c = idx.chunks[r.i]; const d = idx.docs.find(x => x.id === c.doc); return { tag: `S${k + 1}`, c, d, score: r.score }; });
  const base = { route: 'documento', query: u, timings: t, retrieved: ranked.slice(0, 8).map(r => ({ id: idx.chunks[r.i].id, score: r.score })) };
  if (!sources.length) {
    return { ...base, status: 'nao_sei', answer: 'Não encontrei essa informação nos documentos da base (Data Sheet LMI PD Series e Catálogo LMI 2022). Para esse assunto, procure a área responsável ou inclua o documento correspondente na base.', citations: [], model: null };
  }
  const ctx = sources.map(s => `[${s.tag}] Documento: ${s.d.title} · página ${s.c.page} · seção: ${s.c.section}\n${s.c.text}`).join('\n\n---\n\n');
  const msgs = [{ role: 'system', content: SYS }, { role: 'user', content: `TRECHOS RECUPERADOS:\n\n${ctx}\n\n=====\nPERGUNTA: ${u.standalone}` }];
  const { result: r, model } = await withChain('answer', m => chat(m, msgs, token, { timeoutMs: remainingTimeout(pre?.deadlineAt, 45000) }), { deadlineAt: pre?.deadlineAt });
  t.answer = Date.now() - t.start;
  let text = r.text.trim();
  if (/^\s*["']?N[ÃA]O_SEI:?/i.test(text)) {
    const msg = text.replace(/^\s*["']?N[ÃA]O_SEI:?\s*/i, '').trim();
    return { ...base, status: 'nao_sei', answer: `Não encontrei isso nos documentos da base. ${msg}`.trim(), citations: [], model };
  }
  // validação das citações: só valem tags que existem entre os trechos enviados; renumera por ordem de aparição
  const valid = new Map(sources.map(s => [s.tag, s])); const order = []; let invalid = 0;
  text = text.replace(/\[(S\d+(?:\s*[,;]\s*S\d+)*)\]/g, (m, inner) => {
    const tags = inner.split(/\s*[,;]\s*/); let out = '';
    for (const tg of tags) { if (!valid.has(tg)) { invalid++; continue; } if (!order.includes(tg)) order.push(tg); out += `[${order.indexOf(tg) + 1}]`; }
    return out;
  });
  const citations = order.map((tg, k) => { const s = valid.get(tg); return { n: k + 1, doc: s.d.id, docTitle: s.d.short, file: s.d.file, page: s.c.page, section: s.c.section, score: s.score, snippet: snippetFor(s.c.text, u) }; });
  return { ...base, status: citations.length ? 'ok' : 'sem_citacao', answer: text, citations, invalidCitations: invalid, model };
}

// ---------- 3b) resposta com DADOS do ERP (rota "dados") ou DADOS + DOCUMENTOS (rota "ambos") ----------
const SYS_MIX = `Você é o "Company Brain", assistente de uma indústria. Responda SEMPRE em português do Brasil, direto e objetivo.
Você recebe [D1] = resultado de uma consulta SQL ao ERP (base de dados FICTÍCIA de exemplo, snapshot de ${SNAPSHOT}) e, às vezes, trechos de documentos técnicos [S1], [S2]...
REGRAS OBRIGATÓRIAS:
1. Use SOMENTE o resultado [D1] e os trechos [S#]. Nunca invente números, códigos, nomes, datas ou status. Não faça contas que não estejam suportadas pelos números de [D1] (somas simples de linhas de [D1] são permitidas; diga que somou).
2. Toda afirmação baseada no ERP termina com [D1]; toda afirmação vinda de documento termina com a citação do trecho, ex.: [S2].
3. Se [D1] vier com 0 linhas, diga claramente que não há registros que atendam ao critério [D1].
4. Só responda começando com "NAO_SEI:" (e uma frase curta do que faltou) se NADA em [D1] nem nos trechos ajudar. Se só parte da resposta estiver disponível, responda a parte encontrada com citações e diga claramente o que falta confirmar e onde (ex.: guia de resistência química do catálogo).
5. Documentos estão em inglês: mantenha códigos e números como no original. Se ERP e documento divergirem, aponte a divergência.
6. Formato: resposta em 1-2 frases; depois tópicos curtos com "- " (no máximo ~8). NUNCA use tabelas (nem markdown, nem colunas separadas por "|"); escreva cada registro como uma frase curta, ex.: "- PV-26-0118 (Laticínios Vale Verde, Betim): previsto 11/10/2026, 35 dias de atraso, R$ 8.558,00 [D1]". Se houver muitos registros, resuma (total, principais) em vez de listar tudo. Datas no formato dd/mm/aaaa, valores em R$ com separador brasileiro. Máximo ~220 palavras. Sem títulos grandes.`;

const ERP_TABLES = ['filiais', 'fornecedores', 'produtos', 'lista_tecnica', 'clientes', 'estoque', 'pedidos_venda', 'itens_pedido', 'ordens_producao', 'pedidos_compra'];
function erpTables(sql) { const low = String(sql || '').toLowerCase(); return ERP_TABLES.filter(t => new RegExp(`\\b(from|join)\\s+${t}\\b`).test(low)); }
// rede de segurança: se o modelo ainda assim montar tabela markdown, vira lista de tópicos
export function noTables(text) {
  return text.split('\n').filter(l => !/^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?\s*$/.test(l))
    .map(l => /^\s*\|.*\|\s*$/.test(l) ? '- ' + l.trim().replace(/^\||\|$/g, '').split('|').map(x => x.trim()).filter(Boolean).join(' · ') : l).join('\n');
}
async function mixedAnswer(question, history, token, u, t, vecP, deadlineAt = null) {
  const wantDocs = u.route === 'ambos';
  // ambos: primeiro a SQL; os códigos de produto achados no resultado (ex.: PD76, 842, MP-100, 57958) reforçam a busca nos documentos
  const sqlR = await textToSql(u, token, deadlineAt); t.sql = Date.now() - t.start;
  let rag = null;
  if (wantDocs) {
    const found = new Set();
    if (sqlR.ok) for (const row of sqlR.rows.slice(0, 30)) for (const v of row) if (typeof v === 'string' && v.length < 120)
      { for (const m of v.matchAll(/\b(PD\d{2}|RPM-[A-Z0-9-]+|MP-\d+|DC\d{4,}(?:-[A-Z0-9]+)*|SKD-[A-Z0-9-]+|[3457]\d{4})\b/g)) found.add(m[1]);
        for (const m of v.matchAll(/\bPD\d{2} \d-([A-Z0-9]{3})\b/g)) found.add(m[1]); }
    const extra = [...found].slice(0, 10); t.codesFromErp = extra;
    const u2 = extra.length ? { ...u, codes: [...new Set([...(u.codes || []), ...extra])], en: `${u.en} ${extra.join(' ')}`.trim() } : u;
    rag = await retrieve(question, history, token, { u: u2, t, vecP, deadlineAt }).catch(e => ({ error: e.message }));
  }
  t.sqlModel = sqlR.model; t.sqlTries = sqlR.tries?.length || 0;
  const dataCit = sqlR.ok ? { kind: 'erp', docTitle: 'ERP · dados fictícios de exemplo', sql: sqlR.sql, tables: erpTables(sqlR.sql), rowCount: sqlR.rows.length, truncated: !!sqlR.truncated, ms: sqlR.ms } : null;
  const sql = { ok: !!sqlR.ok, sql: sqlR.sql || sqlR.tries?.at(-1)?.sql || null, error: sqlR.ok ? null : sqlR.reason, ambiguous: !!sqlR.ambiguous, tries: sqlR.tries };
  let sources = [];
  if (rag && !rag.error) {
    const good = rag.ranked.filter(r => r.score === null || r.score >= MIN_SCORE).slice(0, 6);
    sources = good.map((r, k) => { const c = rag.idx.chunks[r.i]; const d = rag.idx.docs.find(x => x.id === c.doc); return { tag: `S${k + 1}`, c, d, score: r.score }; });
  }
  const base = { route: u.route, query: u, timings: t, sql, retrieved: rag?.ranked ? rag.ranked.slice(0, 6).map(r => ({ id: rag.idx.chunks[r.i].id, score: r.score })) : [] };
  if (!dataCit && !sources.length) {
    const why = sqlR.ambiguous ? `a pergunta ficou ambígua para os dados (${sqlR.reason})` : `não consegui montar uma consulta válida aos dados (${String(sqlR.reason || '').slice(0, 140)})`;
    return { ...base, status: 'nao_sei', answer: `Não sei responder com segurança: ${why}. Tente reformular citando o pedido, produto, filial ou período.`, citations: [], model: null };
  }
  const parts = [];
  const lim = Number((sqlR.sql || '').match(/\blimit\s+(\d+)(?:\s+offset\s+\d+)?\s*$/i)?.[1] || 0);
  if (dataCit && lim && sqlR.rows.length >= lim) dataCit.truncated = true;
  parts.push(dataCit ? `[D1] RESULTADO DA CONSULTA AO ERP (${dataCit.rowCount}${dataCit.truncated ? '+' : ''} linhas)${dataCit.truncated ? '\nATENÇÃO: o resultado atingiu o limite de linhas e pode estar INCOMPLETO; avise o usuário e não afirme que a lista é completa.' : ''}\nSQL: ${dataCit.sql}\n${resultToText(sqlR)}` : `[D1] CONSULTA AO ERP INDISPONÍVEL: ${sqlR.ambiguous ? 'pergunta ambígua' : 'falhou'} — não use dados do ERP e diga que essa parte não pôde ser consultada.`);
  if (sources.length) parts.push(sources.map(s => `[${s.tag}] Documento: ${s.d.title} · página ${s.c.page} · seção: ${s.c.section}\n${s.c.text}`).join('\n\n---\n\n'));
  const msgs = [{ role: 'system', content: SYS_MIX }, { role: 'user', content: `${parts.join('\n\n=====\n\n')}\n\n=====\nPERGUNTA: ${u.standalone}` }];
  const { result: r, model } = await withChain('answer', m => chat(m, msgs, token, { maxTokens: 1200, timeoutMs: remainingTimeout(deadlineAt, 45000) }), { deadlineAt });
  t.answer = Date.now() - t.start;
  let text = noTables(r.text.trim());
  if (/^\s*["']?N[ÃA]O_SEI/i.test(text)) {
    const msg = text.replace(/^\s*["']?N[ÃA]O_SEI:?\s*/i, '').trim();
    return { ...base, status: 'nao_sei', answer: `Não sei responder com os dados e documentos disponíveis. ${msg.replace(/\[[SD]\d+(?:\s*[,;]\s*[SD]\d+)*\]/g, '').trim()}`.trim(), citations: dataCit ? [{ ...dataCit, n: 1 }] : [], model };
  }
  const valid = new Map(sources.map(s => [s.tag, s])); if (dataCit) valid.set('D1', dataCit);
  const order = []; let invalid = 0;
  text = text.replace(/\[([SD]\d+(?:\s*[,;]\s*[SD]\d+)*)\]/g, (m, inner) => {
    let out = '';
    for (const tg of inner.split(/\s*[,;]\s*/)) { if (!valid.has(tg)) { invalid++; continue; } if (!order.includes(tg)) order.push(tg); out += `[${order.indexOf(tg) + 1}]`; }
    return out;
  });
  if (dataCit && !order.includes('D1')) order.push('D1'); // a consulta executada sempre aparece como fonte
  const citations = order.map((tg, k) => {
    if (tg === 'D1') return { ...dataCit, n: k + 1 };
    const s = valid.get(tg); return { n: k + 1, kind: 'doc', doc: s.d.id, docTitle: s.d.short, file: s.d.file, page: s.c.page, section: s.c.section, score: s.score, snippet: snippetFor(s.c.text, u) };
  });
  return { ...base, status: 'ok', answer: text, citations, invalidCitations: invalid, model };
}

function snippetFor(text, u) {
  const lines = text.split('\n').filter(l => l.trim());
  const terms = tokenize(`${u.en} ${u.codes.join(' ')}`).filter(x => x.length > 2);
  let best = 0, bi = 0;
  lines.forEach((l, i) => { const lt = tokenize(l); const s = terms.filter(x => lt.includes(x)).length; if (s > best) { best = s; bi = i; } });
  return lines.slice(Math.max(0, bi - 1), bi + 3).join('\n').slice(0, 420);
}

export async function status() { const i = loadIndex(); return { erp: await erpStatus(), docs: i.docs.map(d => ({ id: d.id, title: d.title, pages: d.pages })), chunks: i.chunks.length, vectors: i.vecs ? i.vecSource : 'pendente', embedModel: i.embedModel, chains: CHAINS }; }
export function bm25Debug(q, k = 5) { const i = loadIndex(); return bm25Search(i, q, k).map(([n, s]) => i.chunks[n].id + ':' + s.toFixed(1)); }

// ---------- modo busca (sem IA): usado enquanto o AI Gateway não está liberado ----------
const GLOSS = { bomba:'pump', bombas:'pumps', dosadora:'metering', cabecote:'head liquid end', cabecotes:'heads liquid ends', vazao:'output flow gph lph', pressao:'pressure psi bar',
  hipoclorito:'hypochlorite', sodio:'sodium', calcio:'calcium', acido:'acid', cloridrico:'hydrochloric', sulfurico:'sulfuric', peroxido:'peroxide', hidrogenio:'hydrogen', soda:'sodium hydroxide', caustica:'hydroxide',
  material:'material', materiais:'materials', resistencia:'resistance', quimica:'chemical', quimico:'chemical', codigo:'code', significa:'code', acessorio:'accessory', acessorios:'accessories',
  controlador:'controller', condutividade:'conductivity', torre:'tower', resfriamento:'cooling', caldeira:'boiler', valvula:'valve', valvulas:'valves', injecao:'injection', succao:'suction', pe:'foot',
  kit:'kit', reparo:'repair rpm', manutencao:'maintenance rpm', peca:'part', pecas:'parts', tensao:'voltage power', dimensoes:'dimensions', diafragma:'diaphragm', motor:'motor', sinal:'signal input analog',
  aceita:'input', entrada:'input', pulso:'pulse', nivel:'level tank', tanque:'tank', medidor:'meter', temporizador:'timer', fluxo:'flow switch', vedacao:'seal o-ring', esfera:'ball', esferas:'balls' };
function expandPt(q) {
  const toks = q.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').match(/[a-z0-9]+(?:[-./][a-z0-9]+)*/g) || [];
  return q + ' ' + toks.map(t => GLOSS[t] || '').join(' ') + (/4.?20\s*ma/i.test(q) ? ' 4-20 mA analog input' : '');
}
const KW_MIN = Number(process.env.KW_MIN_SCORE || 6);
function keywordFallback(question, reason) {
  const idx = loadIndex();
  const hits = bm25Search(idx, expandPt(question), 6).filter(h => h[1] >= KW_MIN).slice(0, 4);
  const base = { mode: 'busca', aiError: String(reason).slice(0, 200), retrieved: hits.map(([i, s]) => ({ id: idx.chunks[i].id, score: s })) };
  if (!hits.length) return { ...base, status: 'nao_sei', answer: 'Não encontrei nada sobre isso nos documentos da base (Data Sheet LMI PD Series e Catálogo LMI 2022).', citations: [], model: null };
  const u = { en: expandPt(question), codes: [] };
  const citations = hits.map(([i, s], k) => { const c = idx.chunks[i]; const d = idx.docs.find(x => x.id === c.doc); return { n: k + 1, doc: d.id, docTitle: d.short, file: d.file, page: c.page, section: c.section, score: s, snippet: snippetFor(c.text, u) }; });
  return { ...base, status: 'busca', answer: 'Modo busca: a IA desta demo ainda não está ativada, então mostro os trechos mais relevantes encontrados nos documentos [1]. Abra as páginas citadas para conferir.', citations, model: null };
}
