# Pontinhos

Usa o kit comum (`../comum`). De 2 a 4 jogadores (até 3 computadores). Opção `tam`: 3 a 6 (T×T quadrados).
Traços: horizontais `r*T + c`, depois verticais `HN + r*(T+1) + c` (HN = (T+1)*T). `e` = quem traçou (-1 livre),
`q` = dono do quadrado. Fechou quadrado, joga de novo; fim quando todos os quadrados têm dono; empate entre os que mais fizeram.
Computador: fácil quase aleatório; médio fecha o que puder, faz lances seguros (sem dar terceiro lado) e, sem eles,
entrega o mínimo; difícil, com 2 jogadores, ainda "deixa dois" no fim de uma corrente para manter o controle.
Firestore em `jogos/pontinhos/`; a partida guarda `hist` (traços), `tabuleiro`, `quadrados`.
