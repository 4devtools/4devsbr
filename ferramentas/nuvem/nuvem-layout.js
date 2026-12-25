/*
 * Desenho da nuvem: recebe [[texto, quantidade]] e devolve a posição de cada palavra.
 * Coloca da mais citada para a menos, numa espiral a partir do centro, sem sobrepor.
 * medir(texto, tamanho) -> largura. O resultado é sempre o mesmo para as mesmas palavras.
 */
(function (root) {
    "use strict";
    function hash(s) { var h = 2166136261; for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }

    function layout(pal, medir, prop) {
        prop = prop || 1.8;
        var l = pal.slice().sort(function (a, b) { return b[1] - a[1] || (a[0] < b[0] ? -1 : 1); }).slice(0, 150);
        if (!l.length) return { itens: [], x: 0, y: 0, w: 100, h: 100 };
        var mx = l[0][1], mn = l[l.length - 1][1], caixas = [], itens = [];
        l.forEach(function (p, i) {
            var f = mx === mn ? 0.5 : Math.sqrt((p[1] - mn) / (mx - mn)), tam = Math.round(18 + f * 62), h = hash(p[0]);
            var larg = medir(p[0], tam), alt = tam * 1.12, vert = i > 2 && p[0].length <= 12 && h % 4 === 0;
            var w = (vert ? alt : larg) + 8, a = (vert ? larg : alt) + 2, giro = (h % 628) / 100, x = 0, y = 0;
            for (var t = 0; t < 6000; t++) {
                var r = 1.6 * Math.sqrt(t) * (1 + t / 900), ang = giro + t * 0.35;
                x = r * Math.cos(ang) * prop; y = r * Math.sin(ang);
                var bate = false;
                for (var k = 0; k < caixas.length; k++) { var c = caixas[k]; if (Math.abs(x - c[0]) * 2 < w + c[2] && Math.abs(y - c[1]) * 2 < a + c[3]) { bate = true; break; } }
                if (!bate) break;
            }
            if (bate) return; // não coube (só em nuvens enormes)
            caixas.push([x, y, w, a]);
            itens.push({ t: p[0], n: p[1], x: x, y: y, tam: tam, vert: vert, cor: h % 7 });
        });
        var x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
        caixas.forEach(function (c) { x0 = Math.min(x0, c[0] - c[2] / 2); x1 = Math.max(x1, c[0] + c[2] / 2); y0 = Math.min(y0, c[1] - c[3] / 2); y1 = Math.max(y1, c[1] + c[3] / 2); });
        return { itens: itens, caixas: caixas, x: x0 - 8, y: y0 - 8, w: x1 - x0 + 16, h: y1 - y0 + 16 };
    }
    if (typeof module === "object" && module.exports) module.exports = layout; else root.nuvemLayout = layout;
})(typeof window === "undefined" ? globalThis : window);
