#!/bin/bash
# Roda as perguntas de teste contra a URL pública e salva as respostas
U=${1:-https://company-brain-demo-seven.vercel.app}; OUT=${2:-/workspace/company-brain-mvp/eval_out.jsonl}; : > $OUT
while IFS= read -r q; do
  curl -s -X POST $U/api/chat -H 'content-type: application/json' --data "$(python3 -c 'import json,sys;print(json.dumps({"question":sys.argv[1]}))' "$q")" >> $OUT; echo >> $OUT; sleep ${SLEEP:-0}
done <<'Q'
Qual bomba PD aguenta 250 psi com vazão perto de 2 LPH?
O que significa o código PD74 1-927 S M?
Qual kit RPM vai no cabeçote 842?
A PD7 aceita 4–20 mA? Precisa de acessório?
Que material de cabeçote usar para hipoclorito de sódio?
Para que serve o controlador DC4500?
Qual o salário do gerente?
Q
python3 - $OUT <<'P'
import json,sys
for l in open(sys.argv[1]):
    if not l.strip(): continue
    j=json.loads(l)
    print('='*90); print('Q:', j.get('query',{}).get('standalone'), '| status:', j.get('status'), '| model:', j.get('model'), '| t:', j.get('timings',{}).get('answer'), '| emb:', j.get('timings',{}).get('embedModel'), '| rr:', j.get('timings',{}).get('rerankModel'), j.get('error',''), j.get('detail',''), j.get('aiError',''))
    print(j.get('answer'))
    print('CIT:', [(c['docTitle'], c['page']) for c in j.get('citations',[])], '| invalid:', j.get('invalidCitations'))
    print('TOP:', [(r['id'], round(r['score'] or 0,2)) for r in j.get('retrieved',[])][:6])
P
