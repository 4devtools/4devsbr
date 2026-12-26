/*
 * Posição exata de cada letra do PDF e busca de valores para as tarjas. window.PdfBusca (require no Node).
 *
 * letras(page): percorre as operações de desenho do pdf.js e devolve cada letra com a sua caixa, em
 *   coordenadas da tela (escala 1, origem no alto à esquerda, com a rotação original da página).
 *   Devolve { letras (com texto), todas, ops (letras de cada operação de texto), imgs e curvas (caixas), vt (matriz da página para a tela) }.
 * A busca corre o texto em duas ordens: a do arquivo e a das linhas na tela (alguns programas gravam as
 * letras fora de ordem). Ignora espaços, maiúsculas, acentos e, em valores com 5 ou mais letras/números,
 * a pontuação: "12345678900" acha "123.456.789-00".
 */
(function (root) {
    "use strict";
    function mul(m, n) { return [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]]; }
    function pt(m, x, y) { return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]; }
    var ID = [1, 0, 0, 1, 0, 0];

    function pegaFonte(page, id) {
        return new Promise(function (ok) {
            var t = setTimeout(function () { ok(null); }, 8000);
            try { page.commonObjs.get(id, function (f) { clearTimeout(t); ok(f); }); } catch (e) { clearTimeout(t); ok(null); }
        });
    }

    async function letras(page, OPS) {
        var vt = page.getViewport({ scale: 1 }).transform, lista = await page.getOperatorList();
        var fn = lista.fnArray, ar = lista.argsArray, fontes = {}, i, todas = [], porOp = [], imgs = [], curvas = [], W = page.getViewport({ scale: 1 }).width, H = page.getViewport({ scale: 1 }).height;
        for (i = 0; i < fn.length; i++) if (fn[i] === OPS.setFont && !(ar[i][0] in fontes)) fontes[ar[i][0]] = await pegaFonte(page, ar[i][0]);
        var s = { ctm: vt.slice(), f: null, tam: 0, tc: 0, tw: 0, th: 1, ts: 0, tl: 0, tr: 0 }, pilha = [], tm = ID, tlm = ID, out = [];
        function salva() { pilha.push(Object.assign({}, s)); }
        function volta() { if (pilha.length) s = pilha.pop(); }
        function novaLinha(x, y) { tlm = mul(tlm, [1, 0, 0, 1, x, y]); tm = tlm; }
        for (i = 0; i < fn.length; i++) {
            var a = ar[i];
            switch (fn[i]) {
                case OPS.save: salva(); break;
                case OPS.restore: volta(); break;
                case OPS.transform: s.ctm = mul(s.ctm, a); break;
                case OPS.paintFormXObjectBegin: salva(); if (a[0]) s.ctm = mul(s.ctm, a[0]); break;
                case OPS.paintFormXObjectEnd: volta(); break;
                case OPS.beginAnnotation: salva(); s.ctm = mul(mul(vt, a[2] || ID), a[3] || ID); break;
                case OPS.endAnnotation: volta(); break;
                case OPS.beginText: tm = tlm = ID; break;
                case OPS.setCharSpacing: s.tc = a[0]; break;
                case OPS.setWordSpacing: s.tw = a[0]; break;
                case OPS.setHScale: s.th = a[0] / 100; break;
                case OPS.setTextRise: s.ts = a[0]; break;
                case OPS.setLeading: s.tl = -a[0]; break; // o pdf.js já entrega com o sinal trocado
                case OPS.setLeadingMoveText: s.tl = a[1]; novaLinha(a[0], a[1]); break;
                case OPS.moveText: novaLinha(a[0], a[1]); break;
                case OPS.nextLine: novaLinha(0, s.tl); break;
                case OPS.setTextMatrix: tlm = tm = (a.length === 6 ? a : a[0]).slice(); break;
                case OPS.setFont: s.f = a[0]; s.tam = a[1]; break;
                case OPS.setGState: (a[0] || []).forEach(function (g) { if (g[0] === "Font" && g[1]) { s.f = g[1][0]; s.tam = g[1][1]; } }); break;
                case OPS.setTextRenderingMode: s.tr = a[0]; break;
                case OPS.paintImageXObject: case OPS.paintInlineImageXObject: case OPS.paintImageMaskXObject: imagem(ID); break;
                case OPS.paintImageXObjectRepeat: for (var q = 0; q < a[3].length; q += 2) imagem([a[1], 0, 0, a[2], a[3][q], a[3][q + 1]]); break;
                case OPS.paintImageMaskXObjectRepeat: for (q = 0; q < a[5].length; q += 2) imagem([a[1], a[2], a[3], a[4], a[5][q], a[5][q + 1]]); break;
                case OPS.paintImageMaskXObjectGroup: a[0].forEach(function (x) { imagem(x.transform); }); break;
                case OPS.paintInlineImageXObjectGroup: a[1].forEach(function (x) { imagem(x.transform); }); break;
                case OPS.constructPath: caminho(a[0], a[1]); break;
                case OPS.showText: mostra(a[0]); break;
            }
        }
        function caixa(ps, lista) {
            var xs = ps.map(function (p) { return p[0]; }), ys = ps.map(function (p) { return p[1]; });
            var x0 = Math.max(0, Math.min.apply(null, xs)), y0 = Math.max(0, Math.min.apply(null, ys)), x1 = Math.min(W, Math.max.apply(null, xs)), y1 = Math.min(H, Math.max.apply(null, ys));
            if (x1 > x0 && y1 > y0) lista.push({ x: x0, y: y0, w: x1 - x0, h: y1 - y0 });
        }
        function imagem(m) { var M = mul(s.ctm, m); caixa([pt(M, 0, 0), pt(M, 1, 0), pt(M, 0, 1), pt(M, 1, 1)], imgs); }
        // desenhos com curvas ou muitos traços podem ser texto em contorno ou assinatura
        function caminho(ops, c) {
            var k = 0, ps = [], seg = 0, curva = false;
            ops.forEach(function (o) {
                var n = o === OPS.curveTo ? 6 : o === OPS.curveTo2 || o === OPS.curveTo3 || o === OPS.rectangle ? 4 : o === OPS.moveTo || o === OPS.lineTo ? 2 : 0;
                if (o === OPS.rectangle) { k += 4; return; }
                if (n > 2) curva = true; else if (o === OPS.lineTo) seg++;
                for (var j = 0; j < n; j += 2) if (ps.length < 5000) ps.push(pt(s.ctm, c[k + j], c[k + j + 1]));
                k += n;
            });
            if (ps.length && (curva || seg > 8)) caixa(ps, curvas);
        }
        function mostra(gs) {
            var desta = []; porOp.push(desta);
            var f = fontes[s.f], fm = f && f.fontMatrix ? f.fontMatrix[0] : 0.001, vert = !!(f && f.vertical);
            // a altura mínima cobre acento em maiúscula, mesmo quando a fonte declara menos
            var sobe = f && f.ascent > 0 ? Math.min(1.15, Math.max(0.95, f.ascent)) : 0.95, desce = f && f.descent < 0 ? Math.max(-0.4, Math.min(-0.27, f.descent)) : -0.27;
            // fonte tipo 3: altura pela caixa da própria fonte
            if (f && f.isType3Font && f.bbox && f.bbox[3] > f.bbox[1]) { sobe = Math.max(0.95, Math.min(1.5, f.bbox[3] * Math.abs(f.fontMatrix[3]))); desce = Math.min(-0.2, Math.max(-0.6, f.bbox[1] * Math.abs(f.fontMatrix[3]))); }
            for (var k = 0; k < gs.length; k++) {
                var g = gs[k];
                if (typeof g === "number") { var d = -g / 1000 * s.tam; tm = mul(tm, vert ? [1, 0, 0, 1, 0, d] : [1, 0, 0, 1, d * s.th, 0]); continue; }
                if (!g) continue;
                var w = (g.width || 0) * fm, esp = s.tc + (g.isSpace ? s.tw : 0), M = mul(s.ctm, tm), q;
                if (vert) {
                    var vm = g.vmetric || [-(g.width || 1000), (g.width || 1000) / 2, 880], av = vm[0] * fm * s.tam;
                    q = [[-0.5 * s.tam, 0], [0.5 * s.tam, 0], [-0.5 * s.tam, av], [0.5 * s.tam, av]];
                } else q = [[0, s.ts + desce * s.tam], [w * s.tam * s.th, s.ts + desce * s.tam], [0, s.ts + sobe * s.tam], [w * s.tam * s.th, s.ts + sobe * s.tam]];
                var p = q.map(function (c) { return pt(M, c[0], c[1]); }), xs = p.map(function (c) { return c[0]; }), ys = p.map(function (c) { return c[1]; });
                var o = pt(M, 0, s.ts), sx = Math.sign(s.tam * s.th) || 1, dx = M[0] * sx, dy = M[1] * sx, tam = Math.abs(s.tam) * Math.hypot(M[2], M[3]);
                var u = g.unicode || "";
                var grau = Math.atan2(dy, dx) * 180 / Math.PI, r = Math.round(grau / 90) * 90;
                var L = { u: u === "\u0000" ? "" : u, cod: g.originalCharCode, adv: (w * s.tam + esp) * s.th, inv: s.tr === 3 || s.tr === 7, vert: vert, x0: Math.min.apply(null, xs), y0: Math.min.apply(null, ys), x1: Math.max.apply(null, xs), y1: Math.max.apply(null, ys), ox: o[0], oy: o[1], ang: Math.abs(grau - r) < 2 ? (r + 360) % 360 : 1000 + (Math.round(grau) + 360) % 360, tam: tam, f: f };
                todas.push(L); desta.push(L); if (L.u) out.push(L);
                if (vert) tm = mul(tm, [1, 0, 0, 1, 0, av - esp]); else tm = mul(tm, [1, 0, 0, 1, (w * s.tam + esp) * s.th, 0]);
            }
        }
        return { letras: out, todas: todas, ops: porOp, imgs: imgs, curvas: curvas, vt: vt };
    }

    // Por que a busca não lê a página ("" = lê): "curvas" (letras viraram desenho), "imagem" (digitalizada) ou "codigo" (fonte sem tabela de caracteres)
    function semTexto(r) { return !r.letras.some(function (g) { return g.u.trim(); }); }
    function tipoTexto(r, area) {
        var letra = r.curvas.filter(function (c) { return c.h > 2 && c.h < 45 && c.w < 45; }).length, foto = r.imgs.reduce(function (s, m) { return Math.max(s, m.w * m.h); }, 0) / area;
        if (semTexto(r)) return foto > 0.5 ? "imagem" : r.curvas.length ? "curvas" : r.imgs.some(function (m) { return m.w * m.h > 0.003 * area; }) ? "imagem" : "";
        if (letra > 60 && letra > r.letras.length) return "curvas";
        // sem tabela, os códigos caem em áreas sem letra: controle, uso privado, desconhecido
        var v = r.todas.filter(function (g) { return g.u !== " "; }), ruim = v.filter(function (g) { return !g.u || /^[\u0000-\u001f\u007f-\u009f\ue000-\uf8ff\ufffd]/.test(g.u); }).length;
        return v.length > 10 && ruim > v.length * 0.15 ? "codigo" : "";
    }

    // posição ao longo da linha (a), fim (b) e linha de base (l), conforme a direção do texto
    function eixo(g) {
        switch (g.ang) {
            case 0: return { a: g.x0, b: g.x1, l: g.oy };
            case 90: return { a: g.y0, b: g.y1, l: -g.ox };
            case 180: return { a: -g.x1, b: -g.x0, l: -g.oy };
            case 270: return { a: -g.y1, b: -g.y0, l: g.ox };
        }
        var r = (g.ang - 1000) * Math.PI / 180, c = Math.cos(r), s = Math.sin(r), p = g.ox * c + g.oy * s;
        return { a: p, b: p + g.tam * 0.5, l: -g.ox * s + g.oy * c };
    }

    // Linhas como aparecem na tela: [[índices em ordem]]. Letra do OCR segue a posição da palavra (px) e a ordem da leitura
    function linhas(gs) {
        var porAng = new Map(), out = [];
        gs.forEach(function (g, i) { if (!porAng.has(g.ang)) porAng.set(g.ang, []); porAng.get(g.ang).push({ i: i, e: eixo(g), t: g.tam, p: g.px }); });
        porAng.forEach(function (l) {
            l.sort(function (p, q) { return p.e.l - q.e.l; });
            var atual = [], base = null;
            function fecha() { if (atual.length) { atual.sort(function (p, q) { return (p.p === undefined ? p.e.a - q.e.a : p.p - q.p) || p.i - q.i; }); out.push(atual.map(function (x) { return x.i; })); } atual = []; }
            l.forEach(function (x) {
                if (atual.length && Math.abs(x.e.l - base) > 0.35 * Math.min(x.t, atual[atual.length - 1].t)) fecha();
                if (!atual.length) base = x.e.l;
                atual.push(x);
            });
            fecha();
        });
        return out;
    }

    // distância entre duas letras vizinhas em tamanhos de letra; Infinity se estão em linhas diferentes
    function vao(g, h) {
        if (g.ang !== h.ang) return Infinity;
        var a = eixo(g), b = eixo(h), t = Math.max(g.tam, h.tam) || 1;
        if (Math.abs(a.l - b.l) > 0.5 * t) return Infinity;
        return (b.a - a.b) / t;
    }
    function simples(s) { return s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase(); }
    var ALNUM = /[\p{L}\p{N}]/u, NAOALNUM = /[^\p{L}\p{N}]/gu, BRANCO = /[\s\u00ad\u200b-\u200f\u2060\ufeff]/g;

    // Texto corrido numa ordem, com o índice da letra de cada caractere. Vãos grandes viram \u0001 (não casam).
    function fluxo(gs, ordem, comPont) {
        var t = "", m = [];
        for (var k = 0; k < ordem.length; k++) {
            var g = gs[ordem[k]];
            if (k) { var v = vao(gs[ordem[k - 1]], g); if (v !== Infinity && (v > 3 || v < -30)) { t += "\u0001"; m.push(-1); } }
            var u = simples(g.u).replace(BRANCO, "");
            if (!comPont) u = u.replace(NAOALNUM, "");
            for (var c = 0; c < u.length; c++) { t += u[c]; m.push(ordem[k]); }
        }
        return { t: t, m: m };
    }
    function indice(gs) {
        var lin = linhas(gs), geo = [].concat.apply([], lin), arq = gs.map(function (_, i) { return i; });
        var cache = {};
        function pos(o) { var p = new Int32Array(gs.length); o.forEach(function (g, i) { p[g] = i; }); return p; }
        return { gs: gs, linhas: lin, ordens: [{ o: arq, pos: pos(arq) }, { o: geo, pos: pos(geo) }], fluxo: function (k, cp) { var c = k + (cp ? "p" : ""); return cache[c] || (cache[c] = fluxo(gs, this.ordens[k].o, cp)); } };
    }

    // a letra vizinha está grudada e é letra/número? (para "só palavras inteiras")
    function grudada(ix, ord, gi, passo) {
        var p = ord.pos[gi] + passo;
        if (p < 0 || p >= ord.o.length) return false;
        var v = ix.gs[ord.o[p]], g = ix.gs[gi], us = v.u.replace(BRANCO, ""), c = passo < 0 ? us.slice(-1) : us[0];
        if (!c || !ALNUM.test(c)) return false;
        var d = passo < 0 ? vao(v, g) : vao(g, v);
        return d < 0.15 && d > -1.5;
    }

    // Da posição a até b na ordem, esticando até completar as palavras das pontas
    function palavras(ix, ord, a, b) {
        while (a > 0 && grudada(ix, ord, ord.o[a], -1)) a--;
        while (b < ord.o.length - 1 && grudada(ix, ord, ord.o[b], 1)) b++;
        return ord.o.slice(a, b + 1);
    }
    function limpo(v) { return simples(v).replace(BRANCO, "").replace(NAOALNUM, ""); }

    // Devolve [[índices das letras]] para um valor. Cada ocorrência aparece uma vez.
    function achar(ix, valor, inteira) {
        var v = simples(valor).replace(BRANCO, ""), an = v.replace(NAOALNUM, ""), comPont = an.length < 5, alvo = comPont ? v : an, res = [], vistos = new Set();
        if (!alvo) return res;
        ix.ordens.forEach(function (ord, k) {
            var f = ix.fluxo(k, comPont), p = -1;
            while ((p = f.t.indexOf(alvo, p + 1)) >= 0) {
                var l = Array.from(new Set(f.m.slice(p, p + alvo.length)));
                if (inteira) {
                    // ligaduras ("fi") no começo ou fim também contam como grudadas
                    if ((p && f.m[p - 1] === f.m[p]) || f.m[p + alvo.length] === f.m[p + alvo.length - 1]) continue;
                    if (ALNUM.test(alvo[0]) && grudada(ix, ord, l[0], -1)) continue;
                    if (ALNUM.test(alvo[alvo.length - 1]) && grudada(ix, ord, l[l.length - 1], 1)) continue;
                }
                // dentro do valor, a pontuação que ficou de fora da busca também é coberta
                var a = ord.pos[l[0]], b = ord.pos[l[l.length - 1]], tudo = ord.o.slice(a, b + 1);
                novo(res, vistos, tudo);
            }
        });
        return res;
    }
    function novo(res, vistos, l) {
        var ch = l.slice().sort(function (a, b) { return a - b; });
        if (ch.every(function (i) { return vistos.has(i); })) return;
        ch.forEach(function (i) { vistos.add(i); });
        res.push(l);
    }

    // ------------------------------------------------------------ dados com formato conhecido
    function dv(n, pesos) { var s = 0; for (var i = 0; i < pesos.length; i++) s += (n.charCodeAt(i) - 48) * pesos[i]; s = s % 11; return s < 2 ? 0 : 11 - s; }
    function cpf(s) { var d = s.replace(/\D/g, ""); return d.length === 11 && !/^(\d)\1+$/.test(d) && dv(d, [10, 9, 8, 7, 6, 5, 4, 3, 2]) === +d[9] && dv(d, [11, 10, 9, 8, 7, 6, 5, 4, 3, 2]) === +d[10]; }
    function cnpj(s) { var d = s.toUpperCase().replace(/[^A-Z0-9]/g, ""), p = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]; return d.length === 14 && !/^(\d)\1+$/.test(d) && dv(d, p.slice(1)) === +d[12] && dv(d, p) === +d[13]; }
    function luhn(s) { var d = s.replace(/\D/g, ""), t = 0; for (var i = 0; i < d.length; i++) { var n = +d[d.length - 1 - i]; if (i % 2) { n *= 2; if (n > 9) n -= 9; } t += n; } return d.length >= 13 && !/^(\d)\1+$/.test(d) && t % 10 === 0; }
    function cns(s) { var d = s.replace(/\D/g, ""), t = 0; for (var i = 0; i < d.length; i++) t += d[i] * (15 - i); return d.length === 15 && t % 11 === 0; }
    // número único do CNJ: NNNNNNN-DD.AAAA.J.TR.OOOO. Sem a pontuação, vale pelo dígito verificador (módulo 97)
    function cnj(s) {
        if (/^\d{7}-\d{2}\.\d{4}\.\d\.\d{2}\.\d{4}$/.test(s.replace(/\s/g, ""))) return true;
        var d = s.replace(/\D/g, ""), n = d.slice(0, 7) + d.slice(9) + d.slice(7, 9), r = 0;
        for (var i = 0; i < n.length; i++) r = (r * 10 + +n[i]) % 97;
        return r === 1;
    }
    function misto(s) { return s.replace(/\D/g, "").length >= 5 && s.replace(/[^A-Za-z]/g, "").length >= 2; }
    // Entre o rótulo e o valor: até 30 caracteres da mesma linha, sem número, sem tarja (█) e sem o rótulo de outro campo
    var VAO = "(?:(?!\\b(?:cpf|cnpj|cep|rg|cnh|tel|fone|cel|nasc|emiss|exped|admiss|valid|venc|placa|chassi|renavam|pis|pasep|cns|t[íi]tulo|passaporte|ag[êe]ncia|conta))[^\\d\\n█]){0,30}?";
    var MES = "(?:jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)";
    var DATA = "(?:\\d{1,2}\\s?[\\/.\\-]\\s?\\d{1,2}\\s?[\\/.\\-]\\s?(?:\\d{4}|\\d{2})|\\d{4}-\\d{2}-\\d{2}|\\d{1,2}o?[\\s\\/.\\-]{1,3}(?:de\\s+)?" + MES + "[a-zç]{0,6}[\\s\\/.\\-]{1,3}(?:de\\s+)?\\d{4}|\\d{8})";
    var NAOPLACA = "(?!(?:NBR|ISO|IEC)|(?:JAN|FEV|MAR|ABR|MAI|JUN|JUL|AGO|SET|OUT|NOV|DEZ)\\s?-?\\s?(?:19|20)\\d{2})"; // normas e meses
    // re (conferido por ok): formato que dispensa rótulo. rot + val (conferido por okRot): o valor vale por estar ao lado
    // ou abaixo do rótulo [[rótulo, o que pode haver no meio, valor, se for diferente de val]]
    // com pontuação completa, cobre mesmo com dígito verificador errado (pode ser erro de digitação)
    var PADROES = {
        cpf: { nome: "CPF", re: /(?<![\dA-Za-z])\d{3}\s?\.?\s?\d{3}\s?\.?\s?\d{3}\s?-?\s?\d{2}(?![\dA-Za-z])/g, ok: function (s) { return /^\d{3}\.\d{3}\.\d{3}-\d{2}$/.test(s.replace(/\s/g, "")) || cpf(s); } },
        cnpj: { nome: "CNPJ", re: /(?<![\dA-Za-z])[\dA-Z]{2}\s?\.?\s?[\dA-Z]{3}\s?\.?\s?[\dA-Z]{3}\s?\/?\s?[\dA-Z]{4}\s?-?\s?\d{2}(?![\dA-Za-z])/g, ok: function (s) { return /^[\dA-Z]{2}\.[\dA-Z]{3}\.[\dA-Z]{3}\/[\dA-Z]{4}-\d{2}$/.test(s.replace(/\s/g, "")) || cnpj(s); } },
        email: { nome: "E-mail", re: /[A-Za-z0-9._%+\-]+@[A-Za-z0-9\-]+(?:\.[A-Za-z0-9\-]+)+/g },
        // com o DDD entre parênteses ou +55, o hífen é dispensável: (11) 987654321
        telefone: { nome: "Telefone", re: /(?<![\d.,\/\-])(?:(?:\+?55\s?)?(?:\(\s?0?\d{2}\s?\)\s?|\b\d{2}\s)?9?\s?\d{4}\s?[-. ]\s?\d{4}|(?:(?:\+?55\s?)?\(\s?0?\d{2}\s?\)|\+55\s?\d{2})\s?9?\d{8})(?![\d.,\/\-]*\d)/g, ok: function (s) { var n = s.replace(/\D/g, "").length; return (n >= 10 && n <= 13) || /^9?\d{4}-\d{4}$/.test(s.trim()); },
            rot: [[/\b(?:whats\s?app|whats|zap|tel(?:efones?)?|fones?|cel(?:ular)?|fax|contato)\b/gi, VAO]], val: "(?:\\+?55\\s?)?(?:\\(?\\s?0?\\d{2}\\s?\\)?\\s?)?9?\\s?\\d{4}\\s?[-. ]?\\s?\\d{4}" },
        cartao: { nome: "Cartão", re: /(?<!\d)\d{4}[ -]?\d{4}[ -]?\d{4}[ -]?\d{1,7}(?!\d)/g, ok: luhn },
        cep: { nome: "CEP", re: /(?<![\dA-Za-z.,\/\-])\d{2}\.?\d{3}\s?-\s?\d{3}(?![\dA-Za-z\-\/]|[.,]\d)/g, rot: [[/\bCEP\b/gi, VAO]], val: "\\d{2}\\.?\\d{3}\\s?-?\\s?\\d{3}" },
        // sem rótulo, "ABC 1234" (com espaço) não conta: é comum em outros textos
        placa: { nome: "Placa", re: new RegExp("(?<![\\dA-Za-z\\-])" + NAOPLACA + "[A-Z]{3}(?:\\s?-\\s?\\d[A-Z\\d]\\d{2}|\\d[A-Z\\d]\\d{2}|\\s\\d[A-Z]\\d{2})(?![\\dA-Za-z\\-])", "g"), rot: [[/\bplacas?\b/gi, VAO]], val: "[A-Z]{3}\\s?-?\\s?\\d[A-Z\\d]\\d{2}" },
        chassi: { nome: "Chassi", re: /(?<![\dA-Za-z])[A-Z\d]{17}(?![\dA-Za-z])/g, ok: misto, okRot: misto, rot: [[/\bchassis?\b/gi, VAO]], val: "(?:[A-Z\\d]{15,18}|(?:[A-Z\\d][ .\\-]?){16}[A-Z\\d])" },
        nascimento: { nome: "Data de nascimento", rot: [[/\bnasc(?:imento\b|to\b|\b)|\bD\.?N\b/gi, VAO], [/\bnascid[oa]s?\b/gi, VAO.replace("\\n", "").replace("30", "80")]], val: DATA },
        rg: { nome: "RG", re: /(?<![\dA-Za-z.,\/\-])\d{1,2}\.\d{3}\.\d{3}\s?-\s?[\dXx](?![\dA-Za-z])/g, rot: [[/\bR\.?G\b|\bregistro geral\b|\bidentidade\b/gi, VAO]], val: "(?:(?!no)[A-Z]{1,2}\\s?-?\\s?)?(?:\\d{1,3}(?:[. ]\\d{3}){1,3}|\\d{5,13})(?:\\s?-\\s?[\\dX]{1,2}|X)?" },
        cnh: { nome: "CNH", rot: [[/\bCNH\b|\bhabilita[çc][ãa]o\b|\bregistro\b/gi, VAO]], val: "\\d{11}" },
        titulo: { nome: "Título de eleitor", rot: [[/\bt[íi]tulo\s+(?:de\s+)?eleitor(?:al)?\b|\binscri[çc][ãa]o\s+eleitoral\b/gi, VAO]], val: "\\d{4}[\\s.]?\\d{4}[\\s.]?\\d{4}" },
        pis: { nome: "PIS/PASEP/NIS", re: /(?<![\dA-Za-z.,\/\-])\d{3}\.\d{5}\.\d{2}\s?-\s?\d(?![\dA-Za-z])/g, rot: [[/\b(?:PIS|PASEP|NIS|NIT)\b/gi, VAO]], val: "\\d{3}\\.?\\d{5}\\.?\\d{2}\\s?-?\\s?\\d" },
        cns: { nome: "Cartão do SUS", re: /(?<![\dA-Za-z.,\/\-])[12789]\d{2}\s?\d{4}\s?\d{4}\s?\d{4}(?![\dA-Za-z])/g, ok: cns, rot: [[/\bCNS\b|\bSUS\b|\bcart[ãa]o\s+(?:nacional\s+)?de\s+sa[úu]de\b/gi, VAO]], val: "\\d{3}[\\s.]?\\d{4}[\\s.]?\\d{4}[\\s.]?\\d{4}" },
        passaporte: { nome: "Passaporte", rot: [[/\bpassaporte\b|\bpassport\b/gi, VAO]], val: "[A-Z]{1,2}\\s?\\d{6,8}" },
        renavam: { nome: "Renavam", rot: [[/\brenavam\b/gi, VAO]], val: "\\d{8,10}\\s?-?\\s?\\d" },
        conta: { nome: "Agência e conta", rot: [
            [/\bag[êe]ncia\b|\bag\b/gi, VAO.replace("30", "12"), "\\d{3,5}(?:\\s?-\\s?[\\dX])?"],
            [/\bconta(?:[\s\-]+(?:corrente|poupan[çc]a|sal[áa]rio))?\b|\bpoupan[çc]a\b|\bc\/[cp]\b|\bcc\b/gi, VAO.replace("30", "12"), "(?:\\d{3,5}(?:-[\\dX])?\\s?[\\/|]\\s?)?(?:(?:\\d{1,3}(?:\\.\\d{3})+|\\d{1,12})\\s?-\\s?[\\dX]{1,2}|\\d{5,13})(?![.,]\\d)"]] },
        pix: { nome: "Chave Pix aleatória", re: /(?<![\dA-Za-z])[\dA-F]{8}\s?-\s?[\dA-F]{4}\s?-\s?[\dA-F]{4}\s?-\s?[\dA-F]{4}\s?-\s?[\dA-F]{12}(?![\dA-Za-z])/gi },
        processo: { nome: "Processo judicial", re: /(?<![\dA-Za-z.])\d{7}\s?-?\s?\d{2}\s?\.?\s?\d{4}\s?\.?\s?\d\s?\.?\s?\d{2}\s?\.?\s?\d{4}(?![\dA-Za-z])/g, ok: cnj }
    };
    // Texto de uma ordem com espaços nos vãos, para as expressões acima
    function legivel(ix, ordem) {
        var t = "", m = [], vs = ordem.map(function (gi, k) { return k ? vao(ix.gs[ordem[k - 1]], ix.gs[gi]) : 0; });
        // letras espaçadas de propósito: o vão comum da vizinhança não conta como espaço
        function comum(k) { var l = vs.slice(Math.max(1, k - 6), k + 7).filter(function (v) { return v > -2 && v < 1.5; }).sort(function (a, b) { return a - b; }); return l.length > 4 ? Math.max(0, l[l.length >> 1]) : 0; }
        ordem.forEach(function (gi, k) {
            var g = ix.gs[gi];
            if (k) { var v = vs[k]; if (v === Infinity || v > 1.5 || v < -2) { t += "\n"; m.push(-1); } else if (v > 0.15 && v > 0.15 + comum(k) && !/\s$/.test(t) && !/^\s/.test(g.u)) { t += " "; m.push(-1); } }
            var u = g.u.normalize("NFKC").replace(/\s/g, " ").replace(/[\u2010-\u2015\u2212]/g, "-");
            for (var c = 0; c < u.length; c++) { t += u[c]; m.push(gi); }
        });
        return { t: t, m: m };
    }
    // Pedaços de linha separados por vãos largos (células), com a posição na linha
    function celulas(ix) {
        if (ix.cel) return ix.cel;
        ix.cel = [];
        ix.linhas.forEach(function (l) {
            var f = legivel(ix, l), ini = 0;
            for (var k = 0; k <= f.t.length; k++) if (k === f.t.length || f.t[k] === "\n") { if (k > ini) ix.cel.push({ t: f.t.slice(ini, k), m: f.m.slice(ini, k), g: ix.gs[f.m[ini]], l: eixo(ix.gs[f.m[ini]]).l }); ini = k + 1; }
        });
        ix.cel.sort(function (a, b) { return a.l - b.l; });
        return ix.cel;
    }
    function semVazio(m) { return Array.from(new Set(m.filter(function (i) { return i >= 0; }))); }
    function faixa(ix, l) { var e = l.map(function (i) { return eixo(ix.gs[i]); }); return [Math.min.apply(null, e.map(function (x) { return x.a; })), Math.max.apply(null, e.map(function (x) { return x.b; }))]; }
    // Valores na coluna do rótulo, logo abaixo dele, enquanto houver um em cada linha (formulário ou tabela)
    function abaixo(ix, rot, P, val) {
        var g = ix.gs[rot[0]], fx = faixa(ix, rot), l = eixo(g).l, re = new RegExp("(?<![\\dA-Za-z])(?:" + val + ")(?![\\dA-Za-z])", "gi"), res = [], cel = celulas(ix), k = 0, linha, achou;
        function cruza(m) { var f = faixa(ix, m); return Math.min(f[1], fx[1]) > Math.max(f[0], fx[0]); }
        for (;;) {
            while (k < cel.length && (cel[k].g.ang !== g.ang || cel[k].l - l < 0.5 * g.tam || !cruza(semVazio(cel[k].m)))) k++;
            if (k === cel.length || cel[k].l - l > 3.5 * Math.max(g.tam, cel[k].g.tam)) return res;
            linha = cel[k].l; achou = false;
            for (; k < cel.length && cel[k].l - linha < 0.35 * g.tam; k++) {
                if (cel[k].g.ang !== g.ang) continue;
                var x; re.lastIndex = 0;
                while ((x = re.exec(cel[k].t))) {
                    var v = semVazio(cel[k].m.slice(x.index, x.index + x[0].length));
                    if ((!P.okRot || P.okRot(x[0])) && cruza(v)) { res.push(v); achou = true; }
                }
            }
            if (!achou) return res;
            l = linha;
        }
    }
    // há tarja entre as duas letras, na ordem da tela? Então o valor do rótulo já foi coberto
    function tarjado(ix, a, b) { var g = ix.ordens[1]; return g.o.slice(g.pos[a], g.pos[b]).some(function (i) { return ix.gs[i].u[0] === "\u2588"; }); }
    function porRotulo(ix, f, P, junta) {
        P.rot.forEach(function (r) {
            var val = r[2] || P.val, re = new RegExp(r[0].source, "gi"), ao = new RegExp(r[1] + "\\n?[\\s:.\\-]*(?<![\\dA-Za-z])(" + val + ")(?![\\dA-Za-z])", "iy"), x, y;
            while ((x = re.exec(f.t))) {
                ao.lastIndex = re.lastIndex; y = ao.exec(f.t);
                if (y && (!P.okRot || P.okRot(y[1]))) { var v = semVazio(f.m.slice(ao.lastIndex - y[1].length, ao.lastIndex)); if (!tarjado(ix, f.m[x.index], v[0])) junta(v); }
                else if (!/^[^\n█]{0,30}\n?[\s:]*█/.test(f.t.slice(re.lastIndex, re.lastIndex + 60))) abaixo(ix, semVazio(f.m.slice(x.index, re.lastIndex)), P, val).forEach(junta);
            }
        });
    }
    function acharPadrao(ix, nome) {
        var P = PADROES[nome], res = [], vistos = new Set();
        ix.ordens.forEach(function (ord) {
            var f = legivel(ix, ord.o), x;
            if (P.rot) porRotulo(ix, f, P, function (l) { novo(res, vistos, l); });
            if (!P.re) return;
            P.re.lastIndex = 0;
            while ((x = P.re.exec(f.t))) {
                if (/\n/.test(x[0]) || (P.ok && !P.ok(x[0]))) { P.re.lastIndex = x.index + 1; continue; }
                novo(res, vistos, Array.from(new Set(f.m.slice(x.index, x.index + x[0].length).filter(function (i) { return i >= 0; }))));
            }
        });
        return res;
    }

    // Retângulos que cobrem as letras, um por linha, com uma folga pequena
    function caixas(ix, l) {
        var out = [], ant = null;
        l.forEach(function (i) {
            var g = ix.gs[i], v = ant ? vao(ant, g) : Infinity;
            if (g.ang < 1000 && ant && v !== Infinity && v < 3 && v > -30) { var r = out[out.length - 1]; r[4]++; r[0] = Math.min(r[0], g.x0); r[1] = Math.min(r[1], g.y0); r[2] = Math.max(r[2], g.x1); r[3] = Math.max(r[3], g.y1); }
            else out.push([g.x0, g.y0, g.x1, g.y1, 1, g.ang === 90 || g.ang === 270]);
            ant = g;
        });
        return out.map(function (r) { return { x: r[0] - 1, y: r[1] - 0.5, w: r[2] - r[0] + 2, h: r[3] - r[1] + 1, n: r[4], v: r[5] ? 1 : 0 }; });
    }

    function sobra(a0, a1, b0, b1) { return Math.min(a1, b1) - Math.max(a0, b0); }
    // Marca (g.rem) as letras cobertas por cada zona { x, y, w, h, rem, justa (feita pela busca: não leva a vizinha) }. 1 vence 2. Devolve as zonas que acharam texto.
    function marcarZonas(todas, zonas) {
        todas.forEach(function (g) { g.rem = 0; });
        return zonas.filter(function (z) {
            var achou = false;
            todas.forEach(function (g) {
                if (g.x1 < z.x || g.x0 > z.x + z.w || g.y1 < z.y || g.y0 > z.y + z.h) return;
                var w = g.x1 - g.x0, h = g.y1 - g.y0, fx = w > 0.01 ? sobra(g.x0, g.x1, z.x, z.x + z.w) / w : 1, fy = h > 0.01 ? sobra(g.y0, g.y1, z.y, z.y + z.h) / h : 1;
                var deitado = g.ang === 90 || g.ang === 270;
                if ((deitado ? fy : fx) < (z.justa ? 0.5 : 0.2) || (deitado ? fx : fy) < 0.35) return;
                achou = true; if (g.inv) z.oculto = true;
                if (g.rem !== 1) g.rem = z.rem;
            });
            return achou;
        });
    }

    // Trecho de linha (sem vãos largos) debaixo do ponto, para editar o texto
    function trecho(ix, x, y) {
        for (var n = 0; n < ix.linhas.length; n++) {
            var l = ix.linhas[n], ini = 0;
            if (ix.gs[l[0]].ang !== 0) continue;
            for (var k = 1; k <= l.length; k++) {
                if (k < l.length && Math.abs(vao(ix.gs[l[k - 1]], ix.gs[l[k]])) < 1.6) continue;
                var p = l.slice(ini, k), g = p.map(function (i) { return ix.gs[i]; });
                ini = k;
                while (g.length && !g[0].u.trim()) { g.shift(); p.shift(); }
                while (g.length && !g[g.length - 1].u.trim()) { g.pop(); p.pop(); }
                if (!g.length) continue;
                var x0 = Math.min.apply(null, g.map(function (a) { return a.x0; })), x1 = Math.max.apply(null, g.map(function (a) { return a.x1; })), y0 = Math.min.apply(null, g.map(function (a) { return a.y0; })), y1 = Math.max.apply(null, g.map(function (a) { return a.y1; }));
                if (x >= x0 - 2 && x <= x1 + 2 && y >= y0 - 1 && y <= y1 + 1) return { txt: legivel(ix, p).t.replace(/\n/g, " "), x: x0, y: y0, w: x1 - x0, h: y1 - y0, base: g[0].oy, tam: g[0].tam, f: g[0].f };
            }
        }
        return null;
    }

    var api = { letras: letras, semTexto: semTexto, tipoTexto: tipoTexto, marcarZonas: marcarZonas, indice: indice, achar: achar, palavras: palavras, limpo: limpo, acharPadrao: acharPadrao, caixas: caixas, trecho: trecho, legivel: legivel, PADROES: PADROES, NAOPLACA: NAOPLACA, cpf: cpf, cnpj: cnpj };
    if (typeof module === "object" && module.exports) module.exports = api; else root.PdfBusca = api;
})(typeof window === "undefined" ? globalThis : window);
