# Company Brain · Demo (MVP)

URL pública: https://company-brain-demo-seven.vercel.app  (projeto Vercel `company-brain-demo`, time lfslauria-6348s-projects)

## Estrutura
- `src/` PDFs originais · `public/docs/` PDFs servidos (catálogo re-comprimido sem perda de texto, mesmas 98 páginas)
- `scripts/chunk.py` ingestão: pdftotext -layout página a página, colunas viram " | ", páginas só-imagem puladas, páginas longas divididas repetindo o cabeçalho da tabela (guia químico p9/p10) → `data/chunks.json` (107 trechos)
- `scripts/build-index.mjs` (build na Vercel) gera embeddings via AI Gateway (OIDC) → `data/index.json`; sem acesso, a API gera no 1º acesso
- `lib/rag.mjs` busca híbrida (vetorial + BM25 com códigos) → RRF → Cohere Rerank → Claude Sonnet 5.5 (fallback GPT-6.1 Sol), citações [S#] validadas e renumeradas; "não sei"; modo busca (sem IA) com glossário PT→EN
- `lib/gateway.mjs` cliente HTTP do Vercel AI Gateway (sem dependências)
- `lib/erp.mjs` **fonte ERP/datalake simulada** (dados FICTÍCIOS de exemplo): camada semântica (dicionário de tabelas, colunas, junções e métricas como "pedido em atraso", "estoque disponível", "ponto de reposição"), validação de SQL (só um SELECT/WITH, sem comentários, sem PRAGMA/ATTACH/DDL/DML/CTE recursiva) e execução em **processo filho** com SQLite em memória (`node:sqlite`, Node 26 na Vercel, sem banco externo), `PRAGMA query_only` + authorizer só-leitura, máx. 200 linhas e timeout real de 3 s (SIGKILL)
- `data/erp_seed.sql` gerado por `scripts/gen_erp.py` (determinístico, seed 42): empresa fictícia "Dosatec Soluções em Dosagem Ltda.", snapshot 15/11/2026, 10 tabelas (~760 linhas): filiais (JDI/BET/CMC), fornecedores, produtos (códigos LMI reais: bombas PD, kits RPM, MP-100, cabo 57958, DC4500…), lista_tecnica (kit de reposição e acessórios 4-20 mA por bomba), clientes (indústrias brasileiras fictícias), estoque, pedidos_venda + itens_pedido, ordens_producao, pedidos_compra. Pedidos-âncora para demo: PV-26-0128 (PD74 1-822 S M, em atraso) e PV-26-0133 (PD76 3-842 S M + MP-100, Camaçari)
- Roteador (em `lib/rag.mjs`): 1 chamada ao modelo rápido classifica a pergunta em `documento` / `dados` / `ambos` (e já reescreve PT + EN + códigos).
  - documento: fluxo RAG original (2 chamadas de LLM)
  - dados: texto→SQL (cadeia `sql`: gpt-4.1 no plano free) → valida → executa → resposta só a partir do resultado (3 chamadas; +1 se a SQL falhar e for refeita). Ambígua ou falhou 2x → "não sei"
  - ambos: primeiro a SQL; os códigos de produto do resultado (ex.: PD76, 842, MP-100, 57958) entram na busca híbrida dos documentos; resposta única citando [n] documento/página e [n] ERP (3 chamadas de LLM + embedding + rerank)
  - fontes de dados no front: cartão compacto "ERP · consulta SQL" (tabelas consultadas + nº de linhas, SQL executado recolhível e fechado por padrão, selo "dados fictícios de exemplo"); sem tabela de resultado — a resposta vem em texto/tópicos (prompt proíbe tabelas e há filtro que converte tabela markdown em tópicos no servidor e no front)
- `api/chat.mjs`, `api/status.mjs` (status agora mostra também as contagens das tabelas do ERP) · `public/index.html` (chat) · `public/viewer.html` (pdf.js, abre na página citada, funciona no celular)

## Redeploy
`scripts/deploy-files.sh` → upload_file de cada arquivo alterado (Vercel MCP) → create_deployment (project company-brain-demo, target production) com sha/size.
Modelos configuráveis por env (listas separadas por vírgula): `ANSWER_MODELS`, `FAST_MODELS`, `SQL_MODELS`, `EMBED_MODELS`, `RERANK_MODELS`, além de `MIN_RERANK_SCORE`, `REQUEST_DEADLINE_MS` e `KW_MIN_SCORE`. `AI_GATEWAY_API_KEY` opcional (OIDC é usado por padrão).
Requisito de runtime: Node `>=22.13` (para `node:sqlite` sem flag experimental).

## Testes e CI
- Suíte local: `npm test` (`node --test tests/*.test.mjs`)
- Workflows em `.github/workflows/`: `ci.yml` (testes + checagem de sintaxe) e `pr-review.yml` (revisão automática de PRs via `code-review-agent`, requer secret `GEMINI_API_KEY`).

## Status 15/11/2026 (plano free do AI Gateway)
- Plano free: Claude/GPT-6 bloqueados ("Free tier users do not have access to this model"); limite de 5 req/min por modelo.
- Cadeias de modelos com fallback automático (lib/gateway.mjs, CHAINS): resposta = claude-sonnet-5.5 → gpt-6.1-sol → gpt-5.2 (em uso) → gpt-5 → gemini-2.5-flash → gpt-4.1;
  rápido/roteador = claude-haiku-5.5 → gpt-4.1-mini (em uso); sql = claude-sonnet-5.5 → gpt-4.1 (em uso) → gpt-5-mini → gemini-2.5-flash → gpt-4.1-mini (modelo separado para dividir o limite de 5 req/min); embeddings = cohere/embed-v5.0-fast (índice pré-gerado no build); rerank = cohere/rerank-v5-fast → v4-fast → v3.5 → voyage.
- Ao comprar créditos (plano pago) o app passa a usar Claude Sonnet 5.5 sozinho, sem mudar código.
- Diagnóstico: `/api/probe` enviando header `x-probe-key: <PROBE_KEY>` (env sensível no projeto; chave local em `.probe_key`). Teste: `SLEEP=8 scripts/eval.sh` (documentos) · `SLEEP=15 scripts/eval_erp.sh` (ERP: dados/ambos/documento/fora do escopo → `eval_erp_out.jsonl`)

## Fonte ERP (15/11/2026)
- Regerar a base: `python3 scripts/gen_erp.py` → `data/erp_seed.sql` (incluir no deploy). Env opcional: SQL_MODELS, SQL_TIMEOUT_MS.
- "Hoje" para o ERP é a data do snapshot (2026-11-15), não a data real, para os números de atraso ficarem estáveis na demo.
- Limitações: base pequena e fictícia; a SQL do modo "ambos" é gerada sem ver os documentos (o filtro técnico, ex.: compatibilidade química, é feito na resposta final); permissões por usuário/filial não implementadas; sem histórico de consultas persistido.
- Num cliente real: trocar o SQLite embarcado por conector só-leitura (réplica/views do ERP ou SQL do datalake) e escrever a camada semântica do cliente; o resto do fluxo continua igual.
