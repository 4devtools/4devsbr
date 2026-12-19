#!/usr/bin/env python3
"""Envia os posts de _blog/posts/ para o Blogger como RASCUNHOS.

Nunca publica nada: só cria ou atualiza rascunhos. A publicação é sempre
manual, pelo painel do Blogger.

Para cada arquivo _blog/posts/*.html:
  - já existe rascunho desta página  -> atualiza o rascunho (se o texto mudou);
  - já existe post PUBLICADO          -> se algum post publicado da página
                                         (o original ou um "[Atualização]"
                                         publicado) já tem este texto, nada a
                                         fazer; senão cria/atualiza o rascunho
                                         "[Atualização] <título>" com o texto
                                         novo, para você revisar e copiar;
  - não existe nada                   -> cria um rascunho novo.

Arquivos que não mudaram desde o último envio são ignorados.

Variáveis de ambiente: BLOGGER_CLIENT_ID, BLOGGER_CLIENT_SECRET,
BLOGGER_REFRESH_TOKEN e, opcional, BLOGGER_BLOG_ID.
Use --verificar para só testar o token (usado na checagem semanal).
Use --simular para só mostrar o que seria feito (não precisa de credenciais
se combinado com --sem-blog).
"""
import glob
import hashlib
import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

BLOG_ID = os.environ.get("BLOGGER_BLOG_ID", "7695761852959010390")
API = f"https://www.googleapis.com/blogger/v3/blogs/{BLOG_ID}/posts"
PASTA = os.path.join(os.path.dirname(os.path.abspath(__file__)), "posts")
PREFIXO_ATUALIZACAO = "[Atualização] "
MARCA = re.compile(r"<!-- 4devsbr:(pagina|atualizacao)=(\S+) v=([0-9a-f]+) -->")


def ler_post(caminho):
    texto = open(caminho, encoding="utf-8").read()
    m = re.match(r"\s*<!--(.*?)-->\s*", texto, re.S)
    if not m:
        sys.exit(f"{caminho}: falta o cabeçalho <!-- Título: ... -->")
    campos = {}
    for linha in m.group(1).splitlines():
        if ":" in linha:
            k, v = linha.split(":", 1)
            campos[k.strip().lower()] = v.strip()
    for obrig in ("título", "página"):
        if not campos.get(obrig):
            sys.exit(f"{caminho}: cabeçalho sem '{obrig.capitalize()}:'")
    corpo = texto[m.end():].strip()
    marcadores = [x.strip() for x in campos.get("marcadores", "").split(",") if x.strip()]
    versao = hashlib.sha1(
        json.dumps([campos["título"], marcadores, corpo], ensure_ascii=False).encode()
    ).hexdigest()[:12]
    return {
        "arquivo": os.path.basename(caminho),
        "titulo": campos["título"],
        "marcadores": marcadores,
        "pagina": campos["página"],
        "post": campos.get("post", ""),
        "corpo": corpo,
        "versao": versao,
    }


def versao_de(post):
    m = MARCA.search(post.get("content", ""))
    return m.group(3) if m else None


def normalizar(html):
    html = MARCA.sub("", html)
    html = re.sub(r"^\s*<!--.*?-->", "", html, flags=re.S)  # cabeçalho colado à mão
    return re.sub(r"\s+", " ", html).strip()


def token():
    dados = urllib.parse.urlencode({
        "client_id": os.environ["BLOGGER_CLIENT_ID"],
        "client_secret": os.environ["BLOGGER_CLIENT_SECRET"],
        "refresh_token": os.environ["BLOGGER_REFRESH_TOKEN"],
        "grant_type": "refresh_token",
    }).encode()
    try:
        with urllib.request.urlopen("https://oauth2.googleapis.com/token", dados) as r:
            return json.load(r)["access_token"]
    except urllib.error.HTTPError as e:
        detalhe = e.read().decode()[:300]
        if "invalid_grant" in detalhe or "invalid_client" in detalhe:
            msg = ("TOKEN DO BLOGGER EXPIRADO OU REVOGADO. Gere um novo com "
                   "'python3 _blog/obter_token.py CLIENT_ID CLIENT_SECRET' e "
                   "atualize o segredo BLOGGER_REFRESH_TOKEN no GitHub "
                   "(Settings > Secrets and variables > Actions).")
        else:
            msg = f"Falha ao obter o token do Google: {e.code} {detalhe}"
        avisar(msg)
        sys.exit(msg)


def avisar(msg):
    """Destaca o erro no GitHub Actions (anotação + resumo da execução)."""
    if os.environ.get("GITHUB_ACTIONS"):
        print(f"::error title=Blogger::{msg}")
        resumo = os.environ.get("GITHUB_STEP_SUMMARY")
        if resumo:
            with open(resumo, "a", encoding="utf-8") as f:
                f.write(f"## ❌ Blogger\n\n{msg}\n")


class LimiteBlogger(Exception):
    """O Blogger recusou por limite de uso (429) mesmo depois de esperar."""


def chamar(tk, metodo, url, corpo=None):
    for tentativa in range(4):
        req = urllib.request.Request(url, method=metodo, headers={
            "Authorization": f"Bearer {tk}",
            "Content-Type": "application/json; charset=utf-8",
        }, data=json.dumps(corpo).encode() if corpo is not None else None)
        try:
            with urllib.request.urlopen(req) as r:
                return json.load(r)
        except urllib.error.HTTPError as e:
            detalhe = e.read().decode()[:500]
            if e.code == 429:
                if tentativa < 3:
                    espera = 60 * (tentativa + 1)
                    print(f"    limite do Blogger (429); aguardando {espera}s")
                    time.sleep(espera)
                    continue
                raise LimiteBlogger(detalhe)
            sys.exit(f"Blogger {metodo} {url}: {e.code} {detalhe}")


def listar(tk):
    posts, pagina = [], None
    while True:
        q = [("view", "ADMIN"), ("fetchBodies", "true"), ("maxResults", "500"),
             ("status", "draft"), ("status", "live"), ("status", "scheduled")]
        if pagina:
            q.append(("pageToken", pagina))
        r = chamar(tk, "GET", API + "?" + urllib.parse.urlencode(q))
        posts += r.get("items", [])
        pagina = r.get("nextPageToken")
        if not pagina:
            return posts


def principal():
    simular = "--simular" in sys.argv
    arquivos = sorted(glob.glob(os.path.join(PASTA, "*.html")))
    if "--sem-blog" in sys.argv:
        for a in arquivos:
            p = ler_post(a)
            print(f"ok  {p['arquivo']}: {p['titulo']} -> {p['pagina']} (v={p['versao']})")
        return
    tk = token()
    existentes = listar(tk)
    if "--verificar" in sys.argv:
        print(f"Token válido; {len(existentes)} posts no blog (publicados + rascunhos).")
        return

    def achar(tipo, pagina, rascunho):
        for x in existentes:
            m = MARCA.search(x.get("content", ""))
            if m and m.group(1) == tipo and m.group(2) == pagina and (x.get("status") == "DRAFT") == rascunho:
                return x, m.group(3)
        return None, None

    pendentes = []
    for a in arquivos:
        p = ler_post(a)
        marca = lambda tipo: f"\n<!-- 4devsbr:{tipo}={p['pagina']} v={p['versao']} -->"

        # Todos os posts publicados desta página: o original (pelo endereço do
        # cabeçalho ou pela marca) e também "[Atualização]" que foram publicados.
        # Se qualquer um já tem este texto, não há nada a enviar; sem isso, um
        # "[Atualização]" publicado gerava um rascunho novo a cada execução.
        publicados = [x for x in existentes if x.get("status") != "DRAFT" and (
            (p["post"] and x.get("url") == p["post"])
            or ((lambda m: m and m.group(2) == p["pagina"])(MARCA.search(x.get("content", "")))))]
        if publicados:
            if any(versao_de(x) == p["versao"] or normalizar(x.get("content", "")) == normalizar(p["corpo"])
                   for x in publicados):
                print(f"=   {p['arquivo']}: igual ao post publicado")
                continue
            tipo, titulo = "atualizacao", PREFIXO_ATUALIZACAO + p["titulo"]
        else:
            tipo, titulo = "pagina", p["titulo"]

        rascunho, versao = achar(tipo, p["pagina"], rascunho=True)
        if rascunho and versao == p["versao"]:
            print(f"=   {p['arquivo']}: rascunho já atualizado")
            continue
        dados = {"title": titulo, "content": p["corpo"] + marca(tipo), "labels": p["marcadores"]}
        if pendentes:  # já bateu no limite: não insiste nos próximos
            pendentes.append(p["arquivo"])
            continue
        try:
            if rascunho:
                print(f"~   {p['arquivo']}: atualiza rascunho '{titulo}'")
                if not simular:
                    chamar(tk, "PATCH", f"{API}/{rascunho['id']}", dados)
            else:
                print(f"+   {p['arquivo']}: cria rascunho '{titulo}'")
                if not simular:
                    criado = chamar(tk, "POST", API + "?isDraft=true", dict(dados, kind="blogger#post"))
                    existentes.append(criado)  # evita duplicar na mesma execução
        except LimiteBlogger:
            pendentes.append(p["arquivo"])
            print(f"!   {p['arquivo']}: limite do Blogger; fica para o próximo envio")

    if pendentes:
        msg = ("Limite de uso do Blogger atingido. Ficaram para o próximo envio: "
               + ", ".join(pendentes) + ". Mais tarde, abra esta execução em Actions e use "
               "'Re-run jobs'; os já enviados não são duplicados. Se nada for "
               "feito, o próximo push do agente reenvia o que faltou.")
        avisar(msg)
        sys.exit(msg)


if __name__ == "__main__":
    principal()
