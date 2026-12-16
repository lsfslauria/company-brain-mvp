#!/bin/bash
# Testes da fonte ERP (dados / ambos / documento / fora do escopo) contra a URL pública
U=${1:-https://company-brain-demo-seven.vercel.app}; OUT=${2:-eval_erp_out.jsonl}; : > "$OUT"
while IFS= read -r q; do
  s=$(date +%s.%N)
  r=$(curl -s -X POST $U/api/chat -H 'content-type: application/json' --data "$(python3 -c 'import json,sys;print(json.dumps({"question":sys.argv[1]}))' "$q")")
  e=$(date +%s.%N)
  echo "$r" | python3 -c 'import json,sys;j=json.load(sys.stdin);j["question"]=sys.argv[1];j["wall_s"]=round(float(sys.argv[3])-float(sys.argv[2]),1);print(json.dumps(j,ensure_ascii=False))' "$q" "$s" "$e" >> $OUT 2>/dev/null || echo "{\"question\":\"$q\",\"error\":\"falha\"}" >> $OUT
  sleep ${SLEEP:-15}
done <<'Q'
Quais pedidos de venda estão em atraso?
Quais produtos estão abaixo do ponto de reposição em Jundiaí?
Qual foi o faturamento por filial em outubro de 2026?
O pedido PV-26-0128 usa a bomba PD74. Qual o kit de reposição e tem em estoque?
A bomba do pedido PV-26-0133 aceita 4–20 mA? Temos os acessórios necessários em Camaçari?
Quais bombas temos em estoque com cabeçote compatível com hipoclorito de sódio?
Qual kit RPM vai no cabeçote 842?
Qual o salário do gerente?
Q
python3 - $OUT <<'P'
import json,sys
for l in open(sys.argv[1]):
    if not l.strip(): continue
    j=json.loads(l); t=j.get('timings',{})
    print('='*100); print('Q:', j.get('question'), '| rota:', j.get('route'), '| status:', j.get('status'), '| model:', j.get('model'), '| sqlModel:', t.get('sqlModel'), '| tries:', t.get('sqlTries'), '| t_srv:', t.get('answer'), '| wall:', j.get('wall_s'), j.get('error',''), j.get('detail',''))
    print(j.get('answer'))
    s=j.get('sql') or {}
    if s: print('SQL:', s.get('sql'), '| erro:', s.get('error'))
    for c in j.get('citations',[]):
        if c.get('kind')=='erp': print('ERP:', c.get('tables'), f"{c.get('rowCount')} linha(s)", '| SQL:', c.get('sql'))
        else: print('DOC:', c.get('docTitle'), c.get('page'))
P
