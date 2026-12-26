/*
 * Leitura de imagens (OCR) com o Tesseract, no próprio navegador. Motor e modelo em português ficam em lib/ocr
 * e só são baixados quando a pessoa pede a leitura.
 *
 * O que foi lido vira "letras" no mesmo formato de busca.js, então a busca de valores é a mesma. Como a leitura
 * erra de vez em quando, acharLido() aceita pequenas diferenças: aqui, cobrir demais é melhor que cobrir de menos.
 */
(function (root) {
    "use strict";
    var B = root.PdfBusca, base = new URL("lib/ocr/", document.baseURI).href, pronto = null;

    function semRede() { return new Error("não foi possível baixar o leitor; verifique a internet"); }
    // Baixa tudo antes de abrir: se um arquivo falta, o Tesseract não avisa e fica esperando para sempre
    function carregar() {
        if (!pronto) pronto = Promise.all(["worker.min.js", "tesseract-core-simd-lstm.wasm.js", "por.traineddata.gz"].map(function (n) {
            return fetch(base + n).then(function (r) { if (!r.ok) throw semRede(); return r.arrayBuffer(); }, function () { throw semRede(); });
        })).then(function () {
            return new Promise(function (ok, erro) {
                var s = document.createElement("script"); s.src = base + "tesseract.min.js"; s.onload = ok;
                s.onerror = function () { s.remove(); erro(semRede()); };
                document.body.appendChild(s);
            });
        }).catch(function (e) { pronto = null; throw e; });
        return pronto;
    }
    async function leitor() {
        await carregar();
        var falha, w = await Promise.race([
            root.Tesseract.createWorker("por", 1, { workerPath: base + "worker.min.js", corePath: base + "tesseract-core-simd-lstm.wasm.js", langPath: base.replace(/\/$/, ""), workerBlobURL: false, cacheMethod: "none", gzip: true, errorHandler: function (e) { if (falha) falha(new Error("o leitor não abriu neste navegador (" + String(e).slice(0, 80) + ")")); } }),
            new Promise(function (_, no) { falha = no; setTimeout(function () { no(new Error("o leitor não abriu neste navegador")); }, 60000); })
        ]);
        falha = null;
        return w;
    }

    function girar(c, g) { // sentido horário
        if (!g) return c;
        var d = document.createElement("canvas"), x = d.getContext("2d"), deita = g % 180;
        d.width = deita ? c.height : c.width; d.height = deita ? c.width : c.height;
        x.translate(d.width / 2, d.height / 2); x.rotate(g * Math.PI / 180); x.drawImage(c, -c.width / 2, -c.height / 2);
        return d;
    }

    // resultado do Tesseract -> letras em pontos. As letras dividem a palavra sem deixar vão, para o espaço entre palavras se destacar.
    function letras(blocos, e) {
        var gs = [], np = 0;
        (blocos || []).forEach(function (b) { b.paragraphs.forEach(function (p) { p.lines.forEach(function (l) {
            var tam = Math.max(4, (l.rowAttributes && l.rowAttributes.rowHeight) || l.bbox.y1 - l.bbox.y0) / e, base = (l.baseline.y0 + l.baseline.y1) / 2 / e;
            l.words.forEach(function (w) {
                var s = (w.symbols || []).filter(function (x) { return x.text.trim(); }), num = 0, let_ = 0;
                if (!s.length) return;
                np++;
                s.forEach(function (x) { if (/\d/.test(x.text)) num++; else if (/\p{L}/u.test(x.text)) let_++; });
                // letras muito juntas: as caixas se cruzam; a palavra é dividida por igual, para a ordem da leitura não se perder
                var cruza = s.some(function (x, i) { return i && (x.bbox.x0 <= s[i - 1].bbox.x0 || x.bbox.x1 <= s[i - 1].bbox.x1); }), passo = (w.bbox.x1 - w.bbox.x0) / s.length;
                s.forEach(function (x, i) {
                    var t = x.text;
                    // letra parecida com número no meio de números: CPF 529.9B2.247-25
                    if (num > let_) t = t.replace(/[OoQD]/g, "0").replace(/[Il|!]/g, "1").replace(/[Ss]/g, "5").replace(/B/g, "8").replace(/[Zz]/g, "2");
                    var a = i ? (s[i - 1].bbox.x1 + x.bbox.x0) / 2 : w.bbox.x0, c = i < s.length - 1 ? (x.bbox.x1 + s[i + 1].bbox.x0) / 2 : w.bbox.x1;
                    if (cruza) { a = w.bbox.x0 + i * passo; c = a + passo; }
                    gs.push({ u: t, px: w.bbox.x0 / e, x0: a / e, x1: Math.max(a, c) / e, y0: w.bbox.y0 / e, y1: w.bbox.y1 / e, ox: a / e, oy: base, ang: 0, tam: tam, pal: np });
                });
            });
        }); }); });
        return gs;
    }

    // Apaga as linhas de tabelas e molduras: o Tesseract toma a caixa por uma figura e pula o texto de dentro.
    // Linha é um traço contínuo com mais de 25 pontos de comprimento e até 4 de espessura; letra não chega a isso.
    function semLinhas(c, e) {
        var W = c.width, H = c.height, x = c.getContext("2d"), im = x.getImageData(0, 0, W, H), d = new Uint32Array(im.data.buffer), px = im.data, n = W * H, esc = new Uint8Array(n), min = Math.round(25 * e), esp = Math.ceil(4 * e), i, achou = false;
        for (i = 0; i < n; i++) esc[i] = px[i * 4] * 0.3 + px[i * 4 + 1] * 0.59 + px[i * 4 + 2] * 0.11 < 150 ? 1 : 0;
        // A: passo ao longo da linha; B: passo atravessado
        function direcao(nA, nB, A, B) {
            var m = new Uint8Array(n), a, b, i0, k;
            for (b = 0; b < nB; b++) for (a = 0; a < nA; a++) {
                if (!esc[b * B + a * A]) continue;
                i0 = a; while (a < nA && esc[b * B + a * A]) a++;
                if (a - i0 >= min) for (k = i0; k < a; k++) m[b * B + k * A] = 1;
            }
            for (a = 0; a < nA; a++) for (b = 0; b < nB; b++) {
                if (!m[b * B + a * A]) continue;
                i0 = b; while (b < nB && m[b * B + a * A]) b++;
                if (b - i0 > esp) continue;
                achou = true;
                var cor = i0 > 2 ? d[(i0 - 3) * B + a * A] : 0xffffffff, fundo = i0 > 2 && !esc[(i0 - 3) * B + a * A] ? cor : 0xffffffff;
                for (k = Math.max(0, i0 - 1); k < Math.min(nB, b + 1); k++) d[k * B + a * A] = fundo;
            }
        }
        direcao(W, H, 1, W); direcao(H, W, W, 1);
        if (achou) x.putImageData(im, 0, 0);
    }

    // canvas da página (ou de um pedaço) na escala e -> { ix, giro }. Página deitada ou de ponta-cabeça é tentada nos outros sentidos.
    async function ler(w, canvas, e, giro) {
        semLinhas(canvas, e);
        var melhor = null, giros = [giro, (giro + 90) % 360, (giro + 270) % 360, (giro + 180) % 360];
        for (var k = 0; k < 4; k++) {
            var r = (await w.recognize(girar(canvas, giros[k]), {}, { text: true, blocks: true })).data;
            var letrasBoas = r.text.replace(/[^\p{L}\p{N}]/gu, "").length, nota = (r.confidence || 0) * Math.min(1, letrasBoas / 30);
            if (!melhor || nota > melhor.nota) melhor = { nota: nota, giro: giros[k], gs: letras(r.blocks, e) };
            if (r.confidence > 65 || letrasBoas < 15) break; // legível, ou quase sem letras
        }
        return { ix: B.indice(melhor.gs), giro: melhor.giro };
    }

    // O Tesseract acerta a caixa da palavra, mas a de cada letra é aproximada: a tarja leva sempre a palavra toda
    function inteiras(ix, l) {
        var o = ix.ordens[1], p = new Set(l.map(function (i) { return ix.gs[i].pal; }));
        return o.o.filter(function (i) { return p.has(ix.gs[i].pal); });
    }

    // ------------------------------------------------------------ busca com tolerância
    function limite(v) { var n = v.length; return /^\d+$/.test(v) ? (n >= 8 ? 1 : 0) : n >= 16 ? 3 : n >= 11 ? 2 : n >= 6 ? 1 : 0; }
    // trechos de t a até k erros de v: [[início, fim, erros]]
    function parecidos(t, v, k) {
        var m = v.length, c = [], s = [], out = [], i, j;
        for (i = 0; i <= m; i++) { c[i] = i; s[i] = 0; }
        for (j = 1; j <= t.length; j++) {
            var dc = c[0], ds = s[0]; c[0] = 0; s[0] = j;
            for (i = 1; i <= m; i++) {
                var troca = dc + (t[j - 1] === v[i - 1] && t[j - 1] !== "\u0001" ? 0 : 1), st = ds; dc = c[i]; ds = s[i];
                var x = troca, y = st;
                if (c[i] + 1 < x) { x = c[i] + 1; y = s[i]; }
                if (c[i - 1] + 1 < x) { x = c[i - 1] + 1; y = s[i - 1]; }
                c[i] = x; s[i] = y;
            }
            if (c[m] <= k) {
                var u = out[out.length - 1];
                if (u && s[m] < u[1]) { if (c[m] < u[2]) out[out.length - 1] = [s[m], j, c[m]]; } else out.push([s[m], j, c[m]]);
            }
        }
        return out;
    }
    function acharLido(ix, valor, inteira) {
        var res = B.achar(ix, valor, inteira), v = B.limpo(valor), k = limite(v), exatas = new Set([].concat.apply([], res)), n = 0;
        if (k) {
            var f = ix.fluxo(1, false), ord = ix.ordens[1];
            parecidos(f.t, v, k).forEach(function (p) {
                var g = f.m.slice(p[0], p[1]);
                if (!g.length || g.indexOf(-1) >= 0 || g.some(function (i) { return exatas.has(i); })) return;
                var l = B.palavras(ix, ord, ord.pos[g[0]], ord.pos[g[g.length - 1]]);
                // só palavras inteiras: a palavra toda, e não um pedaço dela, precisa ser parecida
                if (inteira) { var t = B.limpo(l.map(function (i) { return ix.gs[i].u; }).join("")), q = parecidos(t, v, k)[0]; if (!q || t.length - v.length > k || v.length - t.length > k) return; }
                l.forEach(function (i) { exatas.add(i); }); res.push(l); n++;
            });
        }
        return { l: res.map(function (l) { return inteiras(ix, l); }), aprox: n };
    }
    // o OCR também perde o ponto em letras muito juntas: "exemplo.combr"
    var DOMINIO = /(?:[^\s]{4,}(?:com|org|net|gov|edu|adv|jus)[.,\-]?br|[^\s]{2,}\.\s?(?:com|net|org|gov|edu|adv|ind|jus|mil|leg|eco|app|info|io|me|br|pt)(?:\.[a-z]{2,3})?)(?![\p{L}\d])/giu;
    var ROTMAIL = /(?<!\p{L})e\s?-?\s?r?ma[il1]{1,2}l?\s?[:;]\s?([^\s]*[.@(&©®][^\s]*)/giu; // "E-mail: contato(Dempresa"
    // Formatos com folga: o OCR troca ponto por vírgula, põe espaço e lê um algarismo como letra (T81.836...)
    var A = "[\\dOoQDIl|TSBZ]", S = "[\\s.,:;'’\\-–—_~]{0,3}", INI = "(?<![\\p{L}\\d])", FIM = "(?![\\p{L}\\d])";
    var FOLGA = {
        cpf: { re: INI + A + "{3}" + S + A + "{3}" + S + A + "{3}" + S + A + "{2}" + FIM, n: 9 },
        cnpj: { re: INI + A + "{2}" + S + A + "{3}" + S + A + "{3}[\\s.,/\\\\|1lI]{0,3}" + A + "{4}" + S + A + "{2}" + FIM, n: 12 },
        telefone: { re: INI + "(?:\\+?55" + S + ")?[(\\[{]?\\s?0?\\d{2}\\s?[)\\]}]?\\s?9?" + S + "\\d{4}[\\s.,:\\-–—_~]{1,3}\\d{4}" + FIM, n: 10 },
        cartao: { re: INI + A + "{4}" + S + A + "{4}" + S + A + "{4}" + S + A + "{4}" + FIM, n: 14 },
        cep: { re: INI + A + "{2}[.,]?\\s?" + A + "{3}\\s?[\\-–—_~]\\s?" + A + "{3}" + FIM, n: 7 },
        placa: { re: INI + B.NAOPLACA + "[A-Z]{3}\\s?[\\-–—_~]\\s?" + A + "[A-Z\\d]" + A + "{2}" + FIM, n: 2 },
        rg: { re: INI + A + "{1,2}[.,]\\s?" + A + "{3}[.,]\\s?" + A + "{3}\\s?[\\-–—_~]\\s?[\\dXx]" + FIM, n: 7 },
        pis: { re: INI + A + "{3}[.,]\\s?" + A + "{5}[.,]\\s?" + A + "{2}\\s?[\\-–—_~]\\s?" + A + FIM, n: 9 },
        processo: { re: INI + A + "{7}" + S + A + "{2}" + S + A + "{4}" + S + A + S + A + "{2}" + S + A + "{4}" + FIM, n: 17 },
        pix: { re: INI + ["{8}", "{4}", "{4}", "{4}", "{12}"].map(function (n) { return "[\\da-fA-FOoQDIl|SB]" + n; }).join("\\s?[\\-–—_~]\\s?") + FIM, n: 8 }
    };
    // DDD entre parênteses e o resto como saiu: letras muito juntas fazem o OCR perder o hífen, trocar ou partir os algarismos
    var FONE = /[(\[{]\s?[\dOoIl|]{2}\s?[)\]}]\s?[^\s]+(?:\s?[^\s]*\d[^\s]*){0,3}/gu;
    // nome do campo e um número mal lido: "WhatsApp: (11) 97Z2-4l", "Tel Fixo: 4111711"
    var ROTFONE = /(?:wh\p{L}{2,4}\s?app|\b(?:whats|zap|tel(?:efone)?|fone|cel(?:ular)?|fax))(?!\p{L})(?:\s?(?:fixo|celular|m[óo]vel|comercial|residencial))?[\s:.;]{0,3}([(\[{]\s?[\dOoIl|]{2}\s?[)\]}][^\n]{0,14}|[\d(][\d\s().\-–—]{5,16}\d)/giu;
    function acharPadraoLido(ix, nome) {
        var res = B.acharPadrao(ix, nome), f = B.legivel(ix, ix.ordens[1].o), ja = new Set([].concat.apply([], res)), x, P = FOLGA[nome];
        function junta(a, b) {
            var l = Array.from(new Set(f.m.slice(a, b).filter(function (i) { return i >= 0; })));
            if (l.some(function (i) { return !ja.has(i); })) { if (l.some(function (i) { return ja.has(i); })) res = res.filter(function (r) { return !r.some(function (i) { return l.indexOf(i) >= 0; }); }); l.forEach(function (i) { ja.add(i); }); res.push(l); }
        }
        if (P) {
            var re = new RegExp(P.re, "gu");
            while ((x = re.exec(f.t))) {
                // sem nenhum separador, só vale o que passou na conta do dígito (já em res)
                if (/\n/.test(x[0]) || x[0].replace(/\D/g, "").length < P.n || !/[\s.,:;'’\-–—_~)\]}\/]/.test(x[0])) { re.lastIndex = x.index + 1; continue; }
                junta(x.index, x.index + x[0].length);
            }
        }
        if (nome === "telefone") {
            FONE.lastIndex = ROTFONE.lastIndex = 0;
            while ((x = FONE.exec(f.t))) {
                // só o que tem de 7 a 10 algarismos depois do DDD: "(11) 10.000,00" e "(10) dias" ficam
                var resto = x[0].replace(/^[^)\]}]*[)\]}]/, "").trim(), qt = resto.replace(/\D/g, "").length;
                if (/^\D*$|,\d{2}$|\d\/\d|^R\$/.test(resto) || qt < 7 || qt > 10) { FONE.lastIndex = x.index + 1; continue; }
                junta(x.index, x.index + x[0].length);
            }
            while ((x = ROTFONE.exec(f.t))) junta(x.index + x[0].length - x[1].length, x.index + x[0].length);
        } else if (nome === "email") {
            // o modelo em português não conhece o "@": qualquer coisa que termine em domínio é coberta, com a palavra anterior quando o OCR separou as duas partes
            DOMINIO.lastIndex = 0;
            while ((x = DOMINIO.exec(f.t))) {
                if (/^(https?:|www\.)/i.test(x[0])) continue;
                var a = x.index;
                for (var k = 0; k < 2; k++) {
                    var antes = /([^\s]+) $/.exec(f.t.slice(Math.max(0, a - 80), a)); // o espaço não cruza a linha
                    if (!antes || /:$|^e-?mails?\W*$/i.test(antes[1])) break;
                    a -= antes[0].length;
                    if (antes[1].length > 2) break; // sobra do "@" sozinha: pega mais uma palavra
                }
                junta(a, x.index + x[0].length);
            }
            ROTMAIL.lastIndex = 0;
            while ((x = ROTMAIL.exec(f.t))) if (x[1].length > 5) junta(x.index + x[0].length - x[1].length, x.index + x[0].length);
        }
        return res.map(function (l) { return inteiras(ix, l); });
    }

    root.PdfOcr = { leitor: leitor, ler: ler, achar: acharLido, acharPadrao: acharPadraoLido, parecidos: parecidos };
})(window);
