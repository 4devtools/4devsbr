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
  regrasNoJogo          -> opcional: true mostra o botão “📖 Como jogar” na partida: abre o howto por cima do tabuleiro,
                           para o relógio de quem tem a vez e, online, avisa o adversário (S.lendo; convidado envia {t:'rules', on}).
  mask(S, i)            -> opcional: estado que o convidado i recebe (esconde informação secreta; recebe também a sala)
  endNote(S)            -> opcional: texto depois do resultado (vitória ou empate)
  playerStats(S, i, F)  -> opcional: campos extras somados no perfil do jogador no fim (ex.: { territorio: F.increment(n) })
  statsNote(d)          -> opcional: texto extra do perfil d no ranking e em "Seu perfil"
});
```

Firestore (mesmas regras de `../firestore.rules`):

```
jogos/{id}/jogadores/{uid}   apelido, avatar, pontos, vitorias, empates, derrotas, partidas, cpuVitorias, cpuDerrotas, cpu.{nivel}
jogos/{id}/partidas/{id}     modo, nivel, sala, jogadores, uids, vencedores, lances, regras, inicio, fim, duracaoSeg + record(S)
jogos/{id}/salas/{CODIGO}    jogadores, uids, regras, vitorias, partidas, expiraEm
```

Pontos: online vitória 3, empate 1; contra o computador, os pontos do nível. Mesmo celular não conta.

Todos os jogos usam o kit (Trilha e Wall Go foram migrados depois; as partidas antigas da Trilha gravavam `vencedor` em vez de `vencedores`).

## Apelido protegido (conta)

Abaixo do apelido fica o botão **“🔒 Esse apelido é meu!”**. É opcional: sem ele tudo continua anônimo.

- Login com **Firebase Authentication (e-mail e senha)**. A conta anônima do aparelho é *vinculada* ao e-mail
  (`linkWithCredential`), então o `uid` e os pontos continuam os mesmos. E-mail e senha **não** vão para o Firestore.
- Depois de confirmar o e-mail, o apelido é reservado em `apelidos/{chave}` (`uid`, `apelido`) e a conta em
  `contas/{uid}` (`chave`, `apelido`, `avatar`). `chave` = `norm(apelido)`: minúsculas, sem acento, espaços simples
  (a mesma conta é feita na função `chave()` de `jogos/firestore.rules`). Uma conta tem um apelido só; trocar libera o antigo.
- As regras impedem gravar perfil (`jogos/{jogo}/jogadores/{uid}`) com um apelido protegido por outra pessoa,
  e `protegido: true` só vale para o dono. O ranking, a sala e o jogo mostram ✔ (na sala, o anfitrião confere em `apelidos`).
- A senha precisa de 8 caracteres e não pode ser igual ao apelido nem ao e-mail (`Kit.pwProblem`).
- “Esqueci a senha” e a confirmação do e-mail mandam links que abrem `jogos/conta/` (ação personalizada dos modelos de
  e-mail do Firebase). Lá a pessoa cria a senha nova.
- “Apagar minha conta” (com a senha) ou “Apagar meus dados” (sem conta): apaga o perfil em todos os jogos (`GAMES`),
  troca o nome nas partidas e salas por “(conta apagada)”, apaga `apelidos`/`contas` e o usuário do Firebase Authentication.
- Testes: com `window.__FB_EMU__ = true` antes de carregar, o kit usa os emuladores (auth 127.0.0.1:9099, Firestore 127.0.0.1:8085).
