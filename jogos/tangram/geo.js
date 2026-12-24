/* Geometria do Tangram (jogos/tangram), usada pela página, pelo anfitrião online e por scripts/tangram-figuras.js.
   Unidade = cateto do triângulo pequeno; y para baixo. As peças giram de 45° em 45° e o paralelogramo também espelha:
   orientação o = 0..15, f = o >> 3 espelha (x -> -x) e k = o & 7 giros de 45° no sentido horário (na tela).
   Com 45°, os vértices deixam de cair numa grade (aparece √2/2), então as posições são números reais:
   - o encaixe é magnético (canto com canto, canto na aresta) e feito no tabuleiro;
   - a figura está montada quando as peças cobrem a silhueta sem sobrar nem sobrepor, com uma folga de área (TOL).
   Assim vale qualquer montagem certa, não só a solução guardada. */
(function (root) {
  'use strict';
  const R = Math.SQRT1_2, EPS = 1e-6;
  const TIPOS = ['LT', 'LT', 'MT', 'ST', 'ST', 'SQ', 'PA'];
  const CANON = { LT: [[0,0],[2,0],[0,2]], MT: [[0,0],[2,0],[1,1]], ST: [[0,0],[1,0],[0,1]], SQ: [[0,0],[1,0],[1,1],[0,1]], PA: [[0,0],[1,0],[2,1],[1,1]] };
  const AREA = { LT: 2, MT: 1, ST: .5, SQ: 1, PA: 1 };
  const TOL = .12;                       // folga de área (sobra + sobreposição) para dar a figura como montada; total = 8
  const limpa = v => Math.abs(v - Math.round(v)) < 1e-9 ? Math.round(v) : Math.round(v * 1e9) / 1e9;

  function area(P) { let a = 0; for (let i = 0, j = P.length - 1; i < P.length; j = i++) a += P[j][0] * P[i][1] - P[i][0] * P[j][1]; return a / 2; }
  function centro(P) { return [P.reduce((s, p) => s + p[0], 0) / P.length, P.reduce((s, p) => s + p[1], 0) / P.length]; }
  // ponto estritamente dentro do polígono (regra par-ímpar)
  function dentro(P, x, y) { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
    const [xi, yi] = P[i], [xj, yj] = P[j]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c; } return c; }
  // interseção de dois polígonos convexos (Sutherland-Hodgman); devolve a área
  function areaInter(A, B) {
    let out = A; const sb = Math.sign(area(B)) || 1;
    for (let i = 0; i < B.length && out.length; i++) {
      const p = B[i], q = B[(i + 1) % B.length], inp = out; out = [];
      const lado = s => sb * ((q[0] - p[0]) * (s[1] - p[1]) - (q[1] - p[1]) * (s[0] - p[0]));
      for (let j = 0; j < inp.length; j++) {
        const s = inp[j], e = inp[(j + 1) % inp.length], ls = lado(s), le = lado(e);
        if (ls >= -1e-12) out.push(s);
        if ((ls >= -1e-12) !== (le >= -1e-12)) { const t = ls / (ls - le); out.push([s[0] + t * (e[0] - s[0]), s[1] + t * (e[1] - s[1])]); }
      }
    }
    return out.length < 3 ? 0 : Math.abs(area(out));
  }

  // as 16 orientações de cada peça, com a origem no canto de cima à esquerda da caixa da peça
  const ORI = {};
  for (const t in CANON) ORI[t] = Array.from({ length: 16 }, (_, o) => {
    const a = (o & 7) * Math.PI / 4, c = Math.cos(a), s = Math.sin(a);
    let P = CANON[t].map(([x, y]) => (o >> 3) ? [-x, y] : [x, y]).map(([x, y]) => [x * c - y * s, x * s + y * c]);
    const mx = Math.min(...P.map(p => p[0])), my = Math.min(...P.map(p => p[1]));
    P = P.map(([x, y]) => [limpa(x - mx), limpa(y - my)]);
    return { P, w: Math.max(...P.map(p => p[0])), h: Math.max(...P.map(p => p[1])), c: centro(P) };
  });
  const girarO = o => (o & 8) | ((o + 1) & 7);
  const espelharO = o => (o & 8 ^ 8) | ((8 - (o & 7)) & 7);
  const poli = (t, o, x, y) => ORI[t][o].P.map(([a, b]) => [a + x, b + y]);
  const chaveP = P => P.map(p => p[0].toFixed(4) + ',' + p[1].toFixed(4)).sort().join(';');
  // mesmo lugar: os vértices das duas peças coincidem (com folga d)
  function mesmoLugar(A, B, d = .05) {
    if (A.length !== B.length) return false;
    return A.every(p => B.some(q => Math.hypot(p[0] - q[0], p[1] - q[1]) < d));
  }

  // polígono de uma figura -> { t, o, x, y }
  function identifica(P) {
    const mx = Math.min(...P.map(v => v[0])), my = Math.min(...P.map(v => v[1])), Q = P.map(([x, y]) => [x - mx, y - my]);
    for (const t in ORI) for (let o = 0; o < 16; o++) if (mesmoLugar(ORI[t][o].P, Q, 1e-6)) return { t, o, x: mx, y: my };
    return null;
  }
  const lista = a => { const o = []; for (let i = 0; i < a.length; i += 2) o.push([a[i], a[i + 1]]); return o; };

  // figura de figuras.js -> solução na ordem de TIPOS, tamanho e contorno (vértices e lados da borda da silhueta)
  function figura(F) {
    const ps = F.p.map(a => identifica(lista(a)));
    if (ps.some(p => !p)) throw new Error('Tangram: peça com forma desconhecida em ' + F.id);
    const mx = Math.min(...ps.map(p => p.x)), my = Math.min(...ps.map(p => p.y));
    const livres = ps.map(p => ({ ...p, x: limpa(p.x - mx), y: limpa(p.y - my) })), sol = [];
    TIPOS.forEach(t => { const k = livres.findIndex(p => p.t === t); sol.push(livres.splice(k, 1)[0]); });
    const SP = sol.map(p => poli(p.t, p.o, p.x, p.y));
    const w = Math.max(...SP.flat().map(v => v[0])), h = Math.max(...SP.flat().map(v => v[1]));
    const cobre = (x, y) => SP.some(P => dentro(P, x, y));
    // vértices da solução, sem repetir
    const VS = []; SP.flat().forEach(v => { if (!VS.some(u => Math.hypot(u[0] - v[0], u[1] - v[1]) < 1e-6)) VS.push(v); });
    const bordaV = VS.filter(([x, y]) => Array.from({ length: 16 }, (_, k) => k * Math.PI / 8).some(a => !cobre(x + .03 * Math.cos(a), y + .03 * Math.sin(a))));
    // lados da borda: cada lado das peças, cortado nos vértices que caem sobre ele; fica o pedaço que tem fora do lado
    const bordaE = [];
    SP.forEach(P => P.forEach((a, i) => {
      const b = P[(i + 1) % P.length], dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy);
      const ts = [0, 1, ...VS.map(v => ((v[0] - a[0]) * dx + (v[1] - a[1]) * dy) / (L * L))
        .filter((t, k) => t > 1e-6 && t < 1 - 1e-6 && Math.abs((VS[k][0] - a[0]) * dy - (VS[k][1] - a[1]) * dx) / L < 1e-6)].sort((p, q) => p - q);
      for (let k = 0; k + 1 < ts.length; k++) {
        const tm = (ts[k] + ts[k + 1]) / 2, mxp = a[0] + dx * tm, myp = a[1] + dy * tm, nx = -dy / L * .03, ny = dx / L * .03;
        if (!cobre(mxp + nx, myp + ny) || !cobre(mxp - nx, myp - ny))
          bordaE.push([[a[0] + dx * ts[k], a[1] + dy * ts[k]], [a[0] + dx * ts[k + 1], a[1] + dy * ts[k + 1]]]);
      }
    }));
    return { id: F.id, nome: F.nome, nivel: F.nivel, grupo: F.grupo || 'coisas', sol, SP, w, h, bordaV, bordaE, giro45: sol.some(p => p.o & 1) };
  }

  // quanto a montagem erra: área fora da silhueta + área sobreposta (0 = perfeita). pcs = [[o, x, y] × 7] relativos à figura
  function erro(F, pcs) {
    const PP = pcs.map((v, i) => poli(TIPOS[i], v[0], v[1], v[2]));
    let e = 0;
    PP.forEach((P, i) => {
      e += AREA[TIPOS[i]] - F.SP.reduce((s, Q) => s + areaInter(P, Q), 0);
      for (let j = i + 1; j < 7; j++) e += areaInter(P, PP[j]);
    });
    return Math.max(0, e);
  }
  // peças que estão no lugar de alguma vaga da solução (peças iguais servem em qualquer vaga do seu tipo):
  // devolve vaga[i] = j ou -1, sem usar a mesma vaga duas vezes
  function vagas(F, pcs, d = .05) {
    const usada = new Set();
    return pcs.map((v, i) => {
      const P = poli(TIPOS[i], v[0], v[1], v[2]);
      const j = F.sol.findIndex((s, j) => !usada.has(j) && s.t === TIPOS[i] && mesmoLugar(P, F.SP[j], d));
      if (j >= 0) usada.add(j); return j;
    });
  }
  // confere uma montagem recebida (o anfitrião confere a de cada jogador)
  function montagemOk(F, pcs) {
    if (!Array.isArray(pcs) || pcs.length !== 7) return false;
    for (const v of pcs) if (!Array.isArray(v) || v.length !== 3 || !Number.isInteger(v[0]) || v[0] < 0 || v[0] > 15
      || !v.slice(1).every(n => typeof n === 'number' && isFinite(n) && Math.abs(n) < 100)) return false;
    return erro(F, pcs) < TOL;
  }

  const api = { R, EPS, TIPOS, CANON, AREA, TOL, ORI, girarO, espelharO, poli, area, areaInter, dentro, identifica, lista,
    figura, erro, vagas, montagemOk, mesmoLugar, chaveP };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.TangramGeo = api;
})(typeof window !== 'undefined' ? window : globalThis);
