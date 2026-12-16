#!/usr/bin/env python3
"""Gera a base ERP FICTÍCIA de exemplo (data/erp_seed.sql). Determinística (seed 42).
Empresa fictícia: "Dosatec Soluções em Dosagem Ltda." (distribuidora/montadora de sistemas com bombas LMI).
Snapshot do ERP: 2026-11-15. Todos os nomes de clientes, CNPJs, pedidos e quantidades são inventados."""
import random, datetime as dt, os
random.seed(42)
SNAP = dt.date(2026, 11, 15)
D = lambda d: d.isoformat()

filiais = [("JDI", "CD Jundiaí", "Jundiaí", "SP"), ("BET", "Filial Betim", "Betim", "MG"), ("CMC", "Filial Camaçari", "Camaçari", "BA")]
fornecedores = [
  ("F001", "Milton Roy LLC (LMI) - importação", "EUA", "Ivyland/PA", 75, "A"),
  ("F002", "Importadora Atlântico Comex Ltda.", "Brasil", "Santos/SP", 45, "B"),
  ("F003", "Cabos & Conexões Paulista Ltda.", "Brasil", "Guarulhos/SP", 12, "A"),
  ("F004", "Plastifluor Componentes Técnicos Ltda.", "Brasil", "Joinville/SC", 20, "B"),
  ("F005", "Eletrocontrol Automação Ind. Ltda.", "Brasil", "Campinas/SP", 25, "A"),
  ("F006", "TransLog Embalagens Industriais Ltda.", "Brasil", "Sorocaba/SP", 7, "C"),
]
# produtos: cod, descricao, tipo, linha, cabecote, material_cabecote, unidade, preco, custo, fornecedor, lead
P = []
def pump(cod, desc, cab, mat, preco):
  P.append((cod, desc, "bomba", "Série PD", cab, mat, "UN", preco, round(preco*0.58, 2), "F001", 75))
pump("PD04 1-822 S I", "Bomba dosadora PD04 manual, 0,68 GPH/250 psi, cabeçote 822 PVDF, conexão imperial", "822", "PVDF", 6890)
pump("PD74 1-822 S M", "Bomba dosadora PD74 enhanced, 0,68 GPH/250 psi, cabeçote 822 PVDF, conexão métrica", "822", "PVDF", 9450)
pump("PD74 3-823 S M", "Bomba dosadora PD74 enhanced, 0,68 GPH/250 psi, cabeçote 823 PVDF/PTFE, plug DIN", "823", "PVDF", 9620)
pump("PD74 1-927 N P", "Bomba dosadora PD74 enhanced, cabeçote 927 316SS, 1/4\" NPT", "927", "316SS", 12980)
pump("PD74 3-A28 H M", "Bomba dosadora PD74 enhanced AutoPrime, cabeçote A28 PVC (hipoclorito)", "A28", "PVC", 10350)
pump("PD05 1-832 S I", "Bomba dosadora PD05 manual, 1,1 GPH/110 psi, cabeçote 832 PVDF", "832", "PVDF", 6750)
pump("PD75 3-838 S M", "Bomba dosadora PD75 enhanced, 1,1 GPH/110 psi, cabeçote 838 PVC", "838", "PVC", 9180)
pump("PD06 1-842 S I", "Bomba dosadora PD06 manual, 2,0 GPH/50 psi, cabeçote 842 PVDF", "842", "PVDF", 6620)
pump("PD76 3-842 S M", "Bomba dosadora PD76 enhanced, 2,0 GPH/50 psi, cabeçote 842 PVDF", "842", "PVDF", 9050)
pump("PD76 3-947 N P", "Bomba dosadora PD76 enhanced, cabeçote 947 316SS, 1/4\" NPT", "947", "316SS", 12640)
pump("PD01 1-907 N P", "Bomba dosadora PD01 manual, 0,25 GPH/450 psi, cabeçote 907 316SS", "907", "316SS", 11200)
pump("PD71 3-907 N P", "Bomba dosadora PD71 enhanced, 0,25 GPH/450 psi, cabeçote 907 316SS", "907", "316SS", 13900)
kits = {"RPM-822": 690, "RPM-823": 720, "RPM-927": 1480, "RPM-A20A": 980, "RPM-832": 700, "RPM-842": 710, "RPM-843": 740, "RPM-947": 1520, "RPM-907": 1450, "RPM-929": 760}
for k, pr in kits.items():
  P.append((k, f"Kit de reposição (RPM) {k} para cabeçote LMI", "kit_reposicao", "Peças LMI", None, None, "KIT", pr, round(pr*0.52, 2), "F001", 60))
P += [
  ("MP-100", "Pulse Pacer MP-100 (conversor 4-20 mA para pulsos)", "acessorio", "Acessórios LMI", None, None, "UN", 2350, 1290, "F001", 75),
  ("57958", "Cabo adaptador 57958 para MP-100 / PD7", "acessorio", "Acessórios LMI", None, None, "UN", 380, 165, "F003", 12),
  ("35643", "Cilindro de calibração 200 ml, tampa selada", "acessorio", "Acessórios LMI", None, None, "UN", 420, 210, "F002", 45),
  ("35644", "Cilindro de calibração 1000 ml, tampa selada", "acessorio", "Acessórios LMI", None, None, "UN", 560, 280, "F002", 45),
  ("54783", "Kit tubo UV 1/4\"", "acessorio", "Acessórios LMI", None, None, "KIT", 310, 140, "F004", 20),
  ("54784", "Kit tubo UV 3/8\"", "acessorio", "Acessórios LMI", None, None, "KIT", 340, 155, "F004", 20),
  ("77382", "Kit de conexão de tubo 1/4\"", "acessorio", "Acessórios LMI", None, None, "KIT", 190, 82, "F004", 20),
  ("48851", "Cabo de força USA 120V", "acessorio", "Acessórios LMI", None, None, "UN", 95, 38, "F003", 12),
  ("48852", "Cabo de força 230V", "acessorio", "Acessórios LMI", None, None, "UN", 98, 40, "F003", 12),
  ("DC4500-1-0-0-A-0", "Controlador de condutividade Liquitron DC4500, 115 VAC, sem sonda", "controlador", "Controladores LMI", None, None, "UN", 8900, 5100, "F001", 90),
  ("DC4500-2-3-2-A-2", "Controlador de condutividade Liquitron DC4500, 220-250 VAC, com sonda e manifold", "controlador", "Controladores LMI", None, None, "UN", 11800, 6900, "F001", 90),
  ("DC4000-02-0", "Controlador de condutividade Liquitron DC4000, 230VAC", "controlador", "Controladores LMI", None, None, "UN", 7400, 4200, "F001", 90),
  ("34752", "Sonda de carbono com manifold, chave de fluxo e válvula de amostra", "acessorio", "Controladores LMI", None, None, "UN", 2900, 1600, "F001", 75),
  ("37535-20", "Cabo de extensão 20 ft para sonda de carbono", "acessorio", "Controladores LMI", None, None, "UN", 460, 220, "F005", 25),
  ("SKD-PD-200L", "Skid de dosagem montado (bomba PD + tanque 200 L + painel) - fabricação própria", "skid", "Fabricação própria", None, None, "UN", 24800, 14600, None, 20),
  ("SKD-TR-DC", "Skid de tratamento torre de resfriamento (DC4500 + 2 bombas PD7) - fabricação própria", "skid", "Fabricação própria", None, None, "UN", 46500, 27800, None, 25),
]
cod_set = {p[0] for p in P}
# lista técnica / peças vinculadas (como no cadastro do ERP)
kit_by_head = {"822": "RPM-822", "823": "RPM-823", "927": "RPM-927", "A28": "RPM-A20A", "832": "RPM-832", "838": "RPM-832", "842": "RPM-842", "947": "RPM-947", "907": "RPM-907"}
LT = []
for p in P:
  if p[2] == "bomba":
    LT.append((p[0], kit_by_head[p[4]], "kit de reposição", 1))
    if p[0].startswith("PD7"):
      LT.append((p[0], "MP-100", "acessório p/ entrada 4-20 mA", 1)); LT.append((p[0], "57958", "acessório p/ entrada 4-20 mA", 1))
LT += [("SKD-PD-200L", "PD74 1-822 S M", "componente", 1), ("SKD-PD-200L", "35643", "componente", 1),
       ("SKD-TR-DC", "DC4500-2-3-2-A-2", "componente", 1), ("SKD-TR-DC", "PD76 3-842 S M", "componente", 2), ("SKD-TR-DC", "34752", "componente", 1)]

clientes = [
  ("C001", "Aços Vale do Paraíba S.A.", "Taubaté", "SP", "Siderurgia"), ("C002", "Metalúrgica Santa Bárbara Ltda.", "Santa Bárbara d'Oeste", "SP", "Metalurgia"),
  ("C003", "Fundição Mineira de Ferro Ltda.", "Sete Lagoas", "MG", "Fundição"), ("C004", "Laminados Contagem Ind. Ltda.", "Contagem", "MG", "Siderurgia"),
  ("C005", "Petroquímica Recôncavo S.A.", "Camaçari", "BA", "Petroquímica"), ("C006", "Celulose Rio Doce Ltda.", "Aracruz", "ES", "Papel e celulose"),
  ("C007", "Usina Açucareira Boa Esperança S.A.", "Sertãozinho", "SP", "Sucroenergético"), ("C008", "Galvanoplastia Joinvilense Ltda.", "Joinville", "SC", "Tratamento de superfície"),
  ("C009", "Alumínio Poços de Caldas Ind. Ltda.", "Poços de Caldas", "MG", "Metalurgia"), ("C010", "Saneamento Integrado do Sul S.A.", "Curitiba", "PR", "Saneamento"),
  ("C011", "Cervejaria Serra Gaúcha Ltda.", "Caxias do Sul", "RS", "Alimentos e bebidas"), ("C012", "Química Fina Paulínia Ltda.", "Paulínia", "SP", "Química"),
  ("C013", "Forjaria Ipatinga S.A.", "Ipatinga", "MG", "Siderurgia"), ("C014", "Têxtil Blumenau Industrial Ltda.", "Blumenau", "SC", "Têxtil"),
  ("C015", "Frigorífico Cerrado Ltda.", "Rio Verde", "GO", "Alimentos e bebidas"), ("C016", "Mineração Quadrilátero Ltda.", "Itabira", "MG", "Mineração"),
  ("C017", "Termelétrica Pecém Energia S.A.", "São Gonçalo do Amarante", "CE", "Energia"), ("C018", "Papelão Ondulado Mogi Ltda.", "Mogi das Cruzes", "SP", "Papel e celulose"),
  ("C019", "Autopeças Sorocaba Ind. Ltda.", "Sorocaba", "SP", "Automotivo"), ("C020", "Laticínios Vale Verde Ltda.", "Juiz de Fora", "MG", "Alimentos e bebidas"),
  ("C021", "Siderúrgica Nordeste Aços Ltda.", "Maracanaú", "CE", "Siderurgia"), ("C022", "Fertilizantes Baía de Aratu S.A.", "Candeias", "BA", "Química"),
  ("C023", "Tubos e Perfis Guarulhos Ltda.", "Guarulhos", "SP", "Metalurgia"), ("C024", "Cimento Serra Azul S.A.", "Pedro Leopoldo", "MG", "Mineração"),
  ("C025", "Hospital Regional Campinas (utilidades)", "Campinas", "SP", "Serviços"), ("C026", "Vidraria Jacareí Ltda.", "Jacareí", "SP", "Vidro"),
]
vend = ["Ana Ribeiro", "Carlos Menezes", "Juliana Prado", "Rafael Costa"]
def cnpj(i): return f"{10+i:02d}.{(i*137)%1000:03d}.{(i*311)%1000:03d}/0001-{(i*7)%100:02d}"
filial_uf = {"SP": "JDI", "MG": "BET", "BA": "CMC", "ES": "BET", "CE": "CMC", "GO": "BET", "PR": "JDI", "SC": "JDI", "RS": "JDI"}

pumps = [p for p in P if p[2] == "bomba"]; kitsP = [p for p in P if p[2] == "kit_reposicao"]
acc = [p for p in P if p[2] == "acessorio"]; ctrl = [p for p in P if p[2] == "controlador"]; skids = [p for p in P if p[2] == "skid"]
price = {p[0]: p[7] for p in P}
pedidos, itens = [], []
start = dt.date(2026, 1, 5)
for n in range(1, 141):
  num = f"PV-26-{n:04d}"
  c = random.choice(clientes)
  d0 = start + dt.timedelta(days=int((SNAP - start).days * (n - 1) / 140) + random.randint(0, 2))
  if d0 > SNAP: d0 = SNAP - dt.timedelta(days=1)
  prazo = random.choice([10, 15, 20, 30, 45])
  prev = d0 + dt.timedelta(days=prazo)
  age = (SNAP - d0).days
  r = random.random()
  if r < 0.04: st = "cancelado"
  elif age <= 55: st = random.choices(["aberto", "em separação", "faturado", "entregue"], weights=[35, 20, 15, 30 if prev < SNAP else 5])[0]
  else: st = "entregue" if r < 0.96 else "faturado"
  real = None
  if st == "entregue":
    real = prev + dt.timedelta(days=random.choice([-3, -1, 0, 0, 1, 2, 4, 7, 12]))
    if real > SNAP: real = SNAP
  fil = filial_uf[c[3]] if random.random() < 0.85 else random.choice(["JDI", "BET", "CMC"])
  cond = random.choice(["28 dias", "30/60 dias", "à vista", "30/60/90 dias"])
  # itens
  lines = []
  nb = random.choice([1, 1, 2, 2, 3, 4])
  pool = random.choices([pumps, kitsP, acc, ctrl, skids], weights=[45, 25, 20, 6, 4], k=nb)
  used = set()
  for pl in pool:
    p = random.choice(pl)
    if p[0] in used: continue
    used.add(p[0])
    q = {"bomba": random.choice([1, 1, 2, 2, 3, 4, 6]), "kit_reposicao": random.choice([1, 2, 2, 4, 6, 10]), "acessorio": random.choice([1, 2, 3, 5, 10]), "controlador": random.choice([1, 1, 2]), "skid": 1}[p[2]]
    desc = random.choice([0, 0, 0, 3, 5, 8])
    lines.append([p[0], q, price[p[0]], desc])
  # pedidos-âncora para a demo
  if n == 128: c = clientes[1]; fil = "JDI"; lines = [["PD74 1-822 S M", 4, price["PD74 1-822 S M"], 5], ["RPM-822", 4, price["RPM-822"], 5]]; st = "aberto"; real = None; d0 = dt.date(2026, 10, 20); prev = dt.date(2026, 11, 10)
  if n == 133: c = clientes[4]; fil = "CMC"; lines = [["PD76 3-842 S M", 2, price["PD76 3-842 S M"], 0], ["MP-100", 2, price["MP-100"], 0]]; st = "em separação"; real = None; d0 = dt.date(2026, 10, 29); prev = dt.date(2026, 11, 28)
  for i, (cp, q, pu, ds) in enumerate(lines, 1):
    qe = q if st in ("entregue", "faturado") else 0
    itens.append((num, i, cp, q, pu, ds, qe))
  tot = round(sum(q * pu * (1 - ds / 100) for cp, q, pu, ds in lines), 2)
  pedidos.append((num, c[0], fil, D(d0), D(prev), D(real) if real else None, st, cond, tot))

# estoque
estoque = []
for p in P:
  if p[2] == "skid": continue
  for f in filiais:
    base = {"bomba": 6, "kit_reposicao": 10, "acessorio": 14, "controlador": 2}[p[2]]
    if f[0] != "JDI": base = max(1, base // 2)
    fis = max(0, int(random.gauss(base * 1.6, base * 0.9)))
    pr_ = max(1, int(base * 0.8)); res = random.randint(0, max(0, fis // 3))
    ult = SNAP - dt.timedelta(days=random.randint(0, 70))
    estoque.append([p[0], f[0], fis, res, pr_, ult])
def setst(cod, fil, fis, res, pr_):
  for e in estoque:
    if e[0] == cod and e[1] == fil: e[2], e[3], e[4] = fis, res, pr_
setst("RPM-822", "JDI", 14, 4, 8); setst("RPM-822", "BET", 3, 0, 4); setst("RPM-822", "CMC", 0, 0, 3)
setst("PD74 1-822 S M", "JDI", 5, 4, 3); setst("RPM-842", "JDI", 6, 2, 8); setst("RPM-842", "CMC", 2, 0, 3)
setst("MP-100", "CMC", 1, 1, 2); setst("MP-100", "JDI", 7, 2, 3); setst("57958", "JDI", 0, 0, 5); setst("57958", "CMC", 4, 0, 3)
setst("PD76 3-842 S M", "CMC", 2, 2, 2); setst("DC4500-2-3-2-A-2", "JDI", 3, 1, 2)

# ordens de produção (montagem de skids e bombas configuradas)
ops = []
for n in range(1, 47):
  p = random.choice(skids + pumps[:6])
  fil = "JDI" if p[2] == "skid" or random.random() < 0.7 else "BET"
  ini = dt.date(2026, 1, 12) + dt.timedelta(days=int(318 * (n - 1) / 46) + random.randint(0, 3))
  prevf = ini + dt.timedelta(days=random.choice([5, 7, 10, 15]))
  if ini > SNAP: st = "planejada"; fim = None
  elif prevf < SNAP - dt.timedelta(days=25) or (prevf < SNAP and random.random() < 0.6): st = "concluída"; fim = min(SNAP, prevf + dt.timedelta(days=random.choice([-1, 0, 0, 1, 3, 6])))
  else: st = random.choice(["em produção", "em produção", "liberada"]); fim = None
  ped = random.choice([x for x in pedidos if x[3] <= D(ini)][-15:])[0] if random.random() < 0.5 else None
  ops.append((f"OP-26-{n:04d}", p[0], fil, random.choice([1, 2, 3, 5]) if p[2] != "skid" else random.choice([1, 1, 2]), D(ini), D(prevf), D(fim) if fim else None, st, ped))
ops.append(("OP-26-0047", "SKD-PD-200L", "JDI", 2, "2026-11-03", "2026-11-12", None, "em produção", "PV-26-0128"))
ops.append(("OP-26-0048", "SKD-TR-DC", "JDI", 1, "2026-11-20", "2026-12-05", None, "planejada", None))

# pedidos de compra
pcs = []
buyables = [p for p in P if p[9]]
for n in range(1, 59):
  p = random.choice(buyables)
  em = dt.date(2026, 1, 8) + dt.timedelta(days=int(305 * (n - 1) / 58) + random.randint(0, 3))
  lead = next(f[4] for f in fornecedores if f[0] == p[9])
  prevr = em + dt.timedelta(days=lead + random.randint(-5, 10))
  if prevr < SNAP - dt.timedelta(days=3) and random.random() < 0.9: st = "recebido"; rec = prevr + dt.timedelta(days=random.choice([-4, 0, 2, 5, 9, 15]))
  else: st = random.choice(["emitido", "em trânsito"]); rec = None
  if rec and rec > SNAP: rec = SNAP
  q = {"bomba": random.choice([5, 10, 20]), "kit_reposicao": random.choice([10, 20, 30]), "acessorio": random.choice([10, 20, 50]), "controlador": random.choice([2, 4, 5])}[p[2]]
  pcs.append((f"PC-26-{n:04d}", p[9], p[0], random.choice(["JDI", "JDI", "BET", "CMC"]), q, p[8], D(em), D(prevr), D(rec) if rec else None, st))
pcs.append(("PC-26-0059", "F001", "RPM-822", "JDI", 30, 359.0, "2026-10-02", "2026-12-08", None, "em trânsito"))
pcs.append(("PC-26-0060", "F003", "57958", "JDI", 20, 165.0, "2026-11-06", "2026-11-18", None, "emitido"))

def v(x):
  if x is None: return "NULL"
  if isinstance(x, (int, float)): return repr(x)
  return "'" + str(x).replace("'", "''") + "'"
out = ["-- BASE ERP FICTÍCIA DE EXEMPLO (Company Brain demo). Snapshot 2026-11-15. Nenhum dado real.", "BEGIN;"]
out += ["""CREATE TABLE filiais (cod_filial TEXT PRIMARY KEY, nome TEXT, cidade TEXT, uf TEXT);
CREATE TABLE fornecedores (cod_fornecedor TEXT PRIMARY KEY, razao_social TEXT, pais TEXT, cidade TEXT, lead_time_medio_dias INTEGER, classificacao TEXT);
CREATE TABLE produtos (cod_produto TEXT PRIMARY KEY, descricao TEXT, tipo TEXT, linha TEXT, cabecote TEXT, material_cabecote TEXT, unidade TEXT, preco_lista REAL, custo_padrao REAL, cod_fornecedor TEXT REFERENCES fornecedores, lead_time_dias INTEGER);
CREATE TABLE lista_tecnica (cod_produto TEXT REFERENCES produtos, cod_componente TEXT REFERENCES produtos, tipo_vinculo TEXT, quantidade REAL);
CREATE TABLE clientes (cod_cliente TEXT PRIMARY KEY, razao_social TEXT, cnpj TEXT, cidade TEXT, uf TEXT, segmento TEXT, vendedor TEXT);
CREATE TABLE estoque (cod_produto TEXT REFERENCES produtos, cod_filial TEXT REFERENCES filiais, qtd_fisica INTEGER, qtd_reservada INTEGER, ponto_reposicao INTEGER, data_ultima_movimentacao TEXT, PRIMARY KEY (cod_produto, cod_filial));
CREATE TABLE pedidos_venda (num_pedido TEXT PRIMARY KEY, cod_cliente TEXT REFERENCES clientes, cod_filial TEXT REFERENCES filiais, data_pedido TEXT, data_entrega_prevista TEXT, data_entrega_real TEXT, status TEXT, condicao_pagamento TEXT, valor_total REAL);
CREATE TABLE itens_pedido (num_pedido TEXT REFERENCES pedidos_venda, item INTEGER, cod_produto TEXT REFERENCES produtos, quantidade INTEGER, preco_unitario REAL, desconto_pct REAL, qtd_entregue INTEGER, PRIMARY KEY (num_pedido, item));
CREATE TABLE ordens_producao (num_op TEXT PRIMARY KEY, cod_produto TEXT REFERENCES produtos, cod_filial TEXT REFERENCES filiais, quantidade INTEGER, data_inicio TEXT, data_fim_prevista TEXT, data_fim_real TEXT, status TEXT, num_pedido TEXT REFERENCES pedidos_venda);
CREATE TABLE pedidos_compra (num_pc TEXT PRIMARY KEY, cod_fornecedor TEXT REFERENCES fornecedores, cod_produto TEXT REFERENCES produtos, cod_filial TEXT REFERENCES filiais, quantidade INTEGER, preco_unitario REAL, data_emissao TEXT, data_prevista TEXT, data_recebimento TEXT, status TEXT);"""]
def ins(t, rows):
  for r in rows: out.append(f"INSERT INTO {t} VALUES ({','.join(v(x) for x in r)});")
ins("filiais", filiais); ins("fornecedores", fornecedores); ins("produtos", P); ins("lista_tecnica", LT)
ins("clientes", [(c[0], c[1], cnpj(i), c[2], c[3], c[4], vend[i % 4]) for i, c in enumerate(clientes)])
ins("estoque", [(e[0], e[1], e[2], e[3], e[4], D(e[5])) for e in estoque]); ins("pedidos_venda", pedidos); ins("itens_pedido", itens)
ins("ordens_producao", ops); ins("pedidos_compra", pcs)
out.append("COMMIT;")
path = os.path.join(os.path.dirname(__file__), "..", "data", "erp_seed.sql")
open(path, "w").write("\n".join(out) + "\n")
print("linhas:", {t: len(r) for t, r in [("filiais", filiais), ("fornecedores", fornecedores), ("produtos", P), ("lista_tecnica", LT), ("clientes", clientes), ("estoque", estoque), ("pedidos_venda", pedidos), ("itens_pedido", itens), ("ordens_producao", ops), ("pedidos_compra", pcs)]})
