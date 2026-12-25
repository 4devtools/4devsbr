# Sorteador

Página: https://4devsbr.com.br/ferramentas/sorteador/

- `sorteador.js`: funções de sorteio (`nomes`, `numeros`, `pares`, `duplas`, `equipes`) e a interface. No Node, `require` devolve as funções.
- `maquina.js`: roleta (canvas) e lista passante. Só desenha; recebe o índice de quem já ganhou.
- Usa `crypto.getRandomValues` e descarta a sobra da divisão, para todos os resultados terem a mesma chance.
- Equipes têm 3 pessoas ou mais e diferem no máximo em uma pessoa. Quem está em "separar" cai em equipes diferentes.
- O resultado é sorteado **e guardado** antes da animação.
- Automático: roleta até 24 itens, lista passante acima. Um giro por sorteado, no máximo 24.
- A quebra de linha sempre separa os itens, junto com o separador escolhido.

localStorage: `sorteador-estado` (listas e opções) e `sorteador-historico` (até 50, cada um com a lista e as opções se couberem em 60 KB).
