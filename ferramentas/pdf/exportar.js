/*
 * Gera o PDF final. Dois caminhos:
 * - editar(): usa a pdf-lib e mantém o texto e a qualidade do original. Se só há um arquivo com todas as
 *   páginas na ordem, altera o próprio documento (favoritos e formulário continuam); senão monta um novo.
 * - tarjar(): com qualquer tarja, TODAS as páginas viram imagem com as tarjas já pintadas, num arquivo novo.
 *   Não sobra texto, metadado, anexo, comentário ou camada do original. Depois o resultado é conferido.
 */
(function (root) {
    "use strict";
    var D = root.PdfDesenho, L = null;
    function lib() {
        if (L) return Promise.resolve(L);
        return new Promise(function (ok, erro) { var s = document.createElement("script"); s.src = "lib/pdf-lib.min.js"; s.onload = function () { L = root.PDFLib; ok(L); }; s.onerror = function () { erro(new Error("Não foi possível carregar o gravador de PDF. Verifique a internet.")); }; document.body.appendChild(s); });
    }
    function bytesDe(url) { var b = atob(url.slice(url.indexOf(",") + 1)), a = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) a[i] = b.charCodeAt(i); return a; }
    function cor(h) { return L.rgb(parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255); }

    // Tira da cópia o que puxaria junto páginas removidas: links internos e referências à página de origem.
    function limparAnot(doc) {
        var N = L.PDFName;
        doc.getPages().forEach(function (p) {
            p.node.delete(N.of("B"));
            var an = p.node.Annots(); if (!an) return;
            for (var i = an.size() - 1; i >= 0; i--) {
                var a = an.lookup(i);
                if (!(a instanceof L.PDFDict)) { an.remove(i); continue; }
                var ac = a.lookup(N.of("A")), tipo = ac instanceof L.PDFDict ? String(ac.lookup(N.of("S"))) : "";
                if (a.has(N.of("Dest")) || (tipo && tipo !== "/URI")) { an.remove(i); continue; }
                a.delete(N.of("P")); a.delete(N.of("AA"));
                if (String(a.lookup(N.of("Subtype"))) === "/Widget") a.delete(N.of("Parent"));
            }
        });
    }

    async function desenhar(doc, page, pg, cache) {
        if (!pg.objs.length) return;
        // leva (x, h - y) da tela para as coordenadas do PDF
        var v = pg.vt, det = v[0] * v[3] - v[1] * v[2], i = [v[3] / det, -v[1] / det, -v[2] / det, v[0] / det], dx = -v[4], dy = pg.h - v[5];
        var m = [i[0], i[1], -i[2], -i[3], i[0] * dx + i[2] * dy, i[1] * dx + i[3] * dy], H = pg.h;
        page.pushOperators(L.pushGraphicsState(), L.concatTransformationMatrix.apply(null, m));
        for (var k = 0; k < pg.objs.length; k++) {
            var o = pg.objs[k];
            if (o.t === "texto") {
                if (o.capa) page.drawRectangle({ x: o.capa.x, y: H - o.capa.y - o.capa.h, width: o.capa.w, height: o.capa.h, color: cor(o.capa.cor) });
                if (o.txt.trim()) { girar(page, o, H); await texto(doc, page, o, H, cache); page.pushOperators(L.popGraphicsState()); }
            } else if (o.t === "img") {
                if (!cache[o.src]) cache[o.src] = /^data:image\/jpeg/.test(o.src) ? await doc.embedJpg(bytesDe(o.src)) : await doc.embedPng(bytesDe(o.src));
                girar(page, o, H); page.drawImage(cache[o.src], { x: o.x, y: H - o.y - o.h, width: o.w, height: o.h }); page.pushOperators(L.popGraphicsState());
            } else if (o.t === "tinta") {
                var ops = [L.pushGraphicsState(), L.setStrokingColor(cor(o.cor)), L.setLineWidth(o.esp), L.setLineCap(L.LineCapStyle.Round), L.setLineJoin(L.LineJoinStyle.Round), L.moveTo(o.pts[0][0], H - o.pts[0][1])];
                o.pts.slice(1).forEach(function (p) { ops.push(L.lineTo(p[0], H - p[1])); });
                if (o.pts.length === 1) ops.push(L.lineTo(o.pts[0][0] + 0.01, H - o.pts[0][1]));
                ops.push(L.stroke(), L.popGraphicsState());
                page.pushOperators.apply(page, ops);
            } else {
                var r = { x: o.x, y: H - o.y - o.h, width: o.w, height: o.h };
                if (o.t === "marca") Object.assign(r, { color: cor(o.cor), opacity: 0.55, blendMode: L.BlendMode.Multiply });
                else if (o.t === "ret") Object.assign(r, { borderColor: cor(o.cor), borderWidth: o.esp });
                else r.color = cor("#ffffff");
                page.drawRectangle(r);
            }
        }
        page.pushOperators(L.popGraphicsState());
    }
    // giro em torno de (x, y); no PDF o eixo y sobe, por isso o sinal trocado. Quem chama fecha com popGraphicsState.
    function girar(page, o, H) {
        page.pushOperators(L.pushGraphicsState());
        if (!o.g) return;
        var a = -o.g * Math.PI / 180, c = Math.round(Math.cos(a)), s = Math.round(Math.sin(a)), x = o.x, y = H - o.y;
        page.pushOperators(L.concatTransformationMatrix(c, s, -s, c, x - c * x + s * y, y - s * x - c * y));
    }
    async function texto(doc, page, o, H, cache) {
        var S = L.StandardFonts, q = (o.neg ? 1 : 0) + (o.ital ? 2 : 0);
        var nomeF = { sans: [S.Helvetica, S.HelveticaBold, S.HelveticaOblique, S.HelveticaBoldOblique], serif: [S.TimesRoman, S.TimesRomanBold, S.TimesRomanItalic, S.TimesRomanBoldItalic], mono: [S.Courier, S.CourierBold, S.CourierOblique, S.CourierBoldOblique] }[o.fonte || "sans"][q];
        var f = cache[nomeF] || (cache[nomeF] = await doc.embedFont(nomeF)), ls = o.txt.replace(/\t/g, "    ").split("\n");
        var tem = cache.letras || (cache.letras = new Set(f.getCharacterSet())), da = ls.every(function (l) { return Array.from(l).every(function (c) { return tem.has(c.codePointAt(0)); }); });
        if (da) { ls.forEach(function (l, k) { if (l) page.drawText(l, { x: o.x, y: H - o.y - (k * D.AL + D.SOBE) * o.tam, size: o.tam, font: f, color: cor(o.cor) }); }); return; }
        // emoji, grego, cirílico...: as fontes padrão do PDF não têm; vai como imagem
        var b = D.local(o), e = Math.min(6, 4000 / Math.max(b.w, b.h)), c = document.createElement("canvas"), fol = o.tam * 0.2;
        c.width = Math.ceil((b.w + 2 * fol) * e); c.height = Math.ceil((b.h + 2 * fol) * e);
        await D.pintar(c.getContext("2d"), [Object.assign({}, o, { x: fol, y: fol, capa: null, g: 0 })], e);
        page.drawImage(await doc.embedPng(bytesDe(c.toDataURL("image/png"))), { x: b.x - fol, y: H - b.y - b.h - fol, width: c.width / e, height: c.height / e });
    }

    async function editar(paginas, docs, passo) {
        await lib();
        var usados = Array.from(new Set(paginas.map(function (p) { return p.src; }))), out, cache = {}, k;
        var um = usados.length === 1 && usados[0] && docs[usados[0]].num === paginas.length && paginas.every(function (p, i) { return p.idx === i; });
        async function abrir(id) { var d = docs[id]; return L.PDFDocument.load(d.bytes.slice(), { password: d.senha || "", updateMetadata: false, throwOnInvalidObject: false }); }
        if (um) {
            out = await abrir(usados[0]);
            // o campo de formulário fica por cima do que se desenha: se houver algo sobre ele, vira conteúdo fixo
            if (paginas.some(function (p) { return p.objs.some(function (o) { var b = D.caixa(o); return (p.campos || []).some(function (c) { return b.x < c.x + c.w && b.x + b.w > c.x && b.y < c.y + c.h && b.y + b.h > c.y; }); }); })) try { out.getForm().flatten(); } catch (e) { console.warn(e); }
        } else {
            out = await L.PDFDocument.create();
            for (k = 0; k < usados.length; k++) {
                if (!usados[k]) continue;
                var orig = await abrir(usados[k]), meus = paginas.filter(function (p) { return p.src === usados[k]; });
                limparAnot(orig);
                var cp = await out.copyPages(orig, meus.map(function (p) { return p.idx; }));
                meus.forEach(function (p, i) { p.copia = cp[i]; });
            }
        }
        for (k = 0; k < paginas.length; k++) {
            var p = paginas[k], page = um ? out.getPage(k) : p.src ? out.addPage(p.copia) : out.addPage([p.w, p.h]);
            delete p.copia;
            await desenhar(out, page, p, cache);
            if (p.rot) page.setRotation(L.degrees((page.getRotation().angle + p.rot) % 360));
            passo((k + 1) / paginas.length);
        }
        return out.save();
    }

    // desenhaPagina(pagina, escala) -> canvas com o conteúdo original e os objetos por cima
    async function tarjar(paginas, dpi, desenhaPagina, passo) {
        await lib();
        var out = await L.PDFDocument.create();
        for (var k = 0; k < paginas.length; k++) {
            var p = paginas[k], e = Math.min(dpi / 72, 8000 / Math.max(p.w, p.h), Math.sqrt(40e6 / (p.w * p.h))), c = await desenhaPagina(p, e);
            var blob = await new Promise(function (ok) { c.toBlob(ok, "image/jpeg", 0.88); });
            c.width = c.height = 0;
            if (!blob) throw new Error("Faltou memória para gerar a página " + (k + 1) + ". Escolha uma qualidade menor.");
            var im = await out.embedJpg(new Uint8Array(await blob.arrayBuffer())), page = out.addPage([p.w, p.h]);
            page.drawImage(im, { x: 0, y: 0, width: p.w, height: p.h });
            if (p.rot) page.setRotation(L.degrees(p.rot));
            passo((k + 1) / paginas.length);
        }
        return out.save();
    }
    root.PdfExportar = { editar: editar, tarjar: tarjar };
})(window);
