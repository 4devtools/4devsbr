# Quatro em Linha

Usa o kit comum (`../comum`). Tabuleiro 7×6 com gravidade; `b[linha*7+coluna]` (linha 0 = de cima).
Computador: negamax alfa-beta (centro primeiro), difícil com aprofundamento iterativo limitado a 1,3 s.
Firestore em `jogos/quatro/`; a partida guarda `hist` (colunas jogadas, 0–6).
