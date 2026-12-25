/* Corrida: jogos de "resolver contra o relógio" sobre o kit comum (Tangram, Resta Um). Veja leiame.md.
   Cuida das rodadas (melhor de 3 ou 5), dos três jeitos de jogar decididos pelos jogadores da partida e do modo sozinho:
   - 'on' (online): corrida, todos jogam a mesma fase ao mesmo tempo (offTurn); a vez fica parada no lugar 0.
   - 'cpu': corrida contra o computador; a vez fica com ele, que "termina" depois de um tempo simulado.
   - 'rev' (mesmo celular): revezamento; cada um joga a fase na sua vez.
   Cada jogador termina a fase com uma nota (menor é melhor; J.perfeito é a melhor possível) e um tempo. Na corrida,
   quem chega primeiro na nota perfeita ganha a rodada na hora; se não, quando todos terminam ganha a menor nota e,
   empatando, o menor tempo.
   Ações: { feito: rodada, ms, mv?, ...dados do jogo } terminou (mv = movimentos, se o tabuleiro os conta);
   { desisto: rodada }; { prox: rodada } próxima fase. */
(function () {
'use strict';
const fmt = ms => { const s = Math.max(0, Math.round(ms / 1000)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
const POOL = { facil: [1], medio: [2], dificil: [3], todas: [1, 2, 3] };
const $ = id => document.getElementById(id);

function start(J) {
  const ITENS = J.itens, ITEM = Object.fromEntries(ITENS.map(F => [F.id, F]));
  const T = J.txt, PERF = J.perfeito ?? 0;
  const fmtNota = n => (J.fmtNota ? J.fmtNota(n) : '');
  const melhor = (a, b) => a.n < b.n || (a.n === b.n && a.ms < b.ms);
  // dificuldade de cada fase com carinha (os ícones dos níveis do computador, na ordem) e legenda
  const FACE = J.faces || Object.values(J.levels).map(l => l.icone);
  const legenda = () => `Dificuldade: ${T.nivel1.map((t, i) => `<b>${FACE[i]} ${t}</b>`).join(' · ')}`;
  // ordem da lista do modo sozinho e de "próxima": por tema (J.grupos: [id, nome, 'arquivo'?]) ou por nível;
  // dentro do tema por nível, ou na ordem do arquivo quando o tema pede
  const ORDEM = J.grupos
    ? J.grupos.flatMap(([g, , o]) => ITENS.filter(F => (F.grupo || J.grupos[J.grupos.length - 1][0]) === g).sort((a, b) => o === 'arquivo' ? 0 : a.nivel - b.nivel))
    : [1, 2, 3].flatMap(n => ITENS.filter(F => F.nivel === n));
  // movimentos: só nos jogos cujo tabuleiro os conta (t.movimentos é número)
  const movDe = t => t && typeof t.movimentos === 'number' ? t.movimentos : null;
  const movTxt = n => n + (n === 1 ? ' movimento' : ' movimentos');

  /* ---------- partida ---------- */
  function sorteia(nivel, n) {
    const emb = a => a.map(x => [Math.random(), x]).sort((a, b) => a[0] - b[0]).map(x => x[1]);
    const lv = POOL[nivel] || [1];
    let l = emb(ITENS.filter(F => lv.includes(F.nivel))).concat(emb(ITENS.filter(F => !lv.includes(F.nivel))));
    if (nivel === 'todas') l = l.slice(0, n).sort((a, b) => a.nivel - b.nivel);
    return l.slice(0, n).map(F => F.id);
  }
  const modoDe = S => S.players.some(p => p.cpu) ? 'cpu' : S.players[0].cid === 'L0' ? 'rev' : 'on';
  const humanos = S => S.players.map((p, i) => i).filter(i => !S.players[i].cpu && (!S.on || S.on[i] || S.modo === 'rev'));
  const atual = S => ITEM[S.itens[S.rodada]];
  const jaFez = (S, i) => S.fez[i] !== null;
  function proximoRev(S) {
    for (let k = 1; k <= S.np; k++) { const i = (S.turn + k) % S.np; if (S.fez[i] === null) return i; }
    return -1;
  }
  function novaRodada(S) {
    S.fase = 'jogo'; S.ini = Date.now(); S.fez = S.players.map(() => null);
    if (S.modo === 'rev') S.turn = (S.starter + S.rodada) % S.np;
  }
  function fechaRodada(S, w) {
    const f = w >= 0 ? S.fez[w] : null;
    S.res.push({ it: S.itens[S.rodada], w, ms: f ? f.ms : 0, n: f ? f.n : null, mv: f && f.mv != null ? f.mv : null, fez: S.fez.slice() });
    if (w >= 0) S.pts[w]++;
    const resta = S.itens.length - S.rodada - 1, ord = S.pts.slice().sort((a, b) => b - a);
    if (!resta || ord[0] > (ord[1] ?? 0) + resta) {
      const max = ord[0], ws = S.pts.map((p, i) => i).filter(i => S.pts[i] === max);
      S.winner = ws.length === S.np ? [] : ws;
      return;
    }
    S.fase = 'entre';
    if (S.modo === 'rev') S.turn = (S.starter + S.rodada + 1) % S.np;   // no mesmo celular, quem começa a próxima toca em ▶
  }
  // fecha a rodada quando todos que jogam terminaram: menor nota, depois menor tempo
  function confereFim(S) {
    const quem = S.modo === 'on' ? humanos(S) : S.players.map((p, i) => i);
    if (!quem.every(i => S.fez[i] !== null)) return;
    let w = -1; S.fez.forEach((f, i) => { if (f && f !== -1 && (w < 0 || melhor(f, S.fez[w]))) w = i; });
    fechaRodada(S, w);
  }
  function hash(s) { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return ((h >>> 0) % 1000) / 1000; }
  // tempo e nota simulados do computador nesta fase (sempre os mesmos para a mesma partida)
  const cpuMs = (S, lv) => J.cpuSeg(atual(S), lv) * 1000 * (.75 + hash(S.gid + ':' + S.rodada) * .5);
  const cpuNota = (S, lv) => J.cpuNota ? J.cpuNota(atual(S), lv, hash(S.gid + ':n:' + S.rodada)) : PERF;
  let chaveViva = '';
  function cpuChoose(S, lv) {
    if (S.fase !== 'jogo' || S.fez[S.turn] !== null) return null;
    const chave = S.gid + ':' + S.seq, r = S.rodada;
    // se todos já terminaram, o computador "termina" logo, mas o tempo anotado é o dele
    const sozinho = humanos(S).every(i => S.fez[i] !== null), alvo = sozinho ? Date.now() + 1500 : S.ini + 3000 + cpuMs(S, lv);
    return new Promise(res => {
      const t = () => chaveViva !== chave ? res(null) : Date.now() >= alvo
        ? res({ feito: r, n: cpuNota(S, lv), ms: sozinho ? Math.round(cpuMs(S, lv)) : Date.now() - S.ini - 3000 }) : setTimeout(t, 250);
      t();
    });
  }

  /* ---------- desenho da partida ---------- */
  let tab = null, api = null, lastS = null, lastCtx = null, chaveTab = '', t0 = 0, capa = null, pronto = '';
  const quemSou = () => lastCtx.mode === 'local' ? lastS.turn : lastCtx.me;
  const enviar = a => { if (lastCtx) lastCtx.act(a); };
  const botoes = pre => (J.botoes || []).map(([id, txt]) => `<button class="sec small" id="${pre}${id}">${txt}</button>`).join('');
  const ligaBotoes = (pre, tb) => (J.botoes || []).forEach(([id, , fn]) => { $(pre + id).onclick = () => fn(tb); });
  const view = {
    mount(box, a) {
      api = a;
      tab = J.criaTab(box, { terminou(n) {
        const S = lastS; if (!S || S.fase !== 'jogo') return;
        const ms = Date.now() - t0, mv = movDe(tab);
        api.toast('✔ ' + T.terminou(n, fmt(ms)));
        enviar(Object.assign({ feito: S.rodada, ms }, mv === null ? {} : { mv }, tab.dados()));
      }, mexeu: () => relogio() });
      capa = document.createElement('div'); capa.className = 'crCapa hidden'; box.appendChild(capa);
      $('gameTop').innerHTML = `<div class="crBar">
        <div class="info"><span id="crNome"></span><span class="tm" id="crTempo"></span></div>
        <div class="row" id="crBtns">${botoes('cr')}<button class="sec small" id="crDes">🏳 Desistir</button></div>
        <button class="ok small hidden" id="crProx">▶ ${T.proxima}</button></div>`;
      ligaBotoes('cr', tab);
      $('crDes').onclick = () => {
        if (!lastS || lastS.fase !== 'jogo' || tab.travado) return;
        if (confirm(lastS.modo === 'rev' ? `Desistir ${T.desta}? Você fica sem tempo nesta rodada.` : `Desistir ${T.desta}?`)) enviar({ desisto: lastS.rodada });
      };
      $('crProx').onclick = () => { if (lastS && lastS.fase === 'entre') enviar({ prox: lastS.rodada }); };
      setInterval(relogio, 250);
    },
    reset() {},
    render(S, ctx) {
      lastS = S; lastCtx = ctx; chaveViva = S.gid + ':' + S.seq;
      if (!S.itens) return;
      const F = atual(S), fimRodada = S.fase !== 'jogo' || S.phase === 'end';
      const chave = S.gid + ':' + S.rodada + (S.modo === 'rev' ? ':' + S.turn : '');
      if (chave !== chaveTab) {
        chaveTab = chave; tab.monta(F, S.opt); t0 = 0;
        if (S.modo !== 'rev') { t0 = Date.now() + 3000; pronto = ''; }
      }
      const eu = quemSou(), fezEu = jaFez(S, eu) || (S.modo !== 'rev' && tab.travado);
      if (fimRodada) tab.solucao(S.res.length && S.res[S.res.length - 1].it === F.id ? S.res[S.res.length - 1] : null);
      else if (S.modo !== 'rev' && S.fez[eu] !== null) tab.travar(true);
      $('crNome').textContent = `${T.Item} ${S.rodada + 1} de ${S.itens.length}: ${F.nome} ${FACE[F.nivel - 1] || ''}`;
      $('crBtns').classList.toggle('hidden', fimRodada || fezEu);
      $('crProx').classList.toggle('hidden', !(S.fase === 'entre' && S.phase !== 'end' && ctx.canAct));
      capaRender();
      relogio();
    }
  };
  function capaRender() {
    const S = lastS; if (!S || !capa) return;
    let html = '';
    if (S.fase === 'jogo' && S.phase !== 'end') {
      if (S.modo === 'rev' && pronto !== chaveTab) {
        const p = S.players[S.turn];
        html = `<p>Vez de <b>${Kit.esc(p.avatar + ' ' + p.name)}</b></p><p class="field">Os outros não podem ajudar! O tempo começa quando ${T.aparecer}.</p>
          <button class="ok" id="crComeca" style="width:auto">Começar</button>`;
      } else if (t0 > Date.now()) html = `<p>Prepare-se…</p><div class="num">${Math.ceil((t0 - Date.now()) / 1000)}</div><p><b>${atual(S).nome}</b></p>`;
    }
    capa.classList.toggle('hidden', !html);
    if (capa.dataset.h !== html) { capa.dataset.h = html; capa.innerHTML = html; }
    const b = $('crComeca');
    if (b) b.onclick = () => { pronto = chaveTab; t0 = Date.now() + 3000; capaRender(); };
  }
  function relogio() {
    const S = lastS, e = $('crTempo'); if (!S || !e || !S.itens) return;
    if (!capa.classList.contains('hidden')) capaRender();
    if (S.fase !== 'jogo' || S.phase === 'end') { const r = S.res[S.res.length - 1]; e.textContent = r && r.w >= 0 ? '⏱ ' + fmt(r.ms) + (r.mv != null ? ' · ' + movTxt(r.mv) : '') : ''; return; }
    const mv = movDe(tab);
    e.textContent = !t0 || t0 > Date.now() || tab.travado ? '' : '⏱ ' + fmt(Date.now() - t0) + (mv === null ? '' : ' · ' + movTxt(mv));
  }

  /* ---------- modo sozinho (fora do kit) ----------
     Lista por tema ou por nível (ORDEM), com a carinha da dificuldade e o melhor resultado de cada fase em
     localStorage[J.id + '-solo']: { id: ms } quando terminou com a nota perfeita (0 = com dica) ou { n, ms } quando não.
     Nos jogos que contam movimentos, o menor número (só sem dica) fica em localStorage[J.id + '-solo-mov']: { id: n }. */
  const SOLO_KEY = J.id + '-solo', MOV_KEY = J.id + '-solo-mov';
  const soloDados = () => JSON.parse(localStorage.getItem(SOLO_KEY) || '{}');
  const soloMovs = () => JSON.parse(localStorage.getItem(MOV_KEY) || '{}');
  const recDe = v => v === undefined ? null : typeof v === 'number' ? { n: PERF, ms: v } : v;
  let soloTab = null, soloF = null, soloT0 = 0, soloDica = false, soloFim = 0;
  function soloMenu() {
    const card = document.createElement('div'); card.className = 'card'; card.id = 'soloCard';
    card.innerHTML = `<h2>Jogar sozinho</h2><p class="field" style="margin:-4px 0 0">${T.soloTexto}</p>
      <p class="crLeg">${legenda()}</p><div id="soloLista"></div>`;
    const menu = $('menu'), cards = menu.querySelectorAll('.card');
    menu.insertBefore(card, cards[1]);
    soloLista();
  }
  function soloLista() {
    const box = $('soloLista'), d = soloDados(), dm = soloMovs(); box.innerHTML = '';
    const secoes = J.grupos
      ? J.grupos.map(([g, nome]) => [nome, ORDEM.filter(F => (F.grupo || J.grupos[J.grupos.length - 1][0]) === g)])
      : [1, 2, 3].map(n => [T.niveis[n - 1], ORDEM.filter(F => F.nivel === n)]);
    secoes.forEach(([nome, fs]) => {
      if (!fs.length) return;
      const h = document.createElement('p'); h.className = 'crNivel';
      h.innerHTML = `<span>${nome}</span><span class="n">${fs.filter(F => { const r = recDe(d[F.id]); return r && r.n === PERF; }).length} de ${fs.length}</span>`;
      box.appendChild(h);
      const g = document.createElement('div'); g.className = 'crFig'; box.appendChild(g);
      fs.forEach(F => {
        const b = document.createElement('button'); b.type = 'button';
        const r = recDe(d[F.id]), ok = r && r.n === PERF, m = dm[F.id];
        if (ok) b.classList.add('ok');
        b.title = `${F.nome} (${T.nivel1[F.nivel - 1]})`;
        if (FACE[F.nivel - 1]) b.insertAdjacentHTML('beforeend', `<span class="fc">${FACE[F.nivel - 1]}</span>`);
        b.appendChild(J.mini(F));
        const t = !r ? '&nbsp;' : (ok ? '✓ ' : fmtNota(r.n) + ' · ') + (r.ms ? fmt(r.ms) + (m != null ? ' · ' + m + ' mov.' : '') : 'com dica');
        b.insertAdjacentHTML('beforeend', `<span>${F.nome}</span><span class="t">${t}</span>`);
        b.onclick = () => soloAbre(F);
        g.appendChild(b);
      });
    });
  }
  function soloTela() {
    const s = document.createElement('div'); s.id = 'solo'; s.className = 'screen hidden';
    s.innerHTML = `<div class="players"><div class="pl" style="border-color:var(--accent)"><div class="name"><span class="av" id="soAv"></span><span class="nm" id="soNick"></span></div>
        <div class="info" id="soInfo"></div></div></div>
      <div class="crBar"><div class="info"><span id="soNome"></span><span class="tm" id="soTempo"></span></div></div>
      <div class="msg go" id="soMsg"></div>
      <div id="soloWrap"></div>
      <div class="row">${botoes('so')}<button class="sec small" id="soDica">💡 Dica</button></div>
      <div class="row"><button class="sec small" style="flex:1" id="soRe">↺ Recomeçar</button><button class="ok small hidden" style="flex:1" id="soProx">${T.proxima} ›</button></div>
      <div class="row"><button class="sec small" style="flex:1" id="soVolta">Sair</button><button class="sec small" style="flex:1" id="soJogos">🎲 Jogos</button></div>
      <button class="sec small" id="soRegras">📖 Como jogar</button>`;
    $('app').appendChild(s);
    soloTab = J.criaTab($('soloWrap'), { terminou: soloTerminou, solo: true, mexeu: () => soloRelogio() });
    ligaBotoes('so', soloTab);
    $('soDica').onclick = async () => {
      if (soloFim) return;
      const b = $('soDica'); b.disabled = true;
      const m = await J.dica(soloTab);
      if (soloFim) return;
      b.disabled = false;
      // J.dica devolve o texto da dica ('' = nada a fazer) ou { txt } quando a dica não ajudou (não tira o recorde)
      if (m && m.txt) $('soMsg').textContent = '💡 ' + m.txt;
      else if (m) { soloDica = true; $('soMsg').textContent = '💡 ' + m + ' Com dica, o tempo não vale recorde.'; }
    };
    $('soRe').onclick = () => soloAbre(soloF);
    $('soVolta').onclick = soloSai;
    $('soJogos').onclick = () => { const b = $('btnJogos'); if (b) b.click(); };
    $('soProx').onclick = () => { const i = ORDEM.indexOf(soloF); soloAbre(ORDEM[(i + 1) % ORDEM.length]); };
    $('soRegras').onclick = () => { const b = $('btnRules'); if (b) b.click(); };
    setInterval(soloRelogio, 250);
  }
  function soloRelogio() {
    if (!soloF || $('solo').classList.contains('hidden')) return;
    const mv = movDe(soloTab);
    $('soTempo').textContent = '⏱ ' + fmt((soloFim || Date.now()) - soloT0) + (mv === null ? '' : ' · ' + movTxt(mv));
  }
  function soloAbre(F) {
    soloF = F; soloDica = false; soloFim = 0;
    $('menu').classList.add('hidden');
    $('solo').classList.remove('hidden');
    $('soNome').textContent = `${F.nome} · ${FACE[F.nivel - 1] ? FACE[F.nivel - 1] + ' ' : ''}${T.nivel1[F.nivel - 1]}`;
    soloPainel();
    $('soMsg').className = 'msg go';
    $('soMsg').textContent = T.soloInicio;
    $('soProx').classList.add('hidden');
    $('soDica').disabled = false;
    soloTab.monta(F, {}); soloT0 = Date.now();
    scrollTo(0, 0);
  }
  // painel do jogador (apelido e figurinha do perfil do kit) com quantas fases já terminou com a nota perfeita
  function soloPainel() {
    const pf = JSON.parse(localStorage.getItem('jogos-perfil') || '{}'), d = soloDados();
    const n = Object.keys(d).filter(id => ITEM[id] && recDe(d[id]).n === PERF).length;
    const nick = $('inNick'), av = document.querySelector('#avPick .on');
    $('soAv').textContent = (av && av.textContent) || pf.avatar || '🙂';
    $('soNick').textContent = ((nick && nick.value.trim()) || pf.name || 'Jogador').slice(0, 14);
    $('soInfo').textContent = T.contagem(n, ITENS.length);
  }
  function soloTerminou(n) {
    soloFim = Date.now();
    const ms = soloFim - soloT0, d = soloDados(), antes = recDe(d[soloF.id]), agora = { n, ms };
    const mv = movDe(soloTab), dm = soloMovs(), mAntes = dm[soloF.id];
    let txt = '✔ ' + T.terminou(n, fmt(ms)) + (mv === null ? '' : ` (${movTxt(mv)})`);
    if (soloDica) { if (!antes) d[soloF.id] = n === PERF ? 0 : { n, ms: 0 }; txt += ' (com dica)'; }
    else {
      // antes.ms = 0 é "terminou com dica": ainda não há recorde de tempo
      const novos = [], velhos = [];
      if (!antes || !antes.ms || melhor(agora, antes)) { if (antes && antes.ms) novos.push('tempo'); d[soloF.id] = n === PERF ? ms : agora; }
      else velhos.push((antes.n === PERF ? '' : fmtNota(antes.n) + ' em ') + fmt(antes.ms));
      if (mv !== null && n === PERF) {
        if (mAntes == null || mv < mAntes) { if (mAntes != null) novos.push('movimentos'); dm[soloF.id] = mv; }
        else velhos.push(movTxt(mAntes));
        localStorage.setItem(MOV_KEY, JSON.stringify(dm));
      }
      if (novos.length) txt += ` Novo recorde${mv === null ? '' : ' de ' + novos.join(' e de ')}!`;
      if (velhos.length) txt += ` Recorde: ${velhos.join(' e ')}.`;
    }
    localStorage.setItem(SOLO_KEY, JSON.stringify(d));
    const m = $('soMsg'); m.className = 'msg ' + (n === PERF ? 'win' : 'go'); m.textContent = txt;
    $('soProx').classList.remove('hidden');
    $('soDica').disabled = true;
    soloLista(); soloPainel();
  }
  function soloSai() {
    soloF = null;
    $('solo').classList.add('hidden');
    $('menu').classList.remove('hidden');
    soloLista();
  }

  /* ---------- kit ---------- */
  Kit.start(Object.assign({
    regrasNoJogo: true, semTempo: true,
    turnColor: (S, i) => S.modo === 'rev' && S.fase === 'jogo' ? 'var(--accent)' : 'transparent',
    offTurn: S => S.modo !== 'rev',
    newGame(S) {
      const modo = modoDe(S);
      Object.assign(S, { modo, itens: sorteia(S.opt.nivel, S.opt.rodadas), rodada: 0, pts: S.players.map(() => 0), res: [],
        turn: modo === 'cpu' ? S.players.findIndex(p => p.cpu) : 0 });
      novaRodada(S);
      return { turn: S.turn };
    },
    apply(S, a, actor) {
      if (!a) return false;
      if (a.prox !== undefined) {
        if (S.fase !== 'entre' || a.prox !== S.rodada) return false;
        S.rodada++; novaRodada(S); return true;
      }
      if (S.fase !== 'jogo' || jaFez(S, actor) || (S.modo === 'rev' && actor !== S.turn)) return false;
      if (a.feito !== undefined) {
        if (a.feito !== S.rodada) return false;
        const ms = Math.max(0, Math.min(3600000, Math.round(+a.ms || 0)));
        const n = S.players[actor].cpu ? Math.max(PERF, Math.round(+a.n || 0)) : J.avalia(atual(S), a);   // o anfitrião confere
        if (n === null || n === undefined) return false;
        S.fez[actor] = { n, ms };
        if (!S.players[actor].cpu && a.mv !== undefined) S.fez[actor].mv = Math.max(0, Math.min(9999, Math.round(+a.mv || 0)));
        if (S.modo !== 'rev' && n === PERF) { fechaRodada(S, actor); return true; }
      } else if (a.desisto !== undefined) {
        if (a.desisto !== S.rodada || S.players[actor].cpu) return false;
        S.fez[actor] = -1;
      } else return false;
      if (S.modo === 'rev') { const nx = proximoRev(S); if (nx >= 0) { S.turn = nx; return true; } }
      confereFim(S);
      return true;
    },
    randomAction: () => null,
    prompt(S, ctx) {
      if (S.fase === 'entre') {
        const r = S.res[S.res.length - 1];
        const q = r.w < 0 ? T.ninguem : `${S.players[r.w].avatar} ${S.players[r.w].name} ganhou a rodada (${r.n === PERF ? '' : fmtNota(r.n) + ', '}${fmt(r.ms)}${r.mv != null ? ', ' + movTxt(r.mv) : ''}).`;
        return S.modo === 'rev' ? `você começa ${T.aProxima}. ${q}` : `${q} Toque em ▶ ${T.proxima}.`;
      }
      const f = S.fez[ctx.me];
      if (S.modo !== 'rev' && f === -1) return `Você desistiu ${T.desta}. Aguarde os outros…`;
      if (S.modo !== 'rev' && f) return `Você terminou: ${fmtNota(f.n)}. Aguarde os outros…`;
      return T.jogar(atual(S));
    },
    playerInfo: (S, i) => {
      let x = '';
      if (S.fase === 'jogo' && S.phase === 'play') {
        const f = S.fez[i];
        if (f === -1) x = '<span>🏳</span>';
        else if (f && (S.modo === 'rev' || f.n !== PERF)) x = `<span>✔ ${[fmtNota(f.n), S.modo === 'rev' ? fmt(f.ms) : ''].filter(Boolean).join(' · ')}</span>`;
      }
      return `<span>⭐ ${S.pts[i]}</span>` + x;
    },
    result: S => S.players.map((p, i) => {
      const ms = S.res.filter(r => r.w === i).map(r => r.ms);
      return [i, `${S.pts[i]} ${S.pts[i] === 1 ? T.item : T.itens}${ms.length ? ' · melhor ' + fmt(Math.min(...ms)) : ''}`];
    }).sort((a, b) => S.pts[b[0]] - S.pts[a[0]]),
    endNote: S => S.res.length ? `Placar: ${S.pts.join(' × ')}.` : '',
    cpu: { levels: J.levels, choose: cpuChoose, delay: 300, opponents: 1 },
    view,
    record: S => ({ itens: S.res.map(r => r.it), rodadas: S.res.map(r => Object.assign({ w: r.w, ms: r.ms, n: r.n }, r.mv != null ? { mv: r.mv } : {})) })
  }, J.kit));
  soloMenu();
  soloTela();
}

window.Corrida = { start, fmt };
})();
