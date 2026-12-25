# Comparador de listas

Página: https://4devsbr.com.br/ferramentas/listas/

- `listas.js`: `separar` (texto em itens) e `comparar` (só na A, só na B, nas duas, união, repetidos), sem tela, e a interface. No Node, `require` devolve as funções.
- O separador "Detectar" usa a linha; se o texto tem uma linha só, usa o separador mais comum entre `;`, tabulação e `,`.
- As opções (maiúsculas, acentos, pontuação, zeros à esquerda) mudam só a chave da comparação. O resultado mostra o item como foi escrito na primeira vez.

localStorage: `listas-estado` (textos, nomes e opções).
