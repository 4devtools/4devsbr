# Jogo da Velha

Usa o kit comum (`../comum`). Opção da partida `modo`: `classico` (3×3) ou `ultimate` (9 em 1).

- Ultimate: a posição da casa jogada define o tabuleiro pequeno em que o adversário joga; tabuleiro pequeno ganho
  (3 em linha) ou cheio fica fechado, e quem é mandado para um tabuleiro fechado joga em qualquer aberto.
  Vence quem fizer 3 tabuleiros pequenos em linha; todos fechados sem isso = empate.
- No Ultimate a jogada é confirmada com um segundo toque na mesma casa (as casas são pequenas no celular).
- Computador: clássico com busca completa (difícil não perde); Ultimate com busca alfa-beta limitada a 1,2 s.
- Firestore em `jogos/velha/`; a partida guarda `hist` (casas jogadas: 0–8 no clássico; tabuleiro*9+posição no
  Ultimate), `xis` (lugar que jogou de ✕) e `modo`.
