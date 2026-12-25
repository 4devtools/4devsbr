/*
 * Gera o PDF final. Dois caminhos:
 * - editar(): usa a pdf-lib e mantém o texto e a qualidade do original. Se só há um arquivo com todas as
 *   páginas na ordem, altera o próprio documento (favoritos e formulário continuam); senão monta um novo.
 * - anonimizar(): com qualquer tarja. O arquivo é novo e não herda metadados, anexos, comentários, links nem
 *   favoritos, mas a página continua a original, sem o que estava coberto: letra vira █ e contorno de letra sai do
 *   desenho (remover.js), e os pontos da imagem são pintados de preto (imagens.js). Página lida por OCR ganha uma
 *   camada de texto invisível, sem as palavras cobertas. Só vira imagem a página que não dá para limpar assim.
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

    // leva (x, h - y) da tela para as coordenadas do PDF. Quem chama fecha com popGraphicsState.
    function matriz(page, pg) { page.pushOperators.apply(page, opsMatriz(pg)); }
    function opsMatriz(pg) {
        var v = pg.vt, det = v[0] * v[3] - v[1] * v[2], i = [v[3] / det, -v[1] / det, -v[2] / det, v[0] / det], dx = -v[4], dy = pg.h - v[5];
        var m = [i[0], i[1], -i[2], -i[3], i[0] * dx + i[2] * dy, i[1] * dx + i[3] * dy];
        return [L.pushGraphicsState(), L.concatTransformationMatrix.apply(null, m)];
    }
    // põe os operadores antes de todo o conteúdo da página, ou seja, atrás de tudo
    function porAtras(doc, page, ops) {
        var c = doc.context, N = L.PDFName.of("Contents"), ct = page.node.Contents(), refs = ct instanceof L.PDFArray ? ct.asArray().slice() : ct ? [page.node.get(N)] : [];
        page.node.set(N, c.obj([c.register(c.flateStream(ops.join("\n") + "\n"))].concat(refs)));
    }
    async function desenhar(doc, page, pg, cache) {
        if (!pg.objs.length) return;
        var H = pg.h;
        matriz(page, pg);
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
                else r.color = cor(o.t === "tarja" ? "#000000" : "#ffffff");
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

    function abrirDoc(d) { return L.PDFDocument.load(d.bytes.slice(), { password: d.senha || "", updateMetadata: false, throwOnInvalidObject: false }); }
    async function editar(paginas, docs, passo) {
        await lib();
        var usados = Array.from(new Set(paginas.map(function (p) { return p.src; }))), out, cache = {}, k;
        var um = usados.length === 1 && usados[0] && docs[usados[0]].num === paginas.length && paginas.every(function (p, i) { return p.idx === i; });
        if (um) {
            out = await abrirDoc(docs[usados[0]]);
            // o campo de formulário fica por cima do que se desenha: se houver algo sobre ele, vira conteúdo fixo
            if (paginas.some(function (p) { return p.objs.some(function (o) { var b = D.caixa(o); return (p.campos || []).some(function (c) { return b.x < c.x + c.w && b.x + b.w > c.x && b.y < c.y + c.h && b.y + b.h > c.y; }); }); })) try { out.getForm().flatten(); } catch (e) { console.warn(e); }
        } else {
            out = await L.PDFDocument.create();
            for (k = 0; k < usados.length; k++) {
                if (!usados[k]) continue;
                var orig = await abrirDoc(docs[usados[k]]), meus = paginas.filter(function (p) { return p.src === usados[k]; });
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

    function toca(a, b) { return Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 1 && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 1; }
    // Por que a página tem de virar imagem ("" = o conteúdo dela pode ser limpo). ix: { imgs } da página.
    function motivoImagem(p, ix) {
        var m = "";
        p.objs.forEach(function (o) {
            if (m) return;
            if (o.t === "cobre" && ix.imgs.some(function (r) { return toca(o, r); })) m = "imagem";
            else if (o.t === "tarja" && p.objs.some(function (u) { return /^(texto|img|tinta)$/.test(u.t) && toca(o, D.caixa(u)); })) m = "objeto";
        });
        return m;
    }
    // O que as tarjas apagam além do texto. Tarja da busca (o.n) sobre texto comum não mexe em fundo, foto ou linha.
    function alvos(p, R) {
        var tj = p.objs.filter(function (o) { return o.t === "tarja"; }), tipo = root.PdfBusca.tipoTexto(R, p.w * p.h), oculto = R.todas.some(function (g) { return g.inv; });
        return {
            pedidos: [],
            vet: tj.filter(function (o) { return !o.n || tipo === "curvas"; }),
            img: tj.filter(function (o) { return !o.n || oculto || tipo === "curvas"; }) // letra invisível sobre imagem = digitalização com OCR
        };
    }
    function vaza(a, b) { return Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 0.3 && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 0.3; }
    // Camada de texto: o que o OCR leu, invisível, e um █ de verdade em cada tarja pintada.
    // O LibreOffice Draw ignora o modo invisível (3 Tr) e a transparência: por isso o texto lido também é branco e fica atrás de tudo.
    // palavras: [{ t, x, y, w, h (caixa), p0, p1 (linha de base), alt }]; ja: letras que o PDF já tem ali
    async function camada(doc, page, p, palavras, ja, giro, cache) {
        var tj = p.objs.filter(function (o) { return o.t === "tarja" && !o.n; }), todas = p.objs.filter(function (o) { return o.t === "tarja"; }), feitas = new Set(), ops = [], fundo = [], H = p.h;
        if (!tj.length && !palavras.length) return;
        var S = L.StandardFonts.Helvetica, f = cache[S] || (cache[S] = await doc.embedFont(S)), tem = cache.letras || (cache.letras = new Set(f.getCharacterSet()));
        page.node.setFontDictionary(L.PDFName.of("F4Txt"), f.ref); page.node.setFontDictionary(L.PDFName.of("F4Blc"), root.PdfRemover.fonteBloco(doc));
        function linha(fonte, tam, larg, x, y, dx, dy, hex, modo) { // (dx, dy): direção da leitura na tela
            (modo === 3 ? fundo : ops).push(L.PDFOperator.of("BT"), L.setFontAndSize(fonte, tam), L.setTextRenderingMode(modo), L.PDFOperator.of("Tz", [L.PDFNumber.of(larg)]), L.PDFOperator.of("Tm", [dx, -dy, dy, dx, x, H - y].map(function (v) { return L.PDFNumber.of(v); })), L.showText(hex), L.PDFOperator.of("ET"));
        }
        function blocos(o) {
            if (feitas.has(o)) return; feitas.add(o);
            var g = palavras.length ? giro : o.h > o.w * 1.5 ? 90 : 0, deita = g % 180, c = deita ? o.h : o.w, e = deita ? o.w : o.h, tam = e / 1.16, n = Math.max(1, Math.min(400, o.c || Math.round(c / (e * 0.5)))), b = 0.235 * tam;
            var q = { 0: [o.x, o.y + o.h - b, 1, 0], 90: [o.x + o.w - b, o.y + o.h, 0, -1], 180: [o.x + o.w, o.y + b, -1, 0], 270: [o.x + b, o.y, 0, 1] }[g];
            if (e > 0.5) linha("F4Blc", tam, 100 * c / (n * tam), q[0], q[1], q[2], q[3], L.PDFHexString.of("62".repeat(n)), 0);
        }
        palavras.forEach(function (w) {
            var sob = todas.filter(function (o) { return vaza(o, w); });
            if (sob.length) { sob.forEach(function (o) { if (!o.n) blocos(o); }); return; }
            if (ja.some(function (g) { return vaza({ x: g.x0, y: g.y0, w: g.x1 - g.x0, h: g.y1 - g.y0 }, w); })) return;
            var t = Array.from(w.t).filter(function (c) { return tem.has(c.codePointAt(0)); }).join(""), dx = w.p1[0] - w.p0[0], dy = w.p1[1] - w.p0[1], c = Math.hypot(dx, dy), tam = Math.max(2, w.alt), nat = t && f.widthOfTextAtSize(t, tam);
            if (t && c > 0.5) linha("F4Txt", tam, 100 * c / nat, w.p0[0], w.p0[1], dx / c, dy / c, f.encodeText(t + " "), 3);
        });
        tj.forEach(blocos);
        if (ops.length) { matriz(page, p); page.pushOperators.apply(page, ops); page.pushOperators(L.popGraphicsState()); }
        if (fundo.length) porAtras(doc, page, opsMatriz(p).concat(L.setFillingColor(L.rgb(1, 1, 1)), fundo, L.popGraphicsState()));
    }
    function zonas(p) {
        var z = [];
        p.objs.forEach(function (o) {
            if (o.t === "tarja") z.push({ x: o.x, y: o.y, w: o.w, h: o.h, rem: 1, justa: !!o.n });
            else if (o.t === "cobre") z.push({ x: o.x, y: o.y, w: o.w, h: o.h, rem: 2 });
            else if (o.capa) z.push({ x: o.capa.x, y: o.capa.y, w: o.capa.w, h: o.capa.h, rem: 2 });
        });
        return z;
    }

    // ctx: { pdfjs, abrir(bytes) -> documento do pdf.js, dpi, desenhaPagina(pagina, escala) -> canvas, passo, forcar: Set de posições,
    //   tudoImagem: true para todas as páginas em imagem, lido(pagina) -> { giro, palavras } do OCR, ou null }
    // Devolve { bytes, imagens: Map(posição -> motivo) }.
    async function anonimizar(paginas, docs, ctx) {
        await lib();
        var B = root.PdfBusca, Rm = root.PdfRemover, k, meio = await L.PDFDocument.create(), img = new Map(), letrasDe = new Map(), orig = {}, cache = {};
        ctx.forcar.forEach(function (i) { img.set(i, "estrutura"); });
        if (ctx.tudoImagem) paginas.forEach(function (_, i) { img.set(i, "pedido"); });
        // 1. cópia sem anotações, campos e tudo o que não é conteúdo de página
        for (k = 0; k < paginas.length; k++) {
            var p = paginas[k], o = p.src && orig[p.src];
            if (p.src && !o) {
                o = orig[p.src] = { ok: {} };
                try {
                    o.doc = await abrirDoc(docs[p.src]);
                    var af = o.doc.catalog.lookup(L.PDFName.of("AcroForm"));
                    if (af instanceof L.PDFDict && String(af.lookup(L.PDFName.of("NeedAppearances"))) === "true") o.doc.getForm().updateFieldAppearances();
                } catch (e) { console.warn(e); if (!o.doc) o.falhou = true; else o.semCampos = true; }
                var oc = await docs[p.src].pdf.getOptionalContentConfig(), gr = oc && oc.getGroups && oc.getGroups();
                o.oculta = !!gr && Object.keys(gr).some(function (g) { return !gr[g].visible; });
            }
            var pg = null;
            if (o && !o.falhou) try {
                var po = o.doc.getPage(p.idx);
                if (!(p.idx in o.ok)) { var temW = o.semCampos && !!po.node.Annots(); o.ok[p.idx] = Rm.achatar(o.doc, po, o.oculta) && !temW; }
                if (!o.ok[p.idx] && !img.has(k)) img.set(k, "estrutura");
                pg = (await meio.copyPages(o.doc, [p.idx]))[0];
            } catch (e) { console.warn(e); pg = null; }
            if (p.src && !pg) img.set(k, "estrutura");
            meio.addPage(pg || [p.w, p.h]);
            ctx.passo(0.2 * (k + 1) / paginas.length);
        }
        var bytes = await meio.save({ updateFieldAppearances: false }), limpo = await L.PDFDocument.load(bytes, { updateMetadata: false }), pj = await ctx.abrir(bytes);
        // 2. tira as letras
        for (k = 0; k < paginas.length; k++) {
            if (!img.has(k)) try {
                var pp = await pj.getPage(k + 1), R = await B.letras(pp, ctx.pdfjs.OPS), m = motivoImagem(paginas[k], { imgs: R.imgs });
                pp.cleanup();
                if (m) img.set(k, m);
                else {
                    var cfg = alvos(paginas[k], R);
                    B.marcarZonas(R.todas, zonas(paginas[k])); Rm.limparPagina(limpo, limpo.getPage(k), R, !!paginas[k].src && orig[paginas[k].src].oculta, cfg);
                    await root.PdfImagens.pintar(limpo, cfg.pedidos, ctx);
                    letrasDe.set(k, R.letras.filter(function (g) { return g.u.trim(); }));
                }
            } catch (e) { console.warn("Página " + (k + 1) + ":", e); img.set(k, /^(camada|desenho|imagem)$/.test(e.message) ? e.message : "estrutura"); }
            ctx.passo(0.2 + 0.5 * (k + 1) / paginas.length);
        }
        await pj.destroy();
        // 3. arquivo final: só o que as páginas limpas alcançam é copiado
        var out = await L.PDFDocument.create(), idx = paginas.map(function (_, i) { return i; }).filter(function (i) { return !img.has(i); }), cp = await out.copyPages(limpo, idx), pos = 0;
        for (k = 0; k < paginas.length; k++) {
            p = paginas[k];
            var lido = !ctx.tudoImagem && !ctx.forcar.has(k) && ctx.lido(p), page;
            if (img.has(k)) page = await paginaImagem(out, p, ctx.dpi, ctx.desenhaPagina, k);
            else {
                page = out.addPage(cp[pos++]); var objs = p.objs.filter(function (x) { return x.t !== "tarja"; }).concat(p.objs.filter(function (x) { return x.t === "tarja" && !x.n; }));
                await desenhar(out, page, Object.assign({}, p, { objs: objs }), cache);
                if (p.rot) page.setRotation(L.degrees((page.getRotation().angle + p.rot) % 360));
            }
            if (!ctx.tudoImagem && !ctx.forcar.has(k)) await camada(out, page, p, lido ? lido.palavras : [], letrasDe.get(k) || [], lido ? lido.giro : 0, cache);
            ctx.passo(0.7 + 0.3 * (k + 1) / paginas.length);
        }
        return { bytes: await out.save(), imagens: img };
    }

    async function paginaImagem(out, p, dpi, desenhaPagina, k) {
        var e = Math.min(dpi / 72, 8000 / Math.max(p.w, p.h), Math.sqrt(40e6 / (p.w * p.h))), c = await desenhaPagina(p, e);
        var blob = await new Promise(function (ok) { c.toBlob(ok, "image/jpeg", 0.88); });
        c.width = c.height = 0;
        if (!blob) throw new Error("Faltou memória para gerar a página " + (k + 1) + ". Escolha uma qualidade menor.");
        var im = await out.embedJpg(new Uint8Array(await blob.arrayBuffer())), page = out.addPage([p.w, p.h]);
        page.drawImage(im, { x: 0, y: 0, width: p.w, height: p.h });
        if (p.rot) page.setRotation(L.degrees(p.rot));
        return page;
    }
    async function emImagem(paginas, dpi, desenhaPagina, passo) {
        await lib();
        var out = await L.PDFDocument.create();
        for (var k = 0; k < paginas.length; k++) { await paginaImagem(out, paginas[k], dpi, desenhaPagina, k); passo((k + 1) / paginas.length); }
        return out.save();
    }
    root.PdfExportar = { editar: editar, anonimizar: anonimizar, emImagem: emImagem, motivoImagem: motivoImagem, zonas: zonas };
})(window);
