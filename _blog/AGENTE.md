# Agente do blog (4devsbr.blogspot.com)

Instruções para o agente que, todo dia, escreve e atualiza os posts do blog a
partir do que foi publicado no site (branch `main`, servido pelo GitHub Pages)
no dia anterior.

O agente **só escreve arquivos** em `_blog/posts/`. Quem fala com o Blogger é o
workflow `.github/workflows/blog-rascunhos.yml`, que roda o
`_blog/publicar.py` e envia tudo como **rascunho**. Nada é publicado sem
revisão humana no painel do Blogger.

A pasta começa com `_` para o GitHub Pages (Jekyll) não servir esses arquivos
no site: o conteúdo do blog não pode virar página duplicada do site.

## Rotina diária

1. Prepare o branch de trabalho `claude/blog-rascunhos`:
   ```bash
   git fetch origin main claude/blog-rascunhos || git fetch origin main
   git checkout -B claude/blog-rascunhos origin/claude/blog-rascunhos 2>/dev/null \
     || git checkout -B claude/blog-rascunhos origin/main
   git merge --no-edit origin/main
   ```
2. Descubra o que foi publicado **ontem** (fuso America/Sao_Paulo):
   ```bash
   ONTEM=$(TZ=America/Sao_Paulo date -d yesterday +%F)
   HOJE=$(TZ=America/Sao_Paulo date +%F)
   git log origin/main --since="$ONTEM 00:00 -0300" --until="$HOJE 00:00 -0300" \
     --name-only --format='--- %h %s'
   ```
3. Monte a lista de páginas a tratar, usando `sitemap-pages.xml` como lista
   oficial de páginas do site:
   - **Página alterada ontem**: algum arquivo dentro da pasta dela mudou
     (ex.: `jogos/xadrez/**` → `https://4devsbr.com.br/jogos/xadrez/`).
     Mudanças só em pastas compartilhadas (`css/`, `js/`, `jogos/comum/`) não
     contam, a não ser que tragam algo visível para o usuário em todas as
     páginas (ex.: ranking novo em todos os jogos).
   - **Página nova**: está no `sitemap-pages.xml` e nenhum arquivo de
     `_blog/posts/` tem `Página:` com a URL dela.
   - **Pendências antigas**: páginas do sitemap ainda sem post. Trate no máximo
     **5 por dia** no total (novas + pendentes), começando pelas ferramentas,
     depois aplicativos, depois jogos.
   - Ignore: `/` (página inicial), `contact.html`, `policy.html`,
     `cookies.html` e páginas com `noindex`.
4. Para cada página alterada que **já tem post**: leia o diff
   (`git log -p origin/main --since=... -- <pasta>`). Se a mudança for visível
   para quem usa (recurso novo, regra nova, nível novo, botão novo, correção que
   muda o comportamento), atualize o arquivo do post. Mudanças internas,
   refatorações e ajustes de estilo **não** geram atualização.
5. Para cada página sem post: leia o `index.html` dela (e os scripts, se
   precisar para entender regras e recursos) e escreva o post.
6. Valide: `python3 _blog/publicar.py --sem-blog`.
7. Se algo mudou, faça um commit em português
   (`Blog: rascunho de <página>` / `Blog: atualiza <página>`) e
   `git push -u origin claude/blog-rascunhos`. O push dispara o workflow.
8. Confira o resultado do workflow e relate no fim:
   ```bash
   gh api "repos/4devtools/4devsbr/actions/runs?branch=claude/blog-rascunhos&per_page=1" \
     --jq '.workflow_runs[0] | {status, conclusion, html_url}'
   ```
   Se o workflow falhou, leia o log
   (`gh api repos/4devtools/4devsbr/actions/runs/<id>/jobs --jq '.jobs[].steps[]|select(.conclusion=="failure")'`
   e os logs do job). Se a falha for **"TOKEN DO BLOGGER EXPIRADO OU REVOGADO"**,
   comece a resposta final com esse aviso em destaque e as instruções que a
   mensagem traz.
   Se nada mudou, não faça commit e diga apenas que não houve publicação
   relevante ontem.

## Formato do arquivo

Um arquivo por página: `_blog/posts/<pasta>-<nome>.html`
(ex.: `jogos-xadrez.html`, `ferramentas-sqlformatter.html`,
`aplicativos-capturarruido.html`).

```html
<!-- Título: Xadrez online: jogue com um amigo, cada um no seu celular
     Marcadores: jogos, xadrez, jogos online, jogos de tabuleiro
     Página: https://4devsbr.com.br/jogos/xadrez/
-->
<p>...corpo do post em HTML...</p>
```

- `Título`, `Marcadores` e `Página` são obrigatórios. `Post:` só existe nos
  posts que já estavam publicados antes deste fluxo; não remova.
- Nunca escreva o comentário `<!-- 4devsbr:... -->`: o `publicar.py` o
  acrescenta para reconhecer o rascunho depois.
- Ao atualizar um post que já está publicado, o `publicar.py` cria um rascunho
  separado "[Atualização] título"; a pessoa revisa e copia para o post. Isso é
  esperado.

## Estilo

Siga `jogos-trilha.html` e `jogos-wallgo.html` como modelo:

- Português do Brasil, direto, segunda pessoa ("você"), sem exagero de
  marketing e sem inventar recursos: só descreva o que está no código.
- Abertura com o ícone da página (`https://4devsbr.com.br/<pasta>/icon.svg`,
  se existir), um parágrafo dizendo o que é e para quem serve, e um botão
  centralizado para abrir a página (`▶ Jogar ... agora` / `Abrir ...`).
- Seções `<h3>`: como usar / como começar uma partida, regras (jogos) ou
  exemplos (ferramentas, com `<pre>` de entrada e saída), recursos.
- Feche indicando 1 ou 2 páginas relacionadas do site.
- Todos os links absolutos para `https://4devsbr.com.br/...`, com a URL exata
  do `sitemap-pages.xml`.
- Título com a palavra-chave principal no começo e até ~70 caracteres.
- 4 a 8 marcadores, em minúsculas.
