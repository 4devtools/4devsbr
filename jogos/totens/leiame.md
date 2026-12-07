# Velha de Totens

Jogo da velha com totens empilháveis. Usa o kit comum (`../comum`). 2 jogadores (azul e vermelho).

- Opções: `tab` = 3, 4 ou 5 (tabuleiro N×N; altura máxima da pilha = N; totens por jogador = N+(N-1)+…+1: 6, 10, 15)
  e `seq` = 0 (linha inteira), 4 ou 3 (tamanho da sequência; se for maior que N vale N).
- Lance: colocar um totem da reserva em qualquer casa com pilha < N, ou mover k totens do topo de uma pilha
  (só os da própria cor seguidos no topo; k ≤ altura − 1, a casa nunca fica vazia) para qualquer outra casa sem passar da altura máxima.
- Vale a cor do topo. Se o lance completa linha de quem jogou, ele vence; se só descobre linha do adversário, o adversário vence.
- Empate: posição repetida 3 vezes, 300 lances, ou nenhum dos dois com lance. Se só o adversário fica sem lance, quem jogou joga de novo.
- Estado: `c` (pilhas, de baixo para cima), `r` (reservas). Firestore em `jogos/totens/`; a partida guarda `hist`
  (`p5` = colocou na casa 5; `m5>0x2` = moveu 2 totens da casa 5 para a 0), `tabuleiro` e `sequencia`.
