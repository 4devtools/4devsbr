# Tangram

Usa o kit comum (`../comum`), com `semTempo` (sem tempo por jogada) e um modo sozinho próprio, fora do kit.

- Peças em grade: unidade = cateto do triângulo pequeno, vértices sempre inteiros. As peças giram de 90° em 90°
  (orientação 0..7: bit 4 espelha, `o & 3` giros horários) e o paralelogramo também espelha. Cada casa tem 4 quartos
  (N, L, S, O); a figura está montada quando os quartos das 7 peças são exatamente os da silhueta, sem repetir.
- Figuras em `figuras.js` (`window.TANGRAM_FIGS`): cada uma é uma solução, com os 7 polígonos. Ao mudar, rode
  `node scripts/tangram-figuras.js`, que confere as peças, sobreposição, área e se a figura é ligada.
- Tabuleiro (`criaTab`): 8 unidades de largura (a figura mais larga tem 7), silhueta em cima e bandeja de 3 unidades
  embaixo, para as peças ficarem grandes no celular. Cada peça tem uma borda invisível (`.hit`) que aumenta a área de toque. Arrastar move (solta na grade),
  um toque gira; ⟲ e ⇋ agem na última peça tocada. Dica coloca na solução guardada uma peça que falta.
- Modos do kit, decididos pelos jogadores (`modoDe`): online = corrida (todos agem fora da vez com `offTurn`, quem
  montar primeiro ganha a rodada); contra o computador = corrida em que a vez fica com o computador, que "termina"
  depois de um tempo simulado (`cpuMs`, fixo para a mesma partida e rodada); mesmo celular = revezamento, cada um
  monta na sua vez e o menor tempo ganha a rodada.
- Ações: `{ feito: rodada, pc: [[o,x,y]×7], ms }` (o anfitrião confere a montagem), `{ desisto: rodada }`,
  `{ prox: rodada }`. A partida acaba depois de 3 ou 5 figuras, ou antes, se ninguém mais alcança o líder.
- Modo sozinho: lista por nível com ✓ e o melhor tempo em `localStorage['tangram-solo']` (0 = montou com dica).
  A tela tem o painel do jogador (apelido e figurinha do menu, figuras montadas) e os botões Sair e 🎲 Jogos, como as
  partidas do kit.
- Firestore em `jogos/tangram/`; a partida guarda as figuras e, de cada rodada, o vencedor e o tempo.
