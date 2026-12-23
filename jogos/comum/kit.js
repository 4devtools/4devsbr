/* Kit comum dos jogos de 4devsbr.com.br/jogos
   Cuida de: perfil (apelido + figurinha), sala online (PeerJS, anfitrião valida as jogadas), modo no mesmo
   celular, modo contra o computador, cronômetro por jogada, Firestore (jogadores, partidas, salas) e ranking.
   Cada jogo só descreve as regras e o desenho do tabuleiro e chama Kit.start(G). Veja jogos/comum/leiame.md. */
(function () {
'use strict';
const AVATARS = ['😀','😎','🤠','🥷','🧙','👸','🤴','🦊','🐱','🐶','🐼','🦁','🐸','🐵','🦄','🐙','🐢','🦉','👽','🤖','👻','🐯','🐧','🦖',
                 '🐻','🐰','🐨','🦈','🧛','🧚'];
const TIMES = [[0, 'Sem limite'], [30, '30 s'], [45, '45 s'], [60, '60 s'], [90, '90 s'], [120, '2 min']];
// relógio de partida (G.relogio): 'minutos+acréscimo em segundos'
const CLOCKS = [['0', 'Sem relógio'], ['1+0', '1 min (bullet)'], ['3+0', '3 min (blitz)'], ['3+2', '3 min + 2 s'], ['5+0', '5 min'],
                ['10+0', '10 min (rápida)'], ['15+10', '15 min + 10 s'], ['30+0', '30 min']];
const clockOf = v => { const [m, i] = String(v || '0').split('+').map(Number); return m > 0 ? { ms: m * 60000, inc: (i || 0) * 1000 } : null; };
const fmtClock = ms => { ms = Math.max(0, ms); const s = Math.ceil(ms / 1000);
  return s < 20 && ms > 0 ? (ms / 1000).toFixed(1) : Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
// jogos que mantêm o ranking num documento resumo (jogos/{id}/resumo/ranking e .../partidas)
const RESUMO = ['xadrez'];
const ALPH = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const FB_CONFIG = {
  apiKey: 'AIzaSyDr3lb7_t7RGBCK5mc5l6geudgbzr259GY',
  authDomain: 'many-data-mrf-202612.firebaseapp.com',
  projectId: 'many-data-mrf-202612',
  storageBucket: 'many-data-mrf-202612.firebasestorage.app',
  messagingSenderId: '743705522722',
  appId: '1:743705522722:web:61294abcd9f30b2741507b'
};
const FB_DATABASE = '(default)';
const FB_URL = 'https://www.gstatic.com/firebasejs/13.4.0/';
// jogos com perfil no Firestore (para apagar os dados e atualizar o apelido protegido em todos)
const GAMES = ['trilha', 'wallgo', 'damas', 'ludo', 'velha', 'totens', 'quatro', 'reversi', 'batalha', 'pontinhos', 'mancala', 'gamao', 'hex', 'xadrez', 'bloqueio', 'tangram', 'restaum'];
// lista do seletor "🎲 Jogos" (mesma ordem da página /jogos/)
const LISTA = [['xadrez', 'Xadrez'], ['bloqueio', 'Bloqueio'], ['tangram', 'Tangram'], ['restaum', 'Resta Um'], ['hex', 'Hex'], ['gamao', 'Gamão'], ['mancala', 'Mancala'], ['pontinhos', 'Pontinhos'],
  ['batalha', 'Batalha Naval'], ['reversi', 'Reversi'], ['quatro', 'Quatro em Linha'], ['wallgo', 'Wall Go'], ['velha', 'Jogo da Velha'],
  ['totens', 'Velha de Totens'], ['ludo', 'Ludo'], ['damas', 'Damas'], ['trilha', 'Trilha']];
// chave do apelido: minúsculas, sem acento, espaços simples (a mesma conta é feita nas regras do Firestore)
const norm = a => String(a || '').toLowerCase().trim().replace(/[áàâãä]/g, 'a').replace(/[éèêë]/g, 'e').replace(/[íìîï]/g, 'i')
  .replace(/[óòôõö]/g, 'o').replace(/[úùûü]/g, 'u').replace(/ç/g, 'c').replace(/ñ/g, 'n').replace(/\s+/g, ' ').replace(/\//g, '_');
// a senha não pode ser curta, nem igual ao apelido ou ao e-mail
function pwProblem(pw, email, nick) {
  const e = String(email || '').trim().toLowerCase(), pl = String(pw || '').trim().toLowerCase();
  if (String(pw || '').length < 8) return 'A senha precisa ter pelo menos 8 caracteres.';
  if (nick && norm(pw) === norm(nick)) return 'A senha não pode ser igual ao apelido.';
  if (e && (pl === e || pl === e.split('@')[0])) return 'A senha não pode ser igual ao e-mail.';
  return '';
}
// abre o Firebase (app, autenticação e Firestore); em testes, window.__FB_EMU__ liga os emuladores locais
// (com nome: um app à parte, com login só na memória, que não troca o login deste aparelho)
async function fbOpen(name) {
  const [A, Au, F] = await Promise.all(['app', 'auth', 'firestore'].map(n => import(FB_URL + 'firebase-' + n + '.js')));
  const app = A.getApps().find(x => x.name === (name || '[DEFAULT]')) || A.initializeApp(FB_CONFIG, name || undefined);
  const auth = name ? Au.initializeAuth(app, { persistence: Au.inMemoryPersistence }) : Au.getAuth(app), emu = window.__FB_EMU__;
  if (emu && !auth.emulatorConfig) Au.connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  auth.languageCode = 'pt-BR';
  const db = F.getFirestore(app, FB_DATABASE);
  if (emu && !db._settingsFrozen) try { F.connectFirestoreEmulator(db, '127.0.0.1', 8085); } catch (e) {}
  await auth.authStateReady();
  return { A, Au, F, auth, db };
}
const OFFLINE_WAIT = 20;   // s: o anfitrião joga pelo jogador desconectado
const clone = s => JSON.parse(JSON.stringify(s));
const pick = a => a[Math.floor(Math.random() * a.length)];
const gidNew = () => Math.random().toString(36).slice(2, 8);
const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// No aplicativo instalado no computador, a janela do jogo fica estreita, na largura do tabuleiro.
// O tamanho anterior fica em localStorage ('jogos-janela') e a página /jogos/ o devolve ao voltar para a lista.
function janelaEstreita() {
  const app = matchMedia('(display-mode: standalone), (display-mode: window-controls-overlay), (display-mode: minimal-ui)').matches;
  if (!app || matchMedia('(pointer: coarse)').matches || innerWidth <= 720) return;
  try {
    const w = outerWidth, x = screenX;
    localStorage.setItem('jogos-janela', JSON.stringify({ x, y: screenY, w, h: outerHeight }));
    const nw = 640 + Math.max(0, outerWidth - innerWidth);
    resizeTo(nw, outerHeight);
    moveTo(Math.max(screen.availLeft || 0, x + Math.round((w - nw) / 2)), screenY);
  } catch (e) {}
}

function start(G) {
  const $ = id => document.getElementById(id);
  const MIN = G.players.min || 2, MAX = G.players.max || 2;
  const PREFIX = G.id + '-4devsbr-', KEY = 'jogo-' + G.id;
  // G.semTempo: jogo sem vez de jogar (ex.: corrida do Tangram): sem "Tempo por jogada" nem jogada automática
  const OPTS = (G.options || []).concat(G.semTempo ? [] : [G.relogio
    ? { id: 'relogio', label: 'Relógio', type: 'select', values: Array.isArray(G.relogio) ? G.relogio : CLOCKS, def: G.relogioDef || '10+0' }
    : { id: 'tlimit', label: 'Tempo por jogada', type: 'select', values: TIMES, def: 60 }]);
  const CPU = G.cpu || null;

  /* ---------- tela ---------- */
  const app = document.createElement('div'); app.id = 'app'; document.body.prepend(app);
  app.innerHTML = `
<div id="menu" class="screen">
  <div class="kbar"><a href="/jogos/">‹ Todos os jogos</a><button type="button" class="small sec" id="btnJogos">🎲 Trocar de jogo</button></div>
  <div class="center"><h1>${G.nome}</h1><p class="sub">${G.sub || ''}</p></div>
  <div class="card"><h2>Seu perfil</h2>
    <label class="field" for="inNick">Apelido</label>
    <input type="text" class="nick" id="inNick" maxlength="14" placeholder="Seu apelido" autocomplete="nickname">
    <div class="acct"><span id="acctTxt" class="ok"></span><button type="button" class="small sec" id="btnAcct">🔒 Esse apelido é meu!</button></div>
    <p class="amsg hidden" id="nickWarn"></p>
    <span class="field">Figurinha</span><div class="avatars" id="avPick"></div>
    <p class="field hidden" id="myStats" style="margin:10px 0 0"></p></div>
  <div class="card"><h2>Jogar online (cada um no seu celular)</h2>
    <button id="btnCreate">Criar sala</button><div class="gap"></div>
    <input type="text" id="inCode" maxlength="5" placeholder="CÓDIGO" autocomplete="off" autocapitalize="characters" spellcheck="false">
    <button id="btnJoin" class="sec">Entrar na sala</button></div>
  ${CPU ? `<div class="card"><h2>Jogar contra o computador</h2>
    ${(CPU.opponents || 1) > 1 ? `<label class="chk">Adversários: <select id="cpuN">${Array.from({ length: CPU.opponents }, (_, i) => `<option>${i + 1}</option>`).join('')}</select></label>` : ''}
    <div class="row" id="cpuBtns"></div></div>` : ''}
  <div class="card"><h2>Jogar no mesmo celular</h2>
    ${MAX > 2 ? `<label class="chk">Jogadores: <select id="locN">${Array.from({ length: MAX - MIN + 1 }, (_, i) => `<option>${MIN + i}</option>`).join('')}</select></label>` : ''}
    <div id="locPlayers"></div><div class="gap"></div>
    <button id="btnLocal" class="sec">Começar no mesmo celular</button></div>
  <div class="card"><h2>Regras da partida</h2><div id="menuOpts"></div>
    <p class="field" style="margin:8px 0 0">Online, valem as regras escolhidas na sala por quem a criou. ${G.semTempo ? '' : G.relogio
      ? 'Quem deixar o relógio zerar perde a partida (empate se o adversário não tiver peças para dar mate).'
      : 'Se o tempo acabar, o jogo faz uma jogada automática.'}</p></div>
  <div class="card"><button id="btnStats" class="sec">🏆 Ranking e últimas partidas</button></div>
  <div class="card"><details><summary>Como jogar</summary>${G.howto || ''}</details></div>
  <p class="field center"><a href="/jogos/">← Outros jogos</a></p>
</div>
<div id="acctModal" class="modal hidden"><div class="card" id="acctBox"></div></div>
<div id="stats" class="screen hidden">
  <div class="center"><h1>${G.nome}</h1></div>
  <div class="card"><h2>🏆 Ranking</h2>
    <p class="field" style="margin:-4px 0 6px">Online: vitória 3 pontos, empate 1.${CPU ? ' Contra o computador: ' + Object.values(CPU.levels).map(l => `${l.nome.toLowerCase()} ${l.pts}`).join(' · ') + '.' : ''} Partidas no mesmo celular não contam.</p>
    <ol class="list" id="rankList"></ol></div>
  <div class="card"><h2>📜 Últimas partidas</h2><ul class="list" id="histList"></ul></div>
  <button class="sec" id="btnStatsBack">Voltar</button>
</div>
<div id="lobby" class="screen hidden">
  <div class="center"><h1>${G.nome}</h1></div>
  <div class="card center"><h2>Código da sala</h2>
    <div class="code" id="lobbyCode">-----</div>
    <p class="sub" style="margin:0 0 12px">Os outros jogadores abrem o link ou digitam o código${MAX > 2 ? ` (até ${MAX} pessoas)` : ''}.</p>
    <div class="row"><button id="btnShare">Compartilhar link</button><button id="btnCopy" class="sec">Copiar link</button></div>
    <div class="spinner" id="lobbySpin"></div><div class="status" id="lobbyStatus">Conectando…</div></div>
  <div class="card"><h2>Jogadores <span id="lobbyCount" style="color:var(--muted);font-weight:400"></span></h2>
    <ul class="list" id="lobbyList"></ul>
    <div class="set" id="lobbyOpts"></div><div class="set hidden" id="lobbyOptsRO"></div></div>
  <button id="btnStart" class="ok">Começar partida</button>
  <button class="sec" id="btnCancel">Sair da sala</button>
</div>
<div id="game" class="screen hidden">
  <div class="players" id="players"></div>
  <div class="trow" id="tbar"><div class="tbar"><div id="tfill"></div></div><span class="clock" id="tsec"></span></div>
  <div class="msg" id="msg"></div>
  <div class="conn hidden" id="lendoMsg"></div>
  <div class="offer hidden" id="offer"><span id="offerTxt"></span>
    <span class="row" id="offerBtns"><button class="small ok" id="btnDrawYes">Aceitar</button><button class="small sec" id="btnDrawNo">Recusar</button></span></div>
  <div id="gameTop"></div>
  <div id="boardWrap"></div>
  <div class="result hidden" id="result"><ul class="list" id="resList"></ul></div>
  <div class="conn" id="conn"></div>
  ${G.abandono ? `<div class="row hidden" id="kitAct"><button class="sec small" style="flex:1" id="btnResign">🏳 Abandonar</button>
    <button class="sec small" style="flex:1" id="btnDraw">🤝 Propor empate</button></div>` : ''}
  <div class="row"><button class="sec small" style="flex:1" id="btnNew">Nova partida</button>
    <button class="sec small" style="flex:1" id="btnExit">Sair</button>
    <button class="sec small" style="flex:1" id="btnJogos2">🎲 Jogos</button></div>
  ${G.regrasNoJogo ? '<button class="sec small" id="btnRules">📖 Como jogar</button>' : ''}
</div>
${G.regrasNoJogo ? `<div id="rulesModal" class="modal hidden" style="background:var(--bg)"><div class="card"><h2>📖 Como jogar</h2>
  <p class="field" id="rulesPause" style="margin:0 0 8px"></p>${G.howto || ''}<div class="gap"></div>
  <button id="btnRulesClose">Voltar ao jogo</button></div></div>` : ''}
<div id="gamesModal" class="modal hidden"><div class="card"><h2>🎲 Escolher jogo</h2>
  <div class="jgrid">${LISTA.map(([id, nome]) => `<a href="/jogos/${id}/" data-jogo="${id}"${id === G.id ? ' class="on" aria-current="page"' : ''}>
    <img src="/jogos/${id}/icon.svg" alt="" width="48" height="48"><span>${nome}</span></a>`).join('')}</div>
  <div class="gap"></div><div class="row"><a class="jall" href="/jogos/" data-jogo="">Todos os jogos</a>
  <button class="sec" id="btnJogosClose">Fechar</button></div></div></div>
<div class="toast" id="toast"></div>`;

  /* ---------- estado ---------- */
  let S = null, mode = null, me = 0, code = null, peer = null, hostConn = null, hostRetries = 0, guestRetryTimer = null, cpuTimer = null;
  const conns = new Map();
  const CID = localStorage.getItem('jogos-cid') || (() => { const c = Math.random().toString(36).slice(2, 12); localStorage.setItem('jogos-cid', c); return c; })();

  function show(id) { ['menu', 'lobby', 'game', 'stats'].forEach(x => $(x).classList.toggle('hidden', x !== id)); }
  let toastT;
  function toast(t, ms = 2400) { const el = $('toast'); el.textContent = t; el.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('show'), ms); }
  window.addEventListener('error', e => toast('Erro: ' + (e.message || e), 6000));
  const isOnline = () => mode === 'host' || mode === 'guest';
  const playing = () => !!S && S.phase === 'play';
  const isCpu = i => !!(S && S.players[i] && S.players[i].cpu);
  const myTurn = () => playing() && (mode === 'local' || (mode === 'cpu' ? !isCpu(S.turn) : S.turn === me));
  // G.offTurn(S, seat): o jogo deixa esse lugar agir fora da vez (ex.: posicionar a frota ao mesmo tempo)
  const offTurn = () => playing() && mode !== 'local' && !!G.offTurn && S.turn !== me && G.offTurn(S, me);
  // G.mask(S, seat): o que cada convidado pode ver do estado (esconde informação secreta)
  const masked = (s, seat) => G.mask ? G.mask(s, seat) : s;
  const who = i => S.players[i].avatar + ' ' + S.players[i].name;
  const save = () => { if (mode) sessionStorage.setItem(KEY, JSON.stringify({ mode, code, me, S })); };
  const clearSave = () => sessionStorage.removeItem(KEY);
  const genCode = () => { let c = ''; for (let i = 0; i < 5; i++) c += ALPH[Math.floor(Math.random() * ALPH.length)]; return c; };
  const roomLink = c => location.origin + location.pathname + '?sala=' + c;
  const ctx = () => ({ me: mode === 'local' ? S.turn : me, mode, online: isOnline(), canAct: myTurn() || offTurn(), act, toast, who });

  /* ---------- perfil e preferências ---------- */
  let avSel = '😀';
  let conta = null;   // { chave, apelido, avatar } quando o apelido é protegido (ver “conta” abaixo)
  function profile() {
    const nick = $('inNick').value.trim().slice(0, 14);
    localStorage.setItem('jogos-perfil', JSON.stringify({ name: nick, avatar: avSel }));
    return { name: nick || 'Jogador', avatar: avSel, ...(conta && norm(nick) === conta.chave ? { prot: true } : {}) };
  }
  function setAvatar(a) { avSel = a; [...$('avPick').children].forEach(c => c.classList.toggle('on', c.textContent === a)); }
  function cleanProfile(p) {
    if (!p || typeof p !== 'object') p = {};
    return { name: String(p.name || 'Jogador').slice(0, 14), avatar: AVATARS.includes(p.avatar) ? p.avatar : '🙂',
             uid: typeof p.uid === 'string' && p.uid.length < 129 ? p.uid : null };
  }
  const loadPrefs = () => Object.assign({ opt: {}, locN: MIN, loc: [] }, JSON.parse(localStorage.getItem(KEY + '-prefs') || '{}'));
  const savePrefs = p => localStorage.setItem(KEY + '-prefs', JSON.stringify(Object.assign(loadPrefs(), p)));

  /* ---------- opções de regra ---------- */
  const optValues = (o, np) => typeof o.values === 'function' ? o.values(np) : o.values;
  function fixOpts(opt, np) {
    const out = Object.assign({}, opt);
    OPTS.forEach(o => {
      if (o.type === 'check') { out[o.id] = !!(out[o.id] ?? o.def); return; }
      const vs = optValues(o, np).map(v => v[0]), cur = out[o.id] ?? o.def;
      out[o.id] = vs.includes(cur) ? cur : vs.includes(o.def) ? o.def : vs[0];
    });
    return out;
  }
  function renderOpts(box, opt, np, onChange) {
    box.innerHTML = '';
    OPTS.forEach(o => {
      if (o.show && !o.show(np)) return;
      const lab = document.createElement('label'); lab.className = 'chk';
      if (o.type === 'check') {
        lab.innerHTML = `<input type="checkbox"> ${o.label}`;
        const i = lab.querySelector('input'); i.checked = !!opt[o.id]; i.onchange = () => onChange(o.id, i.checked);
      } else {
        lab.append(o.label + ': ');
        const sel = document.createElement('select'), vs = optValues(o, np);
        sel.innerHTML = vs.map(([v, t]) => `<option value="${v}">${t}</option>`).join('');
        sel.value = opt[o.id];
        sel.onchange = () => onChange(o.id, typeof vs[0][0] === 'number' ? +sel.value : sel.value);
        lab.appendChild(sel);
      }
      box.appendChild(lab);
    });
  }
  const optsText = (opt, np) => OPTS.filter(o => !o.show || o.show(np)).map(o => o.label + ': ' +
    (o.type === 'check' ? (opt[o.id] ? 'sim' : 'não') : ((optValues(o, np).find(v => v[0] === opt[o.id]) || [0, '?'])[1])));

  /* ---------- estado de sala e de partida ---------- */
  function lobbyState(players, prev = {}) {
    return { phase: 'lobby', players, np: players.length, opt: fixOpts(prev.opt || {}, Math.max(MIN, players.length)),
             starter: prev.starter || 0, wins: prev.wins || {}, on: players.map(() => true), gid: gidNew(), seq: (prev.seq || 0) + 1 };
  }
  function startGame(L) {
    const np = L.players.length;
    const base = { ...clone(L), phase: 'play', np, starter: L.starter % np, winner: null, lances: 0,
                   inicio: Date.now(), gid: gidNew(), seq: (L.seq || 0) + 1, oferta: null, fimPor: null, quem: null };
    const ck = G.relogio && clockOf(L.opt.relogio);
    if (ck) { base.clock = L.players.map(() => ck.ms); base.inc = ck.inc; base.tstamp = Date.now(); } else delete base.clock;
    return Object.assign(base, G.newGame(base));      // o jogo devolve seus campos, incluindo turn
  }
  // aplica a ação do jogador `actor` (o jogo valida e muda o clone); devolve o novo estado ou null
  function applyAction(S0, a, actor) {
    if (!S0 || S0.phase !== 'play' || !a || typeof a !== 'object') return null;
    if (a.kit) return kitAction(S0, a.kit, actor);
    if (actor !== S0.turn && !(G.offTurn && G.offTurn(S0, actor))) return null;
    const s = clone(S0), now = Date.now();
    if (s.clock && clockLeft(S0, S0.turn, now) <= 0) return null;          // o tempo já acabou (clockTick encerra)
    let ok = false;
    try { ok = G.apply(s, a, actor); } catch (e) { console.warn(e); ok = false; }
    if (!ok) return null;
    s.seq++;
    if (ok !== 'meta') s.lances = (s.lances || 0) + 1;    // 'meta': ação que não é lance (ex.: pedir dica)
    if (s.clock) {                                   // relógio: desconta o tempo de quem tinha a vez; acréscimo para quem jogou
      s.clock[S0.turn] = clockLeft(S0, S0.turn, now);
      if (ok !== 'meta' && actor === S0.turn) s.clock[actor] += s.inc || 0;
      s.tstamp = now;
    }
    if (ok !== 'meta' && s.oferta !== null && s.oferta !== undefined && s.oferta !== actor) s.oferta = null;   // jogar = recusar o empate
    return finish(s);
  }
  // fim: lista de vencedores ([] = empate)
  function finish(s) {
    if (Array.isArray(s.winner)) {
      s.phase = 'end'; s.fim = Date.now(); s.oferta = null;
      if (s.clock && s.tstamp) { s.clock[s.turn] = clockLeft(s, s.turn, s.fim); s.tstamp = 0; }
      s.winner.forEach(i => { const k = s.players[i].cid; s.wins[k] = (s.wins[k] || 0) + 1; });
    }
    return s;
  }
  // ações do kit (G.abandono): abandonar, propor, aceitar e recusar empate
  function kitAction(S0, k, actor) {
    if (!G.abandono || !Number.isInteger(actor) || actor < 0 || actor >= S0.np) return null;
    const s = clone(S0), others = s.players.map((p, i) => i).filter(i => i !== actor), off = s.oferta ?? null;
    if (k === 'resign') { s.winner = others; s.fimPor = 'abandono'; s.quem = actor; }
    else if (k === 'draw') {
      if (off !== null) return null;
      s.ofertas = s.ofertas || {}; s.ofertas[actor] = (s.ofertas[actor] || 0) + 1;
      if (s.ofertas[actor] > 3) return null;       // no máximo 3 propostas por partida
      s.oferta = actor;
    } else if (k === 'drawYes') { if (off === null || off === actor) return null; s.winner = []; s.fimPor = 'acordo'; }
    else if (k === 'drawNo') { if (off === null || off === actor) return null; s.oferta = null; }
    else return null;
    s.seq++;
    return finish(s);
  }
  // relógio: tempo que sobra para o lugar i agora (só corre o de quem tem a vez)
  function clockLeft(s, i, now) {
    if (!s.clock) return Infinity;
    const run = s.phase === 'play' && i === s.turn && s.tstamp ? (now ?? Date.now()) + (mode === 'guest' ? clockSkew : 0) - s.tstamp : 0;
    return s.clock[i] - Math.max(0, run);
  }
  let clockSkew = 0;                                  // convidado: relógio do anfitrião - relógio deste aparelho

  /* ---------- desenho ---------- */
  G.view.mount($('boardWrap'), { toast });
  function render() {
    if (!S) return;
    if (S.phase === 'lobby') { renderLobby(); return; }
    show('game');
    G.view.render(S, ctx());
    const pls = $('players'); pls.innerHTML = '';
    pls.style.gridTemplateColumns = S.np === 3 ? '1fr 1fr 1fr' : '1fr 1fr';
    S.players.forEach((p, i) => {
      const d = document.createElement('div'), off = isOnline() && S.on && !S.on[i];
      d.className = 'pl' + (off ? ' off' : '');
      d.style.borderColor = playing() && S.turn === i ? (G.turnColor ? G.turnColor(S, i) : 'var(--accent)') : 'transparent';
      d.innerHTML = `<div class="name"><span class="chip"></span><span class="av"></span><span class="nm"></span></div>
        <div class="info">${S.clock ? `<span class="pclk" data-i="${i}"></span>` : ''}${G.playerInfo ? G.playerInfo(S, i) : ''}<span>🏆 ${S.wins[p.cid] || 0}</span>${off ? '<span>📴</span>' : ''}</div>`;
      d.querySelector('.chip').style.background = G.color(S, i);
      d.querySelector('.av').textContent = p.avatar;
      d.querySelector('.nm').textContent = p.name + (p.prot ? ' ✔' : '') + (mode !== 'local' && !isCpu(i) && i === me ? ' (você)' : '');
      pls.appendChild(d);
    });
    const lendo = isOnline() ? (S.lendo || []).filter(i => i !== me) : [];
    $('lendoMsg').classList.toggle('hidden', !lendo.length);
    $('lendoMsg').textContent = lendo.length ? `📖 ${lendo.map(who).join(' e ')} está consultando as regras do jogo${lendo.includes(S.turn) && S.opt.tlimit ? ' (tempo parado)' : ''}.` : '';
    const m = $('msg'); m.className = 'msg';
    if (S.phase === 'end') {
      m.classList.add('win');
      const w = S.winner;
      const note = S.fimPor === 'abandono' ? ` ${who(S.quem)} abandonou.` : S.fimPor === 'tempo' ? ` ⏱ Acabou o tempo de ${who(S.quem)}.`
        : S.fimPor === 'acordo' ? ' Empate combinado.' : G.endNote ? ' ' + G.endNote(S) : '';
      m.textContent = !w.length ? '🤝 Empate!' + note : w.length > 1 ? '🤝 Empate: ' + w.map(who).join(' e ')
        : (mode !== 'local' && w[0] === me ? '🏆 Você venceu!' : `🏆 ${who(w[0])} venceu!`) + note;
    } else if (!myTurn() && !offTurn()) {
      m.textContent = isCpu(S.turn) ? `${who(S.turn)} está pensando…` : `Vez de ${who(S.turn)}…`;
    } else {
      m.classList.add('go');
      m.textContent = (mode === 'local' ? who(S.turn) + ': ' : '') + G.prompt(S, ctx());
    }
    const rows = S.phase === 'end' && G.result ? G.result(S) : null;
    $('result').classList.toggle('hidden', !rows);
    if (rows) { const rl = $('resList'); rl.innerHTML = ''; rows.forEach(([i, txt]) => {
      li(rl, '', [['chip', ''], ['av', S.players[i].avatar], ['grow', S.players[i].name + (S.winner.includes(i) ? ' 🏆' : '')], ['meta', txt]]);
      rl.lastChild.firstChild.style.background = G.color(S, i); }); }
    $('btnNew').classList.toggle('hidden', mode === 'guest');
    renderOffer();
    clockTick();
    scheduleCpu();
  }
  // proposta de empate e botões Abandonar/Propor empate (G.abandono)
  function renderOffer() {
    if (!G.abandono) return;
    const on = playing(), off = on ? S.oferta ?? null : null, mine = mode === 'local' ? -1 : me;
    $('kitAct').classList.toggle('hidden', !on);
    $('btnDraw').disabled = off !== null;
    const box = $('offer');
    box.classList.toggle('hidden', off === null);
    if (off === null) return;
    const toMe = off !== mine && mode !== 'cpu';
    $('offerTxt').textContent = off === mine ? '🤝 Você propôs empate. Aguardando a resposta…' : `🤝 ${who(off)} propõe empate.`;
    $('offerBtns').classList.toggle('hidden', !toMe);
  }
  function renderLobby() {
    show('lobby');
    $('lobbyCode').textContent = code || '-----';
    const host = mode === 'host', np = S.players.length;
    $('lobbyCount').textContent = `(${np}/${MAX})`;
    const ul = $('lobbyList'); ul.innerHTML = '';
    S.players.forEach((p, i) => {
      const tags = (i === 0 ? ' · anfitrião' : '') + (i === me ? ' (você)' : '') + (S.on && !S.on[i] ? ' · 📴 desconectado' : '');
      li(ul, i === me ? 'me' : '', [['chip', ''], ['av', p.avatar], ['grow', p.name + (p.prot ? ' ✔' : '') + tags], ['meta', S.wins[p.cid] ? '🏆 ' + S.wins[p.cid] : '']]);
      if (G.lobbyColor) ul.lastChild.firstChild.style.background = G.lobbyColor(i, np); else ul.lastChild.firstChild.style.display = 'none';
    });
    $('lobbyOpts').classList.toggle('hidden', !host);
    $('lobbyOptsRO').classList.toggle('hidden', host);
    if (host) renderOpts($('lobbyOpts'), S.opt, Math.max(MIN, np), (id, v) => {
      S.opt = { ...S.opt, [id]: v }; savePrefs({ opt: { ...loadPrefs().opt, [id]: v } }); S.seq++; changed(); });
    else { const ro = $('lobbyOptsRO'); ro.innerHTML = '';
      optsText(S.opt, Math.max(MIN, np)).forEach(t => { const d = document.createElement('div'); d.className = 'ro'; d.textContent = t; ro.appendChild(d); }); }
    $('btnStart').classList.toggle('hidden', !host);
    $('btnStart').disabled = np < MIN;
    $('btnStart').textContent = np < MIN ? 'Aguardando jogadores…' : `Começar partida (${np} jogadores)`;
    if (!host && hostConn && hostConn.open) { $('lobbySpin').classList.add('hidden'); $('lobbyStatus').textContent = 'Aguardando o anfitrião começar…'; }
    if (host && peer && peer.open) $('lobbyStatus').textContent = np < MAX ? 'Aguardando jogadores entrarem…' : 'Sala cheia!';
  }
  function li(parent, cls, parts) {
    const l = document.createElement('li'); if (cls) l.className = cls;
    parts.forEach(([c, t]) => { const sp = document.createElement('span'); sp.className = c; sp.textContent = t; l.appendChild(sp); });
    parent.appendChild(l);
  }

  /* ---------- ações ---------- */
  function act(a) {
    if (mode === 'guest') { if (hostConn && hostConn.open) hostConn.send({ t: 'act', a, seq: S.seq }); else toast('Sem conexão com o anfitrião.'); return true; }
    if (offTurn()) return commit(a, me);
    if (!myTurn()) return false;
    return commit(a, S.turn);
  }
  function commit(a, actor) {
    const ns = applyAction(S, a, actor);
    if (!ns) { if (!a || !a.kit) toast('Jogada inválida.'); return false; }
    S = ns; if (!a.kit) G.view.reset && G.view.reset();
    if (navigator.vibrate) navigator.vibrate(15);
    changed();
    return true;
  }
  function changed() {
    if (G.regrasNoJogo && mode === 'host' && rulesOpen && S && S.phase !== 'lobby' && !(S.lendo || []).includes(me)) S.lendo = (S.lendo || []).concat(me);
    if (S && S.phase === 'lobby') { S.np = S.players.length; S.opt = fixOpts(S.opt, Math.max(MIN, S.np)); }
    save(); broadcast(); render(); onGameEnd();
  }
  // o computador joga; CPU.choose pode devolver uma Promise (ex.: busca num Web Worker)
  function scheduleCpu() {
    if (mode !== 'cpu' || !playing() || !isCpu(S.turn) || cpuTimer) return;
    cpuTimer = setTimeout(() => {
      cpuTimer = null;
      if (mode !== 'cpu' || !playing() || !isCpu(S.turn)) return;
      const key = S.gid + ':' + S.seq;
      cpuTimer = 'busy';
      Promise.resolve().then(() => CPU.choose(clone(S), S.players[S.turn].cpu)).then(a => {
        if (cpuTimer === 'busy') cpuTimer = null;
        if (mode !== 'cpu' || !playing() || S.gid + ':' + S.seq !== key) { scheduleCpu(); return; }
        a = a || G.randomAction(S);
        if (a) commit(a, S.turn);
      }).catch(e => { console.warn(e); if (cpuTimer === 'busy') cpuTimer = null; });
    }, CPU.delay ?? 550);
  }
  // Abandonar / Propor empate / Aceitar / Recusar
  function kitAct(k) {
    if (!playing()) return;
    if (mode === 'guest') { if (hostConn && hostConn.open) hostConn.send({ t: 'act', a: { kit: k }, seq: S.seq }); else toast('Sem conexão com o anfitrião.'); return; }
    if (mode === 'local') {
      if (k === 'draw') { if (!confirm('Combinar empate?')) return; commit({ kit: 'draw' }, S.turn); commit({ kit: 'drawYes' }, (S.turn + 1) % S.np); }
      else if (k === 'resign') commit({ kit: k }, S.turn);
      return;
    }
    if (!commit({ kit: k }, me)) { if (k === 'draw') toast('Não dá para propor empate agora.'); return; }
    if (k === 'draw' && mode === 'cpu') {
      const cs = S.players.findIndex(p => p.cpu), key = S.gid + ':' + S.seq;
      setTimeout(() => Promise.resolve(CPU.acceptDraw ? CPU.acceptDraw(clone(S), S.players[cs].cpu) : false).then(yes => {
        if (!playing() || S.gid + ':' + S.seq !== key) return;
        commit({ kit: yes ? 'drawYes' : 'drawNo' }, cs);
        if (!yes) toast('🤖 O computador recusou o empate.');
      }), 700);
    }
  }
  if (G.abandono) {
    $('btnResign').onclick = () => { if (confirm('Abandonar a partida? Você perde.')) kitAct('resign'); };
    $('btnDraw').onclick = () => kitAct('draw');
    $('btnDrawYes').onclick = () => kitAct('drawYes');
    $('btnDrawNo').onclick = () => kitAct('drawNo');
  }
  $('btnNew').onclick = () => {
    if (playing() && S.lances > 0 && !confirm('Começar uma nova partida? A atual será perdida.')) return;
    const L = lobbyState(S.players, { opt: S.opt, starter: (S.starter || 0) + 1, wins: S.wins, seq: S.seq });
    if (mode === 'local' || mode === 'cpu') { clearTimeout(cpuTimer); cpuTimer = null; S = startGame(L); G.view.reset && G.view.reset(); save(); render();
      toast(S.players[S.turn].name + ' começa.'); return; }
    L.on = S.players.map((p, i) => i === 0 || !!(conns.get(p.cid) && conns.get(p.cid).open));
    S = L; G.view.reset && G.view.reset(); changed();
  };
  $('btnExit').onclick = () => { if (confirm('Sair do jogo?')) leave(); };
  /* seletor de jogos: volta para /jogos/ ou abre outro jogo */
  const jogosModal = on => $('gamesModal').classList.toggle('hidden', !on);
  $('btnJogos').onclick = $('btnJogos2').onclick = () => jogosModal(true);
  $('btnJogosClose').onclick = () => jogosModal(false);
  $('gamesModal').addEventListener('click', e => { if (e.target.id === 'gamesModal') jogosModal(false); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') jogosModal(false); });
  $('gamesModal').querySelectorAll('a[data-jogo]').forEach(a => a.addEventListener('click', e => {
    const id = a.dataset.jogo;
    if (id === G.id) { e.preventDefault(); jogosModal(false); return; }
    const destino = id ? 'abrir ' + (LISTA.find(x => x[0] === id) || [, id])[1] : 'ver todos os jogos';
    if (mode === 'host' || mode === 'guest') {
      if (!confirm(`Sair da sala online para ${destino}?`)) { e.preventDefault(); return; }
      leave();
    } else if (playing() && S.lances > 0
      && !confirm(`Sair da partida para ${destino}? Ela fica guardada: se voltar para ${G.nome} nesta janela, continua de onde parou.`)) e.preventDefault();
  }));
  $('btnCancel').onclick = leave;
  function leave() {
    try { if (mode === 'guest' && hostConn && hostConn.open) hostConn.send({ t: 'bye' }); } catch (e) {}
    try { if (mode === 'host') conns.forEach(c => c.open && c.send({ t: 'bye' })); } catch (e) {}
    clearTimeout(guestRetryTimer); clearTimeout(cpuTimer); cpuTimer = null;
    const p = peer; setTimeout(() => { try { p && p.destroy(); } catch (e) {} }, 300);
    if (G.regrasNoJogo) { rulesOpen = false; $('rulesModal').classList.add('hidden'); }
    conns.clear(); peer = hostConn = null; mode = null; S = null; code = null; G.view.reset && G.view.reset();
    clearSave(); history.replaceState(null, '', location.pathname);
    show('menu');
  }

  /* ---------- rede (PeerJS, anfitrião autoritativo) ----------
     convidado -> anfitrião: hello {p, cid} · act {a} · bye
     anfitrião -> convidado: state {s, you} · full · started · bye */
  function setConn(text, bad) { const c = $('conn'); c.textContent = text; c.classList.toggle('bad', !!bad); }
  const seatOf = cid => S.players.findIndex(p => p.cid === cid);
  function broadcast() {
    if (mode !== 'host') return;
    conns.forEach((c, cid) => { if (c.open) { const you = seatOf(cid); if (you >= 0) c.send({ t: 'state', s: masked(S, you), you, now: Date.now() }); } });
  }
  function refreshOnline() { if (S && mode === 'host') S.on = S.players.map((p, i) => i === 0 || !!(conns.get(p.cid) && conns.get(p.cid).open)); }
  function updateHostConnText() {
    if (mode !== 'host' || !S || S.phase === 'lobby') return;
    const off = S.players.filter((p, i) => S.on && !S.on[i]).map(p => p.name);
    setConn(off.length ? `Desconectado: ${off.join(', ')} (aguardando reconexão)` : 'Todos conectados ✔', off.length > 0);
  }
  function startHost(c, state) {
    mode = 'host'; me = 0; code = c || genCode();
    S = state || lobbyState([{ ...profile(), uid: myUid(), cid: CID }], { opt: loadPrefs().opt });
    refreshOnline();
    $('lobbyStatus').textContent = 'Conectando ao servidor…';
    $('lobbySpin').classList.remove('hidden');
    render();
    if (S.phase !== 'lobby') setConn('Aguardando os jogadores reconectarem…', true);
    save();
    peer = new Peer(PREFIX + code, { debug: 0 });
    peer.on('open', () => { hostRetries = 0; $('lobbySpin').classList.add('hidden'); render(); });
    peer.on('connection', wireHostConn);
    peer.on('disconnected', () => { try { peer.reconnect(); } catch (e) {} });
    peer.on('error', e => {
      if (e.type === 'unavailable-id') {
        try { peer.destroy(); } catch (x) {}
        if (state && hostRetries < 6) { hostRetries++; setTimeout(() => startHost(code, S), 2500); }
        else if (!state) startHost(null, null);
        else toast('Não foi possível recriar a sala.');
      } else if (e.type === 'network' || e.type === 'server-error' || e.type === 'socket-error') {
        $('lobbyStatus').textContent = 'Erro de rede. Verifique a internet.'; setConn('Erro de rede.', true);
      }
    });
  }
  function wireHostConn(c) {
    let cid = null;
    const reject = t => { c.send({ t }); setTimeout(() => { try { c.close(); } catch (e) {} }, 800); };
    c.on('data', d => {
      if (!d || typeof d !== 'object' || !S) return;
      if (d.t === 'hello') {
        cid = String(d.cid || '').slice(0, 24);
        if (!cid || cid === CID) { reject('full'); return; }
        const p = cleanProfile(d.p);
        let seat = seatOf(cid);
        if (seat < 0) {
          if (S.phase !== 'lobby') { reject('started'); return; }
          if (S.players.length >= MAX) { reject('full'); return; }
          S.players.push({ ...p, cid });
          toast(`${p.avatar} ${p.name} entrou na sala.`);
        } else {
          const pp = S.players[seat];
          if (p.uid) pp.uid = p.uid;
          if (S.phase === 'lobby') { pp.name = p.name; pp.avatar = p.avatar; }
        }
        checkProt(seatOf(cid));
        const old = conns.get(cid);
        if (old && old !== c) { try { old.close(); } catch (e) {} }
        conns.set(cid, c);
        refreshOnline(); updateHostConnText(); changed();
      } else if (d.t === 'act' && cid) {
        const seat = seatOf(cid);
        if (seat >= 0 && !commit(d.a, seat)) c.send({ t: 'state', s: masked(S, seat), you: seat, now: Date.now() });
      } else if (d.t === 'rules' && cid) {
        const seat = seatOf(cid);
        if (seat >= 0 && S.phase !== 'lobby') setLendo(seat, !!d.on);
      } else if (d.t === 'bye' && cid) dropGuest(cid, c, true);
    });
    c.on('close', () => dropGuest(cid, c, false));
    c.on('error', () => {});
  }
  function dropGuest(cid, c, bye) {
    if (!cid || conns.get(cid) !== c || !S) return;
    conns.delete(cid);
    const seat = seatOf(cid);
    if (seat < 0) return;
    if (S.lendo && S.lendo.includes(seat)) S.lendo = S.lendo.filter(i => i !== seat);
    if (S.phase === 'lobby') { const p = S.players.splice(seat, 1)[0]; toast(`${p.name} saiu da sala.`); }
    else if (bye) toast(`${S.players[seat].name} saiu do jogo.`);
    refreshOnline(); updateHostConnText(); changed();
  }
  function startGuest(c) {
    mode = 'guest'; code = c.toUpperCase();
    if (!S) { show('lobby'); $('lobbyCode').textContent = code; $('lobbyStatus').textContent = 'Entrando na sala…';
      $('lobbySpin').classList.remove('hidden'); ['lobbyOpts', 'lobbyOptsRO', 'btnStart'].forEach(x => $(x).classList.add('hidden')); $('lobbyList').innerHTML = ''; }
    save();
    peer = new Peer({ debug: 0 });
    peer.on('open', connectGuest);
    peer.on('disconnected', () => { try { peer.reconnect(); } catch (e) {} });
    peer.on('error', e => {
      if (e.type === 'peer-unavailable') {
        if (S) { setConn('Anfitrião fora do ar. Tentando novamente…', true); scheduleGuestRetry(); }
        else { $('lobbySpin').classList.add('hidden'); $('lobbyStatus').textContent = 'Sala não encontrada. Confira o código.'; }
      } else if (e.type === 'network' || e.type === 'server-error' || e.type === 'socket-error') {
        $('lobbyStatus').textContent = 'Erro de rede. Verifique a internet.'; setConn('Erro de rede.', true);
      }
    });
  }
  function sendHello() { if (hostConn && hostConn.open) hostConn.send({ t: 'hello', p: { ...profile(), uid: myUid() }, cid: CID }); }
  function connectGuest() {
    if (!peer || peer.destroyed || mode !== 'guest') return;
    const c = peer.connect(PREFIX + code, { reliable: true });
    hostConn = c;
    c.on('open', () => { setConn('Conectado ✔'); sendHello(); });
    c.on('data', d => {
      if (!d || typeof d !== 'object' || hostConn !== c) return;
      if (d.t === 'state' && d.s) {
        const before = S, wasMine = myTurn();
        S = d.s; me = d.you;
        if (typeof d.now === 'number') clockSkew = d.now - Date.now();
        if (!before || before.gid !== S.gid || before.seq !== S.seq) G.view.reset && G.view.reset();
        if (before && before.phase === 'lobby' && S.phase === 'play') toast('A partida começou!');
        if (before && before.phase !== 'lobby' && S.phase === 'lobby') toast('O anfitrião voltou para a sala.');
        save(); render(); onGameEnd(); syncRules();
        if (!wasMine && myTurn() && navigator.vibrate) navigator.vibrate([40, 60, 40]);
      } else if (d.t === 'full') { toast('Essa sala está cheia.'); leave(); }
      else if (d.t === 'started') { toast('Essa partida já começou.'); leave(); }
      else if (d.t === 'bye') { setConn('O anfitrião saiu do jogo.', true); toast('O anfitrião saiu.'); }
    });
    c.on('close', () => {
      if (hostConn !== c) return;
      setConn('Conexão perdida. Tentando reconectar…', true);
      if (S && S.phase === 'lobby') $('lobbyStatus').textContent = 'Conexão perdida. Tentando reconectar…';
      scheduleGuestRetry();
    });
    c.on('error', () => {});
  }
  function scheduleGuestRetry() {
    clearTimeout(guestRetryTimer);
    guestRetryTimer = setTimeout(() => { if (mode === 'guest' && !(hostConn && hostConn.open)) connectGuest(); }, 3000);
  }
  $('btnStart').onclick = () => {
    if (mode !== 'host' || S.players.length < MIN) return;
    S.players[0].uid = myUid();
    S = startGame(S); G.view.reset && G.view.reset(); refreshOnline();
    changed(); updateHostConnText(); saveRoom();
    toast(S.players[S.turn].name + ' começa.');
  };

  /* ---------- menu ---------- */
  $('btnCreate').onclick = () => { touchProfile(); startHost(); };
  $('btnJoin').onclick = () => {
    const c = $('inCode').value.trim().toUpperCase();
    if (c.length !== 5) { toast('Digite o código de 5 letras.'); return; }
    touchProfile(); startGuest(c);
  };
  $('inCode').addEventListener('keydown', e => { if (e.key === 'Enter') $('btnJoin').click(); });
  $('btnShare').onclick = async () => {
    const url = roomLink(code);
    if (navigator.share) { try { await navigator.share({ title: G.nome, text: `Vamos jogar ${G.nome}! Sala ${code}`, url }); } catch (e) {} }
    else $('btnCopy').click();
  };
  $('btnCopy').onclick = async () => {
    const url = roomLink(code);
    try { await navigator.clipboard.writeText(url); toast('Link copiado!'); } catch (e) { prompt('Copie o link:', url); }
  };
  const locN = () => $('locN') ? +$('locN').value : MIN;
  function menuOpts() {
    const pf = loadPrefs(), np = locN();
    renderOpts($('menuOpts'), fixOpts(pf.opt, np), np, (id, v) => { savePrefs({ opt: { ...loadPrefs().opt, [id]: v } }); menuOpts(); });
  }
  function buildLocalPlayers() {
    const n = locN(), pf = loadPrefs(), box = $('locPlayers');
    box.innerHTML = `<p class="field" style="margin:4px 0 0">Jogador 1 usa o seu perfil acima.</p>`;
    for (let i = 1; i < n; i++) {
      const d = pf.loc[i] || {}, row = document.createElement('div'); row.className = 'lp';
      row.innerHTML = `<span class="chip" style="${G.lobbyColor ? 'background:' + G.lobbyColor(i, n) : 'display:none'}"></span>
        <input type="text" maxlength="14" placeholder="Jogador ${i + 1}"><select>${AVATARS.map(a => `<option>${a}</option>`).join('')}</select>`;
      row.querySelector('input').value = d.name || '';
      row.querySelector('select').value = AVATARS.includes(d.avatar) ? d.avatar : AVATARS[(i * 7) % AVATARS.length];
      box.appendChild(row);
    }
    menuOpts();
  }
  if ($('locN')) $('locN').onchange = () => { savePrefs({ locN: locN() }); buildLocalPlayers(); };
  $('btnLocal').onclick = () => {
    const players = [{ ...profile(), cid: 'L0' }], loc = [null];
    [...$('locPlayers').querySelectorAll('.lp')].forEach((row, k) => {
      const name = row.querySelector('input').value.trim().slice(0, 14), avatar = row.querySelector('select').value;
      loc.push({ name, avatar });
      players.push({ name: name || 'Jogador ' + (k + 2), avatar, cid: 'L' + (k + 1) });
    });
    savePrefs({ loc });
    mode = 'local'; me = 0; code = null; G.view.reset && G.view.reset();
    S = startGame(lobbyState(players, { opt: loadPrefs().opt }));
    setConn(''); save(); render();
  };
  if (CPU) Object.entries(CPU.levels).forEach(([lv, L]) => {
    const b = document.createElement('button'); b.className = 'sec small'; b.style.flex = 1; b.textContent = L.icone + ' ' + L.nome;
    b.onclick = () => {
      mode = 'cpu'; me = 0; code = null; G.view.reset && G.view.reset();
      const k = $('cpuN') ? +$('cpuN').value : 1, bots = ['🤖', '👾', '🦾'];
      if ($('cpuN')) savePrefs({ cpuN: k });
      const players = [{ ...profile(), cid: 'H' }].concat(Array.from({ length: k }, (_, j) =>
        ({ name: 'CPU ' + (k > 1 ? j + 1 + ' ' : '') + L.nome, avatar: bots[j], cid: 'CPU' + j, cpu: lv })));
      S = startGame(lobbyState(players, { opt: loadPrefs().opt }));
      touchProfile(); setConn(''); save(); render();
    };
    $('cpuBtns').appendChild(b);
  });

  /* ---------- Firestore: jogos/{id}/jogadores, partidas, salas ---------- */
  let fb = null, fbPromise = null;
  function fbInit() {
    if (!fbPromise) fbPromise = (async () => {
      const o = await fbOpen();
      if (!o.auth.currentUser) await o.Au.signInAnonymously(o.auth);
      fb = { db: o.db, uid: o.auth.currentUser.uid, F: o.F, Au: o.Au, auth: o.auth };
      await acctInit();
      return fb;
    })().catch(e => { console.warn('Firebase indisponível:', e); fbPromise = null; return null; });
    return fbPromise;
  }
  const myUid = () => fb ? fb.uid : null;
  const fref = (...path) => fb.F.doc(fb.db, 'jogos', G.id, ...path);
  async function fbSafe(fn) {
    try { const f = await fbInit(); if (f) return await fn(f, f.F); }
    catch (e) { console.warn('Firestore:', e.code || e.message); }
  }
  const inDays = d => new Date(Date.now() + d * 864e5);
  const pubPlayers = s => s.players.map((p, i) => ({ uid: p.uid || null, apelido: p.name, avatar: p.avatar, ...(G.colorName ? { cor: G.colorName(s, i) } : {}) }));
  function saveRoom() {
    if (mode !== 'host') return;
    const snap = clone(S), room = code;
    fbSafe((f, F) => {
      snap.players[0].uid = f.uid;
      return F.setDoc(fref('salas', room), {
        uids: snap.players.map(p => p.uid).filter(Boolean), jogadores: pubPlayers(snap), regras: snap.opt,
        vitorias: snap.players.map(p => snap.wins[p.cid] || 0), atualizadaEm: F.serverTimestamp(), expiraEm: inDays(30) }, { merge: true });
    });
  }
  function touchProfile() {
    const p = profile();
    fbSafe((f, F) => F.setDoc(fref('jogadores', f.uid), { apelido: p.name, avatar: p.avatar, protegido: !!p.prot, ultimoAcesso: F.serverTimestamp() }, { merge: true }));
  }
  // fim de partida: online e contra o computador somam pontos; anfitrião/local/cpu gravam a partida
  function onGameEnd() {
    if (!S || S.phase !== 'end' || !mode) return;
    const online = isOnline();
    if (online && !code) return;
    const key = (online ? code : mode) + '-' + S.gid;
    const done = JSON.parse(localStorage.getItem('jogos-fim') || '[]');
    if (done.includes(key)) return;
    localStorage.setItem('jogos-fim', JSON.stringify(done.concat(key).slice(-80)));
    const m = mode, snap = clone(S), room = code, seat = me;
    const semPontos = m === 'cpu' && G.semPontos && G.semPontos(snap);    // ex.: usou dica ou desfez lance contra o computador
    fbSafe(async (f, F) => {
      if (m !== 'local' && !semPontos) {
        const w = snap.winner, won = w.includes(seat), draw = w.length !== 1 && (won || !w.length), meP = snap.players[seat];
        const upd = { apelido: meP.name, avatar: meP.avatar, protegido: !!(conta && norm(meP.name) === conta.chave), ultimoAcesso: F.serverTimestamp() };
        if (m === 'cpu') {
          const lv = snap.players.find(p => p.cpu).cpu;
          upd.pontos = F.increment(won && !draw ? CPU.levels[lv].pts : 0);
          upd.cpuVitorias = F.increment(won && !draw ? 1 : 0); upd.cpuDerrotas = F.increment(!won && !draw ? 1 : 0);
          upd.cpu = { [lv]: { v: F.increment(won && !draw ? 1 : 0), d: F.increment(!won && !draw ? 1 : 0) } };
        } else {
          upd.pontos = F.increment(draw ? 1 : won ? 3 : 0);
          upd.vitorias = F.increment(won && !draw ? 1 : 0); upd.empates = F.increment(draw ? 1 : 0);
          upd.derrotas = F.increment(!won && !draw ? 1 : 0); upd.partidas = F.increment(1);
        }
        // campos extras do jogo (ex.: casas conquistadas, Elo); pode ser assíncrono e ler outros documentos
        if (G.playerStats) Object.assign(upd, await G.playerStats(snap, seat, F, { f, key, mode: m }));
        await F.setDoc(fref('jogadores', f.uid), upd, { merge: true });
        const d = await loadMyStats();
        if (RESUMO.includes(G.id) && d && d.pontos > 0) {
          const e = rankEntry(d);
          // r (Elo) só passa com as regras novas publicadas; se recusar, grava sem ele
          try { await F.setDoc(fref('resumo', 'ranking'), { j: { [f.uid]: e } }, { merge: true }); }
          catch (err) { if (e.r === undefined) throw err; delete e.r; await F.setDoc(fref('resumo', 'ranking'), { j: { [f.uid]: e } }, { merge: true }); }
        }
      }
      if (m === 'guest') return;
      if (m === 'host') snap.players[0].uid = f.uid;
      else snap.players.forEach((p, i) => { p.uid = i === 0 ? f.uid : null; });
      const jog = pubPlayers(snap);
      const id = online ? key : m + '-' + f.uid.slice(0, 8) + '-' + snap.gid;
      const lv = (snap.players.find(p => p.cpu) || {}).cpu || null;
      await F.setDoc(fref('partidas', id), Object.assign({
        modo: online ? 'online' : m, nivel: lv, sala: room || null, jogadores: jog, uids: jog.map(p => p.uid).filter(Boolean),
        vencedores: snap.winner, vencedorUids: snap.winner.map(i => jog[i].uid).filter(Boolean), lances: snap.lances,
        regras: snap.opt, inicio: new Date(snap.inicio || Date.now()), fim: F.serverTimestamp(),
        duracaoSeg: Math.round(((snap.fim || Date.now()) - (snap.inicio || Date.now())) / 1000),
        ...(snap.fimPor ? { fimPor: snap.fimPor } : {}), ...(semPontos ? { semPontos: true } : {}) }, G.record ? G.record(snap) : {}));
      if (RESUMO.includes(G.id)) {                     // últimas partidas no documento resumo (1 leitura e 1 gravação)
        const ref = fref('resumo', 'partidas');
        await F.runTransaction(f.db, async tx => {
          const cur = await tx.get(ref), l = (cur.exists() && Array.isArray(cur.data().l) ? cur.data().l : []);
          const e = { j: jog.map(p => ({ a: p.apelido, v: p.avatar, u: p.uid || null })), u: jog.map(p => p.uid).filter(Boolean), w: snap.winner,
                      m: online ? 'online' : m, n: snap.lances, f: Date.now() };
          tx.set(ref, { l: [e].concat(l).slice(0, 15) });
        });
      }
      if (m === 'host') await F.setDoc(fref('salas', room), { vitorias: snap.players.map(p => snap.wins[p.cid] || 0),
        partidas: F.increment(1), atualizadaEm: F.serverTimestamp(), expiraEm: inDays(30) }, { merge: true });
    });
  }
  // entrada do jogador no ranking resumo (as regras conferem apelido e pontos com jogos/{id}/jogadores/{uid})
  const rankEntry = d => Object.assign({ a: d.apelido, v: d.avatar || '🙂', s: !!d.protegido, p: d.pontos || 0, vi: d.vitorias || 0, e: d.empates || 0,
    d: d.derrotas || 0, cv: d.cpuVitorias || 0, cd: d.cpuDerrotas || 0 }, Number.isInteger(d.elo) ? { r: d.elo } : {});
  async function loadMyStats() {
    const d = await fbSafe(async (f, F) => (await F.getDoc(fref('jogadores', f.uid))).data());
    if (!d || d.pontos === undefined) return d;
    $('myStats').textContent = `🏆 ${d.pontos || 0} pontos · Online: ${d.vitorias || 0}V ${d.empates || 0}E ${d.derrotas || 0}D` +
      (CPU ? ` · CPU: ${d.cpuVitorias || 0}V ${d.cpuDerrotas || 0}D` : '') + (G.statsNote ? ' · ' + G.statsNote(d) : '');
    $('myStats').classList.remove('hidden');
    return d;
  }
  async function openStats() {
    show('stats');
    const rk = $('rankList'), hs = $('histList');
    rk.innerHTML = hs.innerHTML = '<li>Carregando…</li>';
    const r = await fbSafe(async (f, F) => {
      if (RESUMO.includes(G.id)) {                     // 2 leituras: ranking e últimas partidas resumidos
        const [rk, pt] = await Promise.all([F.getDoc(fref('resumo', 'ranking')), F.getDoc(fref('resumo', 'partidas'))]);
        const j = (rk.exists() && rk.data().j) || {};
        const top = Object.entries(j).filter(([, x]) => x && x.p > 0).sort((a, b) => b[1].p - a[1].p).slice(0, 10).map(([id, x]) => ({ id,
          data: () => ({ apelido: x.a, avatar: x.v, protegido: x.s, pontos: x.p, vitorias: x.vi, empates: x.e, derrotas: x.d, cpuVitorias: x.cv, cpuDerrotas: x.cd, elo: x.r }) }));
        const l = (pt.exists() && pt.data().l) || [];
        const last = l.map(x => ({ data: () => ({ jogadores: (x.j || []).map(p => ({ apelido: p.a, avatar: p.v })), uids: x.u, vencedores: x.w,
          modo: x.m, lances: x.n, fim: { toDate: () => new Date(x.f) } }) }));
        last.size = last.length;
        return { top, last, uid: f.uid };
      }
      const c = name => F.collection(f.db, 'jogos', G.id, name);
      const [top, last] = await Promise.all([
        F.getDocs(F.query(c('jogadores'), F.orderBy('pontos', 'desc'), F.limit(10))),
        F.getDocs(F.query(c('partidas'), F.orderBy('fim', 'desc'), F.limit(15)))]);
      return { top, last, uid: f.uid };
    });
    rk.innerHTML = hs.innerHTML = '';
    if (!r) { li(rk, '', [['grow', 'Não foi possível carregar. Verifique a internet.']]); return; }
    let i = 0;
    r.top.forEach(d => { const x = d.data(); i++;
      li(rk, d.id === r.uid ? 'me' : '', [['pos', i + '.'], ['av', x.avatar || '🙂'], ['grow', (x.apelido || '?') + (x.protegido ? ' ✔' : '')],
        ['meta', `${x.pontos || 0} pts\nonline ${x.vitorias || 0}V ${x.empates || 0}E ${x.derrotas || 0}D` + (CPU ? ` · CPU ${x.cpuVitorias || 0}V ${x.cpuDerrotas || 0}D` : '') + (G.statsNote ? ' · ' + G.statsNote(x) : '')]]); });
    if (!i) li(rk, '', [['grow', 'Ninguém pontuou ainda. Jogue uma partida!']]);
    r.last.forEach(d => { const x = d.data(), j = x.jogadores || [], w = x.vencedores || (Number.isInteger(x.vencedor) ? [x.vencedor] : []);   // partidas antigas: vencedor
      const dt = x.fim && x.fim.toDate ? x.fim.toDate().toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '';
      const tag = x.modo === 'cpu' ? '🤖' : x.modo === 'local' ? '📱' : '🌐';
      const names = j.map((p, k) => `${p.avatar || ''} ${p.apelido || '?'}${w.includes(k) ? ' 🏆' : ''}`).join(' · ') + (w.length ? '' : ' (empate)');
      li(hs, (x.uids || []).includes(r.uid) ? 'me' : '', [['', tag], ['grow', names], ['meta', `${x.lances || 0} lances\n${dt}`]]); });
    if (!r.last.size) li(hs, '', [['grow', 'Nenhuma partida registrada ainda.']]);
  }
  $('btnStats').onclick = openStats;
  $('btnStatsBack').onclick = () => show('menu');

  /* ---------- conta: apelido protegido (Firebase Authentication com e-mail e senha) ----------
     Sem conta, cada aparelho entra de forma anônima. "Esse apelido é meu!" liga e-mail e senha a essa mesma conta
     (os pontos continuam), e depois de confirmar o e-mail reserva o apelido em apelidos/{chave} (+ contas/{uid}).
     A senha fica só no Firebase Authentication (com hash); o Firestore não guarda e-mail nem senha. */
  const user = () => fb && fb.auth.currentUser;
  const gdoc = (...p) => fb.F.doc(fb.db, ...p);
  const everyGame = fn => Promise.all(GAMES.map(g => fn(g).catch(e => console.warn(g, e.code || e.message))));
  async function acctInit() {
    conta = null;
    try {
      const u = user();
      if (u && u.email) {
        if (!u.emailVerified) await u.reload().catch(() => {});
        conta = (await fb.F.getDoc(gdoc('contas', u.uid))).data() || null;
        const pend = JSON.parse(localStorage.getItem('jogos-pendente') || 'null');
        if (!conta && u.emailVerified && pend) { await u.getIdToken(true); await reserve(pend.apelido, pend.avatar).catch(() => {}); }
        if (conta) applyConta();
      }
    } catch (e) { console.warn('conta:', e.code || e.message); }
    renderAcct();
  }
  function applyConta() { $('inNick').value = conta.apelido; if (AVATARS.includes(conta.avatar)) setAvatar(conta.avatar); profile(); }
  async function reserve(nome, avatar) {
    const F = fb.F, u = user(), k = norm(nome);
    const cur = await F.getDoc(gdoc('apelidos', k));
    if (cur.exists() && cur.data().uid !== u.uid) throw { code: 'dono' };
    const b = F.writeBatch(fb.db);
    if (!cur.exists()) b.set(gdoc('apelidos', k), { uid: u.uid, apelido: nome, criadoEm: F.serverTimestamp() });
    if (conta && conta.chave !== k) b.delete(gdoc('apelidos', conta.chave));
    b.set(gdoc('contas', u.uid), { chave: k, apelido: nome, avatar, atualizadaEm: F.serverTimestamp() });
    await b.commit();
    conta = { chave: k, apelido: nome, avatar };
    localStorage.removeItem('jogos-pendente');
    applyConta(); renderAcct();
    await everyGame(async g => { const r = gdoc('jogos', g, 'jogadores', u.uid);
      if ((await F.getDoc(r)).exists()) await F.updateDoc(r, { apelido: nome, avatar, protegido: true });
      if (RESUMO.includes(g)) { const d = (await F.getDoc(r)).data(), rk = gdoc('jogos', g, 'resumo', 'ranking');
        if (d && d.pontos > 0) await F.setDoc(rk, { j: { [u.uid]: rankEntry(d) } }, { merge: true }); } });
  }
  function renderAcct() {
    const u = user(), b = $('btnAcct'), t = $('acctTxt');
    $('inNick').readOnly = !!conta;
    t.textContent = conta ? '✔ Apelido protegido' : '';
    b.textContent = conta ? 'Minha conta' : u && u.email && !u.emailVerified ? '✉️ Confirme seu e-mail' : u && u.email ? '🔒 Proteger meu apelido' : '🔒 Esse apelido é meu!';
    if (conta) $('nickWarn').classList.add('hidden');
  }
  async function checkNick() {
    const w = $('nickWarn'), n = $('inNick').value.trim();
    w.classList.add('hidden');
    if (!n || conta) return;
    const f = await fbInit(); if (!f) return;
    try { const d = await f.F.getDoc(gdoc('apelidos', norm(n)));
      if (d.exists() && d.data().uid !== f.uid && $('inNick').value.trim() === n) {
        w.textContent = 'Esse apelido já tem dono (✔). Escolha outro para somar pontos no ranking.'; w.classList.remove('hidden'); } } catch (e) {}
  }
  function checkProt(seat) {
    const p = S && S.players[seat];
    if (!p || !p.uid || p.cpu) return;
    fbSafe(async (f, F) => {
      const d = await F.getDoc(gdoc('apelidos', norm(p.name))), ok = d.exists() && d.data().uid === p.uid;
      if (S && S.players[seat] === p && !!p.prot !== ok) { p.prot = ok; changed(); }
    });
  }
  const AUTH_MSG = {
    'auth/email-already-in-use': 'Esse e-mail já tem conta. Toque em “Já tenho conta”.',
    'auth/credential-already-in-use': 'Esse e-mail já tem conta. Toque em “Já tenho conta”.',
    'auth/invalid-email': 'E-mail inválido.', 'auth/missing-email': 'Digite o e-mail.', 'auth/missing-password': 'Digite a senha.',
    'auth/weak-password': 'Senha fraca: use pelo menos 8 caracteres, misturando letras e números.',
    'auth/password-does-not-meet-requirements': 'Senha fraca: use pelo menos 8 caracteres, misturando letras e números.',
    'auth/invalid-credential': 'E-mail ou senha incorretos.', 'auth/invalid-login-credentials': 'E-mail ou senha incorretos.',
    'auth/wrong-password': 'E-mail ou senha incorretos.', 'auth/user-not-found': 'E-mail ou senha incorretos.',
    'auth/too-many-requests': 'Muitas tentativas. Espere um pouco e tente de novo.',
    'auth/network-request-failed': 'Sem conexão. Verifique a internet.', 'auth/requires-recent-login': 'Por segurança, digite sua senha de novo.',
    dono: 'Esse apelido já tem dono. Troque o apelido e tente de novo.', 'permission-denied': 'Esse apelido já tem dono. Troque o apelido e tente de novo.' };
  const authMsg = e => AUTH_MSG[e && e.code] || 'Não deu certo' + (e && e.code ? ` (${e.code})` : '') + '. Tente de novo.';
  const SAIBA = `<details class="more"><summary>Saiba mais</summary>
    <p>É <b>opcional</b>: sem conta você continua jogando normalmente.</p>
    <p>Com o apelido protegido, ninguém mais consegue usá-lo para somar ou perder pontos no ranking, e ele aparece com ✔.
      Você também pode entrar em outro celular e continuar com os mesmos pontos.</p>
    <p>O e-mail e a senha ficam no <b>Firebase Authentication</b>, serviço de login do Google. A senha é guardada <b>criptografada</b>
      (com hash): nem nós conseguimos vê-la. O e-mail serve só para confirmar a conta, entrar em outro aparelho e recuperar a senha:
      não aparece no ranking, não é compartilhado e não mandamos propaganda.</p>
    <p>Quando quiser, você pode <b>apagar a conta e todos os seus dados</b> em “Minha conta”.</p></details>`;
  const field = (id, label, type, ac) => `<label class="field" for="${id}">${label}</label><input class="nick" id="${id}" type="${type}" autocomplete="${ac}">`;
  const links = arr => `<p class="alinks">${arr.map(([v, t]) => `<a href="#" data-v="${v}">${t}</a>`).join(' · ')}</p>`;
  function acctMsg(t, ok) { const m = $('aMsg'); if (m) { m.textContent = t || ''; m.classList.toggle('ok', !!ok); } }
  async function busy(btn, fn) {
    btn.disabled = true; acctMsg('');
    try { await fn(); } catch (e) { console.warn(e); acctMsg(authMsg(e)); } finally { if (btn.isConnected) btn.disabled = false; }
  }
  async function openAcct(v, msg, ok) {
    const box = $('acctBox');
    $('acctModal').classList.remove('hidden');
    if (!fb) { box.innerHTML = '<p class="status">Conectando…</p>'; await fbInit(); }
    if (!fb) { box.innerHTML = '<p>Sem conexão com o servidor. Verifique a internet.</p>' + links([['fechar', 'Fechar']]); wireLinks(); return; }
    const u = user(), nick = $('inNick').value.trim();
    v = v || (conta ? 'conta' : u.email && !u.emailVerified ? 'confirmar' : u.email ? 'reservar' : 'criar');
    const H = {
      criar: () => `<h2>🔒 Esse apelido é meu!</h2>
        <p class="field">Proteja <b>${esc(nick || '(sem apelido)')}</b> para ninguém mais usar esse apelido no ranking.</p>
        ${field('aEmail', 'E-mail', 'email', 'email')}${field('aPw', 'Senha (pelo menos 8 caracteres)', 'password', 'new-password')}
        ${field('aPw2', 'Repita a senha', 'password', 'new-password')}
        <p class="amsg" id="aMsg"></p><button id="aGo">Proteger meu apelido</button>
        ${links([['entrar', 'Já tenho conta'], ['esqueci', 'Esqueci a senha']])}${SAIBA}${links([['apagar', 'Apagar meus dados'], ['fechar', 'Fechar']])}`,
      entrar: () => `<h2>Entrar na minha conta</h2>
        ${field('aEmail', 'E-mail', 'email', 'email')}${field('aPw', 'Senha', 'password', 'current-password')}
        <p class="field">Neste aparelho passa a valer a sua conta. Pontos feitos aqui sem conta não são somados a ela.</p>
        <p class="amsg" id="aMsg"></p><button id="aGo">Entrar</button>${links([['esqueci', 'Esqueci a senha'], ['criar', 'Voltar'], ['fechar', 'Fechar']])}`,
      esqueci: () => `<h2>Esqueci a senha</h2>
        <p class="field">Mandamos um link para o seu e-mail. Ele abre uma página onde você cria a senha nova.</p>
        ${field('aEmail', 'E-mail', 'email', 'email')}<p class="amsg" id="aMsg"></p><button id="aGo">Enviar link</button>
        ${links([['entrar', 'Voltar'], ['fechar', 'Fechar']])}`,
      confirmar: () => `<h2>✉️ Confirme seu e-mail</h2>
        <p>Enviamos um link de confirmação para <b>${esc(u.email)}</b>. Abra o e-mail (veja também o spam), toque no link e depois volte aqui.</p>
        <p class="amsg" id="aMsg"></p><button id="aGo" class="ok">Já confirmei</button><div class="gap"></div>
        <button id="aResend" class="sec">Mandar o e-mail de novo</button>${links([['sair', 'Usar outra conta'], ['fechar', 'Fechar']])}`,
      reservar: () => `<h2>🔒 Proteger meu apelido</h2>
        <p>Sua conta (${esc(u.email)}) está confirmada. Proteger o apelido <b>${esc(nick || '(sem apelido)')}</b>?</p>
        <p class="field">Para proteger outro apelido, troque-o no perfil antes.</p>
        <p class="amsg" id="aMsg"></p><button id="aGo">Proteger</button>${links([['sair', 'Sair da conta'], ['apagar', 'Apagar minha conta'], ['fechar', 'Fechar']])}`,
      conta: () => `<h2>Minha conta</h2>
        <p>Apelido protegido: <b>${esc(conta.apelido)} ✔</b><br><span class="field">${esc(u.email)}</span></p>
        ${field('aNick', 'Trocar o apelido protegido', 'text', 'nickname')}<p class="amsg" id="aMsg"></p>
        <button id="aGo" class="sec">Trocar apelido</button><div class="gap"></div><button id="aOut" class="sec">Sair da conta</button>
        ${links([['apagar', 'Apagar minha conta e meus dados'], ['fechar', 'Fechar']])}${SAIBA}`,
      apagar: () => `<h2>Apagar ${u.email ? 'minha conta e ' : ''}meus dados</h2>
        <p>Vamos apagar seu perfil e seus pontos em todos os jogos${u.email ? ', o apelido protegido e a conta (e-mail e senha)' : ''}.
          Nas partidas já registradas, seu nome passa a aparecer como “(conta apagada)”. <b>Não dá para desfazer.</b></p>
        ${u.email ? field('aPw', 'Digite sua senha para confirmar', 'password', 'current-password') : ''}
        <p class="amsg" id="aMsg"></p><button id="aGo" class="danger">Apagar tudo</button>${links([['', 'Voltar'], ['fechar', 'Fechar']])}`
    };
    box.innerHTML = H[v]();
    if (msg) acctMsg(msg, ok);
    wireLinks();
    const go = $('aGo'), val = id => ($(id) ? $(id).value.trim() : ''), Au = fb.Au, auth = fb.auth;
    if (v === 'criar') go.onclick = () => busy(go, async () => {
      const email = val('aEmail'), pw = $('aPw').value;
      if (!nick) return acctMsg('Primeiro escolha seu apelido no perfil.');
      if (!email) return acctMsg('Digite o e-mail.');
      const bad = pwProblem(pw, email, nick); if (bad) return acctMsg(bad);
      if (pw !== $('aPw2').value) return acctMsg('As duas senhas estão diferentes.');
      const d = await fb.F.getDoc(gdoc('apelidos', norm(nick)));
      if (d.exists() && d.data().uid !== fb.uid) return acctMsg(AUTH_MSG.dono);
      await Au.linkWithCredential(user(), Au.EmailAuthProvider.credential(email, pw));
      localStorage.setItem('jogos-pendente', JSON.stringify({ apelido: nick, avatar: avSel }));
      await sendVerify();
      renderAcct(); openAcct('confirmar');
    });
    if (v === 'entrar') go.onclick = () => busy(go, async () => {
      await Au.signInWithEmailAndPassword(auth, val('aEmail'), $('aPw').value);
      fb.uid = user().uid; await acctInit(); loadMyStats();
      if (conta) { closeAcct(); toast('Você entrou na sua conta. ✔'); } else openAcct();
    });
    if (v === 'esqueci') go.onclick = () => busy(go, async () => {
      const email = val('aEmail'); if (!email) return acctMsg('Digite o e-mail.');
      try { await Au.sendPasswordResetEmail(auth, email, { url: location.origin + '/jogos/' }); }
      catch (e) { if (e.code !== 'auth/unauthorized-continue-uri' && e.code !== 'auth/invalid-continue-uri') throw e; await Au.sendPasswordResetEmail(auth, email); }
      acctMsg('Se existir uma conta com esse e-mail, enviamos o link. Veja também a caixa de spam.', true);
    });
    if (v === 'confirmar') {
      go.onclick = () => busy(go, async () => {
        await user().reload();
        if (!user().emailVerified) return acctMsg('Ainda não foi confirmado. Toque no link do e-mail e tente de novo.');
        await user().getIdToken(true);
        const pend = JSON.parse(localStorage.getItem('jogos-pendente') || 'null') || {};
        try { await reserve(pend.apelido || nick, pend.avatar || avSel); } catch (e) { return openAcct('reservar', authMsg(e)); }
        openAcct('conta', 'Pronto! Seu apelido está protegido.', true);
      });
      $('aResend').onclick = () => busy($('aResend'), async () => { await sendVerify(); acctMsg('E-mail enviado de novo.', true); });
    }
    if (v === 'reservar') go.onclick = () => busy(go, async () => {
      if (!nick) return acctMsg('Primeiro escolha seu apelido no perfil.');
      await user().getIdToken(true); await reserve(nick, avSel); openAcct('conta', 'Pronto! Seu apelido está protegido.', true);
    });
    if (v === 'conta') {
      go.onclick = () => busy(go, async () => {
        const n = val('aNick').slice(0, 14); if (!n) return acctMsg('Digite o novo apelido.');
        if (norm(n) === conta.chave) return acctMsg('Esse já é o seu apelido.');
        await reserve(n, avSel); openAcct('conta', 'Apelido trocado.', true);
      });
      $('aOut').onclick = () => busy($('aOut'), signOutAll);
    }
    if (v === 'apagar') go.onclick = () => busy(go, async () => {
      const u2 = user();
      if (u2.email) await Au.reauthenticateWithCredential(u2, Au.EmailAuthProvider.credential(u2.email, $('aPw').value));
      else if (!confirm('Apagar seus dados? Não dá para desfazer.')) return;
      await wipeData(u2.uid);
      if (conta) { const b = fb.F.writeBatch(fb.db); b.delete(gdoc('apelidos', conta.chave)); b.delete(gdoc('contas', u2.uid)); await b.commit(); }
      else if (u2.email) await fb.F.deleteDoc(gdoc('contas', u2.uid)).catch(() => {});
      await u2.delete();
      await freshAnon();
      closeAcct(); toast('Pronto: seus dados foram apagados.', 4000);
    });
  }
  async function sendVerify() {
    const Au = fb.Au;
    try { await Au.sendEmailVerification(user(), { url: location.origin + location.pathname }); }
    catch (e) { if (e.code !== 'auth/unauthorized-continue-uri' && e.code !== 'auth/invalid-continue-uri') throw e; await Au.sendEmailVerification(user()); }
  }
  async function freshAnon() {
    conta = null;
    await fb.Au.signInAnonymously(fb.auth);
    fb.uid = user().uid;
    ['jogos-pendente', 'jogos-perfil'].forEach(k => localStorage.removeItem(k));
    $('inNick').value = ''; profile(); renderAcct();
    $('myStats').classList.add('hidden');
  }
  async function signOutAll() { await fb.Au.signOut(fb.auth); await freshAnon(); closeAcct(); toast('Você saiu da conta.'); }
  // apaga o perfil em todos os jogos e tira o nome das partidas e salas registradas
  async function wipeData(uid) {
    const F = fb.F;
    await everyGame(async g => {
      await F.deleteDoc(gdoc('jogos', g, 'jogadores', uid));
      if (RESUMO.includes(g)) {
        const rk = gdoc('jogos', g, 'resumo', 'ranking'), pt = gdoc('jogos', g, 'resumo', 'partidas');
        if ((await F.getDoc(rk)).exists()) await F.updateDoc(rk, new F.FieldPath('j', uid), F.deleteField());
        const ps = await F.getDoc(pt);
        if (ps.exists() && (ps.data().l || []).some(x => (x.u || []).includes(uid)))
          await F.setDoc(pt, { l: ps.data().l.map(x => !(x.u || []).includes(uid) ? x : { ...x, u: x.u.filter(v => v !== uid),
            j: (x.j || []).map(p => p && p.u === uid ? { a: '(conta apagada)', v: '👤', u: null } : p) }) });
      }
      for (const n of ['partidas', 'salas']) {
        const qs = await F.getDocs(F.query(F.collection(fb.db, 'jogos', g, n), F.where('uids', 'array-contains', uid)));
        await Promise.all(qs.docs.map(d => { const x = d.data();
          const upd = { uids: (x.uids || []).filter(v => v !== uid),
            jogadores: (x.jogadores || []).map(p => p && p.uid === uid ? { uid: null, apelido: '(conta apagada)', avatar: '👤' } : p) };
          if (n === 'partidas') upd.vencedorUids = (x.vencedorUids || []).filter(v => v !== uid);
          return F.updateDoc(d.ref, upd); }));
      }
    });
  }
  function closeAcct() { $('acctModal').classList.add('hidden'); $('acctBox').innerHTML = ''; }
  function wireLinks() {
    $('acctBox').querySelectorAll('a[data-v]').forEach(a => a.onclick = ev => { ev.preventDefault();
      const v = a.dataset.v;
      if (v === 'fechar') closeAcct(); else if (v === 'sair') busy(a, signOutAll); else openAcct(v || undefined); });
  }
  $('btnAcct').onclick = () => openAcct();
  $('acctModal').addEventListener('click', e => { if (e.target === $('acctModal')) closeAcct(); });

  /* ---------- cronômetro e sons ---------- */
  let actx = null;
  document.addEventListener('pointerdown', () => {
    if (!actx) { try { actx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) {} }
    if (actx && actx.state === 'suspended') actx.resume();
  }, { passive: true });
  function beep(times, freq) {
    if (!actx) return;
    const t0 = actx.currentTime + 0.02;
    for (let i = 0; i < times; i++) {
      const o = actx.createOscillator(), g = actx.createGain(), t = t0 + i * 0.22;
      o.type = 'sine'; o.frequency.value = freq;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.35, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
      o.connect(g).connect(actx.destination); o.start(t); o.stop(t + 0.18);
    }
  }
  /* ---------- “Como jogar” durante a partida (G.regrasNoJogo) ----------
     Esconde o tabuleiro e para o relógio de quem tem a vez enquanto lê; online, S.lendo lista quem está lendo
     (o anfitrião mantém e repassa) para avisar o adversário. */
  let rulesOpen = false, rulesSent = null;
  const readingSeat = () => mode === 'local' ? -1 : me;
  function setLendo(seat, on) {
    const cur = S.lendo || [];
    if (on === cur.includes(seat)) return;
    S.lendo = on ? cur.concat(seat) : cur.filter(i => i !== seat);
    save(); broadcast(); render();
  }
  function syncRules() {
    if (!G.regrasNoJogo || !S || mode !== 'guest' || !hostConn || !hostConn.open) return;
    const on = rulesOpen && S.phase !== 'lobby', has = (S.lendo || []).includes(me);
    if (on !== has && rulesSent !== on + ':' + S.seq) { rulesSent = on + ':' + S.seq; hostConn.send({ t: 'rules', on }); }
  }
  function clockPaused() {
    if (!G.regrasNoJogo) return false;
    if (mode === 'local' || mode === 'cpu') return rulesOpen && !isCpu(S.turn);
    return (rulesOpen && S.turn === me) || (S.lendo || []).includes(S.turn);
  }
  function showRules(on) {
    rulesOpen = on;
    $('rulesModal').classList.toggle('hidden', !on);
    if (on) { $('rulesModal').scrollTop = 0;
      $('rulesPause').textContent = !playing() ? '' : S.clock ? '⏱ O relógio da partida continua correndo enquanto você lê.'
        : (S.opt.tlimit || 0) ? '⏱ O tempo da jogada fica parado enquanto você lê, e o tabuleiro fica escondido.' : ''; }
    if (mode === 'host' && S && S.phase !== 'lobby') setLendo(me, on);
    else { rulesSent = null; syncRules(); render(); }
  }
  if (G.regrasNoJogo) {
    $('btnRules').onclick = () => showRules(true);
    $('btnRulesClose').onclick = () => showRules(false);
  }
  let turnKey = null, turnStart = 0, alerted = {}, pausedAt = 0;
  function autoPlay() {
    const a = G.randomAction(S);
    if (!a) return;
    const name = S.players[S.turn].name;
    G.view.reset && G.view.reset();
    if (commit(a, S.turn)) toast(`⏱ Jogada automática para ${name}.`);
  }
  // relógio de partida (G.relogio): mostra o tempo de cada um, avisa quando está acabando e encerra quando zera
  let lowWarn = '';
  function gameClockTick() {
    const now = Date.now();
    document.querySelectorAll('.pclk').forEach(el => {
      const i = +el.dataset.i, left = clockLeft(S, i, now);
      el.textContent = '⏱ ' + fmtClock(left);
      el.classList.toggle('run', playing() && S.turn === i); el.classList.toggle('low', left < 20000);
    });
    if (!playing()) return;
    if (mode === 'guest' && !(hostConn && hostConn.open)) return;
    const left = clockLeft(S, S.turn, now), k = S.gid + ':' + S.seq;
    if (myTurn() && left <= 10000 && lowWarn !== k) { lowWarn = k; beep(2, 880); if (navigator.vibrate) navigator.vibrate([80, 60, 80]); }
    if (left > 0 || mode === 'guest') return;
    const s = clone(S), t = S.turn;
    s.clock[t] = 0; s.tstamp = 0; s.seq++; s.fimPor = 'tempo'; s.quem = t;
    s.winner = G.timeout ? G.timeout(s, t) : s.players.map((p, i) => i).filter(i => i !== t);
    S = finish(s); G.view.reset && G.view.reset(); changed();
  }
  function clockTick() {
    if (S && S.clock) { $('tbar').classList.add('hidden'); if (S.phase !== 'lobby') gameClockTick(); return; }
    if (!playing() || $('game').classList.contains('hidden')) { $('tbar').classList.add('hidden'); return; }
    const key = S.gid + ':' + S.seq;
    if (key !== turnKey) { turnKey = key; turnStart = Date.now(); alerted = {}; if (pausedAt) pausedAt = Date.now(); }
    if (clockPaused()) {
      if (!pausedAt) pausedAt = Date.now();
      const tl = S.opt.tlimit || 0;
      if (tl) { $('tbar').classList.remove('hidden'); $('tsec').textContent = `⏱ parado · ${Math.max(0, Math.ceil(tl - (pausedAt - turnStart) / 1000))}s`; }
      return;
    }
    if (pausedAt) { turnStart += Date.now() - pausedAt; pausedAt = 0; }
    const tl = S.opt.tlimit || 0, el = (Date.now() - turnStart) / 1000;
    if (!G.relogio && !G.semTempo && mode === 'host' && S.on && !S.on[S.turn] && el >= (tl ? Math.min(tl, OFFLINE_WAIT) : OFFLINE_WAIT) && !alerted.off) { alerted.off = 1; autoPlay(); return; }
    $('tbar').classList.toggle('hidden', !tl);
    if (!tl) return;
    if (mode === 'guest' && !(hostConn && hostConn.open)) { $('tsec').textContent = ''; $('tfill').style.width = '100%'; turnStart = Date.now(); return; }
    const left = tl - el, low = left <= 10;
    $('tsec').textContent = `⏱ ${Math.max(0, Math.ceil(left))}s`; $('tsec').classList.toggle('low', low);
    const f = $('tfill'); f.style.width = Math.max(0, Math.min(100, left / tl * 100)) + '%'; f.classList.toggle('low', low);
    if (myTurn()) {
      if (tl > 30 && left <= 30 && !alerted[30]) { alerted[30] = 1; beep(1, 660); if (navigator.vibrate) navigator.vibrate(80); }
      if (left <= 10 && !alerted[10]) { alerted[10] = 1; beep(3, 880); if (navigator.vibrate) navigator.vibrate([80, 60, 80]); }
    }
    if (mode !== 'guest' && !isCpu(S.turn) && left <= 0 && !alerted[0]) { alerted[0] = 1; autoPlay(); }
  }
  setInterval(clockTick, 250);
  document.addEventListener('visibilitychange', clockTick);

  /* ---------- início ---------- */
  fbInit().then(f => { if (!f) return; loadMyStats(); if (mode === 'guest') sendHello(); if (mode === 'host' && S) { S.players[0].uid = f.uid; save(); } });
  const pr = JSON.parse(localStorage.getItem('jogos-perfil') || localStorage.getItem('wallgo-perfil') || localStorage.getItem('trilha-perfil') || 'null') || {};
  $('inNick').value = pr.name || '';
  avSel = AVATARS.includes(pr.avatar) ? pr.avatar : '😀';
  const box = $('avPick');
  AVATARS.forEach(a => {
    const b = document.createElement('button'); b.type = 'button'; b.textContent = a; b.className = a === avSel ? 'on' : '';
    b.onclick = () => { avSel = a; [...box.children].forEach(c => c.classList.toggle('on', c === b)); profile();
      if (conta) fbSafe((f, F) => F.updateDoc(gdoc('contas', f.uid), { avatar: a, atualizadaEm: F.serverTimestamp() })); };
    box.appendChild(b);
  });
  $('inNick').addEventListener('change', () => { profile(); checkNick(); });
  if ($('locN')) $('locN').value = Math.min(MAX, Math.max(MIN, loadPrefs().locN));
  if ($('cpuN')) $('cpuN').value = Math.min(CPU.opponents, Math.max(1, loadPrefs().cpuN || 1));
  buildLocalPlayers();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/jogos/sw.js').catch(() => {});
  janelaEstreita();
  const saved = JSON.parse(sessionStorage.getItem(KEY) || 'null');
  const param = new URLSearchParams(location.search).get('sala');
  if (saved && (saved.mode === 'local' || saved.mode === 'cpu') && saved.S) { mode = saved.mode; me = 0; S = saved.S; render(); return; }
  if (saved && saved.mode === 'host' && saved.S && saved.code) { startHost(saved.code, saved.S); return; }
  if (saved && saved.mode === 'guest' && saved.code && (!param || param.toUpperCase() === saved.code)) {
    S = saved.S; me = saved.me ?? 1; startGuest(saved.code);
    if (S) { render(); setConn('Reconectando…', true); }
    return;
  }
  if (param && param.length === 5) { $('inCode').value = param.toUpperCase(); touchProfile(); startGuest(param); }
}

window.Kit = { start, AVATARS, clone, pick, esc, norm, pwProblem, fbOpen, GAMES };
})();
