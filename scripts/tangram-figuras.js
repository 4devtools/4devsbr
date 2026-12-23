// Confere as figuras do Tangram (jogos/tangram/figuras.js) com a mesma geometria do jogo (jogos/tangram/geo.js):
// 7 peças com as formas certas (em qualquer orientação de 45° em 45°), sem sobreposição, ligadas entre si,
// cabendo na área de montagem, e a própria solução dada como montada. Uso: node scripts/tangram-figuras.js
const fs = require('fs'), path = require('path');
const G = require('../jogos/tangram/geo.js');
const src = fs.readFileSync(path.join(__dirname, '../jogos/tangram/figuras.js'), 'utf8');
const window = {}; new Function('window', src)(window);
const FIGS = window.TANGRAM_FIGS, NEED = { LT: 2, MT: 1, ST: 2, SQ: 1, PA: 1 };
// a peça A encosta na B: um canto de A cai num canto ou lado de B
const toca = (A, B) => A.some(v => B.some((a, k) => {
  const b = B[(k + 1) % B.length], dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy);
  const t = ((v[0] - a[0]) * dx + (v[1] - a[1]) * dy) / L / L;
  return t > -1e-6 && t < 1 + 1e-6 && Math.abs((v[0] - a[0]) * dy - (v[1] - a[1]) * dx) / L < 1e-6;
}));
let bad = 0; const ids = new Set();
for (const F of FIGS) {
  const err = [], cnt = {}, ps = F.p.map(G.lista);
  if (ids.has(F.id)) err.push('id repetido'); ids.add(F.id);
  if (ps.length !== 7) err.push('não tem 7 peças');
  ps.forEach((P, k) => { const id = G.identifica(P); if (!id) err.push(`peça ${k}: forma desconhecida`); else cnt[id.t] = (cnt[id.t] || 0) + 1; });
  for (const t in NEED) if ((cnt[t] || 0) !== NEED[t]) err.push(`${t}: ${cnt[t] || 0} (precisa ${NEED[t]})`);
  for (let i = 0; i < ps.length; i++) for (let j = i + 1; j < ps.length; j++) {
    const a = G.areaInter(ps[i], ps[j]); if (a > 1e-6) err.push(`peças ${i} e ${j} se sobrepõem (${a.toFixed(3)})`);
  }
  const seen = new Set([0]), st = [0];
  while (st.length) { const i = st.pop(); for (let j = 0; j < ps.length; j++) if (!seen.has(j) && (toca(ps[i], ps[j]) || toca(ps[j], ps[i]))) { seen.add(j); st.push(j); } }
  if (seen.size !== ps.length) err.push('peças soltas (não encostam nas outras)');
  let info = '';
  if (!err.length) {
    const f = G.figura(F), sol = f.sol.map(s => [s.o, s.x, s.y]);
    if (f.w > 7.5) err.push(`larga demais (${f.w.toFixed(2)}; cabe até 7,5)`);
    if (!G.montagemOk(f, sol)) err.push('a própria solução não passa na conferência');
    info = `${f.w.toFixed(2)} × ${f.h.toFixed(2)}${f.giro45 ? ' · 45°' : ''}`;
  }
  console.log((err.length ? '✗ ' : '✓ ') + F.id.padEnd(14) + (err.length ? err.slice(0, 4).join(' · ') : info));
  if (err.length) bad++;
}
console.log(FIGS.length + ' figuras, ' + bad + ' com erro');
process.exit(bad ? 1 : 0);
