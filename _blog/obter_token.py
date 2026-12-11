#!/usr/bin/env python3
"""Gera o BLOGGER_REFRESH_TOKEN. Rode UMA vez, no seu computador:

    python3 obter_token.py SEU_CLIENT_ID SEU_CLIENT_SECRET

Abre o navegador para você autorizar o acesso ao Blogger com a sua conta
Google e imprime o refresh token. Guarde-o como segredo no GitHub; não
cole em chat nem em arquivo do repositório.
"""
import http.server
import json
import sys
import urllib.parse
import urllib.request
import webbrowser

if len(sys.argv) != 3:
    sys.exit(__doc__)
cid, segredo = sys.argv[1], sys.argv[2]
codigo = {}


class Retorno(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        q = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query)
        codigo.update({k: v[0] for k, v in q.items()})
        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.end_headers()
        self.wfile.write("Pronto, pode fechar esta aba.".encode())

    def log_message(self, *a):
        pass


srv = http.server.HTTPServer(("127.0.0.1", 0), Retorno)
redir = f"http://127.0.0.1:{srv.server_port}"
url = "https://accounts.google.com/o/oauth2/v2/auth?" + urllib.parse.urlencode({
    "client_id": cid, "redirect_uri": redir, "response_type": "code",
    "scope": "https://www.googleapis.com/auth/blogger",
    "access_type": "offline", "prompt": "consent",
})
print("Abrindo o navegador. Se não abrir, acesse:\n" + url)
webbrowser.open(url)
while "code" not in codigo and "error" not in codigo:
    srv.handle_request()
if "error" in codigo:
    sys.exit("Autorização negada: " + codigo["error"])

dados = urllib.parse.urlencode({
    "code": codigo["code"], "client_id": cid, "client_secret": segredo,
    "redirect_uri": redir, "grant_type": "authorization_code",
}).encode()
with urllib.request.urlopen("https://oauth2.googleapis.com/token", dados) as r:
    resp = json.load(r)
print("\nBLOGGER_REFRESH_TOKEN =", resp["refresh_token"])
