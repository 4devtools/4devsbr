# Formatador e Validador de XML

Página: https://4devsbr.com.br/ferramentas/xmlformatter/

## Arquivos

- `xmlformat.js`: motor (formatar, minificar, validar, converter para JSON), sem dependências. Funciona no navegador (`window.XmlFormat`) e no Node (`require`).
- `xmlformatter.js`: interface (editores, abas, árvore, copiar, baixar, abrir arquivo).
- `xmlformatter.css`: estilos da página, tema verde claro (complementa `/css/site.css`).

Os editores usam o [Ace](https://ace.c9.io/) (licença BSD), carregado do cdnjs, o mesmo editor do
jsonformatter.org/xml-viewer. Se o Ace não carregar, a página usa caixas de texto simples.

## Regras

- A validação confere se o XML é bem formado (tags, raiz única, atributos, `&`/`<`, comentários, CDATA, `<?xml?>`) e devolve a linha e a coluna do erro. Não valida contra XSD/DTD.
- Elementos só com texto e conteúdo misto curto (até 100 colunas) ficam numa linha.
- CDATA, DOCTYPE e elementos com `xml:space="preserve"` não são alterados.
- XML para JSON: atributos em `@nome`, texto em `#text`, repetidos viram array, valores sempre como texto.

## Armazenamento no navegador

- `xmlf-prefs`: opções escolhidas.
- `xmlf-tabs`: abas, com o XML de entrada, o resultado, a última ação e a visão (código ou árvore).
