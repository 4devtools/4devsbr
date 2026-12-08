# Reversi

Usa o kit comum (`../comum`). 8×8; `b[i]` = -1 vazio, 0 preta, 1 branca; `pk` = lugar que joga de pretas (começa).
Sem lance, passa a vez automaticamente (`pass` = quem passou); ninguém com lance encerra, mais peças vence.
Computador: fácil guloso com sorteio; médio alfa-beta raso; difícil alfa-beta com aprofundamento iterativo (1,4 s),
posição + mobilidade, e busca exata no final (≤ 12 casas vazias).
Firestore em `jogos/reversi/`; a partida guarda `hist` (casas 0–63), `pretas` e `placar`.
