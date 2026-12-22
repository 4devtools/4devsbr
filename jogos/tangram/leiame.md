# Tangram

Usa o kit comum (`../comum`) com o módulo de corrida (`../comum/corrida.js`): partida, rodadas e modo sozinho ficam lá.

- Peças em grade: unidade = cateto do triângulo pequeno, vértices sempre inteiros. As peças giram de 90° em 90°
  (orientação 0..7: bit 4 espelha, `o & 3` giros horários) e o paralelogramo também espelha. Cada casa tem 4 quartos
  (N, L, S, O); a figura está montada quando os quartos das 7 peças são exatamente os da silhueta, sem repetir.
- Figuras em `figuras.js` (`window.TANGRAM_FIGS`): cada uma é uma solução, com os 7 polígonos. Ao mudar, rode
  `node scripts/tangram-figuras.js`, que confere as peças, sobreposição, área e se a figura é ligada.
- Tabuleiro (`criaTab`): 10 unidades de largura, silhueta em cima e bandeja embaixo. Arrastar move (solta na grade),
  um toque gira; ⟲ e ⇋ agem na última peça tocada. Dica coloca na solução guardada uma peça que falta.
- A nota é sempre 0 (montou): online e contra o computador, quem montar primeiro ganha a rodada; no mesmo celular
  (revezamento), o menor tempo. Ação `{ feito: rodada, pc: [[o,x,y]×7], ms }`: o anfitrião confere a montagem.
  Cooperativo e por equipe ficaram de fora.
- Modo sozinho: lista por nível com ✓ e o melhor tempo em `localStorage['tangram-solo']` (0 = montou com dica).
- Firestore em `jogos/tangram/`; a partida guarda as figuras e, de cada rodada, o vencedor e o tempo.
