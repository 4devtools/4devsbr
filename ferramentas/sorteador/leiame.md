# Sorteador

Página: https://4devsbr.com.br/ferramentas/sorteador/

- `sorteador.js`: funções de sorteio (`nomes`, `numeros`, `pares`, `duplas`, `equipes`) e a interface. No Node, `require` devolve as funções.
- Usa `crypto.getRandomValues` e descarta a sobra da divisão, para todos os resultados terem a mesma chance.
- Equipes têm 3 pessoas ou mais e diferem no máximo em uma pessoa. Quem está em "separar" cai em equipes diferentes.
- O resultado é sorteado antes da animação.

localStorage: `sorteador-estado` (listas e opções) e `sorteador-historico` (últimos 20).
