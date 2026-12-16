// Fonte de DADOS ESTRUTURADOS (ERP/datalake simulado): base FICTÍCIA de exemplo em SQLite embarcado (node:sqlite, sem banco externo).
// Camada semântica + validação de SQL (só SELECT) + execução isolada em worker thread com timeout e limite de linhas.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

export const SNAPSHOT = '2026-11-15';
export const MAX_ROWS = 200;
export const TIMEOUT_MS = Number(process.env.SQL_TIMEOUT_MS || 3000);
const SEED = () => (SEED.s ??= fs.readFileSync(path.join(process.cwd(), 'data', 'erp_seed.sql'), 'utf8'));

// ---------- camada semântica (dicionário de negócio entregue ao modelo) ----------
export const SEMANTIC = `BASE ERP (SQLite) — DADOS FICTÍCIOS DE EXEMPLO da empresa "Dosatec Soluções em Dosagem Ltda." (distribuidora/montadora de sistemas de dosagem com bombas LMI).
Snapshot extraído em ${SNAPSHOT}. "HOJE" = '${SNAPSHOT}' (NUNCA use date('now')). Datas são TEXT 'YYYY-MM-DD' (compare como texto ou use date()/julianday()). Valores em R$.

TABELAS E COLUNAS
- filiais(cod_filial PK, nome, cidade, uf) — 'JDI' = CD Jundiaí/SP (matriz), 'BET' = Filial Betim/MG, 'CMC' = Filial Camaçari/BA.
- produtos(cod_produto PK, descricao, tipo, linha, cabecote, material_cabecote, unidade, preco_lista, custo_padrao, cod_fornecedor FK, lead_time_dias)
   tipo ∈ 'bomba' | 'kit_reposicao' | 'acessorio' | 'controlador' | 'skid'. cod_produto das bombas é o código LMI completo, ex.: 'PD74 1-822 S M' (modelo PD74, power code 1, cabeçote 822, válvula S, conexão M).
   Kits: 'RPM-822', 'RPM-842'... Acessórios: 'MP-100' (Pulse Pacer), '57958' (cabo adaptador), '35643'... Controladores: 'DC4500-1-0-0-A-0', 'DC4500-2-3-2-A-2', 'DC4000-02-0'. Skids próprios: 'SKD-PD-200L', 'SKD-TR-DC'.
   Para filtrar por modelo use LIKE: cod_produto LIKE 'PD74%' ; por família DC4500: cod_produto LIKE 'DC4500%'.
- lista_tecnica(cod_produto FK, cod_componente FK produtos, tipo_vinculo, quantidade) — tipo_vinculo ∈ 'kit de reposição' (kit RPM da bomba), 'acessório p/ entrada 4-20 mA' (MP-100 e 57958 das PD7x), 'componente' (estrutura dos skids).
- clientes(cod_cliente PK, razao_social, cnpj, cidade, uf, segmento, vendedor)
- estoque(cod_produto FK, cod_filial FK, qtd_fisica, qtd_reservada, ponto_reposicao, data_ultima_movimentacao) — uma linha por produto × filial.
- pedidos_venda(num_pedido PK ex. 'PV-26-0128', cod_cliente FK, cod_filial FK, data_pedido, data_entrega_prevista, data_entrega_real, status, condicao_pagamento, valor_total)
   status ∈ 'aberto' | 'em separação' | 'faturado' (NF emitida, em transporte) | 'entregue' | 'cancelado'.
- itens_pedido(num_pedido FK, item, cod_produto FK, quantidade, preco_unitario, desconto_pct, qtd_entregue)
- ordens_producao(num_op PK ex. 'OP-26-0047', cod_produto FK, cod_filial FK, quantidade, data_inicio, data_fim_prevista, data_fim_real, status, num_pedido FK opcional)
   status ∈ 'planejada' | 'liberada' | 'em produção' | 'concluída'.
- fornecedores(cod_fornecedor PK, razao_social, pais, cidade, lead_time_medio_dias, classificacao 'A'|'B'|'C')
- pedidos_compra(num_pc PK ex. 'PC-26-0059', cod_fornecedor FK, cod_produto FK, cod_filial FK, quantidade, preco_unitario, data_emissao, data_prevista, data_recebimento, status)
   status ∈ 'emitido' | 'em trânsito' | 'recebido'.

JUNÇÕES
pedidos_venda.cod_cliente = clientes.cod_cliente · itens_pedido.num_pedido = pedidos_venda.num_pedido · itens_pedido.cod_produto = produtos.cod_produto
estoque.cod_produto = produtos.cod_produto · estoque.cod_filial = filiais.cod_filial · lista_tecnica.cod_produto / cod_componente = produtos.cod_produto
ordens_producao.num_pedido = pedidos_venda.num_pedido · pedidos_compra.cod_fornecedor = fornecedores.cod_fornecedor · produtos.cod_fornecedor = fornecedores.cod_fornecedor

MÉTRICAS / DEFINIÇÕES DE NEGÓCIO
- Estoque disponível = qtd_fisica - qtd_reservada (por filial; "total" = SUM em todas as filiais).
- Abaixo do ponto de reposição (precisa repor) = (qtd_fisica - qtd_reservada) <= ponto_reposicao.
- Pedido em atraso = status IN ('aberto','em separação') AND data_entrega_prevista < '${SNAPSHOT}'. Dias de atraso = julianday('${SNAPSHOT}') - julianday(data_entrega_prevista).
- Pedido em carteira (pendente) = status IN ('aberto','em separação').
- Entregue com atraso = status = 'entregue' AND data_entrega_real > data_entrega_prevista.
- OP atrasada = status <> 'concluída' AND data_fim_prevista < '${SNAPSHOT}'.
- Compra pendente = pedidos_compra.status IN ('emitido','em trânsito'); compra atrasada = pendente AND data_prevista < '${SNAPSHOT}'.
- Faturamento (receita) = SUM(valor_total) de pedidos com status IN ('faturado','entregue'), pela data_pedido. Valor de um item = quantidade * preco_unitario * (1 - desconto_pct/100).
- Margem bruta estimada de um item = quantidade * (preco_unitario*(1-desconto_pct/100) - produtos.custo_padrao).
- Kit de reposição de uma bomba = lista_tecnica WHERE tipo_vinculo = 'kit de reposição'.
- "Este mês" = novembro/2026; "este ano" = 2026.`;

// ---------- validação ----------
const FORBIDDEN = /\b(insert|update|delete|drop|alter|create|replace|attach|detach|pragma|vacuum|reindex|analyze|begin|commit|rollback|savepoint|release|transaction|trigger|load_extension|upsert|returning|into|recursive|randomblob|zeroblob)\b/i;
export function validateSql(raw) {
  let sql = String(raw || '').trim().replace(/^```(?:sql)?\s*/i, '').replace(/```\s*$/, '').trim();
  sql = sql.replace(/;\s*$/, '').trim();
  if (!sql) return { ok: false, error: 'SQL vazio' };
  if (sql.length > 4000) return { ok: false, error: 'SQL longo demais' };
  // mascara literais e identificadores com aspas/crases/colchetes para checar palavras-chave e ';' fora deles
  const masked = sql
    .replace(/'(?:[^']|'')*'/g, "''")
    .replace(/"(?:[^"]|"")*"/g, '""')
    .replace(/`(?:[^`]|``)*`/g, '``')
    .replace(/\[[^\]]*\]/g, '[]');
  if (/--|\/\*/.test(masked)) return { ok: false, error: 'comentários não permitidos' };
  if (masked.includes(';')) return { ok: false, error: 'apenas uma instrução é permitida' };
  if (!/^(select|with)\b/i.test(masked)) return { ok: false, error: 'apenas SELECT é permitido' };
  const bad = masked.match(FORBIDDEN); if (bad) return { ok: false, error: `palavra não permitida: ${bad[0]}` };
  return { ok: true, sql };
}

// ---------- execução isolada em PROCESSO FILHO: banco em memória só leitura (query_only + authorizer), limite de linhas e
// timeout real (SIGKILL — o SQLite não pode ser interrompido por terminate() de worker thread enquanto roda código nativo) ----------
const CHILD = `
const { DatabaseSync, constants: C } = require('node:sqlite');
let inp = ''; process.stdin.on('data', d => inp += d); process.stdin.on('end', () => {
  let out;
  try {
    const w = JSON.parse(inp);
    const db = new DatabaseSync(':memory:');
    db.exec(w.seed);
    db.exec('PRAGMA query_only = ON');
    const allow = new Set([C.SQLITE_SELECT, C.SQLITE_READ, C.SQLITE_FUNCTION]);
    db.setAuthorizer((action) => allow.has(action) ? C.SQLITE_OK : C.SQLITE_DENY);
    const st = db.prepare(w.sql);
    const columns = st.columns().map(c => c.name);
    const rows = []; let truncated = false;
    for (const r of st.iterate()) { if (rows.length >= w.max) { truncated = true; break; } rows.push(columns.map(c => typeof r[c] === 'bigint' ? Number(r[c]) : r[c])); }
    out = { ok: true, columns, rows, truncated };
  } catch (e) { out = { ok: false, error: String(e && e.message || e) }; }
  process.stdout.write(JSON.stringify(out));
});
`;
export function runSql(sql, { max = MAX_ROWS, timeoutMs = TIMEOUT_MS } = {}) {
  const v = validateSql(sql);
  if (!v.ok) return Promise.resolve({ ok: false, error: v.error, sql });
  const t0 = Date.now();
  return new Promise(resolve => {
    const ch = spawn(process.execPath, ['--no-warnings', '--max-old-space-size=128', '-e', CHILD], { stdio: ['pipe', 'pipe', 'pipe'] });
    let out = '', err = '', done = false;
    const finish = r => { if (done) return; done = true; clearTimeout(tm); try { ch.kill('SIGKILL'); } catch {} resolve({ ...r, sql: v.sql, ms: Date.now() - t0 }); };
    const tm = setTimeout(() => finish({ ok: false, error: `tempo limite de ${timeoutMs} ms excedido` }), timeoutMs);
    ch.stdout.on('data', d => { out += d; if (out.length > 5e6) finish({ ok: false, error: 'resultado grande demais' }); });
    ch.stderr.on('data', d => { if (err.length < 16000) err += d; });
    ch.on('error', e => finish({ ok: false, error: e.message }));
    ch.on('close', () => { try { finish(JSON.parse(out)); } catch { finish({ ok: false, error: `falha na execução: ${err.slice(0, 200)}` }); } });
    ch.stdin.end(JSON.stringify({ seed: SEED(), sql: v.sql, max }));
  });
}

export async function erpStatus() {
  const tables = ['filiais', 'fornecedores', 'produtos', 'lista_tecnica', 'clientes', 'estoque', 'pedidos_venda', 'itens_pedido', 'ordens_producao', 'pedidos_compra'];
  const r = await runSql(`SELECT ${tables.map(t => `(SELECT COUNT(*) FROM ${t}) AS ${t}`).join(', ')}`);
  return r.ok ? { snapshot: SNAPSHOT, ficticio: true, tabelas: Object.fromEntries(r.columns.map((c, i) => [c, r.rows[0][i]])) } : { error: r.error };
}

// tabela de resultado em texto para o modelo
export function resultToText(r, maxRows = 60) {
  if (!r.rows.length) return '(consulta executada com sucesso: 0 linhas)';
  const fmt = x => x === null ? 'NULL' : typeof x === 'number' && !Number.isInteger(x) ? String(Math.round(x * 100) / 100) : String(x);
  const lines = [r.columns.join(' | '), ...r.rows.slice(0, maxRows).map(row => row.map(fmt).join(' | '))];
  if (r.rows.length > maxRows || r.truncated) lines.push(`(... resultado truncado: mostrando ${Math.min(maxRows, r.rows.length)} linhas)`);
  return lines.join('\n');
}
