# Leitor de CSV

Página: https://4devsbr.com.br/ferramentas/csv/

- `csv-motor.js`: leitura, escrita, tipos, filtros, ordem e junções, sem tela (`window.CsvMotor` ou `require`).
- `csv.js`: interface. Só as linhas visíveis são desenhadas.

## Regras

- Separador detectado entre `;` `,` tabulação e `|`; aceita `sep=;` na primeira linha. UTF-8, UTF-16 com BOM ou Windows-1252.
- Os valores ficam sempre como texto. O tipo (número, data) é decidido pela coluna inteira, com 90% ou mais de valores válidos, e só serve para filtrar e ordenar.
- Vazios e valores fora do tipo ficam no fim da ordenação, crescente ou decrescente.
- Empilhar casa as colunas pelo nome. Cruzar ignora maiúsculas e acentos na chave; chave vazia nunca casa.
- CSV exportado: UTF-8 com BOM e CRLF.

Nada é gravado no navegador.
