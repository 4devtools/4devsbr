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
  semTempo              -> opcional: true para jogos sem vez de jogar (ex.: corrida do Tangram): sem "Tempo por jogada" nem jogada automática
  regrasNoJogo          -> opcional: true mostra o botão “📖 Como jogar” na partida: abre o howto por cima do tabuleiro,
                           para o relógio de quem tem a vez e, online, avisa o adversário (S.lendo; convidado envia {t:'rules', on}).
  mask(S, i)            -> opcional: estado que o convidado i recebe (esconde informação secreta; recebe também a sala)
  endNote(S)            -> opcional: texto depois do resultado (vitória ou empate)
  playerStats(S, i, F, c) -> opcional: campos extras somados no perfil do jogador no fim (ex.: { territorio: F.increment(n) });
                          pode ser async; c = { f (fbOpen), key (id da partida), mode }
  statsNote(d)          -> opcional: texto extra do perfil d no ranking e em "Seu perfil"
  relogio               -> opcional: true (ou lista [['5+3', '5 min + 3 s'], …]) troca o “Tempo por jogada” por um relógio de
                           partida com acréscimo (opção `relogio`, ex.: '10+0'; '0' = sem relógio); relogioDef = valor padrão
  timeout(S, i)         -> opcional, com relogio: vencedores quando o tempo do lugar i acaba (padrão: os outros)
  abandono              -> opcional: true mostra “🏳 Abandonar” e “🤝 Propor empate” (até 3 propostas por partida; jogar = recusar)
  semPontos(S)          -> opcional: true = partida contra o computador que não vale pontos (ex.: usou dica ou desfez lance)
});
```

- `apply` pode devolver `'meta'`: ação válida que não é lance (não conta em `lances` nem dá acréscimo no relógio).
- `cpu.choose` pode devolver uma `Promise` (ex.: busca num Web Worker); se a partida mudar nesse meio tempo, a resposta é ignorada.
  `cpu.acceptDraw(S, nivel)` (opcional, pode ser `Promise`) decide se o computador aceita o empate proposto.
- Relógio: `S.clock[lugar]` (ms que sobravam no começo da vez), `S.tstamp` (início da vez, relógio do anfitrião), `S.inc`.
  Quem valida é o anfitrião (ou o próprio aparelho, no mesmo celular/contra o computador); o convidado só mostra, corrigindo
  a diferença de relógio com o `now` que vem em cada estado.
- Fim por ação do kit: `S.fimPor` = 'abandono' | 'tempo' | 'acordo' e `S.quem` = quem abandonou ou ficou sem tempo.

```
```

Firestore (mesmas regras de `../firestore.rules`):

```
jogos/{id}/jogadores/{uid}   apelido, avatar, pontos, vitorias, empates, derrotas, partidas, cpuVitorias, cpuDerrotas, cpu.{nivel}
jogos/{id}/partidas/{id}     modo, nivel, sala, jogadores, uids, vencedores, lances, regras, inicio, fim, duracaoSeg + record(S)
jogos/{id}/salas/{CODIGO}    jogadores, uids, regras, vitorias, partidas, expiraEm
jogos/{id}/resumo/ranking    j.{uid}: { a apelido, v avatar, s protegido, p pontos, vi, e, d, cv, cd, r elo (opcional) }   (só jogos em RESUMO)
jogos/{id}/resumo/partidas   l: [{ j: [{a, v, u}], u uids, w vencedores, m modo, n lances, f fim (ms) }]  (até 15, a mais nova primeiro)
```

Ranking resumido (`RESUMO` no kit, hoje só o xadrez): abrir o ranking custa 2 leituras em vez de ~25. No fim da partida,
quem pontuou grava a própria entrada em `resumo/ranking` (as regras conferem apelido, pontos e protegido com o perfil) e quem
grava a partida acrescenta uma linha em `resumo/partidas`. Para ligar em outro jogo é preciso popular o resumo antes
(um script com acesso de administrador), senão o ranking começa vazio.

Pontos: online vitória 3, empate 1; contra o computador, os pontos do nível. Mesmo celular não conta.

Todos os jogos usam o kit (Tangram e Resta Um pelo módulo de corrida, abaixo; Trilha e Wall Go foram migrados depois; as partidas antigas da Trilha gravavam `vencedor` em vez de `vencedores`).

## Corrida (`corrida.js` + `corrida.css`): jogos de resolver contra o relógio

Tangram e Resta Um usam `Corrida.start(J)` em vez de `Kit.start`. O módulo monta o objeto do kit (`semTempo`,
`offTurn`, `regrasNoJogo`) e cuida de tudo que se repete nesses jogos:

- Partida de 3 ou 5 fases (opções `nivel` = facil|medio|dificil|todas e `rodadas`, definidas pelo jogo); acaba antes se
  ninguém mais alcança o líder.
- Três jeitos, decididos pelos jogadores: online = corrida (todos agem ao mesmo tempo); contra o computador = corrida
  contra um tempo e uma nota simulados (sempre os mesmos para a mesma partida e fase); mesmo celular = revezamento.
- Cada jogador termina a fase com uma nota (menor é melhor; `J.perfeito` é a melhor) e um tempo. Na corrida, a primeira
  nota perfeita ganha a rodada na hora; se não, quando todos terminam ganha a menor nota e, empatando, o menor tempo.
- Ações `{ feito: rodada, ms, ...J.tab.dados() }`, `{ desisto }`, `{ prox }`. O anfitrião confere com `J.avalia`.
- Modo sozinho (fora do kit): lista por nível (ou por tema, com `J.grupos`) com o melhor resultado em
  `localStorage[J.id + '-solo']`, dica e recomeçar. Cada fase mostra a carinha da dificuldade (ícones de `levels`, ou `J.faces`).
- Movimentos: se o tabuleiro tem `movimentos` (número) e chama `cb.mexeu()`, o módulo mostra a contagem ao lado do
  tempo, manda `mv` na ação feito e guarda o menor número no modo sozinho (`localStorage[J.id + '-solo-mov']`).

```js
Corrida.start({
  id, itens: [{ id, nome, nivel, grupo? }], perfeito: 0, levels: { facil: { nome, icone, pts }, … },
  grupos: [[id, nome, 'arquivo'?]]  -> opcional: temas da lista do modo sozinho (por nível dentro do tema, ou na ordem do
                           arquivo com 'arquivo'); item sem grupo vai para o último tema
  txt: { item, itens, Item, Itens, proxima, aProxima, desta, aparecer, ninguem, niveis, nivel1,
         terminou(n, tempo), jogar(item), contagem(n, total), soloTexto, soloInicio },
  fmtNota(n)            -> opcional: texto da nota (ex.: '3 pinos')
  criaTab(box, cb)      -> { monta(item, opt), travar(v), solucao(), dados(), travado }; chama cb.terminou(nota)
                           (cb.solo = true no tabuleiro do modo sozinho)
  mini(item)            -> SVG da miniatura na lista do modo sozinho
  botoes: [[id, texto, tab => …]]   botões do jogo (ids 'cr' + id na partida e 'so' + id no modo sozinho)
  avalia(item, acao)    -> nota da ação feito, ou null se não confere
  cpuSeg(item, nivel)   -> segundos que o computador leva (±25%); cpuNota(item, nivel, r) opcional (r em 0..1)
  dica(tab)             -> texto (a dica tira o recorde), { txt } (só avisa) ou '' (pode ser Promise)
  kit: { id, nome, sub, howto, players, options, color, … }   // o resto vai direto para Kit.start
});
```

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

## Guia estático da página

Cada `index.html` de jogo tem, antes de `</body>`, um bloco entre `<!-- guia:inicio -->` e `<!-- guia:fim -->`:
um `<article class="guia">` (sobre o jogo, como jogar aqui, regras, dicas, perguntas frequentes) e o rodapé do site.
É texto em HTML puro para leitores e buscadores (o menu do kit é montado por JavaScript). O `kit.css` mostra o guia
abaixo do menu e o esconde na sala, na partida e no ranking. Ao mudar regras, opções ou níveis, revise também o guia.

## Aplicativo “Jogos de Tabuleiro” e botão 🎲 Jogos

- `jogos/manifest.json` (escopo `/jogos/`), `jogos/sw.js` e os ícones `jogos/icon*.png`, `apple-touch-icon.png` e `icon.svg`
  fazem da página `/jogos/` um aplicativo instalável com todos os jogos. O botão “Instalar o aplicativo” da página usa o
  `beforeinstallprompt` (Chrome, Edge, Android) e, onde ele não existe (iPhone, Safari, Firefox), mostra as instruções.
- O service worker é “rede primeiro”: só usa a cópia guardada sem internet, e não mexe em pedidos para outros domínios.
  Ele é registrado pela página `/jogos/` e pelo kit. Para limpar o cache antigo, troque `CACHE` em `sw.js`.
- O kit mostra “‹ Todos os jogos” e “🎲 Trocar de jogo” no topo do menu e “🎲 Jogos” na partida, que abrem o seletor
  (`LISTA` em `kit.js`, na mesma ordem da página `/jogos/`; jogo novo entra lá também). Sair online pede confirmação e
  avisa a sala; no mesmo celular ou contra o computador a partida fica guardada nesta janela.
- No aplicativo instalado no computador, o kit estreita a janela do jogo para a largura do tabuleiro (`janelaEstreita`,
  com `resizeTo`/`moveTo`) e guarda o tamanho anterior em `localStorage['jogos-janela']`; a página `/jogos/` devolve
  esse tamanho ao voltar para a lista. No celular e no navegador comum nada muda.
