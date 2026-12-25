/*
 * Desenho da nuvem: recebe [[texto, quantidade]] e devolve a posição de cada palavra.
 * Coloca da mais citada para a menos, do centro para fora, na primeira posição em que as letras não se tocam.
 * A comparação é pelo contorno das letras (numa grade), não pelo retângulo: palavras entram nos vãos das outras.
 *
 * nuvemLayout(palavras, fonte, prop) -> { itens: [{ t, n, x, y, tam, vert, cor }], x, y, w, h }
 * x, y é o centro da palavra na horizontal e o meio da altura; a linha de base fica em y + BASE * tam.
 * O resultado é sempre o mesmo para as mesmas palavras, no mesmo aparelho.
 */
(function (root) {
    "use strict";
    var CEL = 2, /* unidades por célula */ BASE = 0.35, cx = null, moldes = new Map(), nMoldes = "";
    function hash(s) { var h = 2166136261; for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }

    // células da grade tocadas pela palavra, em relação ao centro: { p: [x, y, ...], x0, y0, x1, y1 }
    function molde(t, tam, fonte, vert) {
        if (nMoldes !== fonte || moldes.size > 1500) { moldes.clear(); nMoldes = fonte; }
        var k = tam + (vert ? "|" : "-") + t, m = moldes.get(k);
        if (m) return m;
        if (!cx) cx = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
        var f = "700 " + tam + "px " + fonte;
        cx.font = f;
        var W = Math.ceil(cx.measureText(t).width / CEL / 2) * 2 + 8, H = Math.ceil(tam * 1.7 / CEL / 2) * 2, a = W / 2, b = H / 2;
        cx.canvas.width = W; cx.canvas.height = H;
        cx.font = f; cx.textAlign = "center"; cx.textBaseline = "alphabetic";
        cx.setTransform(1 / CEL, 0, 0, 1 / CEL, a, b);
        cx.fillText(t, 0, BASE * tam);
        var d = cx.getImageData(0, 0, W, H).data, l = [], x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
        for (var i = 0; i < W * H; i++) if (d[i * 4 + 3] > 20) {
            var x = i % W - a, y = (i - i % W) / W - b;
            if (vert) { var z = x; x = y; y = -z - 1; }
            l.push([x, y]); x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
        }
        if (!l.length) { l.push([0, 0]); x0 = y0 = x1 = y1 = 0; }
        // embaralhado (sempre igual): a batida costuma aparecer nos primeiros pontos
        var n = l.length, p = new Int16Array(n * 2), passo = Math.max(1, Math.floor(n * 0.618));
        while (mdc(passo, n) > 1) passo++;
        for (i = 0; i < n; i++) { var q = l[i * passo % n]; p[i * 2] = q[0]; p[i * 2 + 1] = q[1]; }
        m = { p: p, x0: x0, y0: y0, x1: x1, y1: y1 };
        moldes.set(k, m);
        return m;
    }
    function mdc(a, b) { while (b) { var r = a % b; a = b; b = r; } return a; }

    // posições do centro para fora, em formato de quadro arredondado, uma a cada "passo" células
    function caminho(n, passo, px, py) {
        var X = new Int16Array(n), Y = new Int16Array(n);
        for (var t = 0; t < n; t++) {
            var g = t * 2.399963, c = Math.cos(g), s = Math.sin(g), q = passo * Math.sqrt(t / Math.sqrt(c * c * c * c + s * s * s * s));
            X[t] = Math.round(q * c * px); Y[t] = Math.round(q * s * py);
        }
        return [X, Y];
    }

    function encaixar(l, prop) {
        var area = 0, maior = 0;
        l.forEach(function (i) { area += (i.m.x1 - i.m.x0 + 8) * (i.m.y1 - i.m.y0 + 4); maior = Math.max(maior, i.m.x1 - i.m.x0, i.m.y1 - i.m.y0); });
        var px = Math.sqrt(prop), py = 1 / px, R = Math.sqrt(area) * 0.9 + maior * 0.6 + 10;
        var A = Math.ceil(R * px * 1.2 + maior + 10), B = Math.ceil(R * py * 1.2 + maior + 10), W = 2 * A, grade = new Uint8Array(W * 2 * B);
        var x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9, itens = [], passo = l.length > 40 ? 2 : 1.4, fim = Math.ceil(R * R / passo / passo), cam = caminho(fim, passo, px, py), X = cam[0], Y = cam[1];
        l.forEach(function (i) {
            var p = i.m.p, n = p.length, t = 0, x, y, k, off;
            // meio da mancha da palavra, para o primeiro lugar ser mesmo o centro
            var mx = Math.round((i.m.x0 + i.m.x1) / 2), my = Math.round((i.m.y0 + i.m.y1) / 2);
            busca: for (; t < fim; t++) {
                x = X[t] - mx; y = Y[t] - my;
                off = (y + B) * W + x + A;
                for (k = 0; k < n; k += 2) if (grade[off + p[k + 1] * W + p[k]]) continue busca;
                break;
            }
            if (t >= fim) return; // não coube (não deve acontecer: a grade é maior que a soma das palavras)
            // marca as letras com uma folga: maior no sentido da leitura, para duas palavras não parecerem uma
            var fl = Math.round((2.5 + i.tam / 14) / CEL), fx = i.vert ? 1 : fl, fy = i.vert ? fl : 1;
            for (k = 0; k < n; k += 2) for (var v = -fy; v <= fy; v++) { var o = off + (p[k + 1] + v) * W + p[k]; grade.fill(1, o - fx, o + fx + 1); }
            x0 = Math.min(x0, x + i.m.x0); x1 = Math.max(x1, x + i.m.x1 + 1); y0 = Math.min(y0, y + i.m.y0); y1 = Math.max(y1, y + i.m.y1 + 1);
            itens.push({ t: i.t, n: i.n, x: x * CEL, y: y * CEL, tam: i.tam, vert: i.vert, cor: i.cor });
        });
        return { itens: itens, x: x0 * CEL - 6, y: y0 * CEL - 6, w: (x1 - x0) * CEL + 12, h: (y1 - y0) * CEL + 12 };
    }

    function layout(pal, fonte, prop) {
        prop = prop || 1.8;
        var l = pal.slice().sort(function (a, b) { return b[1] - a[1] || (a[0] < b[0] ? -1 : 1); }).slice(0, 150);
        if (!l.length) return { itens: [], x: 0, y: 0, w: 100, h: 100 };
        var mx = l[0][1], mn = l[l.length - 1][1];
        var cel = l.length > 40 ? 3 : 2; // muitas palavras: grade mais grossa, para não travar
        if (cel !== CEL) { CEL = cel; moldes.clear(); }
        l = l.map(function (p, i) {
            var f = mx === mn ? 0.5 : Math.sqrt((p[1] - mn) / (mx - mn)), h = hash(p[0]), o = { t: p[0], n: p[1], tam: Math.round(18 + f * 62), cor: h % 7 };
            o.vert = i > 2 && p[0].length <= 12 && h % 4 === 0;
            o.m = molde(o.t, o.tam, fonte, o.vert);
            return o;
        });
        // o conjunto raramente sai na proporção pedida; corrige e fica com o que preenche melhor o quadro
        var melhor = null, alvo = prop, nota = 0;
        for (var v = 0; v < (l.length > 40 ? 2 : 3); v++) {
            var L = encaixar(l, alvo), e = Math.min(prop / L.w, 1 / L.h);
            if (e > nota) { nota = e; melhor = L; }
            alvo = Math.max(0.3, Math.min(6, alvo * prop / (L.w / L.h)));
        }
        return melhor;
    }
    layout.BASE = BASE;
    root.nuvemLayout = layout;
})(window);
