/*
 * Objetos colocados sobre a página, em três saídas: SVG (tela), canvas (miniaturas e PDF em imagem) e
 * pdf-lib (PDF editado). Coordenadas da página na tela, escala 1, sem a rotação feita no editor.
 *
 * Tipos: texto { x, y, txt, tam, cor, fonte, neg, ital, capa? { x, y, w, h, cor } }, img { x, y, w, h, src },
 *        tinta { pts, cor, esp }, marca, ret, cobre, tarja { x, y, w, h, cor?, esp?, auto?, n? (blocos), v? (vertical) }
 * texto e img aceitam g (0, 90, 180, 270): giro em torno de (x, y), para entrarem em pé numa página girada.
 */
(function (root) {
    "use strict";
    var F = root.Fer, FONTES = { sans: 'Arial,Helvetica,"Liberation Sans",sans-serif', serif: '"Times New Roman",Times,"Liberation Serif",serif', mono: '"Courier New",Courier,"Liberation Mono",monospace' };
    var AL = 1.2, SOBE = 0.93; // altura da linha e distância do alto até a linha de base, em tamanhos de letra
    var med = document.createElement("canvas").getContext("2d"), imgs = {};

    function cssFonte(o, tam) { return (o.ital ? "italic " : "") + (o.neg ? "700 " : "400 ") + tam + "px " + FONTES[o.fonte || "sans"]; }
    function giro(o, x, y) { var a = (o.g || 0) * Math.PI / 180, c = Math.round(Math.cos(a)), s = Math.round(Math.sin(a)); return [x * c - y * s, x * s + y * c]; }
    // caixa na página, já com o giro; local() é a caixa antes do giro
    function caixa(o) {
        var b = local(o); if (!o.g) return b;
        var p = giro(o, b.w, b.h);
        return { x: b.x + Math.min(0, p[0]), y: b.y + Math.min(0, p[1]), w: Math.abs(p[0]), h: Math.abs(p[1]) };
    }
    function local(o) {
        if (o.t === "texto") { med.font = cssFonte(o, 100); var l = o.txt.split("\n"); return { x: o.x, y: o.y, w: Math.max(4, Math.max.apply(null, l.map(function (s) { return med.measureText(s).width; })) * o.tam / 100), h: l.length * o.tam * AL }; }
        if (o.t === "tinta") { var xs = o.pts.map(function (p) { return p[0]; }), ys = o.pts.map(function (p) { return p[1]; }), m = o.esp / 2, x = Math.min.apply(null, xs), y = Math.min.apply(null, ys); return { x: x - m, y: y - m, w: Math.max.apply(null, xs) - x + o.esp, h: Math.max.apply(null, ys) - y + o.esp }; }
        return { x: o.x, y: o.y, w: o.w, h: o.h };
    }
    function n(v) { return Math.round(v * 100) / 100; }
    function rect(r, extra) { return '<rect x="' + n(r.x) + '" y="' + n(r.y) + '" width="' + n(r.w) + '" height="' + n(r.h) + '" ' + extra + "/>"; }
    function ptos(o) { return o.pts.map(function (p) { return n(p[0]) + "," + n(p[1]); }).join(" "); }

    function svg(o, i) {
        var s = "", capa = "";
        if (o.t === "texto") {
            if (o.capa) capa = rect(o.capa, 'fill="' + o.capa.cor + '"');
            var b = local(o);
            s += rect(b, 'fill="transparent"') + o.txt.split("\n").map(function (l, k) { return '<text x="' + n(o.x) + '" y="' + n(o.y + (k * AL + SOBE) * o.tam) + '" style="font:' + F.esc(cssFonte(o, o.tam)) + ';white-space:pre" fill="' + o.cor + '">' + F.esc(l) + "</text>"; }).join("");
        } else if (o.t === "img") s = '<image x="' + n(o.x) + '" y="' + n(o.y) + '" width="' + n(o.w) + '" height="' + n(o.h) + '" preserveAspectRatio="none" href="' + o.src + '"/>';
        else if (o.t === "tinta") s = '<polyline points="' + ptos(o) + '" fill="none" stroke="transparent" stroke-width="' + Math.max(12, o.esp) + '"/><polyline points="' + ptos(o) + '" fill="none" stroke="' + o.cor + '" stroke-width="' + o.esp + '" stroke-linecap="round" stroke-linejoin="round"/>';
        else if (o.t === "marca") s = rect(o, 'fill="' + o.cor + '" style="mix-blend-mode:multiply" opacity=".55"');
        else if (o.t === "ret") s = rect(o, 'fill="transparent" stroke="' + o.cor + '" stroke-width="' + o.esp + '"');
        else if (o.t === "tarja" && o.n) { // trocado por █: um bloco por letra
            var d = "", p = (o.v ? o.h : o.w) / o.n, k;
            for (k = 0; k < o.n; k++) d += o.v ? "M" + n(o.x) + " " + n(o.y + (k + 0.035) * p) + "h" + n(o.w) + "v" + n(p * 0.93) + "h" + n(-o.w) + "z" : "M" + n(o.x + (k + 0.035) * p) + " " + n(o.y) + "h" + n(p * 0.93) + "v" + n(o.h) + "h" + n(-p * 0.93) + "z";
            s = rect(o, 'fill="#fff"') + '<path d="' + d + '" fill="#000"/>';
        } else s = rect(o, 'fill="' + (o.t === "tarja" ? "#000" : "#fff") + '"');
        return '<g data-o="' + i + '" class="o-' + o.t + '">' + capa + (o.g ? '<g transform="rotate(' + o.g + " " + n(o.x) + " " + n(o.y) + ')">' + s + "</g>" : s) + "</g>";
    }

    function carregar(src) {
        return imgs[src] || (imgs[src] = new Promise(function (ok, erro) { var i = new Image(); i.onload = function () { ok(i); }; i.onerror = function () { erro(new Error("Imagem inválida")); }; i.src = src; }));
    }
    function girar(ctx, o) { if (o.g) { ctx.translate(o.x, o.y); ctx.rotate(o.g * Math.PI / 180); ctx.translate(-o.x, -o.y); } }
    async function pintar(ctx, objs, e) {
        for (var k = 0; k < objs.length; k++) {
            var o = objs[k];
            ctx.save(); ctx.scale(e, e);
            if (o.t === "texto") {
                if (o.capa) { ctx.fillStyle = o.capa.cor; ctx.fillRect(o.capa.x, o.capa.y, o.capa.w, o.capa.h); }
                girar(ctx, o);
                ctx.fillStyle = o.cor; ctx.font = cssFonte(o, o.tam); ctx.textBaseline = "alphabetic";
                o.txt.split("\n").forEach(function (l, i) { ctx.fillText(l, o.x, o.y + (i * AL + SOBE) * o.tam); });
            } else if (o.t === "img") { var im = await carregar(o.src); girar(ctx, o); ctx.drawImage(im, o.x, o.y, o.w, o.h); }
            else if (o.t === "tinta") { ctx.strokeStyle = o.cor; ctx.lineWidth = o.esp; ctx.lineCap = ctx.lineJoin = "round"; ctx.beginPath(); o.pts.forEach(function (p, i) { if (i) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]); }); if (o.pts.length === 1) ctx.lineTo(o.pts[0][0] + 0.01, o.pts[0][1]); ctx.stroke(); }
            else if (o.t === "marca") { ctx.globalCompositeOperation = "multiply"; ctx.globalAlpha = 0.55; ctx.fillStyle = o.cor; ctx.fillRect(o.x, o.y, o.w, o.h); }
            else if (o.t === "ret") { ctx.strokeStyle = o.cor; ctx.lineWidth = o.esp; ctx.strokeRect(o.x, o.y, o.w, o.h); }
            else if (o.t === "cobre") { ctx.fillStyle = "#fff"; ctx.fillRect(o.x, o.y, o.w, o.h); }
            ctx.restore();
        }
        // tarjas por último e em pixels inteiros: nada passa por cima nem vaza pela borda
        ctx.fillStyle = "#000";
        objs.forEach(function (o) { if (o.t !== "tarja") return; var x = Math.floor(o.x * e), y = Math.floor(o.y * e); ctx.fillRect(x, y, Math.ceil((o.x + o.w) * e) - x, Math.ceil((o.y + o.h) * e) - y); });
    }

    root.PdfDesenho = { caixa: caixa, local: local, giro: giro, svg: svg, pintar: pintar, carregar: carregar, cssFonte: cssFonte, AL: AL, SOBE: SOBE };
})(window);
