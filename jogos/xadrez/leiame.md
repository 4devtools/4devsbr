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

- Variantes (`S.v`, opção `variante`): `960` (posição `S.n960` por `start960(n)`, numeração Scharnagl, 518 = clássica;
  roque codificado rei → torre, FEN com KQkq ou letras de coluna), `3x` três xeques (`Pos.chk`, FEN com ` +w+b`) e `kh`
  rei da colina (`CENTRO`). `status()` devolve `tresxeques`/`colina`. Handicap (`S.hc` n/r/q, `S.hcCor`): tira a peça
  da cor do computador (ou do jogador 1) em `fen0`. O livro só vale na posição clássica sem variante.
  `scripts/xadrez-perft.js` confere perft clássico e 960.
- Análise (📊 depois da partida): `analyze(fen, moves, v, ms)` no worker (op `analisa`) dá nota, melhor e segundo lance;
  perda em probabilidade de vitória (fórmula do Lichess): ?! ≥ 10, ? ≥ 20, ?? ≥ 30; `!` = único bom lance (segundo
  ≥ 25 pior) sem ser recaptura nem mate. Precisão por jogador, gráfico clicável, seta azul do melhor lance na revisão.
  Fica em sessionStorage `xadrez-analise`.
- Elo (`eloStats` em `playerStats`): começa em 1200, K 40/24/16 (menos de 10, menos de 30, depois). Contra o computador
  o nível tem Elo fixo (`CPU_ELO`). Só partidas clássicas sem handicap (`ratedGame`). Perfil: `elo`, `eloAnterior`,
  `eloJogo`, `eloPartidas`; no ranking resumido vai em `r`.
- Desafio do dia: `problemas.js` (720 mates em 1, 2 e 3 do banco CC0 do Lichess, gerado por
  `scripts/xadrez-problemas.js --importar`; `--conferir` refaz a checagem com o solucionador). O do dia é
  (dias desde 2026-01-01) % 720, dia no horário de Brasília. Lance certo = o da solução ou outro que também force o mate
  no mesmo número de lances. Ranking em `jogos/xadrez/desafio/{dia}` `r.{uid}: { a, v, t, e, ok }` (uma vez por dia);
  quem resolve soma `desafios` no perfil.

Firestore em `jogos/xadrez/`; a partida guarda `pgn` (notação em português), `uci`, `brancas`, `final` (FEN), `fimTipo`,
`abertura`, `ajuda`, `variante`, `inicial` (FEN, se não for a clássica), `handicap` e, do kit, `fimPor` (abandono, tempo ou acordo).
