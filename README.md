# 4devsbr

Código do site [4devsbr.com.br](https://4devsbr.com.br/) (GitHub Pages).

## Estrutura

```
aplicativos/        index.html redireciona para a página inicial (não lista os aplicativos)
  capturarruido/   Redireciona para /musica/monitor-ruido/ (endereço antigo)
  cursoespanhol/   Curso de espanhol: cadastro e administração
  inventario/      Inventário de ativo fixo (PWA)
ferramentas/       Página da categoria (index.html) e as ferramentas:
  jsonformatter/   Formatador e validador de JSON
  xmlformatter/    Formatador e validador de XML
  sqlformatter/    Formatador de SQL
  jolt/            Transformador JOLT (spec + entrada → saída)
  4mat/            Visualizador de JSON em árvore
  diff/            Comparador de textos (Meld / Beyond Compare / git diff)
  base64/          Base64 de texto e de imagem (codificar e decodificar)
  listas/          Comparador de listas
  pdf/             Editor de PDF e anonimizador com tarja preta (pdf.js e pdf-lib em pdf/lib)
  csv/             Leitor de CSV (filtrar, ordenar, extrair, juntar)
  sorteador/       Sorteador de nomes, números, pares, duplas e equipes
  nuvem/           Nuvem de palavras ao vivo, em sala (PeerJS + QR Code)
  quiz/            Quiz ao vivo, em sala (PeerJS + QR Code)
musica/            Categoria Música e Áudio (musica.css comum)
  afinador/        Afinador pelo microfone (cromático e por instrumento)
  metronomo/       Metrônomo (compassos, subdivisões, acentos, treino)
  monitor-ruido/   Monitor de ruído e alarme de silêncio (microfone)
jogos/             Jogos multijogador (kit comum em jogos/comum)
mini-chat/         Chat P2P (PeerJS). Fora do portal e do sitemap (noindex):
                   acesso só por quem tem o link
css/, js/          Estilos e scripts compartilhados do site (ferramenta.css e
                   ferramenta.js: base das ferramentas mais novas)
```

Na raiz ficam a página inicial (`index.html`), as páginas institucionais
(`contact.html`, `policy.html`, `cookies.html`), `404.html` (redireciona os
endereços antigos para as novas pastas) e os arquivos de controle
(`CNAME`, `ads.txt`, `robots.txt`, `sitemap.xml`, `sitemap-pages.xml`).

## Sitemap

`sitemap.xml` é o índice (referenciado no `robots.txt`) e aponta para
`sitemap-pages.xml`, que lista as páginas públicas. Depois de criar ou
alterar páginas, regenere os dois com:

```
python3 scripts/gerar_sitemap.py
```

O workflow `.github/workflows/sitemap.yml` faz isso sozinho a cada push na
`main` que altere o site, e grava o resultado na `main`.

Páginas com `noindex` entram fora automaticamente; outras exclusões ficam na
lista `EXCLUIR` do script.

## Blog

`_blog/` guarda os posts do [blog](https://4devsbr.blogspot.com/), um arquivo
por página do site (não é servido no site). Um agente agendado escreve e
atualiza esses arquivos no dia seguinte a cada publicação, e o workflow
`.github/workflows/blog-rascunhos.yml` os envia ao Blogger como rascunhos.
Veja `_blog/AGENTE.md`.
