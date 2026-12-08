# Mancala (Oware abapa)

Usa o kit comum (`../comum`). 12 casas, lugar p dono das casas p*6..p*6+5, 4 sementes em cada; semeadura anti-horária
(índice + 1), pulando a origem com 12+. Captura 2 ou 3 na casa final do adversário e anteriores em sequência;
sem captura que zere o adversário; obrigatório alimentar. Sem lance para o próximo: quem tem sementes no lado fica com o resto.
25+ vence; 24 × 24 empate; posição repetida 3 vezes ou 200 lances: cada um fica com o seu lado.
Embaixo fica sempre o próprio lado (no mesmo celular, o jogador 1).
Computador: alfa-beta (diferença de capturas), difícil com aprofundamento iterativo (1,3 s).
Firestore em `jogos/mancala/`; a partida guarda `hist` (casas jogadas, 0–11) e `placar`.
