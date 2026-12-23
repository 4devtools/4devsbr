# Base64 (texto e imagem)

Página: https://4devsbr.com.br/ferramentas/base64/

## Arquivos

- `base64.js`: codificação e decodificação próprias (sem `btoa`/`atob`, que não lidam com UTF-8 nem com arquivos grandes) e a interface. No Node, `require` devolve as funções para teste.
- `base64.css`: estilos da página (complementa `/css/site.css`).

## Regras

- Codificar: UTF-8, Windows-1252 (caracteres fora dele viram `?` e são listados) ou UTF-16 LE; alfabeto padrão ou URL-safe; `=` opcional; quebra a cada 76 (MIME) ou 64 (PEM).
- Decodificar aceita espaços e quebras de linha, prefixo `data:...;base64,`, os dois alfabetos (mas não misturados) e `=` faltando. Erros mostram a linha e a coluna do caractere inválido.
- A aba "Imagem e arquivo" aceita qualquer arquivo de até 25 MB (PDF, DOCX, ZIP...). Imagens têm prévia; os outros tipos mostram um cartão com o tipo. CSS só é oferecido para imagens; o HTML vira `<img>`, `<embed>` (PDF) ou link de download.
- O tipo do arquivo decodificado vem dos primeiros bytes (PNG, JPEG, GIF, WebP, AVIF, BMP, ICO, TIFF, SVG, PDF, ZIP...). Se não for texto, a aba Texto mostra um aviso com os botões para ver como imagem ou baixar.
- Na aba Texto, o último quadro editado é a fonte: mudar uma opção refaz o outro quadro a partir dele.

## Armazenamento no navegador

- `b64-estado`: aba, opções e o conteúdo do quadro fonte da aba Texto (até 500 mil caracteres). Imagens não são guardadas.
