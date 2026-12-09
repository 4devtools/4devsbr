# Velha de Totens

Jogo da velha com totens empilháveis, inspirado no jogo de "O Jogo do Diabo" (The Devil's Plan). Usa o kit comum (`../comum`). 2 jogadores (azul e vermelho).

- Opções (no menu aparecem só os nomes; os detalhes ficam no “Como jogar”): `tab` = 3, 4 ou 5 (tabuleiro N×N);
  `tot` = mínimo −1, normal 0 ou máximo +1 (totens por jogador = N+2+tot: 5, 6, 7 no normal);
  `col` = 3 ou 2 (máximo de totens colocados de uma vez); `seq` = 0 (padrão: 3 em linha, 4 no 5×5), 3 ou 4 (se maior que N vale N).
- Altura máxima da pilha: 3 em todos os tamanhos (pilha cheia fica travada). Altura igual a N criava vantagem pela
  paridade: quem punha o último totem de uma pilha a travava (no 4×4 de altura 4 o 2º jogador levava quase sempre).
- Lance: colocar 1 a `col` totens da reserva, todos na mesma casa, sem passar de 3; ou mover o totem do topo (se for seu)
  para uma casa vizinha (8 direções) com pilha < 3. A casa de origem pode ficar vazia.
- Vale a cor do topo. Linha só de quem jogou: ele vence. Só do adversário (descobriu): o adversário vence. Dos dois no mesmo lance: empate.
- Sem lance, passa a vez. Empate: posição repetida 3 vezes (evita ficar movendo totens para sempre), 300 lances, ou nenhum dos dois com lance.
- Interface: toque na casa para pôr um totem, toque de novo para pôr mais; toque num totem seu do topo e na vizinha para mover;
  depois Confirmar ou Cancelar. O botão “📖 Como jogar” (regrasNoJogo) abre as regras por cima do tabuleiro e para o relógio.
- Estado: `c` (pilhas, de baixo para cima), `r` (reservas). Firestore em `jogos/totens/`; a partida guarda `hist`
  (`p5x2` = colocou 2 na casa 5; `m5>0` = moveu o topo da casa 5 para a 0), `tabuleiro`, `sequencia`, `totens` e `colocar`.
- Equilíbrio (simulação computador × computador, 60 partidas por variante): 3×3 com 5 totens ≈ 28 × 32; 4×4 com 5–6 ≈ 27–35 × 25–33;
  5×5 com 4 em linha e 7 totens ≈ 17 × 19 (+4 empates). As regras antigas davam 28 × 2 no 3×3.
