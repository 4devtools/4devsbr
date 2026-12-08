# Batalha Naval

Usa o kit comum (`../comum`), com dois ganchos próprios do kit:
- `offTurn`: na fase `setup` os dois posicionam a frota ao mesmo tempo (`S.turn` só marca de quem é o cronômetro).
- `mask`: o convidado recebe `fleet` só com a própria frota (a do outro vai como `null`) até a partida acabar.
  O anfitrião tem o estado completo (é ele quem confere os tiros).

Mar 10×10, frota 5-4-3-3-2 (porta-aviões, encouraçado, cruzador, submarino, destróier), em linha reta, sem sobrepor
(encostar é permitido; o sorteio não encosta). `shots[i]` = tiros do lugar i no mar do outro (0 nada, 1 água,
2 acerto, 3 afundado); `down[i]` = navios afundados do lugar i. Opção `denovo`: acertou, atira de novo.
No mesmo celular, uma tela pede para passar o aparelho e mostra o resultado do último tiro.
Computador (só com informação pública): fácil aleatório com caça ao redor dos acertos; médio caça em xadrez e segue
a linha dos acertos; difícil por densidade de posições possíveis dos navios restantes.
Firestore em `jogos/batalha/`; a partida guarda `tiros` (ex.: `0:E5:2` = lugar 0 atirou em E5 e acertou), `primeiro`, `acertouDeNovo`.
