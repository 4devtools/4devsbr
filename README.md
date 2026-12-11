# 4devsbr

Código do site [4devsbr.com.br](https://4devsbr.com.br/) (GitHub Pages).

## Estrutura

```
aplicativos/
  capturarruido/   Captura de ruído (microfone)
  cursoespanhol/   Curso de espanhol: cadastro e administração
  inventario/      Inventário de ativo fixo (PWA)
ferramentas/
  jsonformatter/   Formatador e validador de JSON
  xmlformatter/    Formatador e validador de XML
  sqlformatter/    Formatador de SQL
  jolt/            Transformador JOLT (spec + entrada → saída)
  4mat/            Visualizador de JSON em árvore
jogos/             Jogos multijogador (kit comum em jogos/comum)
css/, js/          Estilos e scripts compartilhados do site
```

Na raiz ficam a página inicial (`index.html`), as páginas institucionais
(`contact.html`, `policy.html`, `cookies.html`), `404.html` (redireciona os
endereços antigos para as novas pastas) e os arquivos de controle
(`CNAME`, `ads.txt`, `robots.txt`, `sitemap.xml`, `sitemap-pages.xml`).

## Blog

`_blog/` guarda os posts do [blog](https://4devsbr.blogspot.com/), um arquivo
por página do site (não é servido no site). Um agente agendado escreve e
atualiza esses arquivos no dia seguinte a cada publicação, e o workflow
`.github/workflows/blog-rascunhos.yml` os envia ao Blogger como rascunhos.
Veja `_blog/AGENTE.md`.
