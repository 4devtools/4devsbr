# Editor de PDF e anonimizador

Página: https://4devsbr.com.br/ferramentas/pdf/

- `busca.js`: posição exata de cada letra (percorre as operações de desenho do pdf.js) e a busca de valores e de CPF, CNPJ, RG, e-mail, telefone e outros tipos de dado (`PADROES`).
- `desenho.js`: objetos sobre a página, em SVG (tela) e canvas (miniaturas e PDF em imagem).
- `ocr.js`: leitura das imagens com o Tesseract e a busca que tolera erros de leitura.
- `imagens.js`: pinta de preto os pontos cobertos dentro das imagens do PDF.
- `exportar.js`: gera o PDF final com a pdf-lib.
- `remover.js`: apaga letras do conteúdo do PDF e escreve █ no lugar.
- `editor.js`: interface.
- `lib/`: pdf.js 4.10.38 (legacy, Apache 2.0) e @cantoo/pdf-lib 2.11.1 (MIT), hospedados aqui para nenhum código de terceiros em outro servidor tocar os documentos.
- `lib/ocr/`: tesseract.js 7.0.0, núcleo simd-lstm e modelo `por` 4.0.0_best_int (Apache 2.0), cerca de 5,5 MB (2,9 MB na rede), baixados só no uso.

## Regras

- **Com qualquer tarja, o texto coberto sai do conteúdo do PDF** e no lugar entram caracteres `█` (fonte tipo 3 com ToUnicode U+2588), um por letra, ocupando o mesmo espaço. O arquivo é novo: anotações e campos viram conteúdo da página antes da limpeza, e metadados, ActualText, anexos, favoritos e links ficam de fora.
- `remover.js` relê o conteúdo e casa cada byte com as letras que o pdf.js encontrou (`ops`, em `busca.js`). Se as duas leituras não baterem, **não tente adivinhar**: lance erro, e a página vira imagem.
- **Desenhos:** cada contorno coberto sai do caminho (`coberto()`, em `remover.js`). Contorno de até 45 pontos é tratado como letra; fundo e linha de tabela ficam. Desenho grande só em parte debaixo da tarja, recorte em forma de letra e pintura com padrão ou máscara dão erro `desenho`.
- **Imagens:** a imagem é decodificada pelo pdf.js, pintada e regravada no formato mais próximo; as máscaras de transparência também são pintadas. Imagem embutida no conteúdo (`BI`) e formatos com cor transparente dão erro `imagem`.
- **Página só vira imagem quando um desses erros acontece**, com camada oculta, com tarja sobre objeto do editor ou se a pessoa pedir ("todas as páginas como imagem").
- Página lida por OCR ganha texto invisível (Helvetica, modo 3, **branco e atrás de todo o conteúdo**: o LibreOffice Draw ignora o modo 3 e a transparência e mostraria o texto por cima da página), sem as palavras que encostam em alguma tarja e sem repetir texto que o PDF já tem.
- O resultado é reaberto: letra debaixo de tarja reprova a página, que é refeita como imagem; se ainda assim sobrar, o arquivo não é baixado.
- `tipoTexto()` (editor.js) diz por que uma página não pode ser lida: letras em curvas, digitalizada ou fonte sem ToUnicode.
- Imagens são avisadas ao abrir (faixa, moldura na página e ícone na miniatura). Imagens abaixo de 0,3% da página não contam.
- Sem tarja, o PDF é editado com a pdf-lib. Se há um só arquivo com todas as páginas na ordem, o próprio documento é alterado (favoritos e formulário continuam). Senão é montado um novo; links internos são tirados para não arrastar páginas excluídas.
- "Editar texto" e "Apagar" cobrem, não removem. O texto do site avisa isso.
- A busca corre o texto na ordem do arquivo e na ordem das linhas na tela, ignora espaços, maiúsculas e acentos, e ignora a pontuação em valores com 5 ou mais letras/números.
- Tipo de dado (`PADROES`, em `busca.js`): `re` acha pelo formato, em qualquer lugar; `rot` + `val` acham o valor ao lado do rótulo ou na coluna abaixo dele. Nascimento só vale com rótulo, para não cobrir todas as datas; RG sem rótulo, só no formato 12.345.678-9.
- Tipo novo: entre em `PADROES` e ganhe um `data-pad` no `index.html`. Os comuns ficam no painel; os outros, na janela `dlgTipos`.
- Em letras muito juntas, as caixas de letra do Tesseract se cruzam: a ordem das letras do OCR vem da leitura (`px` e posição na lista), não da coordenada.
- OCR só quando a pessoa clica. O modelo em português não tem o `@`; por isso `acharPadrao` de `ocr.js` cobre qualquer coisa que termine em domínio. A tolerância cresce com o tamanho do valor (`limite()`); valores curtos exigem leitura exata.
- A tarja do OCR cobre a palavra inteira: a posição de cada letra dada pelo Tesseract é aproximada, e a última escapava.
- Tarja pintada (à mão ou do OCR) não tem `n`; tarja da busca em texto tem `n` letras. `c` é o número de letras lidas pelo OCR, para os █.
- Antes do OCR as linhas de tabela são apagadas da cópia (`semLinhas`): sem isso o Tesseract pula o texto dentro de caixas.
- Coordenadas dos objetos: página na escala 1, com a rotação original e sem a feita no editor (`rot`). Textos e imagens têm `g` para entrarem em pé numa página girada.
- Letras fora do WinAnsi (emoji, grego, cirílico) vão como imagem no PDF editado.
- **Sem anúncios nesta página:** o script do AdSense rodaria na mesma página dos documentos. Não coloque `adsbygoogle.js` nem `/js/ads.js` aqui.

Nada é gravado no navegador nem enviado.
