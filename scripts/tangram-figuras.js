// Confere as figuras do Tangram (jogos/tangram/figuras.js): 7 peças com as formas certas, vértices inteiros,
// sem sobreposição e ligadas entre si. Uso: node scripts/tangram-figuras.js
const fs = require('fs'), path = require('path');
const src = fs.readFileSync(path.join(__dirname, '../jogos/tangram/figuras.js'), 'utf8');
const window = {}; new Function('window', src)(window);
const FIGS = window.TANGRAM_FIGS;
const pts = a => { const o = []; for (let i = 0; i < a.length; i += 2) o.push([a[i], a[i + 1]]); return o; };
function inside(P, x, y) { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
  const [xi, yi] = P[i], [xj, yj] = P[j]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c; } return c; }
// quartos de casa (cada casa dividida pelas duas diagonais): N, L, S, O
const Q = [[.5, .17], [.83, .5], [.5, .83], [.17, .5]];
function quarters(P) { const xs = P.map(p => p[0]), ys = P.map(p => p[1]), out = [];
  for (let x = Math.min(...xs); x < Math.max(...xs); x++) for (let y = Math.min(...ys); y < Math.max(...ys); y++)
    Q.forEach(([dx, dy], q) => { if (inside(P, x + dx, y + dy)) out.push(x + ',' + y + ',' + q); });
  return out; }
// forma canônica: as 8 orientações (4 giros × espelho), normalizadas, como conjunto de quartos
const CANON = { LT: [0,0, 2,0, 0,2], MT: [0,0, 2,0, 1,1], ST: [0,0, 1,0, 0,1], SQ: [0,0, 1,0, 1,1, 0,1], PA: [0,0, 1,0, 2,1, 1,1] };
const NEED = { LT: 2, MT: 1, ST: 2, SQ: 1, PA: 1 };
function norm(qs) { const c = qs.map(s => s.split(',').map(Number)); const mx = Math.min(...c.map(v => v[0])), my = Math.min(...c.map(v => v[1]));
  return c.map(([x, y, q]) => (x - mx) + ',' + (y - my) + ',' + q).sort().join(';'); }
const SIG = {};
for (const [t, a] of Object.entries(CANON)) for (let f = 0; f < 2; f++) for (let r = 0; r < 4; r++) {
  let P = pts(a).map(([x, y]) => f ? [-x, y] : [x, y]);
  for (let k = 0; k < r; k++) P = P.map(([x, y]) => [-y, x]);
  SIG[norm(quarters(P))] = t;
}
let bad = 0;
for (const F of FIGS) {
  const err = [], cnt = {}, own = new Map();
  if (F.p.length !== 7) err.push('não tem 7 peças');
  F.p.forEach((a, k) => {
    if (a.some(v => !Number.isInteger(v))) err.push(`peça ${k}: vértice não inteiro`);
    const qs = quarters(pts(a)), t = SIG[norm(qs)];
    if (!t) err.push(`peça ${k}: forma desconhecida`); else cnt[t] = (cnt[t] || 0) + 1;
    qs.forEach(q => { if (own.has(q)) err.push(`peças ${own.get(q)} e ${k} se sobrepõem em ${q}`); own.set(q, k); });
  });
  for (const t in NEED) if ((cnt[t] || 0) !== NEED[t]) err.push(`${t}: ${cnt[t] || 0} (precisa ${NEED[t]})`);
  if (own.size !== 32) err.push(`área ${own.size / 4} (precisa 8)`);
  // ligação: peças que dividem um lado ou um ponto
  const vs = F.p.map(a => new Set(pts(a).map(p => p.join(','))));
  const seen = new Set([0]), st = [0];
  while (st.length) { const i = st.pop(); for (let j = 0; j < 7; j++) if (!seen.has(j) && [...vs[i]].some(v => vs[j].has(v))) { seen.add(j); st.push(j); } }
  if (seen.size !== 7) err.push('peças soltas (não encostam nas outras)');
  console.log((err.length ? '✗ ' : '✓ ') + F.id.padEnd(12) + (err.length ? err.slice(0, 4).join(' · ') : ''));
  if (err.length) bad++;
}
console.log(FIGS.length + ' figuras, ' + bad + ' com erro');
process.exit(bad ? 1 : 0);
