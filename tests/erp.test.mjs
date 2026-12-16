import test from 'node:test';
import assert from 'node:assert/strict';
import { validateSql, resultToText, runSql, erpStatus } from '../lib/erp.mjs';

test('validateSql aceita SELECT e WITH válidos e remove markdown fences', () => {
  const res = validateSql('```sql\nSELECT cod_produto FROM produtos LIMIT 5;\n```');
  assert.equal(res.ok, true);
  assert.equal(res.sql, 'SELECT cod_produto FROM produtos LIMIT 5');

  const cte = validateSql('WITH x AS (SELECT 1 AS n) SELECT n FROM x');
  assert.equal(cte.ok, true);
});

test('validateSql bloqueia DML, DDL, comentários, múltiplas instruções e funções DoS', () => {
  for (const bad of [
    '',
    'DELETE FROM produtos',
    'SELECT 1; DROP TABLE produtos',
    'SELECT 1 -- comentario',
    'SELECT /* bloco */ 1',
    'WITH RECURSIVE r(x) AS (SELECT 1 UNION ALL SELECT x+1 FROM r) SELECT * FROM r',
    'PRAGMA table_info(produtos)',
    'SELECT randomblob(100000000)',
    'SELECT zeroblob(100000000)',
  ]) {
    assert.equal(validateSql(bad).ok, false, `esperava rejeição para: ${bad}`);
  }
});

test('validateSql preserva literais e identificadores com caracteres especiais', () => {
  assert.equal(validateSql("SELECT * FROM produtos WHERE descricao LIKE '/*ok*/;drop'").ok, true);
  assert.equal(validateSql('SELECT 1 AS [a/*b]').ok, true);
  assert.equal(validateSql('SELECT 1 AS `a;b`').ok, true);
});

test('resultToText formata linhas, nulos e truncamento', () => {
  assert.equal(resultToText({ rows: [] }), '(consulta executada com sucesso: 0 linhas)');
  const txt = resultToText({
    columns: ['cod', 'val'],
    rows: [
      ['PD74', 10.125],
      ['MP-100', null],
    ],
    truncated: true,
  }, 1);
  assert.match(txt, /cod \| val/);
  assert.match(txt, /PD74 \| 10\.13/);
  assert.match(txt, /resultado truncado: mostrando 1 linhas/);
});

let hasNodeSqlite = false;
try {
  await import('node:sqlite');
  hasNodeSqlite = true;
} catch {
  hasNodeSqlite = false;
}

test('runSql e erpStatus executam consultas reais quando node:sqlite está disponível', { skip: !hasNodeSqlite }, async () => {
  const st = await erpStatus();
  assert.equal(st.ficticio, true);
  assert.equal(st.tabelas.filiais, 3);

  const r = await runSql("SELECT cod_filial FROM filiais ORDER BY cod_filial");
  assert.equal(r.ok, true);
  assert.deepEqual(r.rows, [['BET'], ['CMC'], ['JDI']]);
});
