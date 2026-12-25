/*
 * Motor de comparação de textos do 4DevsBR (sem dependências).
 * Funciona no navegador (window.DiffEngine) e no Node (require).
 *
 *  DiffEngine.diffLines(textoA, textoB, opcoes)
 *      -> { a: [linhas], b: [linhas], chunks: [{ tag, a0, a1, b0, b1 }] }
 *      tag: "equal" | "delete" | "insert" | "replace"; intervalos semiabertos.
 *      opcoes.espacos: "todos" (padrão) | "fim" | "quantidade" | "ignorar"
 *      opcoes.maiusculas: true para ignorar maiúsculas/minúsculas
 *  DiffEngine.inline(linhaA, linhaB, opcoes) -> { a: [[ini, fim]], b: [[ini, fim]], ratio }
 *  DiffEngine.pairLines(linhasA, linhasB) -> [[i, j], ...] (pares parecidos, em ordem)
 *  DiffEngine.unified(textoA, textoB, { nomeA, nomeB, contexto, ...opcoes }) -> texto .diff
 *
 * Algoritmo: Myers O(ND) depois de tirar o começo e o fim iguais. Quando a
 * diferença é grande demais, usa as linhas únicas dos dois lados como âncoras
 * (patience diff) e compara os trechos entre elas.
 */
(function (root) {
    "use strict";

    // ------------------------------------------------------------ linhas e chaves

    function splitLines(texto) {
        return String(texto).replace(/\r\n?/g, "\n").split("\n");
    }

    function chaveLinha(linha, op) {
        var s = linha;
        var esp = op && op.espacos;
        if (esp === "fim") s = s.replace(/[ \t\f\v\u00a0]+$/, "");
        else if (esp === "quantidade") s = s.replace(/[ \t\f\v\u00a0]+/g, " ").trim();
        else if (esp === "ignorar") s = s.replace(/[ \t\f\v\u00a0]+/g, "");
        if (op && op.maiusculas) s = s.toLowerCase();
        return s;
    }

    // Converte as chaves em números (comparação mais rápida).
    function numerar(listaA, listaB) {
        var mapa = new Map(), prox = 0;
        function conv(lista) {
            var out = new Int32Array(lista.length);
            for (var i = 0; i < lista.length; i++) {
                var id = mapa.get(lista[i]);
                if (id === undefined) { id = prox++; mapa.set(lista[i], id); }
                out[i] = id;
            }
            return out;
        }
        return [conv(listaA), conv(listaB)];
    }

    // ------------------------------------------------------------ Myers

    // Devolve a lista de operações ("e" igual, "d" remove de a, "i" insere de b)
    // para a[a0..a1) x b[b0..b1), ou null se passar de maxD edições.
    function myers(a, b, a0, a1, b0, b1, maxD) {
        var n = a1 - a0, m = b1 - b0, max = n + m, off = max + 1;
        var v = new Int32Array(2 * max + 3);
        var trace = [];
        var dFinal = -1;
        for (var d = 0; d <= max; d++) {
            if (d > maxD) return null;
            // guarda v[k] para k em [-d-1, d+1] antes desta rodada
            trace.push(v.slice(off - d - 1, off + d + 2));
            for (var k = -d; k <= d; k += 2) {
                var x;
                if (k === -d || (k !== d && v[off + k - 1] < v[off + k + 1])) x = v[off + k + 1];
                else x = v[off + k - 1] + 1;
                var y = x - k;
                while (x < n && y < m && a[a0 + x] === b[b0 + y]) { x++; y++; }
                v[off + k] = x;
                if (x >= n && y >= m) { dFinal = d; break; }
            }
            if (dFinal >= 0) break;
        }
        var ops = [];
        var cx = n, cy = m;
        for (var dd = dFinal; dd > 0; dd--) {
            var t = trace[dd], base = dd + 1; // t[base + k] = v[k] da rodada anterior
            var kk = cx - cy;
            var prevK = (kk === -dd || (kk !== dd && t[base + kk - 1] < t[base + kk + 1])) ? kk + 1 : kk - 1;
            var px = t[base + prevK], py = px - prevK;
            while (cx > px && cy > py) { ops.push("e"); cx--; cy--; }
            if (cx === px) { ops.push("i"); cy--; } else { ops.push("d"); cx--; }
        }
        while (cx > 0 && cy > 0) { ops.push("e"); cx--; cy--; }
        ops.reverse();
        return ops;
    }

    // ------------------------------------------------------------ comparação recursiva

    function emitir(out, tag, a0, a1, b0, b1) {
        if (a1 - a0 === 0 && b1 - b0 === 0) return;
        out.push({ tag: tag, a0: a0, a1: a1, b0: b0, b1: b1 });
    }

    function opsParaTrechos(ops, a0, b0, out) {
        var x = a0, y = b0, i = 0;
        while (i < ops.length) {
            var o = ops[i], j = i;
            while (j < ops.length && ops[j] === o) j++;
            var cnt = j - i;
            if (o === "e") { emitir(out, "equal", x, x + cnt, y, y + cnt); x += cnt; y += cnt; }
            else if (o === "d") { emitir(out, "delete", x, x + cnt, y, y); x += cnt; }
            else { emitir(out, "insert", x, x, y, y + cnt); y += cnt; }
            i = j;
        }
    }

    function comparar(a, b, a0, a1, b0, b1, out, prof) {
        // começo igual
        var p = 0;
        while (a0 + p < a1 && b0 + p < b1 && a[a0 + p] === b[b0 + p]) p++;
        emitir(out, "equal", a0, a0 + p, b0, b0 + p);
        a0 += p; b0 += p;
        // fim igual
        var s = 0;
        while (a1 - s > a0 && b1 - s > b0 && a[a1 - 1 - s] === b[b1 - 1 - s]) s++;
        var fim = s ? { a0: a1 - s, a1: a1, b0: b1 - s, b1: b1 } : null;
        a1 -= s; b1 -= s;

        if (a1 > a0 || b1 > b0) {
            if (a1 === a0) emitir(out, "insert", a0, a0, b0, b1);
            else if (b1 === b0) emitir(out, "delete", a0, a1, b0, b0);
            else {
                var tam = (a1 - a0) + (b1 - b0);
                var ops = myers(a, b, a0, a1, b0, b1, tam > 20000 ? 400 : 1500);
                if (ops) opsParaTrechos(ops, a0, b0, out);
                else paciencia(a, b, a0, a1, b0, b1, out, prof || 0);
            }
        }
        if (fim) emitir(out, "equal", fim.a0, fim.a1, fim.b0, fim.b1);
    }

    // Âncoras: linhas que aparecem uma única vez em cada lado; usa a maior
    // sequência crescente delas e compara os trechos entre as âncoras.
    function paciencia(a, b, a0, a1, b0, b1, out, prof) {
        if (prof > 30) { emitir(out, "delete", a0, a1, b0, b0); emitir(out, "insert", a1, a1, b0, b1); return; }
        var cont = new Map();
        var i, e;
        for (i = a0; i < a1; i++) {
            e = cont.get(a[i]);
            if (!e) cont.set(a[i], e = { ca: 0, cb: 0, ia: 0, ib: 0 });
            e.ca++; e.ia = i;
        }
        for (i = b0; i < b1; i++) {
            e = cont.get(b[i]);
            if (e) { e.cb++; e.ib = i; }
        }
        var pares = [];
        for (i = a0; i < a1; i++) {
            e = cont.get(a[i]);
            if (e.ca === 1 && e.cb === 1) pares.push([i, e.ib]);
        }
        if (!pares.length) {
            emitir(out, "delete", a0, a1, b0, b0);
            emitir(out, "insert", a1, a1, b0, b1);
            return;
        }
        // maior subsequência crescente em ib (paciência)
        var pilhas = [], ant = new Array(pares.length), topo = [];
        for (i = 0; i < pares.length; i++) {
            var v = pares[i][1], lo = 0, hi = pilhas.length;
            while (lo < hi) { var mid = (lo + hi) >> 1; if (pilhas[mid] < v) lo = mid + 1; else hi = mid; }
            pilhas[lo] = v; topo[lo] = i; ant[i] = lo ? topo[lo - 1] : -1;
        }
        var seq = [], idx = topo[pilhas.length - 1];
        while (idx >= 0) { seq.push(pares[idx]); idx = ant[idx]; }
        seq.reverse();
        var pa = a0, pb = b0;
        for (i = 0; i < seq.length; i++) {
            comparar(a, b, pa, seq[i][0], pb, seq[i][1], out, prof + 1);
            emitir(out, "equal", seq[i][0], seq[i][0] + 1, seq[i][1], seq[i][1] + 1);
            pa = seq[i][0] + 1; pb = seq[i][1] + 1;
        }
        comparar(a, b, pa, a1, pb, b1, out, prof + 1);
    }

    // Junta trechos vizinhos: iguais com iguais; remoções e inserções seguidas
    // viram um único trecho (delete, insert ou replace).
    function juntar(brutos) {
        var out = [];
        for (var i = 0; i < brutos.length; i++) {
            var c = brutos[i], u = out[out.length - 1];
            var igual = c.tag === "equal";
            if (u && (u.tag === "equal") === igual) {
                u.a1 = c.a1; u.b1 = c.b1;
            } else {
                out.push({ tag: igual ? "equal" : "x", a0: c.a0, a1: c.a1, b0: c.b0, b1: c.b1 });
            }
        }
        for (var j = 0; j < out.length; j++) {
            var t = out[j];
            if (t.tag === "x") t.tag = (t.a1 > t.a0 && t.b1 > t.b0) ? "replace" : (t.a1 > t.a0 ? "delete" : "insert");
        }
        return out;
    }

    // Desliza blocos só de inserção/remoção quando a posição é ambígua,
    // preferindo que o bloco termine numa linha em branco (fica mais natural
    // em código: a função inserida leva junto a linha em branco depois dela).
    function deslizar(chunks, ka, kb, linhasA, linhasB) {
        for (var i = 0; i < chunks.length; i++) {
            var c = chunks[i];
            if (c.tag !== "insert" && c.tag !== "delete") continue;
            var ins = c.tag === "insert";
            var K = ins ? kb : ka, L = ins ? linhasB : linhasA;
            var s = ins ? c.b0 : c.a0, e = ins ? c.b1 : c.a1;
            var prev = chunks[i - 1], next = chunks[i + 1];
            var maxUp = prev && prev.tag === "equal" ? prev.a1 - prev.a0 : 0;
            var maxDown = next && next.tag === "equal" ? next.a1 - next.a0 : 0;
            var up = 0, down = 0;
            while (up < maxUp && K[s - 1 - up] === K[e - 1 - up]) up++;
            while (down < maxDown && K[s + down] === K[e + down]) down++;
            if (!up && !down) continue;
            var melhor = 0, melhorNota = -1;
            for (var dlt = -up; dlt <= down; dlt++) {
                var ultima = L[e - 1 + dlt];
                var nota = (/^\s*$/.test(ultima) ? 2 : 0);
                if (nota >= melhorNota) { melhorNota = nota; melhor = dlt; }
            }
            if (!melhor) continue;
            c.a0 += melhor; c.a1 += melhor; c.b0 += melhor; c.b1 += melhor;
            if (prev) { prev.a1 += melhor; prev.b1 += melhor; }
            if (next) { next.a0 += melhor; next.b0 += melhor; }
            if (!prev && melhor) { chunks.splice(i, 0, { tag: "equal", a0: 0, a1: c.a0, b0: 0, b1: c.b0 }); i++; }
            if (!next && melhor) chunks.splice(i + 1, 0, { tag: "equal", a0: c.a1, a1: linhasA.length, b0: c.b1, b1: linhasB.length });
        }
        return chunks.filter(function (c) { return c.a1 > c.a0 || c.b1 > c.b0; });
    }

    function diffSeq(ka, kb) {
        var nums = numerar(ka, kb), brutos = [];
        comparar(nums[0], nums[1], 0, ka.length, 0, kb.length, brutos, 0);
        return juntar(brutos);
    }

    function diffLines(textoA, textoB, op) {
        op = op || {};
        var a = Array.isArray(textoA) ? textoA : splitLines(textoA);
        var b = Array.isArray(textoB) ? textoB : splitLines(textoB);
        var ka = a.map(function (l) { return chaveLinha(l, op); });
        var kb = b.map(function (l) { return chaveLinha(l, op); });
        var chunks = diffSeq(ka, kb);
        chunks = juntar(deslizar(chunks, ka, kb, a, b));
        return { a: a, b: b, chunks: chunks };
    }

    // ------------------------------------------------------------ diferença dentro da linha

    var RE_TOKEN = /[\p{L}\p{N}_]+|\s+|[^\p{L}\p{N}_\s]/gu;
    try { new RegExp(RE_TOKEN.source, "gu"); } catch (e) { RE_TOKEN = /[A-Za-z0-9_\u00c0-\u024f]+|\s+|[^A-Za-z0-9_\u00c0-\u024f\s]/g; }

    function tokens(s) {
        var out = [], m;
        RE_TOKEN.lastIndex = 0;
        while ((m = RE_TOKEN.exec(s))) out.push({ t: m[0], i: m.index });
        return out;
    }

    function inline(la, lb, op) {
        op = op || {};
        var ta = tokens(la), tb = tokens(lb);
        function chave(t) {
            var s = t.t;
            if (op.espacos && op.espacos !== "todos" && /^\s+$/.test(s)) s = " ";
            if (op.maiusculas) s = s.toLowerCase();
            return s;
        }
        var nums = numerar(ta.map(chave), tb.map(chave));
        var brutos = [];
        var tam = ta.length + tb.length;
        var ops = myers(nums[0], nums[1], 0, ta.length, 0, tb.length, Math.max(60, Math.min(400, tam)));
        if (ops) opsParaTrechos(ops, 0, 0, brutos);
        else brutos.push({ tag: "replace", a0: 0, a1: ta.length, b0: 0, b1: tb.length });
        var ra = [], rb = [], iguais = 0;
        function faixa(lista, toks, i0, i1, texto) {
            if (i1 <= i0) return;
            var ini = toks[i0].i, fim = i1 < toks.length ? toks[i1].i : texto.length;
            // espaços sozinhos não são destacados quando são ignorados
            var trecho = texto.slice(ini, fim);
            if (op.espacos && op.espacos !== "todos" && /^\s*$/.test(trecho)) return;
            var u = lista[lista.length - 1];
            if (u && u[1] === ini) u[1] = fim; else lista.push([ini, fim]);
        }
        brutos.forEach(function (c) {
            if (c.tag === "equal") {
                for (var k = c.a0; k < c.a1; k++) iguais += ta[k].t.length;
                return;
            }
            faixa(ra, ta, c.a0, c.a1, la);
            faixa(rb, tb, c.b0, c.b1, lb);
        });
        var total = la.length + lb.length;
        return { a: ra, b: rb, ratio: total ? (2 * iguais) / total : 1 };
    }

    // Semelhança rápida por pares de letras (coeficiente de Dice).
    function bigramas(s) {
        var m = new Map();
        s = s.trim();
        for (var i = 0; i < s.length - 1; i++) {
            var g = s.substr(i, 2);
            m.set(g, (m.get(g) || 0) + 1);
        }
        return { m: m, n: Math.max(0, s.length - 1) };
    }

    function parecido(ga, gb) {
        if (!ga.n && !gb.n) return 1;
        if (!ga.n || !gb.n) return 0;
        var comum = 0;
        ga.m.forEach(function (q, g) { var r = gb.m.get(g); if (r) comum += Math.min(q, r); });
        return (2 * comum) / (ga.n + gb.n);
    }

    // Emparelha as linhas de um trecho alterado (para destacar dentro da linha).
    function pairLines(la, lb) {
        var n = la.length, m = lb.length, LIM = 0.35;
        if (!n || !m) return [];
        if (n * m > 2500) {
            var out = [];
            for (var q = 0; q < Math.min(n, m); q++) out.push([q, q]);
            return out;
        }
        var ga = la.map(bigramas), gb = lb.map(bigramas);
        var S = [], i, j;
        for (i = 0; i < n; i++) { S.push([]); for (j = 0; j < m; j++) S[i].push(parecido(ga[i], gb[j])); }
        // programação dinâmica: soma máxima de semelhanças com pares em ordem
        var D = [];
        for (i = 0; i <= n; i++) { D.push(new Float64Array(m + 1)); }
        for (i = n - 1; i >= 0; i--) {
            for (j = m - 1; j >= 0; j--) {
                var melhor = Math.max(D[i + 1][j], D[i][j + 1]);
                if (S[i][j] >= LIM) melhor = Math.max(melhor, S[i][j] + D[i + 1][j + 1]);
                D[i][j] = melhor;
            }
        }
        var pares = [];
        i = 0; j = 0;
        while (i < n && j < m) {
            if (S[i][j] >= LIM && D[i][j] === S[i][j] + D[i + 1][j + 1]) { pares.push([i, j]); i++; j++; }
            else if (D[i][j] === D[i + 1][j]) i++;
            else j++;
        }
        return pares;
    }

    // ------------------------------------------------------------ diff unificado

    function unified(textoA, textoB, op) {
        op = op || {};
        var ctx = op.contexto === undefined ? 3 : op.contexto;
        function preparar(t) {
            t = String(t).replace(/\r\n?/g, "\n");
            var semFim = t.length > 0 && t[t.length - 1] !== "\n";
            var linhas = t.length ? t.split("\n") : [];
            if (!semFim && linhas.length) linhas.pop();
            return { linhas: linhas, semFim: semFim };
        }
        var A = preparar(textoA), B = preparar(textoB);
        // a última linha sem quebra só é igual a outra também sem quebra
        function marcar(X) {
            var l = X.linhas.slice();
            if (X.semFim && l.length) l[l.length - 1] += "\u0000";
            return l;
        }
        var r = diffLines(marcar(A), marcar(B), op);
        var chunks = r.chunks;
        if (!chunks.some(function (c) { return c.tag !== "equal"; })) return "";
        var out = ["--- " + (op.nomeA || "original"), "+++ " + (op.nomeB || "modificado")];

        // agrupa as alterações em blocos (hunks) com contexto
        var grupos = [], g = null;
        chunks.forEach(function (c, idx) {
            if (c.tag === "equal") return;
            if (g && c.a0 - g.a1 <= 2 * ctx) { g.a1 = c.a1; g.b1 = c.b1; g.fim = idx; }
            else { g = { a0: c.a0, a1: c.a1, b0: c.b0, b1: c.b1, ini: idx, fim: idx }; grupos.push(g); }
        });
        function linhaA(i) {
            var s = A.linhas[i];
            return (A.semFim && i === A.linhas.length - 1) ? [s, "\\ No newline at end of file"] : [s];
        }
        function linhaB(i) {
            var s = B.linhas[i];
            return (B.semFim && i === B.linhas.length - 1) ? [s, "\\ No newline at end of file"] : [s];
        }
        grupos.forEach(function (gr) {
            var sa = Math.max(0, gr.a0 - ctx), ea = Math.min(A.linhas.length, gr.a1 + ctx);
            var sb = Math.max(0, gr.b0 - ctx), eb = Math.min(B.linhas.length, gr.b1 + ctx);
            var la = ea - sa, lb = eb - sb;
            out.push("@@ -" + (la ? sa + 1 : sa) + (la === 1 ? "" : "," + la) +
                " +" + (lb ? sb + 1 : sb) + (lb === 1 ? "" : "," + lb) + " @@");
            var i = sa, j = sb;
            for (var ci = gr.ini; ci <= gr.fim; ci++) {
                var c = chunks[ci];
                while (i < c.a0) { linhaA(i).forEach(function (s, k) { out.push(k ? s : " " + s); }); i++; j++; }
                for (; i < c.a1; i++) linhaA(i).forEach(function (s, k) { out.push(k ? s : "-" + s); });
                for (; j < c.b1; j++) linhaB(j).forEach(function (s, k) { out.push(k ? s : "+" + s); });
            }
            while (i < ea) {
                linhaA(i).forEach(function (s, k) { out.push(k ? s : " " + s); });
                i++; j++;
            }
        });
        return out.join("\n") + "\n";
    }

    var api = {
        splitLines: splitLines,
        chaveLinha: chaveLinha,
        diffLines: diffLines,
        inline: inline,
        pairLines: pairLines,
        unified: unified
    };
    if (typeof module === "object" && module.exports) module.exports = api;
    else root.DiffEngine = api;
})(this);
