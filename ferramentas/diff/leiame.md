# Comparar textos (Diff)

Página: https://4devsbr.com.br/ferramentas/diff/

## Arquivos

- `diff-engine.js`: motor de comparação, sem dependências. Funciona no navegador (`window.DiffEngine`) e no Node (`require`).
- `diff.js`: interface (três vistas, rolagem sincronizada, copiar trechos, arquivos, exportar .diff).
- `diff.css`: estilos da página (complementa `/css/site.css`).

## Motor (`DiffEngine`)

- `diffLines(a, b, opcoes)` devolve `{ a, b, chunks }`, com trechos `equal`, `delete`, `insert` e `replace` (intervalos semiabertos `a0..a1`, `b0..b1`) que cobrem os dois textos inteiros, em ordem.
- Algoritmo de Myers depois de tirar o começo e o fim iguais. Quando passa do limite de edições, usa as linhas únicas dos dois lados como âncoras (patience diff) e compara os trechos entre elas.
- Blocos só de inserção ou só de remoção em posição ambígua deslizam para terminar numa linha em branco.
- `opcoes.espacos`: `todos`, `fim` (como `diff -Z`), `quantidade` (`diff -b`) ou `ignorar` (`diff -w`); `opcoes.maiusculas` ignora maiúsculas/minúsculas.
- `inline(linhaA, linhaB)` compara palavras e sinais dentro da linha; `pairLines` emparelha as linhas parecidas de um trecho `replace`.
- `unified(a, b, { nomeA, nomeB })` gera o diff unificado (`diff -u`, com `\ No newline at end of file`), que pode ser aplicado com `patch` ou `git apply`.

## Vista Editor (estilo Meld)

- Cada lado é um `textarea` transparente sobre uma camada (`.df-hl`) que pinta as linhas diferentes. As duas usam a mesma fonte, `line-height` de 20 px e `white-space: pre`, e a camada é redesenhada só para as linhas visíveis a cada rolagem.
- A faixa do meio (`canvas`) liga cada trecho da esquerda ao da direita; os botões ‹ e › copiam o trecho com `execCommand("insertText")`, para o Ctrl+Z funcionar.
- A rolagem é sincronizada pela linha do meio da tela, convertida de um lado para o outro trecho a trecho.

## Armazenamento no navegador

- `diff-abas`: as comparações abertas em abas (textos, nomes, rolagem e quantidade de diferenças).
- `diff-estado`: opções (vista, espaços, maiúsculas, só as diferenças). Versões antigas guardavam aqui uma comparação só, que vira a primeira aba.
