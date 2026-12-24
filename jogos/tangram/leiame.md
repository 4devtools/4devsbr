# Tangram

Usa o kit comum (`../comum`), com `semTempo` (sem tempo por jogada) e um modo sozinho próprio, fora do kit.

- Geometria em `geo.js` (`window.TangramGeo` na página, `require` em Node): unidade = cateto do triângulo pequeno.
  As peças giram de 45° em 45° (orientação 0..15: `o >> 3` espelha, `o & 7` giros horários) e o paralelogramo também
  espelha. Como aparece √2/2, as posições são números reais: a figura está montada quando as peças cobrem a silhueta
  sem sobrar nem sobrepor, com folga de área `TOL` (`erro`, `montagemOk`). Vale qualquer montagem certa.
- Figuras em `figuras.js` (`window.TANGRAM_FIGS`): cada uma é uma solução, com os 7 polígonos; as peças de 45° usam
  `R = √2/2` (escreva `a + b*R`). Ao mudar, rode `node scripts/tangram-figuras.js`, que confere peças, sobreposição,
  ligação, largura (até 7,5) e se a própria solução passa na conferência do jogo. `nivel` (1 a 3) aparece como
  carinha (🙂 🤔 😈, `FACE`) e `grupo` é o tema da lista (`GRUPOS`: formas, numeros, letras, animais, pessoas, coisas).
  Os números foram desenhados em meias casas e resolvidos por busca; o 8 são dois losangos que se tocam num ponto.
- Tabuleiro (`criaTab`): 8 unidades de largura (mais, se a figura pedir), silhueta em cima e bandeja de 3 unidades
  embaixo, para as peças ficarem grandes no celular. Cada peça tem uma borda invisível (`.hit`) que aumenta a área de toque.
  Ímã (`ima`): ao soltar ou girar, entre os deslocamentos que levam um canto da peça a um canto (até `IMA_V`) ou a um
  lado (até `IMA_E`), fica o que mais encosta a peça (comprimento de lado sobre lados, mais um pouco por canto). Atraem
  a borda da silhueta (`bordaV`, `bordaE`) e as outras peças; as junções de dentro da silhueta não. Montagem quase
  certa (cada peça a menos de 0,3 de uma vaga da solução) é ajustada para o lugar exato. Arrastar move (solta na grade),
  um toque gira 45°; ⟲ e ⇋ agem na última peça tocada. Dica coloca na solução guardada uma peça que falta.
  Movimentos (`movimentos`, `cb.mexeu`): cada soltura, giro ou espelho conta 1; aparecem ao lado do tempo.
- Modos do kit, decididos pelos jogadores (`modoDe`): online = corrida (todos agem fora da vez com `offTurn`, quem
  montar primeiro ganha a rodada); contra o computador = corrida em que a vez fica com o computador, que "termina"
  depois de um tempo simulado (`cpuMs`, fixo para a mesma partida e rodada); mesmo celular = revezamento, cada um
  monta na sua vez e o menor tempo ganha a rodada.
- Ações: `{ feito: rodada, pc: [[o,x,y]×7], ms, mv }` (mv = movimentos, mostrados com o tempo de quem ganhou) (o anfitrião confere a montagem), `{ desisto: rodada }`,
  `{ prox: rodada }`. A partida acaba depois de 3 ou 5 figuras, ou antes, se ninguém mais alcança o líder.
- Modo sozinho: lista por tema (`ORDEM`; por dificuldade dentro do tema, números e letras na ordem do arquivo), com
  carinha, ✓, o melhor tempo em `localStorage['tangram-solo']` (0 = montou com dica) e o menor número de movimentos
  em `localStorage['tangram-solo-mov']` (só sem dica).
  A tela tem o painel do jogador (apelido e figurinha do menu, figuras montadas) e os botões Sair e 🎲 Jogos, como as
  partidas do kit.
- Firestore em `jogos/tangram/`; a partida guarda as figuras e, de cada rodada, o vencedor e o tempo.
