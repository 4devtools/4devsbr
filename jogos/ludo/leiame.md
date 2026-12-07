# Ludo

Ludo para 2 a 4 jogadores, usando o kit comum (`../comum`): online, no mesmo celular ou contra 1 a 3 computadores.

- 4 peões por jogador. Cores no sentido horário: vermelho, verde, amarelo, azul (2 jogadores: vermelho e amarelo).
- Sair da base com 6 (opção da sala: 1 ou 6). Tirou 6, joga de novo; três 6 seguidos, perde a vez.
- Captura: parar onde há peão adversário o manda de volta para a base, exceto nas casas de saída e nas estrelas.
- Opção da sala (padrão ligada): jogar de novo ao capturar ou ao levar um peão ao centro.
- Reta final da própria cor; chegada ao centro só com o número exato. Vence quem levar os 4 ao centro.
- Se só houver uma jogada possível, o peão anda sozinho. O dado é sorteado por quem é o juiz (anfitrião/celular).
- Computador: fácil (aleatório), médio (prioriza captura, chegada, saída, casa segura) e difícil (também evita casas
  ao alcance de adversários).

Progresso de cada peão: -1 base, 0–50 pista (a partir da casa de saída da cor), 51–55 reta final, 56 centro.
Firestore em `jogos/ludo/`; a partida guarda `hist` (`2r6` = jogador 2 tirou 6; `2m1:0>6x0` = moveu o peão 1 de 0
para 6 capturando o jogador 0), `final` (progresso dos peões) e `cores`.
