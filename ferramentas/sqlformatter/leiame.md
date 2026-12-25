# Formatador de SQL

Página: https://4devsbr.com.br/ferramentas/sqlformatter/

## Arquivos

- `sqlformat.js`: motor de formatação, sem dependências. Funciona no navegador (`window.SqlFormat`) e no Node (`require`).
- `sqlformatter.js`: interface (opções, abas, destaque de sintaxe, copiar, baixar, abrir arquivo).
- `sqlformatter.css`: estilos da página (complementa `/css/site.css`).

## Estilos (templates)

Ficam em `SqlFormat.TEMPLATES`. Cada estilo combina:

- `layout`: `block` (cláusula sozinha na linha, conteúdo indentado), `compact` (cláusula e conteúdo na mesma linha quando cabe), `river` (palavras-chave alinhadas à direita) ou `tabular` (conteúdo numa coluna fixa);
- `comma`: `trailing` (vírgula no fim) ou `leading` (vírgula no início da linha);
- `andOr`: `before` (AND/OR no início da linha) ou `after` (no fim).

Para criar um estilo novo, basta acrescentar um item na lista com essas três propriedades, `id`, `nome` e `desc`. Ele aparece sozinho no seletor e na galeria da página.

## Regras

- A indentação é sempre feita com espaços.
- Strings, identificadores entre aspas, blocos `$$` e comentários são mantidos como estão (comentários de bloco com várias linhas são deslocados junto com a primeira linha).
- Um comentário de linha (`--`) nunca fica com código depois dele.
- `\n`, `\r` e `\t` escritos como texto (SQL copiado de log, JSON ou string de código) contam como quebra de linha e espaço quando estão fora de strings e comentários. Dentro de strings ficam como estão. Se o SQL não tem nenhuma quebra de linha real, um comentário `--` termina no `\n` escrito como texto. Só as minúsculas: no MySQL `\N` é NULL.
- Com `fixGlued` (ligado por padrão), palavras-chave grudadas no nome por SQL copiado de log são separadas quando o contexto não deixa dúvida: `...FROM` dentro de um SELECT sem outro FROM depois, `...WHERE` depois de FROM/JOIN/UPDATE/SET sem outro WHERE depois, `...ORDER`/`...GROUP` seguidos de BY, e números colados numa palavra-chave (`7500ROWS`). O que foi separado volta em `formatFull(...).repairs`.
- Depois de formatar, a página confere com `SqlFormat.verify` se a saída tem os mesmos tokens da entrada e avisa se não tiver.

## Armazenamento no navegador

- `sqlf-prefs`: estilo e opções escolhidas.
- `sqlf-tabs`: abas, com o SQL de entrada e o último modo usado (formatar ou uma linha). O resultado é refeito ao abrir a aba.
