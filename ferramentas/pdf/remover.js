/*
 * Remove texto de verdade do PDF e grava caracteres █ no lugar. Usa a pdf-lib; não desenha nada por cima.
 *
 * O pdf.js diz qual letra está em qual lugar (busca.js, `ops`): uma lista por operação de texto, na ordem do
 * arquivo. Aqui o mesmo conteúdo é relido, operação por operação, e as letras marcadas (g.rem) saem da
 * sequência de bytes. As duas leituras são comparadas letra a letra; se não baterem, dá erro e quem chamou
 * transforma a página em imagem.
 *
 * g.rem = 1: troca por █, um por letra, ocupando o mesmo espaço. g.rem = 2: só apaga.
 *
 * Desenhos: com cfg.vet, cada contorno (subcaminho) coberto por uma tarja sai do caminho. É assim que somem as letras
 * convertidas em desenho. Se um desenho grande só está em parte debaixo da tarja, não dá para separar: erro "desenho".
 * Imagens: com cfg.img, a imagem coberta vira um pedido em cfg.pedidos, para imagens.js pintar os pontos dela.
 *
 * Também saem: anotações (viram conteúdo da página, para serem limpas do mesmo jeito), textos alternativos
 * das marcações (ActualText), recursos não usados, metadados, favoritos, anexos e formulário.
 */
(function (root) {
    "use strict";
    var L = null;
    function N(s) { return L.PDFName.of(s); }
    function latin(b) { var s = "", i; for (i = 0; i < b.length; i += 8192) s += String.fromCharCode.apply(null, b.subarray(i, i + 8192)); return s; }
    function bytes(s) { var b = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); return b; }
    function num(v) { return String(Math.round(v * 1e5) / 1e5).replace(/^(-?\d+)e.*$/, "0"); }
    function hex(s) { var h = ""; for (var i = 0; i < s.length; i++) h += (s.charCodeAt(i) < 16 ? "0" : "") + s.charCodeAt(i).toString(16); return "<" + h + ">"; }
    function decodificar(st) {
        if (st instanceof L.PDFRawStream) return latin(L.decodePDFRawStream(st).decode());
        if (st && st.getUnencodedContents) return latin(st.getUnencodedContents());
        throw new Error("fluxo desconhecido");
    }
    function dic(x) { return x instanceof L.PDFDict ? x : x && x.dict instanceof L.PDFDict ? x.dict : null; }
    function nomeDe(x) { return x ? String(x).slice(1) : ""; }

    // ------------------------------------------------------------ leitura do conteúdo
    var ESP = /[\0\t\n\f\r ]/, FIM = /[\0\t\n\f\r ()<>\[\]{}\/%]/;
    function Leitor(s) { this.s = s; this.i = 0; }
    Leitor.prototype.pular = function () {
        for (;;) {
            var c = this.s[this.i];
            if (c === undefined) return;
            if (ESP.test(c)) this.i++;
            else if (c === "%") { while (this.i < this.s.length && !/[\r\n]/.test(this.s[this.i])) this.i++; }
            else return;
        }
    };
    Leitor.prototype.prox = function () {
        this.pular();
        var s = this.s, a = this.i, c = s[a], v;
        if (c === undefined) return null;
        if (c === "(") return { t: "str", v: this.texto(), a: a, b: this.i };
        if (c === "<" && s[a + 1] !== "<") {
            var f = s.indexOf(">", a); if (f < 0) throw new Error("texto sem fim");
            var h = s.slice(a + 1, f).replace(/[^0-9a-fA-F]/g, ""); if (h.length % 2) h += "0";
            for (v = "", c = 0; c < h.length; c += 2) v += String.fromCharCode(parseInt(h.substr(c, 2), 16));
            this.i = f + 1; return { t: "str", v: v, a: a, b: this.i };
        }
        if (c === "[" || c === "<") {
            var fim = c === "[" ? "]" : ">>", l = []; this.i += c === "[" ? 1 : 2;
            for (;;) {
                this.pular();
                if (s.substr(this.i, fim.length) === fim) { this.i += fim.length; break; }
                v = this.prox(); if (!v) throw new Error("lista sem fim"); l.push(v);
            }
            return { t: c === "[" ? "arr" : "dic", v: l, a: a, b: this.i };
        }
        this.i++;
        if (c === "/") { while (this.i < s.length && !FIM.test(s[this.i])) this.i++; return { t: "nome", v: s.slice(a + 1, this.i).replace(/#([0-9a-fA-F]{2})/g, function (_, x) { return String.fromCharCode(parseInt(x, 16)); }), a: a, b: this.i }; }
        if (/[\]>{})]/.test(c)) return { t: "op", v: c, a: a, b: this.i };
        while (this.i < s.length && !FIM.test(s[this.i])) this.i++;
        v = s.slice(a, this.i);
        if (/^[+-]*\.?\d/.test(v) || /^[+-]?\.$|^-$/.test(v)) return { t: "num", v: parseFloat(v.replace(/^[+-]*(?=[+-])/, "").replace(/(\d)-.*$/, "$1")) || 0, a: a, b: this.i };
        return { t: /^(true|false|null)$/.test(v) ? "cte" : "op", v: v, a: a, b: this.i };
    };
    Leitor.prototype.texto = function () {
        var s = this.s, i = this.i + 1, n = 1, o = "", c, m;
        for (; ; i++) {
            c = s[i];
            if (c === undefined) throw new Error("texto sem fim");
            if (c === "(") n++; else if (c === ")" && !--n) break;
            if (c === "\r") { if (s[i + 1] === "\n") i++; c = "\n"; }
            if (c === "\\") {
                c = s[++i];
                if ((m = /^[0-7]{1,3}/.exec(s.substr(i, 3)))) { o += String.fromCharCode(parseInt(m[0], 8) & 255); i += m[0].length - 1; continue; }
                if (c === "\r") { if (s[i + 1] === "\n") i++; continue; }
                if (c === "\n") continue;
                c = { n: "\n", r: "\r", t: "\t", b: "\b", f: "\f" }[c] || c;
            }
            o += c;
        }
        this.i = i + 1;
        return o;
    };
    // pula os bytes de uma imagem embutida (BI ... ID ... EI)
    Leitor.prototype.imagem = function () {
        var t; while ((t = this.prox()) && !(t.t === "op" && t.v === "ID"));
        if (!t) throw new Error("imagem sem fim");
        var re = /[\s]EI(?=[\s]|$)/g, m; re.lastIndex = this.i;
        while ((m = re.exec(this.s))) if (/^[\t\n\r\x20-\x7e]*$/.test(this.s.substr(m.index + 3, 12))) { this.i = m.index + 3; return; }
        throw new Error("imagem sem fim");
    };

    // ------------------------------------------------------------ geometria (coordenadas da tela, como em busca.js)
    function mul(m, n) { return [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]]; }
    function pt(m, x, y) { return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]; }
    function caixaDe(ps) { var b = [Infinity, Infinity, -Infinity, -Infinity]; ps.forEach(function (p) { b[0] = Math.min(b[0], p[0]); b[1] = Math.min(b[1], p[1]); b[2] = Math.max(b[2], p[0]); b[3] = Math.max(b[3], p[1]); }); return b; }
    function encosta(b, z, f) { return Math.min(b[2], z.x + z.w) - Math.max(b[0], z.x) > f && Math.min(b[3], z.y + z.h) - Math.max(b[1], z.y) > f; }
    function parte(a0, a1, b0, b1) { return a1 - a0 < 0.05 ? (a0 >= b0 && a0 <= b1 ? 1 : 0) : Math.max(0, Math.min(a1, b1) - Math.max(a0, b0)) / (a1 - a0); }
    // o segmento passa por dentro da zona, encolhida em 1 ponto?
    function cruza(p, q, z) {
        var t0 = 0, t1 = 1, d = [q[0] - p[0], q[1] - p[1]], lim = [[z.x + 1, z.x + z.w - 1], [z.y + 1, z.y + z.h - 1]];
        for (var k = 0; k < 2; k++) {
            if (lim[k][1] <= lim[k][0]) return false;
            if (Math.abs(d[k]) < 1e-9) { if (p[k] < lim[k][0] || p[k] > lim[k][1]) return false; continue; }
            var a = (lim[k][0] - p[k]) / d[k], b = (lim[k][1] - p[k]) / d[k];
            t0 = Math.max(t0, Math.min(a, b)); t1 = Math.min(t1, Math.max(a, b));
        }
        return t0 <= t1;
    }
    var LETRA = 45; // contorno até este tamanho, em pontos, é tratado como letra
    // o contorno deve sair? Erro "desenho" se é grande e só parte dele está debaixo da tarja
    function coberto(c, zonas) {
        var b = c.b, w = b[2] - b[0], h = b[3] - b[1], letra = w <= LETRA && h <= LETRA, reto = c.ps.length <= 5 && !c.curva && c.ps.every(function (p, i) { var q = c.ps[(i + 1) % c.ps.length]; return Math.abs(p[0] - q[0]) < 0.05 || Math.abs(p[1] - q[1]) < 0.05; });
        return zonas.some(function (z) {
            var fx = parte(b[0], b[2], z.x, z.x + z.w), fy = parte(b[1], b[3], z.y, z.y + z.h);
            if (!fx || !fy) return false;
            if (letra) return fx >= 0.2 && fy >= 0.35;
            if (fx > 0.8 && fy > 0.8) return true;
            // fundo e linha de tabela: não guardam informação e continuam
            if (reto || c.ps.length === 2) return false;
            for (var i = 1; i < c.ps.length; i++) if (cruza(c.ps[i - 1], c.ps[i], z)) throw new Error("desenho");
            if (cruza(c.ps[c.ps.length - 1], c.ps[0], z)) throw new Error("desenho");
            return false;
        });
    }

    // ------------------------------------------------------------ fonte com o bloco (tipo 3: um retângulo que vale U+2588)
    function fonteBloco(doc) {
        L = root.PDFLib;
        if (doc.blocoRef) return doc.blocoRef;
        var c = doc.context;
        var proc = c.register(c.flateStream("1000 0 d0 0 g 35 -235 930 1160 re f"));
        var uni = c.register(c.flateStream("/CIDInit /ProcSet findresource begin 12 dict begin begincmap /CMapName /Bloco def /CMapType 2 def 1 begincodespacerange <00> <FF> endcodespacerange 1 beginbfchar <62> <2588> endbfchar endcmap CMapName currentdict /CMap defineresource pop end end"));
        return (doc.blocoRef = c.register(c.obj({ Type: "Font", Subtype: "Type3", Name: "Bloco", FontBBox: [0, -250, 1000, 950], FontMatrix: [0.001, 0, 0, 0.001, 0, 0], FirstChar: 98, LastChar: 98, Widths: [1000], CharProcs: { bloco: proc }, Encoding: { Type: "Encoding", Differences: [98, "bloco"] }, Resources: {}, ToUnicode: uni })));
    }

    // ------------------------------------------------------------ reescrita
    // R: resultado de PdfBusca.letras para esta página, com g.rem marcado
    // oculta: o PDF tem camada escondida; página que usa camadas não pode ser reescrita (o oculto apareceria)
    // cfg: { vet: zonas para desenhos, img: zonas para imagens, pedidos: [] } (opcional)
    function limparPagina(doc, page, R, oculta, cfg) {
        L = root.PDFLib;
        cfg = cfg || { vet: [], img: [], pedidos: [] };
        var c = doc.context, nOp = 0, exige = R.todas.some(function (g) { return g.rem; }), memo = new Map();

        function temTexto(st) { return /\b(Tj|TJ)\b|['"]\s/.test(decodificar(st)); }
        function fluxo(s, res, st, prof) {
            if (prof > 20) throw new Error("formulários demais");
            var lt = new Leitor(s), out = [], ops = [], ini = -1, t, pilha = [], mexeu = false;
            var usa = { Font: {}, XObject: {}, ExtGState: {}, Pattern: {} }, precisaBloco = false;
            function rec(cat, nome) { var d = res && dic(res.lookup(N(cat))); return d ? { bruto: d.get(N(nome)), v: d.lookup(N(nome)) } : { v: null }; }
            st = Object.assign({}, st, { aqui: false });

            var cam = null, corte = false;
            function solta() { var o = cam ? cam.map(function (c) { return c.txt; }).join("") : ""; cam = null; return o; }
            function passo(nome, nums, txt) {
                if (!cam) cam = [];
                var c = cam[cam.length - 1], i;
                if (nome === "re") { var x = nums[0], y = nums[1], w = nums[2], h = nums[3]; cam.push({ txt: txt, ps: [pt(st.cm, x, y), pt(st.cm, x + w, y), pt(st.cm, x + w, y + h), pt(st.cm, x, y + h)] }); return; }
                if (nome === "m" || !c) { c = { txt: "", ps: [] }; cam.push(c); }
                c.txt += txt;
                if (nums.length < 4) { if (nums.length > 1) c.ps.push(c.fim = pt(st.cm, nums[0], nums[1])); return; }
                // curva: pontos sobre ela, porque os de controle ficam fora do desenho
                var q = []; for (i = 0; i + 1 < nums.length; i += 2) q.push(pt(st.cm, nums[i], nums[i + 1]));
                var p0 = c.fim || q[0], p1 = nome === "v" ? p0 : q[0], p2 = nome === "c" ? q[1] : nome === "v" ? q[0] : q[1], p3 = q[q.length - 1];
                for (i = 1; i <= 8; i++) { var t = i / 8, v = 1 - t, k = [v * v * v, 3 * v * v * t, 3 * v * t * t, t * t * t]; c.ps.push([k[0] * p0[0] + k[1] * p1[0] + k[2] * p2[0] + k[3] * p3[0], k[0] * p0[1] + k[1] * p1[1] + k[2] * p2[1] + k[3] * p3[1]]); }
                c.fim = p3; c.curva = true;
            }
            // devolve o caminho sem os contornos cobertos
            function pinta(op, txt) {
                var cs = cam.filter(function (c) { if (c.ps.length) c.b = caixaDe(c.ps); return c.ps.length; }), sai, eraCorte = corte;
                corte = false;
                if (!cs.some(function (c) { return cfg.vet.some(function (z) { return encosta(c.b, z, -0.05); }); })) return solta() + (eraCorte ? eraCorte + "\n" : "") + txt;
                if (op !== "n" && (st.mascara || st.padrao) && cs.some(function (c) { return cfg.vet.some(function (z) { return encosta(c.b, z, 0.5); }); })) throw new Error("desenho");
                sai = cs.filter(function (c) { return coberto(c, cfg.vet); });
                if (eraCorte || op === "n") { // recorte em forma de letra: o desenho está no que passa por ele
                    if (sai.some(function (c) { return c.curva || c.ps.length > 5; })) throw new Error("desenho");
                    return solta() + (eraCorte ? eraCorte + "\n" : "") + txt;
                }
                if (!sai.length) return solta() + txt;
                mexeu = true;
                // miolo das letras (o, a, e) vai junto com o contorno de fora
                var fica = cs.filter(function (c) { return sai.indexOf(c) < 0 && !sai.some(function (d) { return c.b[0] >= d.b[0] - 0.1 && c.b[1] >= d.b[1] - 0.1 && c.b[2] <= d.b[2] + 0.1 && c.b[3] <= d.b[3] + 0.1; }); });
                cam = null;
                return fica.length ? fica.map(function (c) { return c.txt; }).join("") + txt : "";
            }

            function mostra(partes) {
                var recs = R.ops[nOp++];
                if (!exige) return null;
                if (!st.fonte) throw new Error("texto sem fonte");
                var tam = st.duplo ? 2 : 1, total = partes.reduce(function (n, p) { return n + (p.t === "str" ? p.v.length : 0); }, 0);
                if (!recs || total !== recs.length * tam) throw new Error("leituras diferentes");
                var k = 0, alguma = false;
                partes.forEach(function (p) {
                    if (p.t !== "str") return;
                    if (p.v.length % tam) throw new Error("leituras diferentes");
                    for (var i = 0; i < p.v.length; i += tam) { var g = recs[k++], cod = tam === 2 ? p.v.charCodeAt(i) << 8 | p.v.charCodeAt(i + 1) : p.v.charCodeAt(i); if (g.cod !== undefined && g.cod !== cod) throw new Error("leituras diferentes"); if (g.rem) alguma = true; }
                });
                if (!alguma) return null;
                if (!st.aqui || recs.some(function (g) { return g.vert; })) throw new Error("fonte não suportada");
                var th = st.tz / 100, o = "", lista = [], W = 0, n = 0, tipo = 0;
                function fechaLista() { if (lista.length) o += "[" + lista.join(" ") + "] TJ\n"; lista = []; }
                function fechaVao() {
                    if (!tipo) return;
                    if (tipo === 1 && n && Math.abs(W) > 0.01 && st.tam && st.tr !== 3 && st.tr !== 7) {
                        fechaLista(); precisaBloco = true;
                        o += "/F4DevsBloco " + num(st.tam) + " Tf 0 Tc 0 Tw 0 Tr " + num(100 * W / (n * st.tam)) + " Tz <" + "62".repeat(n) + "> Tj\n" +
                            "/" + st.fonte + " " + num(st.tam) + " Tf " + num(st.tc) + " Tc " + num(st.tw) + " Tw " + st.tr + " Tr " + num(st.tz) + " Tz\n";
                    } else if (st.tam && th) lista.push(num(-W * 1000 / (st.tam * th)));
                    W = n = tipo = 0;
                }
                k = 0;
                partes.forEach(function (p) {
                    if (p.t === "num") {
                        var d = -p.v / 1000 * st.tam * th;
                        if (tipo && Math.abs(p.v) < 250) W += d; else { fechaVao(); lista.push(num(p.v)); }
                        return;
                    }
                    if (p.t !== "str") return;
                    var fica = "";
                    for (var i = 0; i < p.v.length; i += tam) {
                        var g = recs[k++];
                        if (g.rem) { if (fica) { lista.push(hex(fica)); fica = ""; } if (tipo && tipo !== g.rem) fechaVao(); tipo = g.rem; W += g.adv; n++; }
                        else { if (tipo) fechaVao(); fica += p.v.substr(i, tam); }
                    }
                    if (fica) lista.push(hex(fica));
                });
                fechaVao(); fechaLista(); mexeu = true;
                return o;
            }

            while ((t = lt.prox())) {
                if (ini < 0) ini = t.a;
                if (t.t !== "op") { ops.push(t); continue; }
                var a = ops, u = a[a.length - 1], novo = null, r, f, cru = s.slice(ini, lt.i) + "\n";
                if (cfg.vet.length) {
                    if (/^(m|l|c|v|y|h|re)$/.test(t.v)) { passo(t.v, a.map(function (x) { return +x.v || 0; }), cru); ops = []; ini = -1; continue; }
                    if (cam && /^W\*?$/.test(t.v)) { corte = t.v; ops = []; ini = -1; continue; }
                    if (cam && /^(f|F|f\*|S|s|B|B\*|b|b\*|n)$/.test(t.v)) { out.push(pinta(t.v, cru)); ops = []; ini = -1; continue; }
                    if (cam) { // operação estranha no meio de um caminho: não mexe, a não ser que esteja debaixo de tarja
                        if (cam.some(function (c) { return c.ps.length && cfg.vet.some(function (z) { return encosta(caixaDe(c.ps), z, 0); }); })) throw new Error("desenho");
                        out.push(solta() + (corte ? corte + "\n" : "")); corte = false;
                    }
                }
                switch (t.v) {
                    case "cm": if (a.length > 5) st.cm = mul(st.cm, a.slice(-6).map(function (x) { return x.v; })); break;
                    case "g": case "rg": case "k": case "cs": case "sc": st.padrao = false; break;
                    case "q": pilha.push(Object.assign({}, st)); break;
                    case "Q": if (pilha.length) st = pilha.pop(); break;
                    case "Tf":
                        if (a.length < 2) break;
                        usa.Font[a[0].v] = 1; f = dic(rec("Font", a[0].v).v);
                        st.fonte = s.slice(a[0].a + 1, a[0].b); st.tam = a[1].v; st.aqui = true; st.duplo = !!f && nomeDe(f.lookup(N("Subtype"))) === "Type0"; break;
                    case "Tc": if (u) st.tc = u.v; break;
                    case "Tw": if (u) st.tw = u.v; break;
                    case "Tz": if (u) st.tz = u.v; break;
                    case "Tr": if (u) st.tr = u.v; break;
                    case "gs":
                        if (!u) break; usa.ExtGState[u.v] = 1; f = dic(rec("ExtGState", u.v).v);
                        if (f) { if (f.has(N("Font")) && exige) throw new Error("fonte no estado gráfico"); r = dic(f.lookup(N("SMask"))); if (r && r.lookup(N("G")) && temTexto(r.lookup(N("G")))) throw new Error("máscara com texto"); if (f.has(N("SMask"))) st.mascara = !!r; }
                        break;
                    case "scn": case "SCN":
                        if (t.v === "scn") st.padrao = false;
                        if (u && u.t === "nome") { usa.Pattern[u.v] = 1; f = rec("Pattern", u.v).v; if (f && !(f instanceof L.PDFDict) && temTexto(f)) throw new Error("padrão com texto"); st.padrao = !!f && !(f instanceof L.PDFDict); }
                        break;
                    case "BDC": if (oculta && a[0] && a[0].v === "OC") throw new Error("camada"); novo = (a[0] ? s.slice(a[0].a, a[0].b) : "/Span") + " BMC\n"; break;
                    case "DP": novo = ""; break;
                    case "BI":
                        lt.imagem(); r = caixaDe([pt(st.cm, 0, 0), pt(st.cm, 1, 0), pt(st.cm, 0, 1), pt(st.cm, 1, 1)]);
                        if (cfg.img.some(function (z) { return encosta(r, z, 0.3); })) throw new Error("imagem");
                        break;
                    case "Do":
                        if (!u) break; r = rec("XObject", u.v); f = dic(r.v);
                        if (!f) { novo = ""; break; }
                        if (oculta && f.has(N("OC"))) throw new Error("camada");
                        if (nomeDe(f.lookup(N("Subtype"))) === "Form") {
                            var rf = dic(f.lookup(N("Resources"))) || res, mt = f.lookup(N("Matrix")), z = fluxo(decodificar(r.v), rf, mt ? Object.assign({}, st, { cm: mul(st.cm, mt.asArray().map(function (x) { return c.lookup(x).asNumber(); })) }) : st, prof + 1), ch = String(r.bruto), nr = !z.mexeu && memo.get(ch);
                            if (!nr) {
                                var d = { Type: "XObject", Subtype: "Form", Resources: z.res };
                                ["BBox", "Matrix", "Group"].forEach(function (x) { if (f.has(N(x))) d[x] = f.get(N(x)); });
                                nr = c.register(c.flateStream(bytes(z.s), d));
                                if (!z.mexeu) memo.set(ch, nr);
                            } else if (!z.mexeu) z = null;
                            var nn = "F4X" + (++fluxo.n); usa.XObject[nn] = nr; novo = "/" + nn + " Do\n"; if (z && z.mexeu) mexeu = true;
                        } else {
                            ["Metadata", "PieceInfo", "OPI", "Alternates", "StructParent", "OC", "ID"].forEach(function (x) { f.delete(N(x)); });
                            var bi = caixaDe([pt(st.cm, 0, 0), pt(st.cm, 1, 0), pt(st.cm, 0, 1), pt(st.cm, 1, 1)]), zi = cfg.img.filter(function (z) { return encosta(bi, z, 0.3); });
                            if (zi.length) {
                                if (st.mascara) throw new Error("imagem");
                                var ni = "F4X" + (++fluxo.n), ri = c.nextRef();
                                cfg.pedidos.push({ ref: ri, img: r.v, cm: st.cm, zonas: zi }); usa.XObject[ni] = ri; novo = "/" + ni + " Do\n"; mexeu = true;
                            } else usa.XObject[u.v] = r.bruto;
                        }
                        break;
                    case "Tj": if (u) novo = mostra([u]); break;
                    case "TJ": if (u) novo = mostra(u.v); break;
                    case "'": if (u) { novo = mostra([u]); if (novo !== null) novo = "T*\n" + novo; } break;
                    case '"': if (a.length > 2) { st.tw = a[0].v; st.tc = a[1].v; novo = mostra([u]); if (novo !== null) novo = num(st.tw) + " Tw " + num(st.tc) + " Tc T*\n" + novo; } break;
                }
                out.push(novo === null ? s.slice(ini, lt.i) + "\n" : novo);
                ops = []; ini = -1;
            }
            if (cam) out.push(solta());
            // recursos só com o que foi usado
            var nres = c.obj({});
            if (res) ["ColorSpace", "Shading"].forEach(function (x) { if (res.has(N(x))) nres.set(N(x), res.get(N(x))); });
            Object.keys(usa).forEach(function (cat) {
                var d = c.obj({}), n = 0;
                Object.keys(usa[cat]).forEach(function (k) { var v = usa[cat][k] === 1 ? rec(cat, k).bruto : usa[cat][k]; if (v) { d.set(N(k), v); n++; } });
                if (cat === "Font" && precisaBloco) { d.set(N("F4DevsBloco"), fonteBloco(doc)); n++; }
                if (n) nres.set(N(cat), d);
            });
            return { s: out.join(""), res: nres, mexeu: mexeu };
        }
        fluxo.n = 0;

        var ct = page.node.Contents(), partes = [];
        if (ct instanceof L.PDFArray) for (var i = 0; i < ct.size(); i++) partes.push(decodificar(ct.lookup(i))); else if (ct) partes.push(decodificar(ct));
        var z = fluxo(partes.join("\n"), page.node.Resources(), { tc: 0, tw: 0, tz: 100, tr: 0, tam: 0, fonte: "", duplo: false, cm: R.vt, padrao: false, mascara: false }, 0);
        if (exige && nOp !== R.ops.length) throw new Error("leituras diferentes");
        page.node.set(N("Contents"), c.register(c.flateStream(bytes(z.s))));
        page.node.set(N("Resources"), z.res);
    }

    // ------------------------------------------------------------ anotações e campos viram conteúdo da página
    // Devolve false se alguma não tem desenho próprio (a página então vira imagem).
    function achatar(doc, page, oculta) {
        L = root.PDFLib;
        var c = doc.context, an = page.node.Annots(), tudo = true, cmds = "", xs = {}, n = 0;
        for (var i = 0; an && i < an.size(); i++) {
            var a = an.lookup(i); if (!(a instanceof L.PDFDict)) continue;
            var tipo = nomeDe(a.lookup(N("Subtype"))), fl = a.lookup(N("F")), fg = fl && fl.asNumber ? fl.asNumber() : 0;
            if (tipo === "Popup" || tipo === "Link" || fg & 2 || fg & 32) continue;
            if (oculta && a.has(N("OC"))) { tudo = false; continue; }
            var ap = dic(a.lookup(N("AP"))), v = ap && ap.get(N("N")), o = v && c.lookup(v);
            if (o instanceof L.PDFDict) { var as = a.lookup(N("AS")); v = as && o.get(as); o = v && c.lookup(v); if (!o) continue; }
            var rt = a.lookup(N("Rect"));
            if (!o || !dic(o) || !rt) { if (tipo === "Widget" && !a.has(N("V")) && !dic(a.lookup(N("Parent")))) continue; tudo = false; continue; }
            var nums = function (x) { return x.asArray().map(function (q) { return c.lookup(q).asNumber(); }); }, d = dic(o), R = nums(rt), bb = d.lookup(N("BBox")), m = d.lookup(N("Matrix"));
            if (!bb) { tudo = false; continue; }
            bb = nums(bb); m = m ? nums(m) : [1, 0, 0, 1, 0, 0];
            var ps = [[bb[0], bb[1]], [bb[2], bb[1]], [bb[0], bb[3]], [bb[2], bb[3]]].map(function (p) { return [m[0] * p[0] + m[2] * p[1] + m[4], m[1] * p[0] + m[3] * p[1] + m[5]]; });
            var X = ps.map(function (p) { return p[0]; }), Y = ps.map(function (p) { return p[1]; }), x0 = Math.min.apply(null, X), y0 = Math.min.apply(null, Y), w = Math.max.apply(null, X) - x0, h = Math.max.apply(null, Y) - y0;
            if (!w || !h) continue;
            var ex = Math.abs(R[2] - R[0]) / w, ey = Math.abs(R[3] - R[1]) / h, nome = "F4An" + (n++);
            d.set(N("Type"), N("XObject")); d.set(N("Subtype"), N("Form"));
            xs[nome] = v instanceof L.PDFRef ? v : c.register(o);
            cmds += "q " + [ex, 0, 0, ey, Math.min(R[0], R[2]) - x0 * ex, Math.min(R[1], R[3]) - y0 * ey].map(num).join(" ") + " cm /" + nome + " Do Q\n";
        }
        if (n) {
            var ct = page.node.Contents(), refs = [], res = page.node.Resources(), nres = c.obj({}), xo = c.obj({});
            if (ct instanceof L.PDFArray) refs = ct.asArray().slice(); else if (page.node.get(N("Contents"))) refs = [page.node.get(N("Contents"))];
            page.node.set(N("Contents"), c.obj([c.register(c.flateStream("q\n"))].concat(refs, [c.register(c.flateStream("\nQ\n" + cmds))])));
            if (res) res.entries().forEach(function (e) { nres.set(e[0], e[1]); });
            var velho = res && dic(res.lookup(N("XObject"))); if (velho) velho.entries().forEach(function (e) { xo.set(e[0], e[1]); });
            Object.keys(xs).forEach(function (k) { xo.set(N(k), xs[k]); });
            nres.set(N("XObject"), xo); page.node.set(N("Resources"), nres);
        }
        var ficam = ["Type", "Parent", "Resources", "Contents", "MediaBox", "CropBox", "Rotate", "UserUnit", "Group"];
        page.node.entries().forEach(function (e) { if (ficam.indexOf(nomeDe(e[0])) < 0) page.node.delete(e[0]); });
        return tudo;
    }

    root.PdfRemover = { limparPagina: limparPagina, achatar: achatar, fonteBloco: fonteBloco };
})(window);
