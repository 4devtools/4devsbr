/* Xadrez de 4devsbr.com.br/jogos/xadrez: regras completas e motor do computador.
   O mesmo arquivo serve à página (window.Xadrez) e ao Web Worker que pensa pelo computador (onmessage).
   Tabuleiro 0x88: casa = fileira*16 + coluna (fileira 0 = fileira 1 das brancas, coluna 0 = a).
   Peça = tipo | cor (tipo 1 peão, 2 cavalo, 3 bispo, 4 torre, 5 dama, 6 rei; cor 0 brancas, 8 pretas).
   Variantes (Pos.v): '' clássico, '960' (Fischer: roque codificado como rei → torre, "e1h1"), '3x' (três xeques: quem der
   o 3º xeque vence), 'kh' (rei da colina: quem levar o rei a d4, e4, d5 ou e5 vence). */
(function (root) {
'use strict';
const P = 1, N = 2, B = 3, R = 4, Q = 5, K = 6, BLACK = 8;
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const N_DIR = [33, 31, 18, 14, -33, -31, -18, -14], B_DIR = [15, 17, -15, -17], R_DIR = [16, -16, 1, -1],
      K_DIR = [16, -16, 1, -1, 15, 17, -15, -17];
const FEN_CH = { p: P, n: N, b: B, r: R, q: Q, k: K };
const CH = ' pnbrqk';
const SAN_PT = ' PCBTDR', SAN_EN = ' PNBRQK';
const sqName = s => 'abcdefgh'[s & 7] + ((s >> 4) + 1);
const sqParse = t => (t.charCodeAt(0) - 97) + (t.charCodeAt(1) - 49) * 16;
// lance: de | para << 7 | promoção << 14 | marcas << 17
const F_CAP = 1, F_EP = 2, F_CASTLE = 4, F_DOUBLE = 8;
const mFrom = m => m & 127, mTo = m => (m >> 7) & 127, mPromo = m => (m >> 14) & 7, mFlags = m => m >>> 17;
const mk = (f, t, pr, fl) => f | (t << 7) | (pr << 14) | (fl << 17);
// direitos de roque perdidos quando uma casa é tocada
const CASTLE_MASK = new Uint8Array(128).fill(15);
CASTLE_MASK[0x04] = 15 & ~3; CASTLE_MASK[0x00] = 15 & ~2; CASTLE_MASK[0x07] = 15 & ~1;
CASTLE_MASK[0x74] = 15 & ~12; CASTLE_MASK[0x70] = 15 & ~8; CASTLE_MASK[0x77] = 15 & ~4;

/* ---------- Zobrist (dois inteiros de 32 bits; o mesmo sorteio na página e no worker) ---------- */
let seed = 0x9e3779b9;
const rnd = () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return seed | 0; };
const ZP_LO = new Int32Array(16 * 128), ZP_HI = new Int32Array(16 * 128);
for (let i = 0; i < ZP_LO.length; i++) { ZP_LO[i] = rnd(); ZP_HI[i] = rnd(); }
const ZC_LO = new Int32Array(16), ZC_HI = new Int32Array(16), ZE_LO = new Int32Array(8), ZE_HI = new Int32Array(8);
for (let i = 0; i < 16; i++) { ZC_LO[i] = rnd(); ZC_HI[i] = rnd(); }
for (let i = 0; i < 8; i++) { ZE_LO[i] = rnd(); ZE_HI[i] = rnd(); }
const ZS_LO = rnd(), ZS_HI = rnd();
const ZX_LO = new Int32Array(16), ZX_HI = new Int32Array(16);          // xeques dados (três xeques)
for (let i = 0; i < 16; i++) { ZX_LO[i] = rnd(); ZX_HI[i] = rnd(); }
const VARIANTES = ['', '960', '3x', 'kh'];
const CENTRO = [0x33, 0x34, 0x43, 0x44];
const CROOK_STD = [0x07, 0x00, 0x77, 0x70];      // torre de cada direito de roque (1 K, 2 Q, 4 k, 8 q) no clássico

/* ---------- posição ---------- */
class Pos {
  constructor(fen, v) {
    this.v = VARIANTES.includes(v) ? v : '';
    this.b = new Int8Array(128); this.side = 0; this.castle = 0; this.ep = -1; this.half = 0; this.full = 1;
    this.king = [0, 0]; this.lo = 0; this.hi = 0; this.chk = 0;     // chk = xeques dados: brancas + pretas * 4
    this.crook = CROOK_STD.slice(); this.cmask = CASTLE_MASK;
    this.stack = [];            // desfazer: [lance, capturada, roque, ep, half, lo, hi, chk]
    this.hist = [];             // chaves das posições anteriores (repetição)
    this.load(fen || START);
  }
  load(fen) {
    const f = String(fen).trim().split(/\s+/);
    this.b.fill(0);
    let r = 7, c = 0;
    for (const ch of f[0]) {
      if (ch === '/') { r--; c = 0; }
      else if (ch >= '1' && ch <= '8') c += +ch;
      else { const t = FEN_CH[ch.toLowerCase()]; if (!t || r < 0 || c > 7) throw new Error('FEN inválido');
        const s = r * 16 + c; this.b[s] = t | (ch === ch.toLowerCase() ? BLACK : 0); if (t === K) this.king[ch === 'k' ? 1 : 0] = s; c++; }
    }
    this.side = f[1] === 'b' ? 1 : 0;
    this.castle = 0; this.crook = CROOK_STD.slice(); this.cmask = CASTLE_MASK; this.chk = 0;
    if (this.v === '960') {
      // KQkq = torre mais de fora; letras A-H (Shredder) = coluna da torre
      for (const ch of f[2] || '-') {
        if (ch === '-') continue;
        const c = ch === ch.toLowerCase() ? 1 : 0, base = c ? 0x70 : 0, kf = this.king[c] & 7, rook = R | (c ? BLACK : 0);
        let file = -1;
        if ('Kk'.includes(ch)) { for (let x = 7; x > kf; x--) if (this.b[base + x] === rook) { file = x; break; } }
        else if ('Qq'.includes(ch)) { for (let x = 0; x < kf; x++) if (this.b[base + x] === rook) { file = x; break; } }
        else file = ch.toLowerCase().charCodeAt(0) - 97;
        if (file < 0 || file > 7 || this.b[base + file] !== rook) continue;
        const bit = (file > kf ? 1 : 2) << (c * 2);
        this.castle |= bit; this.crook[c * 2 + (file > kf ? 0 : 1)] = base + file;
      }
      const cm = new Uint8Array(128).fill(15);
      for (let c = 0; c < 2; c++) {
        if (!(this.castle & (3 << (c * 2)))) continue;
        cm[this.king[c]] &= ~(3 << (c * 2));
        for (let k = 0; k < 2; k++) if (this.castle & ((1 << k) << (c * 2))) cm[this.crook[c * 2 + k]] &= ~((1 << k) << (c * 2));
      }
      this.cmask = cm;
    } else for (const ch of f[2] || '-') this.castle |= ({ K: 1, Q: 2, k: 4, q: 8 }[ch] || 0);
    if (this.v === '3x' && f[6] && /^\+\d\+\d$/.test(f[6])) this.chk = Math.min(3, +f[6][1]) + Math.min(3, +f[6][3]) * 4;
    this.ep = f[3] && f[3] !== '-' ? sqParse(f[3]) : -1;
    this.half = +(f[4] || 0); this.full = +(f[5] || 1);
    this.stack = []; this.hist = [];
    this.rehash();
  }
  rehash() {
    let lo = 0, hi = 0;
    for (let s = 0; s < 128; s++) if (!(s & 0x88) && this.b[s]) { lo ^= ZP_LO[this.b[s] * 128 + s]; hi ^= ZP_HI[this.b[s] * 128 + s]; }
    lo ^= ZC_LO[this.castle]; hi ^= ZC_HI[this.castle];
    if (this.ep >= 0) { lo ^= ZE_LO[this.ep & 7]; hi ^= ZE_HI[this.ep & 7]; }
    if (this.side) { lo ^= ZS_LO; hi ^= ZS_HI; }
    if (this.chk) { lo ^= ZX_LO[this.chk]; hi ^= ZX_HI[this.chk]; }
    this.lo = lo; this.hi = hi;
  }
  key() { return (this.lo >>> 0).toString(36) + '.' + (this.hi >>> 0).toString(36); }
  fen() {
    let out = '';
    for (let r = 7; r >= 0; r--) {
      let e = 0;
      for (let c = 0; c < 8; c++) {
        const p = this.b[r * 16 + c];
        if (!p) { e++; continue; }
        if (e) { out += e; e = 0; }
        const ch = CH[p & 7]; out += p & BLACK ? ch : ch.toUpperCase();
      }
      if (e) out += e;
      if (r) out += '/';
    }
    let cs = '';
    if (this.v === '960') [0, 1, 2, 3].forEach(i => { if (this.castle & (1 << i)) { const l = 'abcdefgh'[this.crook[i] & 7]; cs += i < 2 ? l.toUpperCase() : l; } });
    else { if (this.castle & 1) cs += 'K'; if (this.castle & 2) cs += 'Q'; if (this.castle & 4) cs += 'k'; if (this.castle & 8) cs += 'q'; }
    return `${out} ${this.side ? 'b' : 'w'} ${cs || '-'} ${this.ep >= 0 ? sqName(this.ep) : '-'} ${this.half} ${this.full}` +
      (this.v === '3x' ? ` +${this.chk & 3}+${this.chk >> 2}` : '');
  }
  // a casa s é atacada pela cor `by` (0/1)?
  attacked(s, by) {
    const b = this.b, col = by ? BLACK : 0;
    // peões
    const pd = by ? 16 : -16;   // de onde viria o peão atacante
    let t = s + pd - 1; if (!(t & 0x88) && b[t] === (P | col)) return true;
    t = s + pd + 1; if (!(t & 0x88) && b[t] === (P | col)) return true;
    for (let i = 0; i < 8; i++) { t = s + N_DIR[i]; if (!(t & 0x88) && b[t] === (N | col)) return true; }
    for (let i = 0; i < 8; i++) { t = s + K_DIR[i]; if (!(t & 0x88) && b[t] === (K | col)) return true; }
    for (let i = 0; i < 4; i++) {
      const d = B_DIR[i]; t = s + d;
      while (!(t & 0x88)) { const p = b[t]; if (p) { if (p === (B | col) || p === (Q | col)) return true; break; } t += d; }
    }
    for (let i = 0; i < 4; i++) {
      const d = R_DIR[i]; t = s + d;
      while (!(t & 0x88)) { const p = b[t]; if (p) { if (p === (R | col) || p === (Q | col)) return true; break; } t += d; }
    }
    return false;
  }
  inCheck(side = this.side) { return this.attacked(this.king[side], 1 - side); }
  // lances pseudo-legais em out (Int32Array) a partir de n; capsOnly = só capturas e promoções (busca de capturas)
  gen(out, n, capsOnly) {
    const b = this.b, us = this.side, col = us ? BLACK : 0, them = us ? 0 : BLACK;
    const fwd = us ? -16 : 16, startR = us ? 6 : 1, promoR = us ? 0 : 7;
    for (let s = 0; s < 128; s++) {
      if (s & 0x88) { s += 7; continue; }
      const p = b[s];
      if (!p || (p & BLACK) !== col) continue;
      const t = p & 7;
      if (t === P) {
        const one = s + fwd;
        if (!(one & 0x88) && !b[one]) {
          if ((one >> 4) === promoR) { out[n++] = mk(s, one, Q, 0); out[n++] = mk(s, one, N, 0); out[n++] = mk(s, one, R, 0); out[n++] = mk(s, one, B, 0); }
          else if (!capsOnly) {
            out[n++] = mk(s, one, 0, 0);
            const two = one + fwd;
            if ((s >> 4) === startR && !b[two]) out[n++] = mk(s, two, 0, F_DOUBLE);
          }
        }
        for (const dx of [-1, 1]) {
          const c = s + fwd + dx;
          if (c & 0x88) continue;
          const q = b[c];
          if (q && (q & BLACK) === them) {
            if ((c >> 4) === promoR) { out[n++] = mk(s, c, Q, F_CAP); out[n++] = mk(s, c, N, F_CAP); out[n++] = mk(s, c, R, F_CAP); out[n++] = mk(s, c, B, F_CAP); }
            else out[n++] = mk(s, c, 0, F_CAP);
          } else if (c === this.ep) out[n++] = mk(s, c, 0, F_CAP | F_EP);
        }
      } else if (t === N || t === K) {
        const dirs = t === N ? N_DIR : K_DIR;
        for (let i = 0; i < 8; i++) {
          const c = s + dirs[i];
          if (c & 0x88) continue;
          const q = b[c];
          if (!q) { if (!capsOnly) out[n++] = mk(s, c, 0, 0); }
          else if ((q & BLACK) === them) out[n++] = mk(s, c, 0, F_CAP);
        }
        if (t === K && !capsOnly && (this.castle & (us ? 12 : 3))) n = this.genCastle(out, n, s, us, col);
      } else {
        const dirs = t === B ? B_DIR : t === R ? R_DIR : K_DIR, nd = t === Q ? 8 : 4;
        for (let i = 0; i < nd; i++) {
          const d = dirs[i];
          let c = s + d;
          while (!(c & 0x88)) {
            const q = b[c];
            if (!q) { if (!capsOnly) out[n++] = mk(s, c, 0, 0); }
            else { if ((q & BLACK) === them) out[n++] = mk(s, c, 0, F_CAP); break; }
            c += d;
          }
        }
      }
    }
    return n;
  }
  // roque (clássico e 960): as casas entre rei, torre e os destinos dos dois vazias; o rei não passa por casa atacada
  genCastle(out, n, s, us, col) {
    const b = this.b, base = us ? 0x70 : 0;
    for (let k = 0; k < 2; k++) {
      if (!(this.castle & ((1 << k) << (us * 2)))) continue;
      const rs = this.crook[us * 2 + k], kd = base + (k ? 2 : 6), rd = base + (k ? 3 : 5);
      if (b[rs] !== (R | col)) continue;
      const lo = Math.min(s, rs, kd, rd), hi = Math.max(s, rs, kd, rd);
      let ok = true;
      for (let x = lo; x <= hi && ok; x++) if (x !== s && x !== rs && b[x]) ok = false;
      for (let x = Math.min(s, kd); x <= Math.max(s, kd) && ok; x++) if (this.attacked(x, 1 - us)) ok = false;
      if (ok) out[n++] = mk(s, this.v === '960' ? rs : kd, 0, F_CASTLE);
    }
    return n;
  }
  // roque: [casa da torre, destino do rei, destino da torre]
  castleSq(f, t) {
    const base = f & 0x70;
    if (this.v === '960') return t > f ? [t, base + 6, base + 5] : [t, base + 2, base + 3];
    return t > f ? [base + 7, base + 6, base + 5] : [base, base + 2, base + 3];
  }
  make(m) {
    const b = this.b, f = mFrom(m), t = mTo(m), fl = mFlags(m), pr = mPromo(m), p = b[f], us = this.side;
    if (fl & F_CASTLE) return this.makeCastle(m, f, t, p, us);
    let capSq = t;
    if (fl & F_EP) capSq = t + (us ? 16 : -16);
    const cap = b[capSq];
    this.stack.push(m, cap, this.castle, this.ep, this.half, this.lo, this.hi, this.chk);
    this.hist.push(this.lo, this.hi);
    let lo = this.lo, hi = this.hi;
    if (cap) { b[capSq] = 0; lo ^= ZP_LO[cap * 128 + capSq]; hi ^= ZP_HI[cap * 128 + capSq]; }
    b[f] = 0; lo ^= ZP_LO[p * 128 + f]; hi ^= ZP_HI[p * 128 + f];
    const np = pr ? (pr | (p & BLACK)) : p;
    b[t] = np; lo ^= ZP_LO[np * 128 + t]; hi ^= ZP_HI[np * 128 + t];
    if ((p & 7) === K) this.king[us] = t;
    if (this.ep >= 0) { lo ^= ZE_LO[this.ep & 7]; hi ^= ZE_HI[this.ep & 7]; }
    this.ep = fl & F_DOUBLE ? (f + t) >> 1 : -1;
    if (this.ep >= 0) { lo ^= ZE_LO[this.ep & 7]; hi ^= ZE_HI[this.ep & 7]; }
    const nc = this.castle & this.cmask[f] & this.cmask[t];
    if (nc !== this.castle) { lo ^= ZC_LO[this.castle] ^ ZC_LO[nc]; hi ^= ZC_HI[this.castle] ^ ZC_HI[nc]; this.castle = nc; }
    this.half = cap || (p & 7) === P ? 0 : this.half + 1;
    this.finish(us, lo, hi);
  }
  // fim do lance: passa a vez e, nos três xeques, conta o xeque dado
  finish(us, lo, hi) {
    if (us) this.full++;
    this.side = 1 - us; lo ^= ZS_LO; hi ^= ZS_HI;
    if (this.v === '3x' && this.inCheck()) {
      const nc = this.chk + (us ? 4 : 1);
      if (this.chk) { lo ^= ZX_LO[this.chk]; hi ^= ZX_HI[this.chk]; }
      lo ^= ZX_LO[nc]; hi ^= ZX_HI[nc]; this.chk = nc;
    }
    this.lo = lo; this.hi = hi;
  }
  makeCastle(m, f, t, p, us) {
    const b = this.b, [rs, kd, rd] = this.castleSq(f, t), rk = b[rs];
    this.stack.push(m, 0, this.castle, this.ep, this.half, this.lo, this.hi, this.chk);
    this.hist.push(this.lo, this.hi);
    let lo = this.lo, hi = this.hi;
    b[f] = 0; b[rs] = 0; b[kd] = p; b[rd] = rk;
    lo ^= ZP_LO[p * 128 + f] ^ ZP_LO[p * 128 + kd] ^ ZP_LO[rk * 128 + rs] ^ ZP_LO[rk * 128 + rd];
    hi ^= ZP_HI[p * 128 + f] ^ ZP_HI[p * 128 + kd] ^ ZP_HI[rk * 128 + rs] ^ ZP_HI[rk * 128 + rd];
    this.king[us] = kd;
    if (this.ep >= 0) { lo ^= ZE_LO[this.ep & 7]; hi ^= ZE_HI[this.ep & 7]; this.ep = -1; }
    const nc = this.castle & ~(3 << (us * 2));
    if (nc !== this.castle) { lo ^= ZC_LO[this.castle] ^ ZC_LO[nc]; hi ^= ZC_HI[this.castle] ^ ZC_HI[nc]; this.castle = nc; }
    this.half++;
    this.finish(us, lo, hi);
  }
  unmake() {
    const s = this.stack, b = this.b;
    const chk = s.pop(), hi = s.pop(), lo = s.pop(), half = s.pop(), ep = s.pop(), castle = s.pop(), cap = s.pop(), m = s.pop();
    this.hist.length -= 2;
    const f = mFrom(m), t = mTo(m), fl = mFlags(m), pr = mPromo(m);
    this.side = 1 - this.side;
    const us = this.side;
    this.chk = chk;
    if (fl & F_CASTLE) {
      const [rs, kd, rd] = this.castleSq(f, t), kp = b[kd], rk = b[rd];
      b[kd] = 0; b[rd] = 0; b[f] = kp; b[rs] = rk; this.king[us] = f;
      if (us) this.full--;
      this.castle = castle; this.ep = ep; this.half = half; this.lo = lo; this.hi = hi;
      return;
    }
    let p = b[t];
    if (pr) p = P | (p & BLACK);
    b[f] = p; b[t] = 0;
    if (fl & F_EP) b[t + (us ? 16 : -16)] = cap; else b[t] = cap;
    if ((p & 7) === K) this.king[us] = f;
    if (us) this.full--;
    this.castle = castle; this.ep = ep; this.half = half; this.lo = lo; this.hi = hi;
  }
  // lance nulo (busca): só passa a vez
  makeNull() {
    this.stack.push(0, 0, this.castle, this.ep, this.half, this.lo, this.hi, this.chk);
    this.hist.push(this.lo, this.hi);
    if (this.ep >= 0) { this.lo ^= ZE_LO[this.ep & 7]; this.hi ^= ZE_HI[this.ep & 7]; this.ep = -1; }
    this.side = 1 - this.side; this.lo ^= ZS_LO; this.hi ^= ZS_HI; this.half++;
  }
  unmakeNull() {
    const s = this.stack;
    s.pop(); this.hi = s.pop(); this.lo = s.pop(); this.half = s.pop(); this.ep = s.pop(); this.castle = s.pop(); s.pop(); s.pop();
    this.hist.length -= 2; this.side = 1 - this.side;
  }
  legal() {
    const buf = new Int32Array(256), n = this.gen(buf, 0, false), out = [];
    for (let i = 0; i < n; i++) { const m = buf[i]; this.make(m); if (!this.inCheck(1 - this.side)) out.push(m); this.unmake(); }
    return out;
  }
  // quantas vezes a posição atual já apareceu (desde o último lance irreversível)
  reps() {
    let n = 0;
    const h = this.hist, stop = Math.max(0, h.length - this.half * 2);
    for (let i = h.length - 4; i >= stop; i -= 4) if (h[i] === this.lo && h[i + 1] === this.hi) n++;
    return n;
  }
  insufficient() {
    let minors = 0, bishops = [0, 0, 0, 0], other = 0;
    for (let s = 0; s < 128; s++) {
      if (s & 0x88) { s += 7; continue; }
      const p = this.b[s]; if (!p) continue;
      const t = p & 7;
      if (t === K) continue;
      if (t === N) minors++;
      else if (t === B) { minors++; bishops[((s >> 4) + (s & 7)) & 1]++; }
      else other++;
    }
    if (other) return false;
    if (minors <= 1) return true;
    const nb = bishops[0] + bishops[1];
    return nb === minors && (bishops[0] === 0 || bishops[1] === 0);   // só bispos, todos da mesma cor de casa
  }
  uci(m) { const pr = mPromo(m); return sqName(mFrom(m)) + sqName(mTo(m)) + (pr ? CH[pr] : ''); }
  // notação algébrica (pt: R D T B C; en: K Q R B N)
  san(m, lang) {
    const L = lang === 'en' ? SAN_EN : SAN_PT, f = mFrom(m), t = mTo(m), fl = mFlags(m), p = this.b[f] & 7;
    let s;
    if (fl & F_CASTLE) s = t > f ? 'O-O' : 'O-O-O';
    else {
      s = '';
      if (p === P) { if (fl & F_CAP) s = 'abcdefgh'[f & 7]; }
      else {
        s = L[p];
        const same = this.legal().filter(x => x !== m && mTo(x) === t && (this.b[mFrom(x)] & 7) === p);
        if (same.length) {
          const fileU = !same.some(x => (mFrom(x) & 7) === (f & 7)), rankU = !same.some(x => (mFrom(x) >> 4) === (f >> 4));
          s += fileU ? 'abcdefgh'[f & 7] : rankU ? (f >> 4) + 1 : sqName(f);
        }
      }
      if (fl & F_CAP) s += 'x';
      s += sqName(t);
      if (mPromo(m)) s += '=' + L[mPromo(m)];
    }
    this.make(m);
    if (this.inCheck()) s += this.legal().length ? '+' : '#';
    this.unmake();
    return s;
  }
  fromUci(u) { return this.legal().find(m => this.uci(m) === u) || 0; }
  // a variante já deu a vitória a quem acabou de jogar? (três xeques ou rei no centro)
  vwin() {
    if (this.v === '3x') return (this.side ? this.chk & 3 : this.chk >> 2) >= 3;
    if (this.v === 'kh') return CENTRO.includes(this.king[1 - this.side]);
    return false;
  }
  // situação: '' em jogo, 'mate', 'afogamento', 'material', 'cinquenta', 'repeticao', 'tresxeques', 'colina'
  status() {
    if (this.vwin()) return this.v === '3x' ? 'tresxeques' : 'colina';
    if (!this.legal().length) return this.inCheck() ? 'mate' : 'afogamento';
    if (this.v !== 'kh' && this.insufficient()) return 'material';
    if (this.half >= 100) return 'cinquenta';
    if (this.reps() >= 2) return 'repeticao';
    return '';
  }
  piece(name) { const p = this.b[sqParse(name)]; return p ? (p & BLACK ? CH[p & 7] : CH[p & 7].toUpperCase()) : ''; }
}
// recria a partida: posição inicial + lances em UCI (para a repetição valer)
function replay(fen, moves, v) {
  const pos = new Pos(fen, v);
  for (const u of moves || []) { const m = pos.fromUci(u); if (!m) throw new Error('lance inválido: ' + u); pos.make(m); }
  return pos;
}

/* ---------- avaliação ---------- */
// tabelas por casa (de a8 a h1, visão das brancas) - meio-jogo e final
const T = {
  [P]: [[0,0,0,0,0,0,0,0, 50,50,50,50,50,50,50,50, 10,10,20,30,30,20,10,10, 5,5,10,25,25,10,5,5, 0,0,0,20,20,0,0,0, 5,-5,-10,0,0,-10,-5,5, 5,10,10,-20,-20,10,10,5, 0,0,0,0,0,0,0,0],
        [0,0,0,0,0,0,0,0, 80,80,80,80,80,80,80,80, 50,50,50,50,50,50,50,50, 30,30,30,30,30,30,30,30, 20,20,20,20,20,20,20,20, 10,10,10,10,10,10,10,10, 5,5,5,5,5,5,5,5, 0,0,0,0,0,0,0,0]],
  [N]: [[-50,-40,-30,-30,-30,-30,-40,-50, -40,-20,0,0,0,0,-20,-40, -30,0,10,15,15,10,0,-30, -30,5,15,20,20,15,5,-30, -30,0,15,20,20,15,0,-30, -30,5,10,15,15,10,5,-30, -40,-20,0,5,5,0,-20,-40, -50,-40,-30,-30,-30,-30,-40,-50]],
  [B]: [[-20,-10,-10,-10,-10,-10,-10,-20, -10,0,0,0,0,0,0,-10, -10,0,5,10,10,5,0,-10, -10,5,5,10,10,5,5,-10, -10,0,10,10,10,10,0,-10, -10,10,10,10,10,10,10,-10, -10,5,0,0,0,0,5,-10, -20,-10,-10,-10,-10,-10,-10,-20]],
  [R]: [[0,0,0,0,0,0,0,0, 5,10,10,10,10,10,10,5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, 0,0,0,5,5,0,0,0],
        [0,0,0,0,0,0,0,0, 0,0,0,0,0,0,0,0, 0,0,0,0,0,0,0,0, 0,0,0,0,0,0,0,0, 0,0,0,0,0,0,0,0, 0,0,0,0,0,0,0,0, 0,0,0,0,0,0,0,0, 0,0,0,0,0,0,0,0]],
  [Q]: [[-20,-10,-10,-5,-5,-10,-10,-20, -10,0,0,0,0,0,0,-10, -10,0,5,5,5,5,0,-10, -5,0,5,5,5,5,0,-5, 0,0,5,5,5,5,0,-5, -10,5,5,5,5,5,0,-10, -10,0,5,0,0,0,0,-10, -20,-10,-10,-5,-5,-10,-10,-20]],
  [K]: [[-30,-40,-40,-50,-50,-40,-40,-30, -30,-40,-40,-50,-50,-40,-40,-30, -30,-40,-40,-50,-50,-40,-40,-30, -30,-40,-40,-50,-50,-40,-40,-30, -20,-30,-30,-40,-40,-30,-30,-20, -10,-20,-20,-20,-20,-20,-20,-10, 20,20,0,0,0,0,20,20, 20,30,10,0,0,10,30,20],
        [-50,-40,-30,-20,-20,-30,-40,-50, -30,-20,-10,0,0,-10,-20,-30, -30,-10,20,30,30,20,-10,-30, -30,-10,30,40,40,30,-10,-30, -30,-10,30,40,40,30,-10,-30, -30,-10,20,30,30,20,-10,-30, -30,-30,0,0,0,0,-30,-30, -50,-30,-30,-30,-30,-30,-30,-50]]
};
const VAL_MG = [0, 82, 337, 365, 477, 1025, 0], VAL_EG = [0, 94, 281, 297, 512, 936, 0];
const PHASE = [0, 0, 1, 1, 2, 4, 0];
const SEE_VAL = [0, 100, 320, 330, 500, 900, 20000];
// PST_MG[peça][casa] já com o material, do ponto de vista das brancas (pretas com sinal trocado)
const PST_MG = [], PST_EG = [];
for (let pc = 0; pc < 16; pc++) { PST_MG.push(new Int16Array(128)); PST_EG.push(new Int16Array(128)); }
for (let t = 1; t <= 6; t++) for (let s = 0; s < 128; s++) {
  if (s & 0x88) continue;
  const r = s >> 4, c = s & 7, iw = (7 - r) * 8 + c, ib = r * 8 + c;
  const mg = T[t][0], eg = T[t][1] || T[t][0];
  PST_MG[t][s] = VAL_MG[t] + mg[iw]; PST_EG[t][s] = VAL_EG[t] + eg[iw];
  PST_MG[t | BLACK][s] = -(VAL_MG[t] + mg[ib]); PST_EG[t | BLACK][s] = -(VAL_EG[t] + eg[ib]);
}
const PASSED = [0, 5, 10, 20, 35, 60, 100, 0];
const CHK_BONUS = [0, 70, 250, 0];
const pawnFiles = [new Int8Array(10), new Int8Array(10)], pawnMin = [new Int8Array(10), new Int8Array(10)], pawnMax = [new Int8Array(10), new Int8Array(10)];
// avaliação do ponto de vista de quem joga (centipeões)
function evaluate(pos) {
  const b = pos.b;
  let mg = 0, eg = 0, phase = 0;
  const bish = [0, 0], nonPawn = [0, 0];
  for (let c = 0; c < 2; c++) { pawnFiles[c].fill(0); pawnMin[c].fill(9); pawnMax[c].fill(-1); }
  for (let s = 0; s < 128; s++) {
    if (s & 0x88) { s += 7; continue; }
    const p = b[s]; if (!p) continue;
    mg += PST_MG[p][s]; eg += PST_EG[p][s];
    const t = p & 7, c = p >> 3;
    phase += PHASE[t];
    if (t === P) { const f = (s & 7) + 1, r = s >> 4; pawnFiles[c][f]++; if (r < pawnMin[c][f]) pawnMin[c][f] = r; if (r > pawnMax[c][f]) pawnMax[c][f] = r; }
    else if (t !== K) { nonPawn[c] += SEE_VAL[t]; if (t === B) bish[c]++; }
  }
  // estrutura de peões e torres
  for (let s = 0; s < 128; s++) {
    if (s & 0x88) { s += 7; continue; }
    const p = b[s]; if (!p) continue;
    const t = p & 7, c = p >> 3, sg = c ? -1 : 1, f = (s & 7) + 1, r = s >> 4;
    if (t === P) {
      const o = 1 - c, pf = pawnFiles[c];
      if (!pf[f - 1] && !pf[f + 1]) { mg -= sg * 10; eg -= sg * 15; }            // isolado
      // passado: nenhum peão adversário à frente na mesma coluna ou nas vizinhas
      let passed = true;
      for (let ff = f - 1; ff <= f + 1 && passed; ff++) {
        if (!pawnFiles[o][ff]) continue;
        if (c === 0 ? pawnMax[o][ff] > r : pawnMin[o][ff] < r) passed = false;
      }
      if (passed) { const adv = c === 0 ? r : 7 - r; mg += sg * PASSED[adv] / 2; eg += sg * PASSED[adv]; }
    } else if (t === R) {
      if (!pawnFiles[c][f]) { const open = !pawnFiles[1 - c][f]; mg += sg * (open ? 20 : 10); eg += sg * (open ? 10 : 5); }
    }
  }
  for (let c = 0; c < 2; c++) {
    const sg = c ? -1 : 1;
    for (let f = 1; f <= 8; f++) if (pawnFiles[c][f] > 1) { mg -= sg * 10 * (pawnFiles[c][f] - 1); eg -= sg * 20 * (pawnFiles[c][f] - 1); }
    if (bish[c] >= 2) { mg += sg * 30; eg += sg * 45; }
  }
  if (phase > 24) phase = 24;
  let sc = (mg * phase + eg * (24 - phase)) / 24;
  // final: empurrar o rei sozinho para a borda e aproximar o próprio rei (para dar mate com dama ou torre)
  for (let c = 0; c < 2; c++) {
    const o = 1 - c;
    if (nonPawn[o] === 0 && !pawnFiles[o].some(x => x) && nonPawn[c] >= 500) {
      const ek = pos.king[o], mk2 = pos.king[c];
      const er = ek >> 4, ec = ek & 7;
      const edge = Math.max(3 - er, er - 4) + Math.max(3 - ec, ec - 4);
      const dist = Math.abs(er - (mk2 >> 4)) + Math.abs(ec - (mk2 & 7));
      sc += (c ? -1 : 1) * (edge * 20 + (14 - dist) * 6 + 200);
    }
  }
  // variantes: xeques já dados; rei perto do centro
  if (pos.v === '3x') sc += CHK_BONUS[pos.chk & 3] - CHK_BONUS[pos.chk >> 2];
  else if (pos.v === 'kh') for (let c = 0; c < 2; c++) {
    const k = pos.king[c], d = Math.max(Math.abs((k >> 4) - 3.5), Math.abs((k & 7) - 3.5)) - 0.5;
    sc += (c ? -1 : 1) * (3 - d) * 40;
  }
  sc = sc | 0;
  return (pos.side ? -sc : sc) + 10;
}

/* ---------- busca ---------- */
const MATE = 30000, INF = 32000;
const TT_BITS = 19, TT_SIZE = 1 << TT_BITS, TT_MASK = TT_SIZE - 1;
let TT = null;
function ttInit() {
  if (TT) return;
  TT = { lo: new Int32Array(TT_SIZE), hi: new Int32Array(TT_SIZE), move: new Int32Array(TT_SIZE), score: new Int16Array(TT_SIZE),
         depth: new Int8Array(TT_SIZE), flag: new Uint8Array(TT_SIZE) };
}
const EXACT = 1, LOWER = 2, UPPER = 3;
const MAX_PLY = 64;
class Search {
  constructor(pos) {
    ttInit();
    this.pos = pos; this.nodes = 0; this.stop = false; this.deadline = 0; this.exclude = 0;
    this.moves = []; this.scores = [];
    for (let i = 0; i < MAX_PLY + 8; i++) { this.moves.push(new Int32Array(256)); this.scores.push(new Int32Array(256)); }
    this.killers = new Int32Array((MAX_PLY + 8) * 2);
    this.history = new Int32Array(16 * 128);
  }
  timeUp() { if ((++this.nodes & 2047) === 0 && Date.now() > this.deadline) this.stop = true; return this.stop; }
  order(n, moves, scores, ttMove, ply) {
    const b = this.pos.b;
    for (let i = 0; i < n; i++) {
      const m = moves[i];
      if (m === ttMove) { scores[i] = 1 << 30; continue; }
      const fl = mFlags(m);
      if (fl & F_CAP) { const v = fl & F_EP ? P : b[mTo(m)] & 7; scores[i] = (1 << 28) + v * 16 - (b[mFrom(m)] & 7); }
      else if (mPromo(m)) scores[i] = (1 << 27) + mPromo(m);
      else if (m === this.killers[ply * 2]) scores[i] = 1 << 26;
      else if (m === this.killers[ply * 2 + 1]) scores[i] = (1 << 26) - 1;
      else scores[i] = this.history[b[mFrom(m)] * 128 + mTo(m)];
    }
  }
  pick(i, n, moves, scores) {
    let bi = i;
    for (let j = i + 1; j < n; j++) if (scores[j] > scores[bi]) bi = j;
    if (bi !== i) { let t = moves[i]; moves[i] = moves[bi]; moves[bi] = t; t = scores[i]; scores[i] = scores[bi]; scores[bi] = t; }
    return moves[i];
  }
  quiesce(alpha, beta, ply) {
    if (this.timeUp()) return 0;
    const pos = this.pos;
    if (pos.v && pos.vwin()) return -MATE + ply;
    const stand = evaluate(pos);
    if (ply >= MAX_PLY) return stand;
    if (stand >= beta) return stand;
    if (stand > alpha) alpha = stand;
    const moves = this.moves[ply], scores = this.scores[ply];
    const n = pos.gen(moves, 0, true);
    this.order(n, moves, scores, 0, ply);
    let best = stand;
    for (let i = 0; i < n; i++) {
      const m = this.pick(i, n, moves, scores);
      // poda delta: nem ganhando a peça chega perto de alpha
      if (!mPromo(m)) { const v = mFlags(m) & F_EP ? 100 : SEE_VAL[pos.b[mTo(m)] & 7]; if (stand + v + 200 < alpha) continue; }
      pos.make(m);
      if (pos.inCheck(1 - pos.side)) { pos.unmake(); continue; }
      const sc = -this.quiesce(-beta, -alpha, ply + 1);
      pos.unmake();
      if (this.stop) return 0;
      if (sc > best) best = sc;
      if (sc > alpha) { alpha = sc; if (sc >= beta) break; }
    }
    return best;
  }
  negamax(depth, alpha, beta, ply, nullOk) {
    const pos = this.pos;
    if (ply && pos.v && pos.vwin()) return -MATE + ply;
    if (ply && (pos.half >= 100 || pos.reps() >= 1 || (pos.v !== 'kh' && pos.insufficient()))) return 0;
    const inCheck = pos.inCheck();
    if (inCheck) depth++;
    if (depth <= 0) return this.quiesce(alpha, beta, ply);
    if (this.timeUp()) return 0;
    if (ply >= MAX_PLY) return evaluate(pos);
    // mate à distância
    alpha = Math.max(alpha, -MATE + ply); beta = Math.min(beta, MATE - ply - 1);
    if (alpha >= beta) return alpha;
    const pv = beta - alpha > 1;
    const ti = pos.lo & TT_MASK;
    let ttMove = 0;
    if (TT.lo[ti] === pos.lo && TT.hi[ti] === pos.hi) {
      ttMove = TT.move[ti];
      if (!pv && ply && TT.depth[ti] >= depth) {
        let s = TT.score[ti];
        if (s > MATE - 200) s -= ply; else if (s < -MATE + 200) s += ply;
        const f = TT.flag[ti];
        if (f === EXACT || (f === LOWER && s >= beta) || (f === UPPER && s <= alpha)) return s;
      }
    }
    const us = pos.side;
    if (!pv && !inCheck) {
      const ev = evaluate(pos);
      // poda pela margem (razoável em profundidade baixa)
      if (depth <= 3 && ev - 120 * depth >= beta && Math.abs(beta) < MATE - 200) return ev;
      // lance nulo
      if (nullOk && depth >= 3 && ev >= beta && this.hasPieces(us)) {
        pos.makeNull();
        const sc = -this.negamax(depth - 1 - (depth > 6 ? 3 : 2), -beta, -beta + 1, ply + 1, false);
        pos.unmakeNull();
        if (this.stop) return 0;
        if (sc >= beta && sc < MATE - 200) return beta;
      }
    }
    const moves = this.moves[ply], scores = this.scores[ply];
    const n = pos.gen(moves, 0, false);
    this.order(n, moves, scores, ttMove, ply);
    let best = -INF, bestMove = 0, legal = 0, a0 = alpha;
    for (let i = 0; i < n; i++) {
      const m = this.pick(i, n, moves, scores);
      if (!ply && m === this.exclude) continue;
      pos.make(m);
      if (pos.inCheck(us)) { pos.unmake(); continue; }
      legal++;
      const quiet = !(mFlags(m) & F_CAP) && !mPromo(m);
      let sc;
      if (legal === 1) sc = -this.negamax(depth - 1, -beta, -alpha, ply + 1, true);
      else {
        // redução para lances tranquilos tardios
        let red = 0;
        if (depth >= 3 && quiet && legal > 3 && !inCheck && m !== this.killers[ply * 2] && !pos.inCheck()) red = legal > 8 ? 2 : 1;
        sc = -this.negamax(depth - 1 - red, -alpha - 1, -alpha, ply + 1, true);
        if (sc > alpha && (red || sc < beta)) sc = -this.negamax(depth - 1, -beta, -alpha, ply + 1, true);
      }
      pos.unmake();
      if (this.stop) return 0;
      if (sc > best) { best = sc; bestMove = m; }
      if (sc > alpha) {
        alpha = sc;
        if (ply === 0) this.rootBest = m;
        if (sc >= beta) {
          if (quiet) {
            if (this.killers[ply * 2] !== m) { this.killers[ply * 2 + 1] = this.killers[ply * 2]; this.killers[ply * 2] = m; }
            this.history[pos.b[mFrom(m)] * 128 + mTo(m)] += depth * depth;
          }
          break;
        }
      }
    }
    if (!legal) return !ply && this.exclude ? -INF : inCheck ? -MATE + ply : 0;
    if (!ply && this.exclude) return best;           // busca sem um lance: não guarda na tabela
    let ts = best;
    if (ts > MATE - 200) ts += ply; else if (ts < -MATE + 200) ts -= ply;
    TT.lo[ti] = pos.lo; TT.hi[ti] = pos.hi; TT.move[ti] = bestMove; TT.score[ti] = ts; TT.depth[ti] = depth;
    TT.flag[ti] = best >= beta ? LOWER : best > a0 ? EXACT : UPPER;
    return best;
  }
  hasPieces(side) {
    const b = this.pos.b, col = side ? BLACK : 0;
    for (let s = 0; s < 128; s++) { if (s & 0x88) { s += 7; continue; } const p = b[s]; if (p && (p & BLACK) === col && (p & 7) !== P && (p & 7) !== K) return true; }
    return false;
  }
  // aprofundamento progressivo: devolve { move, score, depth }
  run(maxDepth, ms) {
    this.deadline = Date.now() + ms; this.stop = false; this.nodes = 0;
    let best = 0, score = 0, depth = 0;
    for (let d = 1; d <= maxDepth; d++) {
      this.rootBest = 0;
      let alpha = -INF, beta = INF;
      if (d >= 4) { alpha = score - 40; beta = score + 40; }
      let sc = this.negamax(d, alpha, beta, 0, false);
      if (!this.stop && (sc <= alpha || sc >= beta)) { this.rootBest = 0; sc = this.negamax(d, -INF, INF, 0, false); }
      if (this.stop) { if (this.rootBest && d > 1) best = this.rootBest; break; }
      best = this.rootBest || best; score = sc; depth = d;
      if (Math.abs(sc) > MATE - 100) break;          // achou mate
      if (Date.now() > this.deadline - ms * 0.45 && d >= 2) break;   // não dá tempo de mais uma volta inteira
    }
    if (!best) { const l = this.pos.legal(); best = l[0] || 0; }
    return { move: best, score, depth };
  }
  // nota de cada lance na raiz (para os níveis fracos escolherem "como gente")
  rootScores(depth, ms) {
    const pos = this.pos, out = [];
    this.deadline = Date.now() + ms; this.stop = false;
    for (const m of pos.legal()) {
      pos.make(m);
      const sc = -this.negamax(depth - 1, -INF, INF, 1, true);
      pos.unmake();
      if (this.stop) break;
      out.push({ m, sc });
    }
    return out;
  }
}

/* ---------- livro de aberturas (nomes em português) ---------- */
const BOOK = [
  ['Abertura do peão do rei', 'e2e4'],
  ['Abertura do peão da dama', 'd2d4'],
  ['Abertura Inglesa', 'c2c4'],
  ['Abertura Réti', 'g1f3'],
  ['Jogo aberto', 'e2e4 e7e5'],
  ['Abertura dos dois cavalos', 'e2e4 e7e5 g1f3 b8c6'],
  ['Abertura Ruy López (Espanhola)', 'e2e4 e7e5 g1f3 b8c6 f1b5'],
  ['Ruy López: Defesa Morphy', 'e2e4 e7e5 g1f3 b8c6 f1b5 a7a6 b5a4 g8f6 e1g1 f8e7'],
  ['Ruy López: Variante das Trocas', 'e2e4 e7e5 g1f3 b8c6 f1b5 a7a6 b5c6 d7c6'],
  ['Ruy López: Defesa Berlinense', 'e2e4 e7e5 g1f3 b8c6 f1b5 g8f6 e1g1 f6e4'],
  ['Giuoco Piano (Abertura Italiana)', 'e2e4 e7e5 g1f3 b8c6 f1c4 f8c5 c2c3 g8f6 d2d3'],
  ['Abertura Italiana: Gambito Evans', 'e2e4 e7e5 g1f3 b8c6 f1c4 f8c5 b2b4'],
  ['Defesa dos Dois Cavalos', 'e2e4 e7e5 g1f3 b8c6 f1c4 g8f6 d2d3'],
  ['Abertura Escocesa', 'e2e4 e7e5 g1f3 b8c6 d2d4 e5d4 f3d4'],
  ['Abertura dos Quatro Cavalos', 'e2e4 e7e5 g1f3 b8c6 b1c3 g8f6'],
  ['Defesa Petrov (Russa)', 'e2e4 e7e5 g1f3 g8f6 f3e5 d7d6 e5f3 f6e4'],
  ['Defesa Philidor', 'e2e4 e7e5 g1f3 d7d6 d2d4'],
  ['Gambito do Rei', 'e2e4 e7e5 f2f4 e5f4'],
  ['Abertura Vienense', 'e2e4 e7e5 b1c3 g8f6'],
  ['Defesa Siciliana', 'e2e4 c7c5'],
  ['Siciliana Aberta', 'e2e4 c7c5 g1f3 d7d6 d2d4 c5d4 f3d4 g8f6 b1c3'],
  ['Siciliana: Variante Najdorf', 'e2e4 c7c5 g1f3 d7d6 d2d4 c5d4 f3d4 g8f6 b1c3 a7a6'],
  ['Siciliana: Variante do Dragão', 'e2e4 c7c5 g1f3 d7d6 d2d4 c5d4 f3d4 g8f6 b1c3 g7g6'],
  ['Siciliana: Variante Clássica', 'e2e4 c7c5 g1f3 b8c6 d2d4 c5d4 f3d4 g8f6 b1c3 d7d6'],
  ['Siciliana: Variante Taimanov', 'e2e4 c7c5 g1f3 e7e6 d2d4 c5d4 f3d4 b8c6'],
  ['Siciliana: Ataque Alapin', 'e2e4 c7c5 c2c3 g8f6 e4e5 f6d5'],
  ['Siciliana Fechada', 'e2e4 c7c5 b1c3 b8c6 g2g3'],
  ['Defesa Francesa', 'e2e4 e7e6 d2d4 d7d5'],
  ['Francesa: Variante do Avanço', 'e2e4 e7e6 d2d4 d7d5 e4e5 c7c5 c2c3'],
  ['Francesa: Variante Winawer', 'e2e4 e7e6 d2d4 d7d5 b1c3 f8b4'],
  ['Francesa: Variante Tarrasch', 'e2e4 e7e6 d2d4 d7d5 b1d2'],
  ['Defesa Caro-Kann', 'e2e4 c7c6 d2d4 d7d5'],
  ['Caro-Kann: Variante do Avanço', 'e2e4 c7c6 d2d4 d7d5 e4e5 c8f5'],
  ['Caro-Kann: Variante Clássica', 'e2e4 c7c6 d2d4 d7d5 b1c3 d5e4 c3e4 c8f5'],
  ['Defesa Escandinava', 'e2e4 d7d5 e4d5 d8d5 b1c3 d5a5'],
  ['Defesa Pirc', 'e2e4 d7d6 d2d4 g8f6 b1c3 g7g6'],
  ['Defesa Moderna', 'e2e4 g7g6 d2d4 f8g7'],
  ['Defesa Alekhine', 'e2e4 g8f6 e4e5 f6d5 d2d4 d7d6'],
  ['Gambito da Dama', 'd2d4 d7d5 c2c4'],
  ['Gambito da Dama Recusado', 'd2d4 d7d5 c2c4 e7e6 b1c3 g8f6 c1g5 f8e7'],
  ['Gambito da Dama Aceito', 'd2d4 d7d5 c2c4 d5c4 g1f3 g8f6 e2e3'],
  ['Defesa Eslava', 'd2d4 d7d5 c2c4 c7c6 g1f3 g8f6 b1c3'],
  ['Defesa Semieslava', 'd2d4 d7d5 c2c4 c7c6 g1f3 g8f6 b1c3 e7e6'],
  ['Sistema Londres', 'd2d4 d7d5 c1f4 g8f6 e2e3 e7e6 g1f3'],
  ['Sistema Londres', 'd2d4 g8f6 c1f4 e7e6 e2e3 c7c5'],
  ['Defesa Índia do Rei', 'd2d4 g8f6 c2c4 g7g6 b1c3 f8g7 e2e4 d7d6 g1f3 e8g8'],
  ['Defesa Grünfeld', 'd2d4 g8f6 c2c4 g7g6 b1c3 d7d5 c4d5 f6d5'],
  ['Defesa Nimzoíndia', 'd2d4 g8f6 c2c4 e7e6 b1c3 f8b4 e2e3'],
  ['Defesa Índia da Dama', 'd2d4 g8f6 c2c4 e7e6 g1f3 b7b6 g2g3'],
  ['Abertura Catalã', 'd2d4 g8f6 c2c4 e7e6 g2g3 d7d5 f1g2'],
  ['Defesa Benoni Moderna', 'd2d4 g8f6 c2c4 c7c5 d4d5 e7e6 b1c3 e6d5 c4d5 d7d6'],
  ['Gambito Benko', 'd2d4 g8f6 c2c4 c7c5 d4d5 b7b5'],
  ['Defesa Holandesa', 'd2d4 f7f5 g2g3 g8f6 f1g2'],
  ['Inglesa: Siciliana Invertida', 'c2c4 e7e5 b1c3 g8f6 g2g3'],
  ['Inglesa Simétrica', 'c2c4 c7c5 b1c3 b8c6 g2g3'],
  ['Réti: Ataque Índio do Rei', 'g1f3 d7d5 g2g3 g8f6 f1g2'],
];
const BOOK_MOVES = BOOK.map(([n, l]) => [n, l.split(' ')]);
// nome da abertura dos lances jogados a partir da posição inicial (a linha conhecida mais longa)
function openingName(moves) {
  let best = null, len = 0;
  for (const [n, l] of BOOK_MOVES) {
    if (l.length > moves.length || l.length <= len) continue;
    if (l.every((u, i) => moves[i] === u)) { best = n; len = l.length; }
  }
  return best;
}
// próximos lances do livro (sorteio entre as linhas que continuam a partida)
function bookMove(moves) {
  const next = [];
  for (const [, l] of BOOK_MOVES) if (l.length > moves.length && moves.every((u, i) => l[i] === u)) next.push(l[moves.length]);
  return next.length ? next[Math.floor(Math.random() * next.length)] : null;
}

/* ---------- escolha do computador ----------
   nível: { depth, ms, margin (aceita lances até N centipeões piores), blunder (chance de "deixar passar"), book } */
function think(fen, moves, lv, v) {
  const pos = replay(fen, moves, v);
  const legal = pos.legal();
  if (!legal.length || pos.vwin()) return null;
  const startPos = (fen === START || !fen) && !v;
  if (startPos && lv.book && moves.length < 16 && Math.random() < lv.book) {
    const u = bookMove(moves);
    if (u && pos.fromUci(u)) return { uci: u, score: 0, depth: 0, book: true };
  }
  if (legal.length === 1) return { uci: pos.uci(legal[0]), score: 0, depth: 0 };
  const S = new Search(pos);
  if (lv.margin) {
    const list = S.rootScores(lv.depth, lv.ms || 2000);
    if (list.length) {
      list.sort((a, b) => b.sc - a.sc);
      // às vezes "não vê" o melhor lance: considera só uma parte dos lances, como quem olha o tabuleiro com pressa
      let pool = list;
      if (lv.blunder && Math.random() < lv.blunder) pool = list.filter(() => Math.random() < 0.6);
      if (!pool.length) pool = list;
      const top = pool[0].sc, ok = pool.filter(x => x.sc >= top - lv.margin && (top < MATE - 200 || x.sc >= top));
      const pick = ok[Math.floor(Math.random() * ok.length)];
      return { uci: pos.uci(pick.m), score: pick.sc, depth: lv.depth };
    }
  }
  const r = S.run(lv.depth || 64, lv.ms || 1000);
  return { uci: pos.uci(r.move), score: r.score, depth: r.depth };
}

/* ---------- análise de uma posição (depois da partida) ----------
   { score: nota para quem joga (centipeões; mate = ±(MATE - meios-lances)), best: lance em UCI, second: nota do melhor
   lance que não seja `best` (para achar o lance único), legal: nº de lances, fim: status } */
function analyze(fen, moves, v, ms) {
  const pos = replay(fen, moves, v), st = pos.status();
  if (st) return { score: st === 'mate' || st === 'tresxeques' || st === 'colina' ? -MATE : 0, best: null, second: null, legal: 0, fim: st };
  const legal = pos.legal();
  const S = new Search(pos), r = S.run(64, ms);
  let second = null;
  if (legal.length > 1) { const S2 = new Search(pos); S2.exclude = r.move; second = S2.run(64, ms * 0.6).score; }
  return { score: r.score, best: pos.uci(r.move), second, legal: legal.length, depth: r.depth };
}

/* ---------- mate forçado (problemas) ----------
   mateIn(pos, n): lance de quem joga que força o mate em até n lances (0 = não há). mateMoves: todos esses lances. */
function mates(pos, n, all) {
  const out = [], list = pos.legal();
  // xeques e capturas primeiro (acham o mate mais cedo)
  const key = m => { pos.make(m); const c = pos.inCheck(); pos.unmake(); return (c ? 2 : 0) + (mFlags(m) & F_CAP ? 1 : 0); };
  const ord = list.map(m => [key(m), m]).sort((a, b) => b[0] - a[0]);
  for (const [k, m] of ord) {
    if (n === 1 && k < 2) continue;                 // em 1 lance, só um xeque dá mate
    pos.make(m);
    let ok;
    if (pos.vwin()) ok = true;
    else {
      const rep = pos.legal();
      if (!rep.length) ok = pos.inCheck();
      else if (n === 1) ok = false;
      else { ok = true; for (const r of rep) { pos.make(r); const w = !pos.vwin() && mates(pos, n - 1, false).length > 0; pos.unmake(); if (!w) { ok = false; break; } } }
    }
    pos.unmake();
    if (ok) { out.push(m); if (!all) break; }
  }
  return out;
}
const mateIn = (pos, n) => mates(pos, n, false)[0] || 0;
const mateMoves = (pos, n) => mates(pos, n, true);
// menor n (até max) em que há mate forçado; 0 = nenhum
function mateDist(pos, max) { for (let n = 1; n <= max; n++) if (mateIn(pos, n)) return n; return 0; }

/* ---------- Xadrez 960: posição inicial número n (0 a 959, numeração de Scharnagl; 518 = a do xadrez clássico) ---------- */
function start960(n) {
  const row = Array(8).fill(null);
  n = ((n % 960) + 960) % 960;
  let r = n % 4; n = Math.floor(n / 4); row[r * 2 + 1] = 'b';
  r = n % 4; n = Math.floor(n / 4); row[r * 2] = 'b';
  r = n % 6; n = Math.floor(n / 6);
  const free = () => row.map((x, i) => x ? -1 : i).filter(i => i >= 0);
  row[free()[r]] = 'q';
  const KN = [[0, 1], [0, 2], [0, 3], [0, 4], [1, 2], [1, 3], [1, 4], [2, 3], [2, 4], [3, 4]][n];
  const f1 = free(); row[f1[KN[0]]] = 'n'; row[f1[KN[1]]] = 'n';
  const f2 = free(); row[f2[0]] = 'r'; row[f2[1]] = 'k'; row[f2[2]] = 'r';
  const back = row.join('');
  return `${back}/pppppppp/8/8/8/8/PPPPPPPP/${back.toUpperCase()} w KQkq - 0 1`;
}

const api = { Pos, START, replay, think, evaluate, openingName, bookMove, sqName, sqParse, mFrom, mTo, mPromo, mFlags,
  F_CAP, F_EP, F_CASTLE, P, N, B, R, Q, K, BLACK, MATE, Search, BOOK, VARIANTES, analyze, mateIn, mateMoves, mateDist, start960 };
root.Xadrez = api;
// Web Worker: { id, fen, moves, lv, v } -> { id, uci, score, depth }; { id, op: 'analisa', fen, moves, v, ms } -> analyze
if (typeof document === 'undefined' && typeof root.postMessage === 'function' && typeof module === 'undefined') {
  root.onmessage = e => {
    const d = e.data || {};
    let r = null;
    try { r = d.op === 'analisa' ? analyze(d.fen, d.moves, d.v, d.ms || 300) : think(d.fen, d.moves, d.lv || {}, d.v); }
    catch (err) { r = { error: String(err && err.message || err) }; }
    root.postMessage(Object.assign({ id: d.id }, r || {}));
  };
}
if (typeof module !== 'undefined') module.exports = api;
})(typeof self !== 'undefined' ? self : globalThis);
