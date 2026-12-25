/* Resta Um (jogos/restaum): tabuleiros e motor.
   mapa: uma linha por fileira; 'o' = casa com pino, '.' = casa vazia, ' ' = fora do tabuleiro.
   tipo 'q' (quadriculado): pula na horizontal e na vertical. tipo 't' (triangular): a fileira i tem i + 1 casas e
   pula também na diagonal (fileira e coluna juntas). nivel: 1 fácil, 2 médio, 3 difícil.
   Todos precisam terminar com 1 pino; confira com: node scripts/restaum-tabuleiros.js */
(function () {
const TABS = [
  { id: 'cruz', nome: 'Cruz', nivel: 1, mapa: [
    '  ...  ',
    '  .o.  ',
    '..ooo..',
    '...o...',
    '...o...',
    '  ...  ',
    '  ...  '] },
  { id: 'mais', nome: 'Mais', nivel: 1, mapa: [
    '  ...  ',
    '  .o.  ',
    '...o...',
    '.ooooo.',
    '...o...',
    '  .o.  ',
    '  ...  '] },
  { id: 'lareira', nome: 'Lareira', nivel: 1, mapa: [
    '  ooo  ',
    '  ooo  ',
    '..ooo..',
    '..o.o..',
    '.......',
    '  ...  ',
    '  ...  '] },
  { id: 'tri10', nome: 'Triângulo pequeno', nivel: 1, tipo: 't', mapa: ['o', '.o', 'ooo', 'oooo'] },
  { id: 'seta', nome: 'Seta', nivel: 2, mapa: [
    '  .o.  ',
    '  ooo  ',
    '.ooooo.',
    '...o...',
    '...o...',
    '  ooo  ',
    '  ooo  '] },
  { id: 'piramide', nome: 'Pirâmide', nivel: 2, mapa: [
    '  ...  ',
    '  .o.  ',
    '..ooo..',
    '.ooooo.',
    'ooooooo',
    '  ...  ',
    '  ...  '] },
  { id: 'diamante', nome: 'Diamante', nivel: 2, mapa: [
    '  .o.  ',
    '  ooo  ',
    '.ooooo.',
    'ooo.ooo',
    '.ooooo.',
    '  ooo  ',
    '  .o.  '] },
  { id: 'tri15', nome: 'Triângulo', nivel: 2, tipo: 't', mapa: ['.', 'oo', 'ooo', 'oooo', 'ooooo'] },
  { id: 'ingles', nome: 'Clássico', nivel: 3, mapa: [
    '  ooo  ',
    '  ooo  ',
    'ooooooo',
    'ooo.ooo',
    'ooooooo',
    '  ooo  ',
    '  ooo  '] },
  { id: 'topo', nome: 'Clássico do alto', nivel: 3, mapa: [
    '  o.o  ',
    '  ooo  ',
    'ooooooo',
    'ooooooo',
    'ooooooo',
    '  ooo  ',
    '  ooo  '] },
  { id: 'tri21', nome: 'Triângulo grande', nivel: 3, tipo: 't', mapa: ['o', 'oo', 'o.o', 'oooo', 'ooooo', 'oooooo'] }
];

// tabuleiro pronto para jogar: casas [r, c], pinos iniciais e, para cada casa, os pulos [por cima de, para]
function prepara(T) {
  const tipo = T.tipo || 'q', casas = [], idx = {}, ini = [];
  T.mapa.forEach((l, r) => [...l].forEach((ch, c) => {
    if (ch === ' ') return;
    idx[r + ',' + c] = casas.length; casas.push([r, c]); ini.push(ch === 'o' ? 1 : 0);
  }));
  const D = tipo === 't' ? [[0, 1], [0, -1], [1, 0], [-1, 0], [1, 1], [-1, -1]] : [[0, 1], [0, -1], [1, 0], [-1, 0]];
  const pulos = casas.map(([r, c]) => D.map(([dr, dc]) => [idx[(r + dr) + ',' + (c + dc)], idx[(r + 2 * dr) + ',' + (c + 2 * dc)]])
    .filter(([a, b]) => a !== undefined && b !== undefined));
  const linhas = T.mapa.length, colunas = Math.max(...T.mapa.map(l => l.length));
  return { ...T, tipo, casas, idx, ini, pulos, linhas, colunas, n: casas.length };
}

// pulos possíveis com os pinos p: [de, por cima de, para]
function jogadas(B, p) {
  const out = [];
  for (let i = 0; i < B.n; i++) if (p[i]) for (const [a, b] of B.pulos[i]) if (p[a] && !p[b]) out.push([i, a, b]);
  return out;
}
const conta = p => p.reduce((s, v) => s + v, 0);
// aplica uma lista de pulos [[de, para], …] a partir dos pinos p; devolve os pinos ou null se algum pulo é inválido
function refaz(B, p, lista) {
  p = p.slice();
  for (const j of lista) {
    if (!Array.isArray(j) || j.length !== 2) return null;
    const [de, para] = j, pl = B.pulos[de] && B.pulos[de].find(([, b]) => b === para);
    if (!pl || !p[de] || !p[pl[0]] || p[para]) return null;
    p[de] = 0; p[pl[0]] = 0; p[para] = 1;
  }
  return p;
}

// procura uma sequência de pulos até sobrar 1 pino. Devolve a lista [[de, para], …], [] se já resolvido,
// null se não há saída e undefined se passou do tempo (ms).
const POT = Array.from({ length: 53 }, (_, i) => 2 ** i);
function resolve(B, p0, ms = 1500) {
  const p = p0.slice(), mortas = new Set(), cam = [], fim = Date.now() + ms;
  let k = 0, chave = 0, cont = 0;
  for (let i = 0; i < B.n; i++) if (p[i]) { chave += POT[i]; k++; }
  if (k <= 1) return k === 1 ? [] : null;
  let tempo = false;
  function busca() {
    if (k === 1) return true;
    if (mortas.has(chave)) return false;
    if ((++cont & 1023) === 0 && Date.now() > fim) { tempo = true; return false; }
    for (let i = 0; i < B.n; i++) if (p[i]) for (const [a, b] of B.pulos[i]) if (p[a] && !p[b]) {
      p[i] = 0; p[a] = 0; p[b] = 1; k--; chave += POT[b] - POT[i] - POT[a]; cam.push([i, b]);
      if (busca()) return true;
      cam.pop(); p[i] = 1; p[a] = 1; p[b] = 0; k++; chave -= POT[b] - POT[i] - POT[a];
      if (tempo) return false;
    }
    mortas.add(chave);
    return false;
  }
  if (busca()) return cam;
  return tempo ? undefined : null;
}

window.RESTAUM = { TABS, prepara, jogadas, conta, refaz, resolve };
})();
