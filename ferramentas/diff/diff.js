/*
 * Interface do comparador de textos (usa DiffEngine de diff-engine.js).
 *
 * Três visualizações:
 *  - Editor: dois quadros editáveis lado a lado, no estilo do Meld. As
 *    diferenças são pintadas numa camada atrás do textarea, e a faixa do meio
 *    liga cada trecho da esquerda ao da direita, com botões para copiar o
 *    trecho de um lado para o outro.
 *  - Alinhado: estilo Beyond Compare, linhas lado a lado com espaços vazios
 *    onde um dos lados não tem a linha.
 *  - Unificado: estilo git diff, uma coluna com - e +.
 *
 * Fica salvo no localStorage: "diff-estado" (textos, nomes e opções).
 */
(function () {
    "use strict";

    var ESTADO_KEY = "diff-estado";   // opções (e, em versões antigas, os textos)
    var ABAS_KEY = "diff-abas";       // as comparações abertas em abas
    var LH = 20, PADY = 6, PADX = 10;
    var $ = function (id) { return document.getElementById(id); };

    var EXEMPLO_A =
        "// Calcula o total do pedido\n" +
        "function totalPedido(itens, cupom) {\n" +
        "    let total = 0;\n" +
        "    for (const item of itens) {\n" +
        "        total += item.preco * item.qtd;\n" +
        "    }\n" +
        "    if (cupom) {\n" +
        "        total = total - cupom.valor;\n" +
        "    }\n" +
        "    console.log('total', total);\n" +
        "    return total;\n" +
        "}\n" +
        "\n" +
        "module.exports = { totalPedido };\n";
    var EXEMPLO_B =
        "// Calcula o total do pedido, com frete\n" +
        "function totalPedido(itens, cupom, frete = 0) {\n" +
        "    let total = 0;\n" +
        "    for (const item of itens) {\n" +
        "        total += item.preco * item.quantidade;\n" +
        "    }\n" +
        "    if (cupom) {\n" +
        "        total = Math.max(0, total - cupom.valor);\n" +
        "    }\n" +
        "    return total + frete;\n" +
        "}\n" +
        "\n" +
        "function freteGratis(total) {\n" +
        "    return total >= 199;\n" +
        "}\n" +
        "\n" +
        "module.exports = { totalPedido, freteGratis };\n";

    // ------------------------------------------------------------ elementos

    var lados = {
        a: { ta: $("txtA"), hl: $("hlA"), ln: $("lnA"), nome: $("nomeA"), info: $("infoA"), pane: $("paneA"), arq: $("arqA") },
        b: { ta: $("txtB"), hl: $("hlB"), ln: $("lnB"), nome: $("nomeB"), info: $("infoB"), pane: $("paneB"), arq: $("arqB") }
    };
    var meio = $("meio"), canvas = $("faixa"), acoes = $("acoes"), mapa = $("mapa");
    var status = $("status"), optEsp = $("optEspacos"), optMai = $("optMaiusculas"), optSo = $("optSoAlt");
    var vEditor = $("vEditor"), vLado = $("vLado"), vUni = $("vUni");

    // ------------------------------------------------------------ estado

    function storageGet(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }
    function storageSet(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* cheio */ } }

    var salvo = storageGet(ESTADO_KEY) || {};
    var estado = {
        vista: salvo.vista || (window.innerWidth < 700 ? "unificado" : "editor"),
        espacos: salvo.espacos || "todos",
        maiusculas: !!salvo.maiusculas,
        soAlt: salvo.soAlt !== false
    };
    var res = null;            // resultado de DiffEngine.diffLines
    var mudancas = [];         // índices dos trechos diferentes em res.chunks
    var atual = -1;            // posição em mudancas da diferença selecionada
    var navTop = null;         // scrollTop logo depois de navegar
    var expandidos = {};       // trechos iguais abertos nas vistas alinhado/unificado
    var ignorarScroll = { a: false, b: false };

    // ------------------------------------------------------------ comparação

    function opcoes() { return { espacos: estado.espacos, maiusculas: estado.maiusculas }; }

    function comparar() {
        res = DiffEngine.diffLines(lados.a.ta.value, lados.b.ta.value, opcoes());
        mudancas = [];
        res.chunks.forEach(function (c, i) { if (c.tag !== "equal") mudancas.push(i); });
        if (atual >= mudancas.length) atual = -1;
        expandidos = {};
        atualizarStatus();
        atualizarInfo();
        desenharVista();
        salvarDepois();
    }

    var tComparar = null;
    function compararDepois() {
        clearTimeout(tComparar);
        var grande = lados.a.ta.value.length + lados.b.ta.value.length > 400000;
        tComparar = setTimeout(comparar, grande ? 250 : 30);
    }

    function atualizarStatus(extra) {
        var a = lados.a.ta.value, b = lados.b.ta.value;
        if (!a && !b) { setStatus("Cole um texto em cada lado, ou abra dois arquivos, para comparar.", ""); return; }
        if (!mudancas.length) {
            var ign = a.replace(/\r\n?/g, "\n") === b.replace(/\r\n?/g, "\n") ? "" :
                " (ignorando " + [estado.espacos !== "todos" ? "espaços" : "", estado.maiusculas ? "maiúsculas e minúsculas" : ""].filter(Boolean).join(" e ") + ")";
            setStatus("Os textos são iguais" + ign + ".", "ok");
            return;
        }
        var rem = 0, add = 0;
        mudancas.forEach(function (i) { var c = res.chunks[i]; rem += c.a1 - c.a0; add += c.b1 - c.b0; });
        var n = mudancas.length;
        var txt = (atual >= 0 ? "Diferença " + (atual + 1) + " de " + n : n + (n === 1 ? " diferença" : " diferenças")) +
            " · " + rem + (rem === 1 ? " linha" : " linhas") + " à esquerda · " + add + (add === 1 ? " linha" : " linhas") + " à direita";
        setStatus(txt + (extra ? " · " + extra : ""), "dif");
    }

    function setStatus(t, cls) { status.textContent = t; status.className = "df-status " + (cls || ""); }

    function atualizarInfo() {
        ["a", "b"].forEach(function (k) {
            var L = lados[k], n = res ? res[k].length : 0;
            var extra = L.arq.crlf ? " · CRLF" : "";
            if (L.arq.cod) extra += " · " + L.arq.cod;
            L.ln.style.setProperty("--dig", Math.max(2, String(n).length));
            L.info.textContent = (L.ta.value ? n + (n === 1 ? " linha" : " linhas") : "") + extra;
        });
    }

    // ------------------------------------------------------------ destaque dentro da linha

    function inlineDoTrecho(ci) {
        var c = res.chunks[ci];
        if (c.inl) return c.inl;
        var inl = { a: {}, b: {} };
        if (c.tag === "replace") {
            var la = res.a.slice(c.a0, c.a1), lb = res.b.slice(c.b0, c.b1);
            DiffEngine.pairLines(la, lb).forEach(function (p) {
                var r = DiffEngine.inline(la[p[0]], lb[p[1]], opcoes());
                if (r.ratio < 0.25) return;
                inl.a[c.a0 + p[0]] = r.a;
                inl.b[c.b0 + p[1]] = r.b;
                inl.par = inl.par || {};
                inl.par[c.a0 + p[0]] = c.b0 + p[1];
            });
        }
        c.inl = inl;
        return inl;
    }

    function esc(s) { return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"); }

    function marcar(texto, faixas) {
        if (!faixas || !faixas.length) return esc(texto);
        var out = "", p = 0;
        faixas.forEach(function (f) {
            out += esc(texto.slice(p, f[0])) + '<span class="x">' + esc(texto.slice(f[0], f[1])) + "</span>";
            p = f[1];
        });
        return out + esc(texto.slice(p));
    }

    // trecho (índice em res.chunks) de cada linha, por busca binária
    function trechoDaLinha(lado, linha) {
        var ch = res.chunks, lo = 0, hi = ch.length - 1, k0 = lado + "0", k1 = lado + "1";
        while (lo <= hi) {
            var mid = (lo + hi) >> 1, c = ch[mid];
            if (linha < c[k0]) hi = mid - 1;
            else if (linha >= c[k1]) lo = mid + 1;
            else return mid;
        }
        return -1;
    }

    function classeTag(tag) { return tag === "delete" ? "del" : tag === "insert" ? "ins" : "chg"; }

    // ------------------------------------------------------------ vista Editor

    function desenharEditor() {
        if (!res) return;
        ["a", "b"].forEach(desenharLado);
        desenharMeio();
        desenharMapa();
    }

    function desenharLado(k) {
        var L = lados[k], ta = L.ta, linhas = res[k];
        var st = ta.scrollTop, sl = ta.scrollLeft, h = ta.clientHeight;
        var ini = Math.max(0, Math.floor((st - PADY) / LH) - 2);
        var fim = Math.min(linhas.length, Math.ceil((st + h - PADY) / LH) + 2);
        var cur = atual >= 0 ? mudancas[atual] : -1;
        var html = "", nums = "";
        for (var i = ini; i < fim; i++) {
            var top = PADY + i * LH - st;
            var ci = trechoDaLinha(k, i);
            var cls = "";
            var faixas = null;
            if (ci >= 0) {
                var c = res.chunks[ci];
                if (c.tag !== "equal") {
                    cls = " " + classeTag(c.tag) + (ci === cur ? " cur" : "");
                    if (c.tag === "replace") faixas = inlineDoTrecho(ci)[k][i];
                }
            }
            if (cls) {
                html += '<div class="l' + cls + '" style="top:' + top + 'px"><span style="left:' + (PADX - sl) + 'px">' +
                    (faixas ? marcar(linhas[i], faixas) : "") + "</span></div>";
            }
            nums += '<div style="top:' + top + 'px"' + (cls ? ' class="' + cls.trim() + '"' : "") + ">" + (i + 1) + "</div>";
        }
        // marcas de posição para trechos que só existem do outro lado
        var k0 = k + "0", k1 = k + "1";
        mudancas.forEach(function (ci) {
            var c = res.chunks[ci];
            if (c[k1] !== c[k0]) return;
            var y = PADY + c[k0] * LH - st;
            if (y < -4 || y > h + 4) return;
            html += '<div class="mk ' + classeTag(c.tag) + (ci === cur ? " cur" : "") + '" style="top:' + (y - 1) + 'px"></div>';
        });
        L.hl.innerHTML = html;
        L.ln.innerHTML = nums;
    }

    function tamanhoCanvas(cv) {
        var r = cv.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
        var w = Math.round(r.width * dpr), h = Math.round(r.height * dpr);
        if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
        var ctx = cv.getContext("2d");
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        return { ctx: ctx, w: r.width, h: r.height };
    }

    var CORES = {
        del: ["rgba(239,68,68,.16)", "rgba(220,38,38,.75)"],
        ins: ["rgba(34,197,94,.18)", "rgba(22,163,74,.8)"],
        chg: ["rgba(59,130,246,.16)", "rgba(37,99,235,.75)"]
    };

    function desenharMeio() {
        var t = tamanhoCanvas(canvas), ctx = t.ctx, w = t.w, h = t.h;
        ctx.clearRect(0, 0, w, h);
        var sa = lados.a.ta.scrollTop, sb = lados.b.ta.scrollTop;
        var cur = atual >= 0 ? mudancas[atual] : -1;
        var botoes = "";
        mudancas.forEach(function (ci) {
            var c = res.chunks[ci];
            var ya0 = PADY + c.a0 * LH - sa, ya1 = PADY + c.a1 * LH - sa;
            var yb0 = PADY + c.b0 * LH - sb, yb1 = PADY + c.b1 * LH - sb;
            if (Math.max(ya1, yb1) < -2 || Math.min(ya0, yb0) > h + 2) return;
            var cor = CORES[classeTag(c.tag)];
            ctx.beginPath();
            ctx.moveTo(0, ya0);
            ctx.bezierCurveTo(w / 2, ya0, w / 2, yb0, w, yb0);
            ctx.lineTo(w, yb1);
            ctx.bezierCurveTo(w / 2, yb1, w / 2, ya1, 0, ya1);
            ctx.closePath();
            ctx.fillStyle = cor[0];
            ctx.fill();
            ctx.lineWidth = ci === cur ? 2 : 1;
            ctx.strokeStyle = cor[1];
            ctx.stroke();
            var ta = Math.max(0, Math.min(h - 18, ya0 + (ya1 > ya0 ? 2 : -8)));
            var tb = Math.max(0, Math.min(h - 18, yb0 + (yb1 > yb0 ? 2 : -8)));
            botoes += '<button type="button" class="df-act ae" data-ci="' + ci + '" data-dir="ab" style="top:' + ta +
                'px" title="Copiar este trecho da esquerda para a direita" aria-label="Copiar para a direita">&rsaquo;</button>' +
                '<button type="button" class="df-act ad" data-ci="' + ci + '" data-dir="ba" style="top:' + tb +
                'px" title="Copiar este trecho da direita para a esquerda" aria-label="Copiar para a esquerda">&lsaquo;</button>';
        });
        acoes.innerHTML = botoes;
    }

    function desenharMapa() {
        var t = tamanhoCanvas(mapa), ctx = t.ctx, w = t.w, h = t.h;
        ctx.clearRect(0, 0, w, h);
        ctx.fillStyle = "#eef0f6";
        ctx.fillRect(0, 0, w, h);
        var na = Math.max(1, res.a.length), nb = Math.max(1, res.b.length);
        var cur = atual >= 0 ? mudancas[atual] : -1;
        mudancas.forEach(function (ci) {
            var c = res.chunks[ci], cor = CORES[classeTag(c.tag)][1];
            ctx.fillStyle = cor;
            var y0 = c.a0 / na * h, y1 = Math.max(y0 + 2, c.a1 / na * h);
            ctx.fillRect(1, y0, w / 2 - 1, y1 - y0);
            y0 = c.b0 / nb * h; y1 = Math.max(y0 + 2, c.b1 / nb * h);
            ctx.fillRect(w / 2, y0, w / 2 - 1, y1 - y0);
            if (ci === cur) { ctx.fillStyle = "#111827"; ctx.fillRect(0, c.a0 / na * h - 1, w, 2); }
        });
        var ta = lados.a.ta;
        if (ta.scrollHeight > ta.clientHeight) {
            var vy = ta.scrollTop / ta.scrollHeight * h, vh = ta.clientHeight / ta.scrollHeight * h;
            ctx.strokeStyle = "rgba(17,24,39,.55)";
            ctx.lineWidth = 1;
            ctx.strokeRect(0.5, vy + 0.5, w - 1, Math.max(4, vh - 1));
        }
    }

    var rafPendente = false;
    function desenharDepois() {
        if (rafPendente) return;
        rafPendente = true;
        requestAnimationFrame(function () { rafPendente = false; if (estado.vista === "editor") desenharEditor(); });
    }

    // Converte uma linha (fracionária) de um lado na linha correspondente do outro.
    function mapearLinha(de, linha) {
        var para = de === "a" ? "b" : "a", ch = res.chunks;
        for (var i = 0; i < ch.length; i++) {
            var c = ch[i];
            if (linha < c[de + "1"] || i === ch.length - 1) {
                var n = c[de + "1"] - c[de + "0"];
                var t = n ? Math.min(1, Math.max(0, (linha - c[de + "0"]) / n)) : 0;
                return c[para + "0"] + t * (c[para + "1"] - c[para + "0"]);
            }
        }
        return linha;
    }

    function sincronizar(de) {
        if (!res) return;
        var para = de === "a" ? "b" : "a";
        var A = lados[de].ta, B = lados[para].ta;
        var meioA = A.scrollTop + A.clientHeight / 2 - PADY;
        var linhaB = mapearLinha(de, meioA / LH);
        var alvo = Math.round(linhaB * LH + PADY - B.clientHeight / 2);
        var antesT = B.scrollTop, antesL = B.scrollLeft;
        B.scrollTop = alvo;
        B.scrollLeft = A.scrollLeft;
        if (B.scrollTop !== antesT || B.scrollLeft !== antesL) ignorarScroll[para] = true;
    }

    ["a", "b"].forEach(function (k) {
        var ta = lados[k].ta;
        ta.addEventListener("scroll", function () {
            if (ignorarScroll[k]) ignorarScroll[k] = false;
            else sincronizar(k);
            desenharDepois();
        });
        ta.addEventListener("input", function () {
            if (k === "a") lados.a.arq.crlf = false; else lados.b.arq.crlf = false;
            compararDepois();
        });
        ta.addEventListener("keydown", function (e) {
            if (e.key === "Tab" && !e.ctrlKey && !e.altKey && !e.metaKey && !e.shiftKey) {
                e.preventDefault();
                inserirTexto(ta, ta.selectionStart, ta.selectionEnd, "\t");
            }
        });
    });

    // Troca um trecho do textarea mantendo o "desfazer" (Ctrl+Z) quando o navegador permite.
    function inserirTexto(ta, ini, fim, texto) {
        ta.focus();
        ta.setSelectionRange(ini, fim);
        var ok = false;
        try { ok = document.execCommand("insertText", false, texto); } catch (e) { ok = false; }
        if (!ok || ta.value.slice(ini, ini + texto.length) !== texto) {
            var v = ta.value;
            ta.value = v.slice(0, ini) + texto + v.slice(fim);
            ta.setSelectionRange(ini + texto.length, ini + texto.length);
        }
        compararDepois();
    }

    // Copia as linhas do trecho ci de um lado para o outro.
    function copiarTrecho(ci, dir) {
        var c = res.chunks[ci];
        var de = dir === "ab" ? "a" : "b", para = dir === "ab" ? "b" : "a";
        var orig = res[de].slice(c[de + "0"], c[de + "1"]);
        var dest = lados[para].ta, linhas = res[para];
        var p0 = c[para + "0"], p1 = c[para + "1"];
        var offs = [0];
        for (var i = 0; i < linhas.length; i++) offs.push(offs[i] + linhas[i].length + 1);
        var ini, fim, texto, total = dest.value.length;
        if (p1 < linhas.length) {
            ini = offs[p0]; fim = offs[p1];
            texto = orig.map(function (l) { return l + "\n"; }).join("");
        } else if (p0 > 0) {
            ini = offs[p0] - 1; fim = total;
            texto = orig.map(function (l) { return "\n" + l; }).join("");
        } else {
            ini = 0; fim = total; texto = orig.join("\n");
        }
        var st = dest.scrollTop, stOutro = lados[de].ta.scrollTop;
        inserirTexto(dest, ini, fim, texto);
        dest.scrollTop = st;
        lados[de].ta.scrollTop = stOutro;
        lados[de].ta.focus();
        comparar();
    }

    acoes.addEventListener("click", function (e) {
        var b = e.target.closest(".df-act");
        if (!b || !res) return;
        copiarTrecho(+b.getAttribute("data-ci"), b.getAttribute("data-dir"));
    });

    mapa.addEventListener("click", function (e) {
        if (!res) return;
        var r = mapa.getBoundingClientRect();
        var f = (e.clientY - r.top) / r.height;
        var ta = lados.a.ta;
        ta.scrollTop = f * ta.scrollHeight - ta.clientHeight / 2;
    });

    // ------------------------------------------------------------ navegação

    function irPara(pos) {
        if (!mudancas.length) return;
        atual = Math.max(0, Math.min(mudancas.length - 1, pos));
        var c = res.chunks[mudancas[atual]];
        if (estado.vista === "editor") {
            var ta = lados.a.ta;
            ta.scrollTop = Math.max(0, PADY + c.a0 * LH - ta.clientHeight / 3);
            sincronizar("a");
            navTop = ta.scrollTop;
            desenharEditor();
        } else {
            var alvo = (estado.vista === "lado" ? vLado : vUni).querySelector('[data-ci="' + mudancas[atual] + '"]');
            var ant = document.querySelectorAll(".df-tab .cur");
            for (var i = 0; i < ant.length; i++) ant[i].classList.remove("cur");
            if (alvo) {
                var linhas = (estado.vista === "lado" ? vLado : vUni).querySelectorAll('[data-ci="' + mudancas[atual] + '"]');
                for (var j = 0; j < linhas.length; j++) linhas[j].classList.add("cur");
                alvo.scrollIntoView({ block: "center" });
            }
        }
        atualizarStatus();
    }

    function proxima(passo) {
        if (!mudancas.length) return;
        if (estado.vista !== "editor" || (atual >= 0 && navTop === lados.a.ta.scrollTop)) {
            irPara(atual < 0 ? (passo > 0 ? 0 : mudancas.length - 1) : atual + passo);
            return;
        }
        // a partir da primeira linha visível
        var ta = lados.a.ta, ref = Math.max(0, (ta.scrollTop - PADY) / LH);
        var i;
        if (passo > 0) {
            for (i = 0; i < mudancas.length; i++) if (res.chunks[mudancas[i]].a0 >= Math.ceil(ref)) break;
            irPara(i < mudancas.length ? i : mudancas.length - 1);
        } else {
            for (i = mudancas.length - 1; i >= 0; i--) if (res.chunks[mudancas[i]].a0 < Math.floor(ref)) break;
            irPara(Math.max(0, i));
        }
    }

    $("btnProx").addEventListener("click", function () { proxima(1); });
    $("btnAnt").addEventListener("click", function () { proxima(-1); });
    document.addEventListener("keydown", function (e) {
        if (e.altKey && !e.ctrlKey && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
            e.preventDefault();
            proxima(e.key === "ArrowDown" ? 1 : -1);
        }
    });

    // ------------------------------------------------------------ vistas Alinhado e Unificado

    // Monta as linhas da vista alinhada: cada item tem a (índice ou -1), b, ci e faixas.
    function linhasAlinhadas() {
        var out = [];
        res.chunks.forEach(function (c, ci) {
            var i, j;
            if (c.tag === "equal") {
                for (i = 0; i < c.a1 - c.a0; i++) out.push({ a: c.a0 + i, b: c.b0 + i, ci: ci, eq: true });
                return;
            }
            var inl = inlineDoTrecho(ci), par = inl.par || {};
            var la = res.a.slice(c.a0, c.a1), lb = res.b.slice(c.b0, c.b1);
            var pares = c.tag === "replace" ? DiffEngine.pairLines(la, lb) : [];
            i = c.a0; j = c.b0;
            pares.concat([[c.a1 - c.a0, c.b1 - c.b0]]).forEach(function (p) {
                var pa = c.a0 + p[0], pb = c.b0 + p[1];
                while (i < pa && j < pb) { out.push({ a: i, b: j, ci: ci, fa: inl.a[i], fb: inl.b[j] }); i++; j++; }
                while (i < pa) { out.push({ a: i, b: -1, ci: ci }); i++; }
                while (j < pb) { out.push({ a: -1, b: j, ci: ci }); j++; }
                if (pa < c.a1 && pb < c.b1) { out.push({ a: pa, b: pb, ci: ci, fa: par[pa] === pb ? inl.a[pa] : null, fb: par[pa] === pb ? inl.b[pb] : null }); i = pa + 1; j = pb + 1; }
            });
        });
        return out;
    }

    // Esconde as linhas iguais longe das diferenças (deixa 3 de contexto).
    function recolher(linhas, ehIgual) {
        if (!estado.soAlt) return linhas;
        var CTX = 3, n = linhas.length, perto = new Uint8Array(n), i, j;
        for (i = 0; i < n; i++) {
            if (!ehIgual(linhas[i])) for (j = Math.max(0, i - CTX); j <= Math.min(n - 1, i + CTX); j++) perto[j] = 1;
        }
        var out = [];
        i = 0;
        while (i < n) {
            if (perto[i]) { out.push(linhas[i]); i++; continue; }
            j = i;
            while (j < n && !perto[j]) j++;
            var id = "r" + i;
            if (expandidos[id] || j - i < 3) { for (var q = i; q < j; q++) out.push(linhas[q]); }
            else out.push({ oculto: j - i, id: id });
            i = j;
        }
        return out;
    }

    function linhaOculta(item, colunas) {
        return '<div class="df-oc" data-id="' + item.id + '" style="grid-column:1 / span ' + colunas + '">' +
            "&#8943; " + item.oculto + " linhas iguais (clique para mostrar)</div>";
    }

    function desenharLadoALado() {
        if (!mudancas.length && !lados.a.ta.value && !lados.b.ta.value) { vLado.innerHTML = '<p class="df-vazio">Nada para comparar.</p>'; return; }
        var linhas = recolher(linhasAlinhadas(), function (x) { return x.eq; });
        var cur = atual >= 0 ? mudancas[atual] : -1;
        var html = '<div class="df-tab df-tab-lado">';
        linhas.forEach(function (x) {
            if (x.oculto) { html += linhaOculta(x, 4); return; }
            var tag = x.eq ? "" : (x.a < 0 ? "ins" : x.b < 0 ? "del" : "chg");
            var attr = x.eq ? ' data-la="' + x.a + '"' : ' data-ci="' + x.ci + '" data-la="' + (x.a >= 0 ? x.a : res.chunks[x.ci].a0) + '"';
            var cc = (tag ? " " + tag : "") + (x.ci === cur && !x.eq ? " cur" : "");
            html += '<div class="n' + cc + '"' + attr + ">" + (x.a >= 0 ? x.a + 1 : "") + "</div>" +
                '<div class="t' + cc + (x.a < 0 ? " vazio" : "") + '"' + attr + ">" + (x.a >= 0 ? marcar(res.a[x.a], x.fa) : "") + "</div>" +
                '<div class="n' + cc + '"' + attr + ">" + (x.b >= 0 ? x.b + 1 : "") + "</div>" +
                '<div class="t' + cc + (x.b < 0 ? " vazio" : "") + '"' + attr + ">" + (x.b >= 0 ? marcar(res.b[x.b], x.fb) : "") + "</div>";
        });
        vLado.innerHTML = html + "</div>";
    }

    function desenharUnificado() {
        if (!lados.a.ta.value && !lados.b.ta.value) { vUni.innerHTML = '<p class="df-vazio">Nada para comparar.</p>'; return; }
        var linhas = [];
        res.chunks.forEach(function (c, ci) {
            var i;
            if (c.tag === "equal") {
                for (i = 0; i < c.a1 - c.a0; i++) linhas.push({ a: c.a0 + i, b: c.b0 + i, eq: true });
                return;
            }
            var inl = inlineDoTrecho(ci);
            for (i = c.a0; i < c.a1; i++) linhas.push({ a: i, b: -1, ci: ci, f: inl.a[i] });
            for (i = c.b0; i < c.b1; i++) linhas.push({ a: -1, b: i, ci: ci, f: inl.b[i] });
        });
        linhas = recolher(linhas, function (x) { return x.eq; });
        var cur = atual >= 0 ? mudancas[atual] : -1;
        var html = '<div class="df-tab df-tab-uni">';
        linhas.forEach(function (x) {
            if (x.oculto) { html += linhaOculta(x, 4); return; }
            var tag = x.eq ? "" : (x.b < 0 ? "del" : "ins");
            var attr = x.eq ? ' data-la="' + x.a + '"' : ' data-ci="' + x.ci + '" data-la="' + (x.a >= 0 ? x.a : res.chunks[x.ci].a0) + '"';
            var cc = (tag ? " " + tag : "") + (x.ci === cur && !x.eq ? " cur" : "");
            var texto = x.b < 0 ? res.a[x.a] : res.b[x.b];
            html += '<div class="n' + cc + '"' + attr + ">" + (x.a >= 0 ? x.a + 1 : "") + "</div>" +
                '<div class="n' + cc + '"' + attr + ">" + (x.b >= 0 ? x.b + 1 : "") + "</div>" +
                '<div class="s' + cc + '"' + attr + ">" + (x.eq ? "" : x.b < 0 ? "&minus;" : "+") + "</div>" +
                '<div class="t' + cc + '"' + attr + ">" + marcar(texto, x.f) + "</div>";
        });
        vUni.innerHTML = html + "</div>";
    }

    function cliqueTabela(e) {
        var oc = e.target.closest(".df-oc");
        if (oc) { expandidos[oc.getAttribute("data-id")] = true; desenharVista(); }
    }
    function duploCliqueTabela(e) {
        var cel = e.target.closest("[data-la]");
        if (!cel) return;
        var linha = +cel.getAttribute("data-la");
        mudarVista("editor");
        var ta = lados.a.ta;
        ta.scrollTop = Math.max(0, PADY + linha * LH - ta.clientHeight / 3);
        sincronizar("a");
        desenharEditor();
    }
    [vLado, vUni].forEach(function (v) {
        v.addEventListener("click", cliqueTabela);
        v.addEventListener("dblclick", duploCliqueTabela);
    });

    // ------------------------------------------------------------ troca de vista

    function desenharVista() {
        if (!res) return;
        if (estado.vista === "editor") desenharEditor();
        else if (estado.vista === "lado") desenharLadoALado();
        else desenharUnificado();
    }

    function mudarVista(v) {
        estado.vista = v;
        vEditor.hidden = v !== "editor";
        vLado.hidden = v !== "lado";
        vUni.hidden = v !== "unificado";
        document.body.classList.toggle("df-ro", v !== "editor");
        var bs = document.querySelectorAll("#vistas button");
        for (var i = 0; i < bs.length; i++) bs[i].setAttribute("aria-pressed", bs[i].getAttribute("data-v") === v ? "true" : "false");
        optSo.closest("label").hidden = v === "editor";
        desenharVista();
        salvarDepois();
    }

    $("vistas").addEventListener("click", function (e) {
        var b = e.target.closest("button[data-v]");
        if (b) mudarVista(b.getAttribute("data-v"));
    });

    // ------------------------------------------------------------ opções e botões

    optEsp.value = estado.espacos;
    optMai.checked = estado.maiusculas;
    optSo.checked = estado.soAlt;
    optEsp.addEventListener("change", function () { estado.espacos = optEsp.value; comparar(); });
    optMai.addEventListener("change", function () { estado.maiusculas = optMai.checked; comparar(); });
    optSo.addEventListener("change", function () { estado.soAlt = optSo.checked; expandidos = {}; desenharVista(); salvarDepois(); });

    $("btnTrocar").addEventListener("click", function () {
        var a = lados.a, b = lados.b;
        var t = a.ta.value; a.ta.value = b.ta.value; b.ta.value = t;
        t = a.nome.value; a.nome.value = b.nome.value; b.nome.value = t;
        t = a.arq; a.arq = b.arq; b.arq = t;
        atual = -1;
        comparar();
    });

    $("btnExemplo").addEventListener("click", function () {
        var dados = { a: EXEMPLO_A, b: EXEMPLO_B, nomeA: "pedido.js (antes)", nomeB: "pedido.js (depois)" };
        // não apaga uma comparação em andamento: o exemplo abre numa aba nova
        if (lados.a.ta.value || lados.b.ta.value) { abrirAba(dados); return; }
        lados.a.ta.value = dados.a; lados.b.ta.value = dados.b;
        lados.a.nome.value = dados.nomeA; lados.b.nome.value = dados.nomeB;
        lados.a.arq = {}; lados.b.arq = {};
        atual = -1;
        comparar();
    });

    $("btnLimpar").addEventListener("click", function () {
        lados.a.ta.value = ""; lados.b.ta.value = "";
        lados.a.nome.value = ""; lados.b.nome.value = "";
        lados.a.arq = {}; lados.b.arq = {};
        atual = -1;
        comparar();
        lados.a.ta.focus();
    });

    function nomeDe(k) { return lados[k].nome.value.trim() || (k === "a" ? "original" : "modificado"); }

    function textoDiff() {
        return DiffEngine.unified(lados.a.ta.value, lados.b.ta.value,
            { nomeA: nomeDe("a"), nomeB: nomeDe("b"), espacos: estado.espacos, maiusculas: estado.maiusculas });
    }

    function copiar(texto, msg) {
        function ok() { atualizarStatus(msg); }
        function alt() {
            var t = document.createElement("textarea");
            t.value = texto; document.body.appendChild(t); t.select();
            try { document.execCommand("copy"); ok(); } catch (e) { setStatus("Não foi possível copiar.", "erro"); }
            document.body.removeChild(t);
        }
        if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(texto).then(ok, alt);
        else alt();
    }

    $("btnCopiarDiff").addEventListener("click", function () {
        var d = textoDiff();
        if (!d) { setStatus("Não há diferenças para copiar.", "ok"); return; }
        copiar(d, "diff unificado copiado");
    });

    $("btnBaixarDiff").addEventListener("click", function () {
        var d = textoDiff();
        if (!d) { setStatus("Não há diferenças para baixar.", "ok"); return; }
        var nome = (lados.b.nome.value.trim() || "comparacao").replace(/[\\/:*?"<>|]+/g, "_").replace(/\s+/g, "_");
        var url = URL.createObjectURL(new Blob([d], { type: "text/x-diff" }));
        var a = document.createElement("a");
        a.href = url; a.download = nome + ".diff";
        document.body.appendChild(a); a.click(); document.body.removeChild(a);
        setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    });

    // ------------------------------------------------------------ arquivos

    function lerArquivo(arquivo, k) {
        var fr = new FileReader();
        fr.onload = function () {
            var bytes = new Uint8Array(fr.result);
            for (var i = 0; i < Math.min(bytes.length, 8000); i++) {
                if (bytes[i] === 0) { setStatus("\"" + arquivo.name + "\" parece ser um arquivo binário; só é possível comparar texto.", "erro"); return; }
            }
            var texto, cod = "";
            try { texto = new TextDecoder("utf-8", { fatal: true }).decode(bytes); }
            catch (e) { texto = new TextDecoder("windows-1252").decode(bytes); cod = "Windows-1252"; }
            if (texto.charCodeAt(0) === 0xfeff) texto = texto.slice(1);
            var L = lados[k];
            L.arq = { crlf: /\r\n/.test(texto), cod: cod };
            L.ta.value = texto.replace(/\r\n?/g, "\n");
            L.nome.value = arquivo.name;
            atual = -1;
            comparar();
        };
        fr.onerror = function () { setStatus("Não foi possível ler \"" + arquivo.name + "\".", "erro"); };
        fr.readAsArrayBuffer(arquivo);
    }

    ["a", "b"].forEach(function (k) {
        var input = $(k === "a" ? "fileA" : "fileB");
        $(k === "a" ? "btnAbrirA" : "btnAbrirB").addEventListener("click", function () { input.click(); });
        input.addEventListener("change", function () {
            if (input.files.length >= 2) { lerArquivo(input.files[0], "a"); lerArquivo(input.files[1], "b"); }
            else if (input.files[0]) lerArquivo(input.files[0], k);
            input.value = "";
        });
    });

    // arrastar e soltar: um arquivo vai para o lado onde foi solto; dois vão um para cada lado
    var area = $("areaDiff");
    area.addEventListener("dragover", function (e) {
        if (e.dataTransfer && Array.prototype.indexOf.call(e.dataTransfer.types, "Files") >= 0) { e.preventDefault(); area.classList.add("soltar"); }
    });
    area.addEventListener("dragleave", function (e) { if (!area.contains(e.relatedTarget)) area.classList.remove("soltar"); });
    area.addEventListener("drop", function (e) {
        area.classList.remove("soltar");
        var fs = e.dataTransfer && e.dataTransfer.files;
        if (!fs || !fs.length) return;
        e.preventDefault();
        if (fs.length >= 2) { lerArquivo(fs[0], "a"); lerArquivo(fs[1], "b"); return; }
        var r = area.getBoundingClientRect();
        lerArquivo(fs[0], e.clientX < r.left + r.width / 2 ? "a" : "b");
    });

    // ------------------------------------------------------------ abas

    // Cada aba guarda uma comparação: os dois textos, os nomes e a posição da
    // rolagem. As opções (vista, espaços, maiúsculas) valem para todas.
    var abas = null, avisouCheio = false;
    var listaAbas = $("listaAbas");

    function novaAba() {
        abas.seq = (abas.seq || 0) + 1;
        return { id: "c" + Date.now().toString(36) + abas.seq, n: abas.seq, nome: "", a: "", b: "", nomeA: "", nomeB: "", arqA: {}, arqB: {}, st: 0, sl: 0, ndif: 0 };
    }
    function acharAba(id) {
        for (var i = 0; i < abas.abas.length; i++) if (abas.abas[i].id === id) return i;
        return -1;
    }
    function abaAtual() { return abas.abas[acharAba(abas.ativa)]; }

    function rotulo(t) {
        if (t.nome) return t.nome;
        var a = (t.nomeA || "").trim(), b = (t.nomeB || "").trim();
        if (a && b) return a === b ? a : a + " × " + b;
        return a || b || "Comparação " + t.n;
    }

    // copia o que está na tela para a aba ativa
    function capturar() {
        var t = abas && abaAtual();
        if (!t) return;
        t.a = lados.a.ta.value; t.b = lados.b.ta.value;
        t.nomeA = lados.a.nome.value; t.nomeB = lados.b.nome.value;
        t.arqA = lados.a.arq || {}; t.arqB = lados.b.arq || {};
        t.st = lados.a.ta.scrollTop; t.sl = lados.a.ta.scrollLeft;
        t.ndif = mudancas.length;
    }

    // mostra a aba ativa na tela
    function aplicarAba() {
        var t = abaAtual();
        lados.a.ta.value = t.a || ""; lados.b.ta.value = t.b || "";
        lados.a.nome.value = t.nomeA || ""; lados.b.nome.value = t.nomeB || "";
        lados.a.arq = t.arqA || {}; lados.b.arq = t.arqB || {};
        atual = -1;
        comparar();
        lados.a.ta.scrollTop = t.st || 0;
        lados.a.ta.scrollLeft = t.sl || 0;
        sincronizar("a");
        desenharVista();
    }

    function gravar() {
        var opc = { vista: estado.vista, espacos: estado.espacos, maiusculas: estado.maiusculas, soAlt: estado.soAlt };
        storageSet(ESTADO_KEY, opc);
        if (!abas) return;
        var ok = true;
        try { localStorage.setItem(ABAS_KEY, JSON.stringify(abas)); } catch (e) { ok = false; }
        if (!ok && !avisouCheio) {
            avisouCheio = true;
            setStatus("Não foi possível guardar as abas no navegador: o espaço de armazenamento acabou. Feche abas com textos grandes.", "erro");
        }
    }

    var tSalvar = null;
    function salvarDepois() {
        clearTimeout(tSalvar);
        tSalvar = setTimeout(function () {
            if (abas) {
                var t = abaAtual(), antes = rotulo(t) + "|" + t.ndif;
                capturar();
                if (rotulo(t) + "|" + t.ndif !== antes) desenharAbas();
            }
            gravar();
        }, 400);
    }

    function desenharAbas() {
        listaAbas.innerHTML = "";
        abas.abas.forEach(function (t) {
            var li = document.createElement("li");
            var ativa = t.id === abas.ativa;
            li.className = "df-aba" + (ativa ? " ativa" : "");
            li.setAttribute("role", "tab");
            li.setAttribute("aria-selected", ativa ? "true" : "false");
            li.tabIndex = 0;
            li.dataset.id = t.id;
            li.title = rotulo(t) + " (duplo clique para renomear)";
            var nome = document.createElement("span");
            nome.className = "df-aba-nome";
            nome.textContent = rotulo(t);
            li.appendChild(nome);
            if (t.ndif) {
                var q = document.createElement("span");
                q.className = "df-aba-qt";
                q.textContent = t.ndif;
                q.title = t.ndif + (t.ndif === 1 ? " diferença" : " diferenças");
                li.appendChild(q);
            }
            var x = document.createElement("button");
            x.type = "button";
            x.className = "df-aba-fechar";
            x.title = "Fechar aba";
            x.setAttribute("aria-label", "Fechar " + rotulo(t));
            x.innerHTML = "&times;";
            li.appendChild(x);
            listaAbas.appendChild(li);
        });
        var at = listaAbas.querySelector(".ativa");
        if (at && at.scrollIntoView) at.scrollIntoView({ block: "nearest", inline: "nearest" });
    }

    function ativarAba(id) {
        if (id === abas.ativa) return;
        capturar();
        abas.ativa = id;
        aplicarAba();
        gravar();
        desenharAbas();
    }

    function abrirAba(dados) {
        capturar();
        var t = novaAba();
        if (dados) for (var k in dados) t[k] = dados[k];
        abas.abas.push(t);
        abas.ativa = t.id;
        aplicarAba();
        gravar();
        desenharAbas();
        lados.a.ta.focus();
        return t;
    }

    function fecharAba(id) {
        var i = acharAba(id);
        if (i < 0) return;
        if (id === abas.ativa) capturar();
        var t = abas.abas[i];
        if (((t.a || "").trim() || (t.b || "").trim()) && !confirm("Fechar a aba \"" + rotulo(t) + "\"? Os textos dela serão perdidos.")) return;
        abas.abas.splice(i, 1);
        if (!abas.abas.length) abas.abas.push(novaAba());
        if (id === abas.ativa) {
            abas.ativa = abas.abas[Math.min(i, abas.abas.length - 1)].id;
            aplicarAba();
        }
        gravar();
        desenharAbas();
    }

    function renomearAba(li) {
        var t = abas.abas[acharAba(li.dataset.id)];
        if (!t) return;
        var nome = li.querySelector(".df-aba-nome");
        var inp = document.createElement("input");
        inp.type = "text";
        inp.className = "df-aba-ren";
        inp.value = rotulo(t);
        inp.maxLength = 50;
        nome.replaceWith(inp);
        inp.focus();
        inp.select();
        var feito = false;
        function fim(salvar) {
            if (feito) return;
            feito = true;
            var v = inp.value.trim();
            // vazio volta ao nome automático (pelos nomes dos textos)
            if (salvar) t.nome = v && v !== rotulo(Object.assign({}, t, { nome: "" })) ? v : "";
            gravar();
            desenharAbas();
        }
        inp.addEventListener("keydown", function (e) {
            if (e.key === "Enter") fim(true);
            else if (e.key === "Escape") fim(false);
            e.stopPropagation();
        });
        inp.addEventListener("blur", function () { fim(true); });
        inp.addEventListener("click", function (e) { e.stopPropagation(); });
        inp.addEventListener("dblclick", function (e) { e.stopPropagation(); });
    }

    listaAbas.addEventListener("click", function (e) {
        var li = e.target.closest(".df-aba");
        if (!li) return;
        if (e.target.closest(".df-aba-fechar")) { fecharAba(li.dataset.id); return; }
        ativarAba(li.dataset.id);
    });
    listaAbas.addEventListener("auxclick", function (e) {
        var li = e.target.closest(".df-aba");
        if (li && e.button === 1) { e.preventDefault(); fecharAba(li.dataset.id); }
    });
    listaAbas.addEventListener("dblclick", function (e) {
        var li = e.target.closest(".df-aba");
        if (li && !e.target.closest(".df-aba-fechar")) renomearAba(li);
    });
    listaAbas.addEventListener("keydown", function (e) {
        var li = e.target.closest(".df-aba");
        if (!li || e.target.tagName === "INPUT") return;
        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); ativarAba(li.dataset.id); }
        else if (e.key === "F2") { e.preventDefault(); renomearAba(li); }
        else if (e.key === "Delete") { e.preventDefault(); fecharAba(li.dataset.id); }
    });
    $("btnNovaAba").addEventListener("click", function () { abrirAba(); });

    // outra janela com a página aberta mudou as abas: atualiza a lista
    window.addEventListener("storage", function (e) {
        if (e.key !== ABAS_KEY || !e.newValue) return;
        var s = storageGet(ABAS_KEY);
        if (!s || !s.abas || !s.abas.length) return;
        var manter = abas.ativa;
        abas = s;
        if (acharAba(manter) >= 0) { abas.ativa = manter; capturar(); }
        else { abas.ativa = abas.abas[0].id; aplicarAba(); }
        desenharAbas();
    });

    lados.a.nome.addEventListener("input", salvarDepois);
    lados.b.nome.addEventListener("input", salvarDepois);

    window.addEventListener("resize", desenharDepois);
    if (window.ResizeObserver) new ResizeObserver(desenharDepois).observe(meio);

    // ------------------------------------------------------------ início

    lados.a.arq = {}; lados.b.arq = {};
    abas = storageGet(ABAS_KEY);
    if (!abas || !abas.abas || !abas.abas.length) {
        abas = { ativa: null, seq: 0, abas: [] };
        var primeira = novaAba();
        // versão anterior guardava uma comparação só, em "diff-estado"
        if (salvo.a || salvo.b) {
            primeira.a = salvo.a || ""; primeira.b = salvo.b || "";
            primeira.nomeA = salvo.nomeA || ""; primeira.nomeB = salvo.nomeB || "";
        }
        abas.abas.push(primeira);
        abas.ativa = primeira.id;
    }
    if (acharAba(abas.ativa) < 0) abas.ativa = abas.abas[0].id;
    mudarVista(estado.vista);
    aplicarAba();
    desenharAbas();
    gravar();
})();
