#!/usr/bin/env python3
"""Gera sitemap.xml (índice) e sitemap-pages.xml a partir das páginas do site.

Uso (na raiz do repositório):  python3 scripts/gerar_sitemap.py

- Encontra as páginas públicas: index.html de cada pasta e os .html da raiz.
- Ignora páginas com <meta name="robots" content="noindex">, páginas sem
  conteúdo e as pastas listadas em EXCLUIR.
- lastmod = data do último commit que alterou a página. Para uma página que
  é a única da sua pasta (ex.: um jogo), conta qualquer arquivo da pasta
  (scripts, motor, ícones); para páginas com subpáginas (/, /jogos/), conta
  só o próprio .html.
"""
import os
import re
import subprocess
from xml.sax.saxutils import escape

SITE = "https://4devsbr.com.br"
RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

# Caminhos (relativos à raiz) que não devem ir para o sitemap.
EXCLUIR = [
    "404.html",
    "aplicativos/cursoespanhol",  # área de cadastro/administração
    "aplicativos/inventario",     # aplicativo interno (PWA)
    "ferramentas/jsonformatter/jsonformatter",  # cópia antiga (noindex)
    "_blog",                      # posts do blog (não são páginas do site)
    "scripts",
    "css",
    "js",
]


def excluido(rel):
    return any(rel == e or rel.startswith(e + "/") for e in EXCLUIR)


def data_commit(caminho):
    out = subprocess.run(
        ["git", "log", "-1", "--format=%cs", "--", caminho],
        cwd=RAIZ, capture_output=True, text=True, check=True,
    ).stdout.strip()
    return out


def publica(arquivo):
    with open(arquivo, encoding="utf-8", errors="ignore") as f:
        html = f.read()
    if re.search(r'<meta[^>]+name=["\']robots["\'][^>]+noindex', html, re.I):
        return False
    return bool(re.search(r"<title>\s*\S", html, re.I))


def paginas():
    achadas = []
    for pasta, subpastas, arquivos in os.walk(RAIZ):
        subpastas[:] = sorted(d for d in subpastas if not d.startswith("."))
        rel_pasta = os.path.relpath(pasta, RAIZ).replace(os.sep, "/")
        rel_pasta = "" if rel_pasta == "." else rel_pasta
        for nome in sorted(arquivos):
            if not nome.endswith(".html"):
                continue
            if rel_pasta and nome != "index.html":
                continue  # fora da raiz, só index.html vira página
            rel = f"{rel_pasta}/{nome}" if rel_pasta else nome
            if excluido(rel) or not publica(os.path.join(RAIZ, rel)):
                continue
            achadas.append(rel)
    return achadas


def url_de(rel):
    if rel == "index.html":
        return SITE + "/"
    if rel.endswith("/index.html"):
        return f"{SITE}/{rel[:-len('index.html')]}"
    return f"{SITE}/{rel}"


def main():
    lista = paginas()
    pastas_com_filhas = {
        os.path.dirname(os.path.dirname(p)) for p in lista if p.endswith("/index.html")
    }
    itens = []
    for rel in lista:
        pasta = os.path.dirname(rel)
        if rel.endswith("index.html") and pasta and pasta not in pastas_com_filhas:
            lastmod = data_commit(pasta)
        else:
            lastmod = data_commit(rel)
        itens.append((url_de(rel), lastmod))

    # Página inicial primeiro, depois em ordem alfabética.
    itens.sort(key=lambda i: (i[0] != SITE + "/", i[0]))

    linhas = ['<?xml version="1.0" encoding="UTF-8"?>',
              '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">']
    for loc, lastmod in itens:
        linhas.append(f"  <url><loc>{escape(loc)}</loc><lastmod>{lastmod}</lastmod></url>")
    linhas.append("</urlset>")
    with open(os.path.join(RAIZ, "sitemap-pages.xml"), "w", encoding="utf-8") as f:
        f.write("\n".join(linhas) + "\n")

    mais_recente = max(l for _, l in itens)
    indice = "\n".join([
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
        f"  <sitemap><loc>{SITE}/sitemap-pages.xml</loc><lastmod>{mais_recente}</lastmod></sitemap>",
        "</sitemapindex>",
    ])
    with open(os.path.join(RAIZ, "sitemap.xml"), "w", encoding="utf-8") as f:
        f.write(indice + "\n")

    print(f"{len(itens)} páginas em sitemap-pages.xml")


if __name__ == "__main__":
    main()
