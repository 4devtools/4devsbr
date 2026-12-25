// Confere os tabuleiros do Resta Um (jogos/restaum/tabuleiros.js): ids únicos, desenho certo e que dá para
// terminar com 1 pino. Uso: node scripts/restaum-tabuleiros.js
const fs = require('fs'), path = require('path');
const window = {}; new Function('window', fs.readFileSync(path.join(__dirname, '../jogos/restaum/tabuleiros.js'), 'utf8'))(window);
const R = window.RESTAUM, ids = new Set();
let bad = 0;
for (const T of R.TABS) {
  const err = [], B = R.prepara(T);
  if (ids.has(T.id)) err.push('id repetido'); ids.add(T.id);
  if (![1, 2, 3].includes(T.nivel)) err.push('nível inválido');
  if (T.mapa.some(l => /[^o. ]/.test(l))) err.push('caractere inválido no mapa');
  if (B.tipo === 't' && T.mapa.some((l, i) => l.length !== i + 1)) err.push('a fileira i do triângulo precisa de i + 1 casas');
  if (B.tipo === 'q' && T.mapa.some(l => l.length !== B.colunas)) err.push('fileiras de tamanhos diferentes');
  if (R.conta(B.ini) < 2) err.push('menos de 2 pinos');
  const t = Date.now(), s = R.resolve(B, B.ini, 30000);
  if (!s) err.push(s === null ? 'não dá para terminar com 1 pino' : 'o resolvedor passou de 30 s');
  if (s && !R.refaz(B, B.ini, s)) err.push('a solução encontrada não confere');
  console.log(`${err.length ? '✗' : '✓'} ${T.id} (${T.nome}): ${R.conta(B.ini)} pinos, ${B.n} casas, ${Date.now() - t} ms` + (err.length ? ' – ' + err.join('; ') : ''));
  bad += err.length > 0;
}
console.log(bad ? `${bad} tabuleiro(s) com problema` : `${R.TABS.length} tabuleiros ok`);
process.exit(bad ? 1 : 0);
