/*
 * Pinta de preto, dentro da própria imagem do PDF, os pontos que ficam debaixo das tarjas. O resto da página não muda.
 *
 * A imagem é decodificada pelo pdf.js, sozinha numa página do tamanho dela (um ponto do PDF = um ponto da imagem):
 * assim valem todos os formatos (JPEG, JPEG 2000, fax, JBIG2...). As máscaras de transparência também são pintadas,
 * porque em digitalizações compactadas é nelas que fica o formato das letras.
 */
(function (root) {
    "use strict";
    var L = null;
    function N(s) { return L.PDFName.of(s); }
    function num(d, k) { var v = d.lookup(N(k)); return v && v.asNumber ? v.asNumber() : 0; }
    function falha() { return new Error("imagem"); }

    // imagem do PDF -> canvas, sem as máscaras
    async function abrir(doc, st, comoMascara, ctx) {
        var W = num(st.dict, "Width"), H = num(st.dict, "Height");
        if (!(st instanceof L.PDFRawStream) || !W || !H || W > 16000 || H > 16000 || W * H > 50e6) throw falha();
        var d = st.dict.clone(doc.context); ["SMask", "Mask"].forEach(function (k) { d.delete(N(k)); });
        if (comoMascara) { d.set(N("ImageMask"), doc.context.obj(true)); d.delete(N("ColorSpace")); }
        var mini = await L.PDFDocument.create(), c = mini.context, cp = L.PDFObjectCopier.for(doc.context, c).copy(L.PDFRawStream.of(d, st.contents)), pg = mini.addPage([W, H]);
        pg.node.set(N("Resources"), c.obj({ XObject: { I: c.register(cp) } }));
        pg.node.set(N("Contents"), c.register(c.flateStream("q " + W + " 0 0 " + H + " 0 0 cm /I Do Q")));
        var pj = await ctx.abrir(await mini.save()), cv = document.createElement("canvas"); cv.width = W; cv.height = H;
        try {
            var p = await pj.getPage(1), erro = false, lista = await p.getOperatorList();
            // imagem que o pdf.js não conseguiu ler some da lista: melhor a página inteira virar imagem
            erro = !lista.fnArray.some(function (f) { return f === ctx.pdfjs.OPS.paintImageXObject || f === ctx.pdfjs.OPS.paintImageMaskXObject || f === ctx.pdfjs.OPS.paintInlineImageXObject || f === ctx.pdfjs.OPS.paintSolidColorImageMask; });
            if (erro) throw falha();
            await p.render({ canvasContext: cv.getContext("2d", { willReadFrequently: true }), viewport: p.getViewport({ scale: 1 }) }).promise;
        } finally { await pj.destroy(); }
        return cv;
    }
    function pintar(cv, cm, zonas, cor) {
        var x = cv.getContext("2d"), det = cm[0] * cm[3] - cm[1] * cm[2]; if (!det) throw falha();
        x.setTransform(1, 0, 0, 1, 0, 0); x.fillStyle = x.strokeStyle = cor; x.lineWidth = 2;
        zonas.forEach(function (z) {
            x.beginPath();
            [[z.x, z.y], [z.x + z.w, z.y], [z.x + z.w, z.y + z.h], [z.x, z.y + z.h]].forEach(function (p) {
                var a = p[0] - cm[4], b = p[1] - cm[5]; // da tela para o quadrado 1x1 da imagem, e dele para os pontos
                x.lineTo((cm[3] * a - cm[2] * b) / det * cv.width, (1 - (cm[0] * b - cm[1] * a) / det) * cv.height);
            });
            x.closePath(); x.fill(); x.stroke();
        });
    }
    async function compactar(b) {
        if (!root.CompressionStream) return null;
        return new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new CompressionStream("deflate"))).arrayBuffer());
    }
    // canvas -> fluxo do PDF, no formato mais próximo do original: 1 bit, tons de cinza, cor ou JPEG
    async function gravar(doc, cv, st, mascara) {
        var W = cv.width, H = cv.height, c = doc.context, px = cv.getContext("2d").getImageData(0, 0, W, H).data, n = W * H, i, pb = true, cinza = true;
        var filtro = String(st.dict.lookup(N("Filter")) || ""), perde = /DCT|JPX/.test(filtro);
        for (i = 0; i < px.length && (pb || cinza); i += 4) {
            var r = px[i]; if (Math.abs(r - px[i + 1]) > 1 || Math.abs(r - px[i + 2]) > 1) { cinza = pb = false; } else if (r > 4 && r < 251) pb = false;
        }
        var d = { Type: "XObject", Subtype: "Image", Width: W, Height: H }, b;
        if (cinza && num(st.dict, "BitsPerComponent") === 1) pb = true; // fax: um tom só, mesmo que o desenho tenha suavizado
        if (mascara === "recorte" || (pb && !perde && mascara !== "smask")) {
            var lin = (W + 7) >> 3; b = new Uint8Array(lin * H);
            for (i = 0; i < n; i++) if (px[i * 4] > 127) b[((i / W) | 0) * lin + ((i % W) >> 3)] |= 128 >> ((i % W) & 7);
            d.BitsPerComponent = 1; if (mascara === "recorte") d.ImageMask = true; else d.ColorSpace = "DeviceGray";
        } else if (perde && mascara !== "smask") {
            var bl = await new Promise(function (ok) { cv.toBlob(ok, "image/jpeg", 0.92); }); if (!bl) throw falha();
            return { d: Object.assign(d, { BitsPerComponent: 8, ColorSpace: "DeviceRGB", Filter: "DCTDecode" }), b: new Uint8Array(await bl.arrayBuffer()) };
        } else {
            var t = cinza || mascara === "smask" ? 1 : 3; b = new Uint8Array(n * t);
            if (t === 1) for (i = 0; i < n; i++) b[i] = px[i * 4]; else for (i = 0; i < n; i++) { b[i * 3] = px[i * 4]; b[i * 3 + 1] = px[i * 4 + 1]; b[i * 3 + 2] = px[i * 4 + 2]; }
            d.BitsPerComponent = 8; d.ColorSpace = t === 1 ? "DeviceGray" : "DeviceRGB";
        }
        var z = await compactar(b); if (z) d.Filter = "FlateDecode";
        return { d: d, b: z || b };
    }

    // pedidos: de PdfRemover.limparPagina. ctx: { abrir, pdfjs }
    async function pintarImagens(doc, pedidos, ctx) {
        L = root.PDFLib;
        for (var k = 0; k < pedidos.length; k++) {
            var q = pedidos[k], d = q.img.dict, c = doc.context, sm = d.lookup(N("SMask")), mk = d.lookup(N("Mask")), recorte = String(d.lookup(N("ImageMask"))) === "true";
            // cor que vale como transparente ou máscara dentro do próprio JPEG 2000: trocar os pontos mudaria o sentido
            if (mk instanceof L.PDFArray || num(d, "SMaskInData") || (sm && sm.dict && sm.dict.has(N("Matte")))) throw falha();
            var cv = await abrir(doc, q.img, recorte, ctx);
            pintar(cv, q.cm, q.zonas, recorte ? "#fff" : "#000");
            var g = await gravar(doc, cv, q.img, recorte ? "recorte" : ""); cv.width = 0;
            for (var m = 0; m < 2; m++) {
                var s = m ? mk : sm; if (!s || !s.dict) continue;
                cv = await abrir(doc, s, !!m, ctx); pintar(cv, q.cm, q.zonas, m ? "#000" : "#fff"); // fica opaco
                var h = await gravar(doc, cv, s, m ? "recorte" : "smask"); cv.width = 0;
                g.d[m ? "Mask" : "SMask"] = c.register(L.PDFRawStream.of(c.obj(h.d), h.b));
            }
            if (d.has(N("Interpolate"))) g.d.Interpolate = String(d.lookup(N("Interpolate"))) === "true";
            c.assign(q.ref, L.PDFRawStream.of(c.obj(g.d), g.b));
        }
    }
    root.PdfImagens = { pintar: pintarImagens };
})(window);
