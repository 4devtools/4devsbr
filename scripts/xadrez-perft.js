// Confere o gerador de lances do xadrez (jogos/xadrez/motor.js) com perft: número de posições depois de N lances.
// Uso: node scripts/xadrez-perft.js        (sai com código 1 se algum número não bater)
const X = require('../jogos/xadrez/motor.js');
function perft(pos, d) {
  if (!d) return 1;
  let n = 0;
  for (const m of pos.legal()) { pos.make(m); n += perft(pos, d - 1); pos.unmake(); }
  return n;
}
// [variante, FEN, [perft(1), perft(2), ...]]
const CASOS = [
  ['', X.START, [20, 400, 8902, 197281]],
  ['', 'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1', [48, 2039, 97862]],            // Kiwipete
  ['', '8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1', [14, 191, 2812, 43238]],
  ['', 'r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1', [6, 264, 9467]],
  ['', 'rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8', [44, 1486, 62379]],
  ['960', 'bqnb1rkr/pp3ppp/3ppn2/2p5/5P2/P2P4/NPP1P1PP/BQ1BNRKR w HFhf - 2 9', [21, 528, 12189, 326672]],
  ['960', '2nnrbkr/p1qppppp/8/1ppb4/6PP/3PP3/PPP2P2/BQNNRBKR w HEhe - 1 9', [21, 807, 18002, 667366]],
  ['960', 'b1q1rrkb/pppppppp/3nn3/8/P7/1PPP4/4PPPP/BQNNRKRB w GE - 1 9', [20, 479, 10471, 273318]],
];
let erros = 0;
for (const [v, fen, esp] of CASOS) {
  if (v && !X.VARIANTES) { console.log('(variantes ainda não existem: pulando', fen, ')'); continue; }
  const pos = new X.Pos(fen, v), got = esp.map((_, i) => perft(pos, i + 1));
  const ok = got.every((g, i) => g === esp[i]);
  if (!ok) erros++;
  console.log(ok ? '✓' : '✗', v || 'clássico', fen, got.join(' '), ok ? '' : '(esperado ' + esp.join(' ') + ')');
  if (pos.fen() !== fen) { console.log('  ✗ FEN de volta:', pos.fen()); erros++; }
}
process.exit(erros ? 1 : 0);
