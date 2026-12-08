# Kit comum dos jogos

`kit.js` + `kit.css` cuidam de tudo que se repete nos jogos: perfil (apelido e figurinha, compartilhados entre os
jogos), sala online com código (PeerJS, o anfitrião valida as jogadas e reenvia o estado), modo no mesmo celular,
modo contra o computador, cronômetro por jogada (jogada automática quando o tempo acaba ou o jogador da vez está
desconectado há 20 s), Firestore e ranking.

Um jogo novo é uma página que carrega PeerJS, `../comum/kit.css`, `../comum/kit.js` e chama `Kit.start(G)`:

```js
Kit.start({
  id: 'damas', nome: 'Damas', sub: 'subtítulo', howto: '<ul>…</ul>',
  players: { min: 2, max: 2 },
  options: [ { id, label, type: 'select'|'check', values: [[valor, texto]] ou np => [...], def, show: np => bool } ],
  newGame(S)            -> campos do jogo, incluindo turn (S já tem players, np, opt, starter)
  apply(S, a, actor)    -> muda S (um clone) e devolve true; inválida = false. Para terminar: S.winner = [lugares] ([] = empate)
  randomAction(S)       -> ação válida qualquer (tempo esgotado)
  prompt(S, ctx)        -> texto "sua vez"
  color(S, i)           -> cor do jogador i; colorName(S, i) opcional; lobbyColor(i) opcional
  playerInfo(S, i)      -> HTML extra no cartão do jogador (opcional)
  result(S)             -> [[lugar, texto], …] no fim (opcional)
  cpu: { levels: { facil: { nome, icone, pts }, … }, choose(S, nivel) -> ação, delay } (opcional)
  view: { mount(el, api), render(S, ctx), reset() }   // ctx: { me, mode, online, canAct, act(a), toast, who }
  record(S)             -> campos extras para o documento da partida (sem arrays aninhados)
  offTurn(S, i)         -> opcional: true deixa o lugar i agir fora da vez (ex.: posicionar a frota ao mesmo tempo)
  mask(S, i)            -> opcional: estado que o convidado i recebe (esconde informação secreta; recebe também a sala)
  endNote(S)            -> opcional: texto depois do resultado (vitória ou empate)
});
```

Firestore (mesmas regras de `../firestore.rules`):

```
jogos/{id}/jogadores/{uid}   apelido, avatar, pontos, vitorias, empates, derrotas, partidas, cpuVitorias, cpuDerrotas, cpu.{nivel}
jogos/{id}/partidas/{id}     modo, nivel, sala, jogadores, uids, vencedores, lances, regras, inicio, fim, duracaoSeg + record(S)
jogos/{id}/salas/{CODIGO}    jogadores, uids, regras, vitorias, partidas, expiraEm
```

Pontos: online vitória 3, empate 1; contra o computador, os pontos do nível. Mesmo celular não conta.

Trilha e Wall Go ainda têm código próprio (anteriores ao kit); migrar quando for mexer neles.
