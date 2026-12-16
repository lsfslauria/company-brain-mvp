"""Ingestão: extrai texto página a página (pdftotext -layout), limpa e divide em trechos."""
import json, re, subprocess, os
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DOCS = [
  {"id": "pd", "file": "LMI_PD_Series_DataSheet.pdf", "title": "Data Sheet LMI PD Series (rev 3, 11/2021)", "short": "Data Sheet PD"},
  {"id": "cat", "file": "LMI_Catalogo_2022.pdf", "title": "Catálogo LMI (maio/2022)", "short": "Catálogo LMI 2022"},
]
CAT_SECTIONS = [  # (página inicial, seção)
 (1,"Capa e contatos"),(4,"Índice do catálogo"),(5,"Visão geral das séries (capacidade)"),(7,"Guia de resistência química"),
 (11,"Seção I · Bombas dosadoras eletrônicas"),(12,"Bombas LMI · visão geral e seleção"),(13,"Série PD"),(18,"Série Excel AD"),
 (23,"Série B"),(28,"Série C"),(37,"Série E (à prova de explosão)"),(43,"Peças de reposição · bombas eletrônicas"),
 (44,"Kits RPM (manutenção preventiva)"),(45,"Acionamentos (drives)"),(46,"Cabeçotes / Liquid Ends"),(47,"Acessórios"),
 (54,"Peças por número"),(58,"Seção II · Bombas motorizadas"),(59,"Excel XR"),(72,"Série G · SD"),(79,"Série G · SG"),
 (85,"Série G · peças por número"),(87,"Seção III · Controladores"),(89,"Controladores de condutividade"),
 (93,"Controladores de pH e ORP"),(96,"Chave de fluxo e temporizador"),(98,"Contracapa")]
PD_SECTIONS = {1:"Visão geral, especificações e recursos",2:"Seleção / código de pedido · Output Code 1 e 4",3:"Seleção / código de pedido · Output Code 5 e 6",4:"Dimensões e desempenho AutoPrime"}
MAXC = 3800

def section(doc, p):
    if doc == "pd": return PD_SECTIONS[p]
    s = CAT_SECTIONS[0][1]
    for start, name in CAT_SECTIONS:
        if p >= start: s = name
    return s

def clean(t):
    out = []
    for ln in t.splitlines():
        if re.search(r"Tel: \+1 \(866\)", ln): continue
        ln = ln.rstrip()
        ln = re.sub(r"\s{3,}", " | ", ln.strip())
        out.append(ln)
    t = "\n".join(out)
    return re.sub(r"\n{3,}", "\n\n", t).strip()

def split(text, header):
    if len(text) <= MAXC: return [text]
    lines = text.split("\n"); parts, cur = [], []
    budget = MAXC - len(header)
    for ln in lines:
        if sum(len(x)+1 for x in cur) + len(ln) > budget and cur:
            parts.append("\n".join(cur)); cur = []
        cur.append(ln)
    if cur: parts.append("\n".join(cur))
    return [parts[0]] + [header + "\n[...continuação da página...]\n" + p for p in parts[1:]]

chunks = []
for d in DOCS:
    path = os.path.join(ROOT, "src", d["file"])
    n = int(re.search(r"Pages:\s+(\d+)", subprocess.check_output(["pdfinfo", path], text=True)).group(1))
    d["pages"] = n
    for p in range(1, n+1):
        raw = subprocess.check_output(["pdftotext", "-layout", "-f", str(p), "-l", str(p), path, "-"], text=True, stderr=subprocess.DEVNULL)
        t = clean(raw)
        if len(re.sub(r"\W", "", t)) < 120:  # páginas só com imagem/divisória
            continue
        lines = [l for l in t.split("\n") if l.strip()]
        if d["id"] == "cat" and p in (9, 10):
            k = next(i for i, l in enumerate(lines) if l.startswith("Chemical"))
            header = "\n".join(lines[:k+1])
        else:
            header = "\n".join(lines[:2])
        for i, part in enumerate(split(t, header)):
            chunks.append({"id": f"{d['id']}-p{p}-{i}", "doc": d["id"], "page": p, "part": i,
                           "section": section(d["id"], p), "text": part})
json.dump({"docs": DOCS, "chunks": chunks}, open(os.path.join(ROOT, "data", "chunks.json"), "w"), ensure_ascii=False)
print(len(chunks), "chunks;", sum(len(c["text"]) for c in chunks), "chars; max", max(len(c["text"]) for c in chunks))
print("skipped pages:", sorted({(d['id'],p) for d in DOCS for p in range(1,d['pages']+1)} - {(c['doc'],c['page']) for c in chunks}))
