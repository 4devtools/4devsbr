// Problemas de mate do desafio do dia do xadrez (jogos/xadrez/problemas.js).
// Fonte: base pública de problemas do Lichess (https://database.lichess.org/#puzzles, licença CC0). O script lê o
// começo do arquivo (sem baixar tudo), pega problemas de mate em 1, 2 e 3 bem avaliados e confere cada um com o
// solucionador exato do motor: o primeiro lance precisa ser o ÚNICO que dá mate na menor distância.
// Uso: node scripts/xadrez-problemas.js --importar     (baixa, confere e escreve jogos/xadrez/problemas.js)
//      node scripts/xadrez-problemas.js --conferir     (confere jogos/xadrez/problemas.js; sai com 1 se houver erro)
// Precisa do Node 22.15 ou mais novo (zlib com zstd). Atrás de proxy: NODE_USE_ENV_PROXY=1 node scripts/...
const fs = require('fs'), path = require('path'), zlib = require('zlib'), readline = require('readline'), https = require('https');
const X = require('../jogos/xadrez/motor.js');
const ARQ = path.join(__dirname, '../jogos/xadrez/problemas.js');
const URL = 'https://database.lichess.org/lichess_db_puzzle.csv.zst';
const QUANTOS = { 1: 120, 2: 360, 3: 240 };

// confere um problema: o primeiro lance é o único que dá mate em n e a linha termina em mate
function confere(p) {
  const pos = new X.Pos(p.f);
  if (X.mateDist(pos, p.n) !== p.n) return 'não é mate em ' + p.n;
  const ms = X.mateMoves(pos, p.n);
  if (ms.length !== 1 || pos.uci(ms[0]) !== p.s.split(' ')[0]) return 'o primeiro lance não é único';
  for (const u of p.s.split(' ')) { const m = pos.fromUci(u); if (!m) return 'lance inválido ' + u; pos.make(m); }
  return pos.status() === 'mate' ? '' : 'a linha não termina em mate';
}
function mulberry(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

async function importar() {
  const lista = { 1: [], 2: [], 3: [] };
  let lidas = 0, recusados = 0;
  await new Promise((ok, falha) => {
    https.get(URL, res => {
      if (res.statusCode !== 200) return falha(new Error('HTTP ' + res.statusCode + ' (atrás de proxy, rode com NODE_USE_ENV_PROXY=1)'));
      // o arquivo começa com um quadro "pulável" do zstd (0x184D2A5?), que o zlib do Node não aceita: tira antes
      let ini = Buffer.alloc(0), pronto = false;
      const tira = new (require('stream').Transform)({ transform(c, e, cb) {
        if (pronto) return cb(null, c);
        ini = Buffer.concat([ini, c]);
        while (ini.length >= 8 && (ini.readUInt32LE(0) & 0xFFFFFFF0) === 0x184D2A50) {
          const tam = 8 + ini.readUInt32LE(4); if (ini.length < tam) return cb();
          ini = ini.subarray(tam);
        }
        if (ini.length < 8) return cb();
        pronto = true; cb(null, ini);
      } });
      const z = res.pipe(tira).pipe(zlib.createZstdDecompress());
      const rl = readline.createInterface({ input: z });
      const fim = () => { rl.close(); res.destroy(); ok(); };
      rl.on('line', l => {
        lidas++;
        // PuzzleId,FEN,Moves,Rating,RatingDeviation,Popularity,NbPlays,Themes,GameUrl,OpeningTags
        const c = l.split(','), th = (c[7] || '').split(' ');
        const n = th.includes('mateIn1') ? 1 : th.includes('mateIn2') ? 2 : th.includes('mateIn3') ? 3 : 0;
        if (!n || lista[n].length >= QUANTOS[n] || +c[5] < 85 || +c[6] < 300 || +c[3] < 700 || +c[3] > 2100) return;
        // no Lichess, o 1º lance é do adversário; o problema começa depois dele
        const mv = c[2].split(' '), pos = new X.Pos(c[1]), m0 = pos.fromUci(mv[0]);
        if (!m0) return;
        pos.make(m0);
        const p = { f: pos.fen(), n, s: mv.slice(1).join(' '), r: +c[3], id: c[0] };
        if (confere(p)) { recusados++; return; }
        lista[n].push(p);
        if ([1, 2, 3].every(k => lista[k].length >= QUANTOS[k])) fim();
      });
      rl.on('close', ok); z.on('error', e => e.code === 'ERR_STREAM_PREMATURE_CLOSE' ? ok() : falha(e));
    }).on('error', falha);
  });
  // ordem embaralhada (sempre a mesma), alternando a dificuldade ao longo da semana
  const rand = mulberry(2026), emb = a => a.map(p => [rand(), p]).sort((x, y) => x[0] - y[0]).map(x => x[1]);
  const fila = { 1: emb(lista[1]), 2: emb(lista[2]), 3: emb(lista[3]) }, out = [];
  const padrao = [2, 2, 3, 2, 1, 2, 3];
  for (let i = 0; fila[1].length + fila[2].length + fila[3].length; i++)
    out.push(fila[padrao[i % 7]].shift() || fila[2].shift() || fila[3].shift() || fila[1].shift());
  fs.writeFileSync(ARQ, `/* Problemas de mate do desafio do dia (jogos/xadrez). Fonte: base pública do Lichess (database.lichess.org, CC0),
   importados e conferidos por scripts/xadrez-problemas.js. f = posição (FEN, quem joga dá o mate), n = mate em n lances,
   s = solução em UCI (com as respostas do adversário), r = dificuldade no Lichess, id = problema no Lichess.
   O primeiro lance é o único que dá o mate em n. O desafio do dia d (dias desde 2026-01-01) é o item d % tamanho. */
window.XADREZ_PROBLEMAS = [
${out.map(p => '  ' + JSON.stringify(p)).join(',\n')}
];
`);
  console.log(`${lidas} linhas lidas, ${recusados} recusados; ${out.length} problemas (mate em 1: ${lista[1].length}, em 2: ${lista[2].length}, em 3: ${lista[3].length})`);
}
function conferir() {
  global.window = {};
  eval(fs.readFileSync(ARQ, 'utf8'));
  let err = 0;
  window.XADREZ_PROBLEMAS.forEach((p, i) => { const e = confere(p); if (e) { err++; console.log('✗', i, p.f, e); } });
  console.log(`${window.XADREZ_PROBLEMAS.length} problemas, ${err} com erro`);
  process.exit(err ? 1 : 0);
}
if (process.argv[2] === '--importar') importar().catch(e => { console.error(e); process.exit(1); });
else if (process.argv[2] === '--conferir') conferir();
else console.log('Uso: node scripts/xadrez-problemas.js --importar | --conferir');
