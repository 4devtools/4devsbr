# Gamão

Usa o kit comum (`../comum`). `b[24]` com sinal (+ lugar 0, − lugar 1); lugar 0 anda do 23 ao 0 (saída 0..5),
lugar 1 do 0 ao 23 (saída 18..23); `bar`, `off`. Fases da vez: `roll` (ação `{ roll }`, dados sorteados no anfitrião)
e `move` (ações `{ f, t }`, com `BAR` = 25 e `OFF` = 26; `{ undo }` volta ao início da vez).
Regras: máximo de dados obrigatório (e o maior, se só um couber), entrada pela barra primeiro, retirada só com tudo
em casa (dado maior retira a mais alta se não houver peça mais longe). Sem lance após rolar, a vez passa.
Vista: cada um vê a própria saída embaixo à direita (o lugar 1 vê o tabuleiro espelhado na vertical).
Computador: escolhe entre todas as posições finais da vez pela avaliação (corrida, barra, casas feitas, sequência,
peças soltas expostas); o difícil olha ainda as 21 respostas de dados do adversário para as 6 melhores.
Firestore em `jogos/gamao/`; a partida guarda `hist` (`0:53` = lugar 0 rolou 5 e 3; `12/7` = movimento), `retiradas`, `tipo`.
