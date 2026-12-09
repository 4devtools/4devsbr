# Xadrez

Xadrez com as regras completas da FIDE, usando o kit comum (`../comum`) com relógio de partida, Abandonar/Propor empate
e ranking resumido (`resumo/ranking` e `resumo/partidas`, ver `../comum/leiame.md`).

- `motor.js`: regras e computador no mesmo arquivo. Na página vira `window.Xadrez`; como Web Worker (`new Worker('motor.js')`)
  responde `{ id, fen, moves, lv } -> { id, uci, score, depth }`. Em Node: `require('./motor.js')`.
  - Tabuleiro 0x88, lances codificados em inteiros, fazer/desfazer com chave Zobrist (repetição).
  - Roque, en passant, promoção (dama, torre, bispo ou cavalo), xeque-mate, afogamento, material insuficiente,
    regra dos 50 lances e tripla repetição (automáticos).
  - Notação algébrica em português (R D T B C) na tela e em inglês no PGN.
  - Busca: alfa-beta com aprofundamento progressivo, tabela de transposição, busca de capturas, lance nulo, reduções
    de lances tardios, killers e histórico. Avaliação: material e tabelas por casa (meio-jogo/final), peões isolados,
    dobrados e passados, par de bispos, torre em coluna aberta e empurrar o rei sozinho para a borda nos finais.
  - Livro com ~55 linhas de abertura com nome em português (`BOOK`), usado pelo computador e para mostrar a abertura.
  - Conferido com perft (posição inicial até 5 lances, Kiwipete e outras posições de teste).
- Níveis: 🐣 Iniciante (1 lance, aceita lances até 3 peões piores e às vezes "não vê" lances), 🙂 Fácil (2 lances),
  🤔 Médio (3 lances), 😈 Difícil (1,2 s) e 👑 Mestre (3 s). Com relógio, o computador pensa menos se o tempo estiver curto.
  Pontos: 1, 2, 3, 4 e 5. O computador aceita empate só depois do 20º lance e se não estiver melhor.
- Contra o computador: 💡 Dica (melhor lance com seta verde) e ↩ Desfazer (volta o seu lance e a resposta). Usar um dos dois
  marca `S.ajuda` e a partida não vale pontos (`semPontos`).
- Tela: tocar ou arrastar, destinos marcados, último lance, xeque, setas e círculos com o botão direito, virar o
  tabuleiro, 4 cores de tabuleiro, som, lista de lances com revisão (◀ ▶ e setas do teclado) e 📋 PGN.
  Online, cada um vê as próprias peças embaixo. As peças são desenho próprio (SVG em `SHAPES`).
- Estado: `white` (lugar das brancas, troca a cada partida), `fen0`, `moves` (UCI), `san`, `fen`, `fimTipo`, `ajuda`.

Firestore em `jogos/xadrez/`; a partida guarda `pgn` (notação em português), `uci`, `brancas`, `final` (FEN), `fimTipo`,
`abertura`, `ajuda` e, do kit, `fimPor` (abandono, tempo ou acordo).
