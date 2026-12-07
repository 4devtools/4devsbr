# Damas

Damas com as regras brasileiras (tabuleiro 8×8, 12 peças), usando o kit comum (`../comum`).

- Brancas começam. Peão anda 1 casa na diagonal para a frente e captura para a frente e para trás.
- Captura obrigatória, pela maioria (o caminho que captura mais peças) — regra oficial, padrão. Opção da partida
  `captura: 'livre'`: pode capturar (qualquer caminho) ou mover outra peça. Peças capturadas só saem no fim do lance
  e não podem ser puladas duas vezes.
- Dama (peão que termina o lance na última fileira) anda e captura em qualquer distância.
- Vence quem deixa o adversário sem peças ou sem lances. 20 lances de cada lado só com damas e sem captura = empate.
- A cada nova partida os jogadores trocam de cor. Online, cada um vê as próprias peças embaixo.
- Computador: fácil (2 lances), médio (4) e difícil (até 9, limitado a 1,5 s), com busca de capturas.

Firestore em `jogos/damas/`; a partida guarda `hist` (ex.: `c3-d4`, `d4xf6xd8`), `brancas` (lugar que jogou de
brancas) e `final` (64 casas: 1/2 peão/dama branca, -1/-2 peão/dama preta).
