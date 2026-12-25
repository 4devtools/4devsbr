# Editor de PDF e anonimizador

Página: https://4devsbr.com.br/ferramentas/pdf/

- `busca.js`: posição exata de cada letra (percorre as operações de desenho do pdf.js) e a busca de valores e de CPF, CNPJ, e-mail, telefone e cartão.
- `desenho.js`: objetos sobre a página, em SVG (tela) e canvas (miniaturas e PDF em imagem).
- `exportar.js`: gera o PDF final com a pdf-lib.
- `editor.js`: interface.
- `lib/`: pdf.js 4.10.38 (legacy, Apache 2.0) e @cantoo/pdf-lib 2.11.1 (MIT), hospedados aqui para nenhum código de terceiros em outro servidor tocar os documentos.

## Regras

- **Com qualquer tarja, todas as páginas viram imagem** num arquivo novo, com as tarjas já pintadas. Não copie páginas do original nesse caminho: texto coberto, metadados, anexos e comentários iriam junto. O resultado é reaberto e só é baixado se não tiver texto nem anotação.
- Sem tarja, o PDF é editado com a pdf-lib. Se há um só arquivo com todas as páginas na ordem, o próprio documento é alterado (favoritos e formulário continuam). Senão é montado um novo; links internos são tirados para não arrastar páginas excluídas.
- "Editar texto" e "Apagar" cobrem, não removem. O texto do site avisa isso.
- A busca corre o texto na ordem do arquivo e na ordem das linhas na tela, ignora espaços, maiúsculas e acentos, e ignora a pontuação em valores com 5 ou mais letras/números.
- Não há OCR: páginas digitalizadas são listadas para cobrir à mão.
- Coordenadas dos objetos: página na escala 1, com a rotação original e sem a feita no editor (`rot`). Textos e imagens têm `g` para entrarem em pé numa página girada.
- Letras fora do WinAnsi (emoji, grego, cirílico) vão como imagem no PDF editado.

Nada é gravado no navegador nem enviado.
