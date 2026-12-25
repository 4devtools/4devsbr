/*
 * Sorteador: nomes, números, pares (lista A com lista B), duplas e equipes.
 * O sorteio usa crypto.getRandomValues, sem favorecer nenhum resultado.
 * O resultado é sorteado antes; a roleta e a lista passante (maquina.js) só mostram.
 * localStorage: "sorteador-estado" (listas e opções) e "sorteador-historico" (sorteios guardados, até 50).
 */
(function (root) {
    "use strict";

    // inteiro em [0, n), sem viés: descarta a sobra que não divide certo
    function sortear(n) {
        if (n <= 1) return 0;
        var a = new Uint32Array(2), lim = Math.floor(Math.pow(2, 53) / n) * n, v;
        do { root.crypto.getRandomValues(a); v = (a[0] & 0x1FFFFF) * 4294967296 + a[1]; } while (v >= lim);
        return v % n;
    }
    function embaralhar(l) {
        l = l.slice();
        for (var i = l.length - 1; i > 0; i--) { var j = sortear(i + 1), t = l[i]; l[i] = l[j]; l[j] = t; }
        return l;
    }
    function nomes(lista, qtd, repetir) {
        if (repetir) { var o = []; for (var i = 0; i < qtd; i++) o.push(lista[sortear(lista.length)]); return o; }
        return embaralhar(lista).slice(0, qtd);
    }
    function numeros(min, max, qtd, repetir) {
        var n = max - min + 1, o = [];
        if (repetir) { for (var i = 0; i < qtd; i++) o.push(min + sortear(n)); return o; }
        // Fisher-Yates "esparso": não cria a faixa inteira na memória
        var troca = new Map();
        for (var k = 0; k < qtd; k++) {
            var j = k + sortear(n - k), vj = troca.has(j) ? troca.get(j) : j, vk = troca.has(k) ? troca.get(k) : k;
            troca.set(j, vk); o.push(min + vj);
        }
        return o;
    }
    function pares(a, b) {
        a = embaralhar(a); b = embaralhar(b);
        var n = Math.min(a.length, b.length), o = [];
        for (var i = 0; i < n; i++) o.push([a[i], b[i]]);
        return { pares: o, sobra: a.slice(n).concat(b.slice(n)) };
    }
    // sobra: "trio" (entra numa dupla) | "fora"
    function duplas(lista, sobra) {
        var l = embaralhar(lista), o = [], fora = [];
        if (l.length % 2) { var u = l.pop(); fora.push(u); }
        for (var i = 0; i < l.length; i += 2) o.push([l[i], l[i + 1]]);
        if (fora.length && sobra === "trio" && o.length) { o[sortear(o.length)].push(fora[0]); fora = []; }
        return { grupos: o, sobra: fora };
    }
    // Equipes equilibradas: tamanhos diferem no máximo em 1. Os cabeças ficam em equipes diferentes.
    function equipes(lista, num, cabecas) {
        var g = [], i;
        for (i = 0; i < num; i++) g.push([]);
        embaralhar(cabecas || []).forEach(function (c, k) { g[k % num].push(c); });
        g = embaralhar(g);
        embaralhar(lista).forEach(function (p) {
            var min = Math.min.apply(null, g.map(function (x) { return x.length; }));
            var livres = g.filter(function (x) { return x.length === min; });
            livres[sortear(livres.length)].push(p);
        });
        return g;
    }
    var api = { sortear: sortear, embaralhar: embaralhar, nomes: nomes, numeros: numeros, pares: pares, duplas: duplas, equipes: equipes };
    if (typeof document === "undefined") { module.exports = api; return; }

    var F = root.Fer, $ = F.$, ultimo = null, modo = "nomes", rodando = false, pulou = false, M = root.SorteioMaquina($("maquina"));
    var MAX_RODA = 60, AUTO_RODA = 24, MAX_GIROS = 24, MAX_HIST = 50;
    var CAMPOS = ["txtNomes", "qtdNomes", "repNomes", "tirar", "numMin", "numMax", "numQtd", "numRep", "numOrd", "txtA", "txtB", "txtDuplas", "sobra", "txtEquipes", "eqPor", "eqNum", "txtCabecas", "sep", "sepOutro", "anima", "nomeSorteio", "comForca"];
    var DO_MODO = { nomes: ["txtNomes", "qtdNomes", "repNomes", "tirar"], numeros: ["numMin", "numMax", "numQtd", "numRep", "numOrd"], pares: ["txtA", "txtB"], duplas: ["txtDuplas", "sobra"], equipes: ["txtEquipes", "eqPor", "eqNum", "txtCabecas"] };
    var est = F.ler("sorteador-estado", {}) || {}, hist = F.ler("sorteador-historico", []) || [];
    function por(o) { CAMPOS.forEach(function (c) { if (c in o) { var e = $(c); if (e.type === "checkbox") e.checked = o[c]; else e.value = o[c]; } }); $("sepOutro").hidden = $("sep").value !== "outro"; }
    if (est.suspense === false && !est.anima) est.anima = "nao";
    por(est);
    function salvar() { var o = { modo: modo }; CAMPOS.forEach(function (c) { var e = $(c); o[c] = e.type === "checkbox" ? e.checked : e.value; }); F.gravar("sorteador-estado", o); }

    function lista(id) {
        return separar($(id).value);
    }
    // A quebra de linha sempre separa. No automático, uma linha só também é separada por vírgula, ponto e vírgula ou tabulação.
    function separar(t) {
        var s = $("sep").value, l = t.split(/\r\n|\r|\n/), c = s === "outro" ? $("sepOutro").value : { virgula: ",", pv: ";", tab: "\t", espaco: " ", barra: "|" }[s];
        if (s === "auto" && l.filter(function (x) { return x.trim(); }).length === 1) l = t.split(/[,;\t\r\n]/);
        else if (c) l = l.join(c).split(c);
        return l.map(function (x) { return x.trim(); }).filter(Boolean);
    }
    function escrever(id, l, manterResultado) {
        $(id).value = l.join("\n");
        if (l.length === 1 && $("sep").value === "auto" && lista(id).length > 1) $("sep").value = "linha"; // "Silva, Ana" sozinha não vira duas
        contar(); salvar(); if (!manterResultado) previa();
    }
    function inteiro(id) { var v = $(id).value.trim(); return /^-?\d+$/.test(v) && Number.isSafeInteger(+v) ? +v : NaN; }
    function contar() {
        document.querySelectorAll("[data-conta]").forEach(function (e) { var n = lista(e.dataset.conta).length; e.textContent = n ? n + (n === 1 ? " item" : " itens") : ""; });
        var n = lista("txtEquipes").length, v = inteiro("eqNum"), txt = "";
        if (n && v > 0) {
            var q = $("eqPor").value === "num" ? v : Math.max(1, Math.floor(n / v)), a = Math.floor(n / q), r = n % q;
            if (q <= n) txt = q + (q === 1 ? " equipe" : " equipes") + (r ? ": " + r + " com " + (a + 1) + " e " + (q - r) + " com " + a + " pessoas" : " com " + a + " pessoas");
        }
        $("eqConta").textContent = txt;
    }

    // Faz o sorteio do modo atual. Devolve { titulo, itens | grupos, sobra } ou lança o texto do erro.
    function fazer() {
        var l, q, r;
        if (modo === "nomes") {
            l = lista("txtNomes"); q = inteiro("qtdNomes");
            if (!l.length) throw "Digite os nomes ou itens da lista, um por linha.";
            if (!(q >= 1 && q <= 10000)) throw "Diga quantos itens sortear.";
            if (!$("repNomes").checked && q > l.length) throw "A lista tem só " + l.length + " itens. Diminua a quantidade ou permita repetir.";
            return { titulo: q === 1 ? "Sorteado" : "Sorteados", itens: nomes(l, q, $("repNomes").checked), base: l, repete: $("repNomes").checked };
        }
        if (modo === "numeros") {
            var a = inteiro("numMin"), b = inteiro("numMax"); q = inteiro("numQtd");
            if (isNaN(a) || isNaN(b)) throw "Preencha a faixa com números inteiros.";
            if (a > b) { var t = a; a = b; b = t; }
            if (!(q >= 1 && q <= 10000)) throw "Diga quantos números sortear (até 10.000).";
            if (!$("numRep").checked && q > b - a + 1) throw "Só existem " + (b - a + 1) + " números de " + a + " a " + b + ". Diminua a quantidade ou permita repetir.";
            r = numeros(a, b, q, $("numRep").checked);
            var ordem = r.slice();
            if ($("numOrd").checked) r.sort(function (x, y) { return x - y; });
            return { titulo: "De " + a + " a " + b, itens: r, num: true, ordem: ordem, faixa: [a, b], repete: $("numRep").checked };
        }
        if (modo === "pares") {
            var la = lista("txtA"), lb = lista("txtB");
            if (!la.length || !lb.length) throw "Preencha as duas listas.";
            r = pares(la, lb);
            return { titulo: "Pares", pares: r.pares, sobra: r.sobra, base: lb };
        }
        if (modo === "duplas") {
            l = lista("txtDuplas");
            if (l.length < 2) throw "São necessários pelo menos 2 nomes.";
            r = duplas(l, $("sobra").value);
            return { titulo: "Duplas", grupos: r.grupos, nome: "Dupla", sobra: r.sobra, base: l };
        }
        l = lista("txtEquipes"); q = inteiro("eqNum");
        var cab = lista("txtCabecas"), porNum = $("eqPor").value === "num";
        if (l.length < 3) throw "São necessários pelo menos 3 nomes.";
        if (!porNum && !(q >= 3)) throw "Equipes têm 3 pessoas ou mais. Para grupos de 2, use Duplas.";
        var num = porNum ? q : Math.max(1, Math.floor(l.length / q));
        if (!(num >= 1)) throw "Diga quantas equipes formar.";
        if (Math.floor(l.length / num) < 3) throw "Com " + l.length + " nomes dá para formar no máximo " + Math.floor(l.length / 3) + (l.length < 6 ? " equipe" : " equipes") + " de 3 ou mais pessoas.";
        // cada cabeça sai da lista uma vez
        var resto = l.slice(), achadas = [];
        cab.forEach(function (c) {
            var i = resto.findIndex(function (x) { return F.semAcento(x).toLowerCase() === F.semAcento(c).toLowerCase(); });
            if (i < 0) throw "“" + c + "” está em separar, mas não está na lista de participantes.";
            achadas.push(resto.splice(i, 1)[0]);
        });
        if (achadas.length > num) throw "Há mais pessoas para separar (" + achadas.length + ") do que equipes (" + num + ").";
        return { titulo: "Equipes", grupos: equipes(resto, num, achadas), nome: "Equipe", base: l };
    }

    function html(r) {
        var h = "";
        if (r.itens) h = '<ol class="st-itens' + (r.num ? " num" : "") + (r.itens.length === 1 ? " um" : "") + '">' + r.itens.map(function (x) { return "<li>" + F.esc(x) + "</li>"; }).join("") + "</ol>";
        if (r.pares) h = '<ul class="st-pares">' + r.pares.map(function (p) { return "<li><span>" + F.esc(p[0]) + '</span><i aria-hidden="true">↔</i><span>' + F.esc(p[1]) + "</span></li>"; }).join("") + "</ul>";
        if (r.grupos) h = '<div class="st-grupos">' + r.grupos.map(function (g, i) { return "<section><h3>" + r.nome + " " + (i + 1) + "</h3><ul>" + g.map(function (x) { return "<li>" + F.esc(x) + "</li>"; }).join("") + "</ul></section>"; }).join("") + "</div>";
        if (r.sobra && r.sobra.length) h += '<p class="aviso alerta">Ficou de fora: ' + r.sobra.map(F.esc).join(", ") + "</p>";
        return h;
    }
    function texto(r) {
        var t = "";
        if (r.itens) t = r.itens.join(r.num ? ", " : "\n");
        if (r.pares) t = r.pares.map(function (p) { return p.join(" ↔ "); }).join("\n");
        if (r.grupos) t = r.grupos.map(function (g, i) { return r.nome + " " + (i + 1) + ":\n" + g.map(function (x) { return "- " + x; }).join("\n"); }).join("\n\n");
        if (r.sobra && r.sobra.length) t += "\n\nDe fora: " + r.sobra.join(", ");
        return t;
    }

    // ------------------------------------------------------------ guardar os sorteios
    function guardar(r, antes) {
        var n = { q: Date.now(), t: r.titulo, x: texto(r).slice(0, 100000), nome: $("nomeSorteio").value.trim(), modo: modo };
        if (JSON.stringify(antes).length < 60000) n.est = antes; // com lista muito grande, guarda só o resultado
        hist.unshift(n);
        gravarHist();
    }
    function gravarHist() {
        hist = hist.slice(0, MAX_HIST);
        while (hist.length > 1 && JSON.stringify(hist).length > 1500000) hist.pop();
        while (!F.gravar("sorteador-historico", hist) && hist.length > 1) hist.pop();
        desenharHist();
    }
    function desenharHist() {
        var abertos = {};
        document.querySelectorAll("#historico details[open]").forEach(function (d) { abertos[d.dataset.q] = 1; });
        $("caixaHist").hidden = !hist.length;
        $("historico").innerHTML = hist.map(function (h, i) {
            return '<details data-q="' + h.q + '"' + (abertos[h.q] ? " open" : "") + "><summary>" + F.esc(h.nome || h.t) + " <small>" + (h.nome ? F.esc(h.t) + " · " : "") + new Date(h.q).toLocaleString("pt-BR") + "</small></summary><pre>" + F.esc(h.x) + '</pre><div class="barra">' + (h.est ? '<button type="button" class="tb" data-usar="' + i + '">Usar esta lista de novo</button>' : "") + '<button type="button" class="tb" data-copia="' + i + '">Copiar</button><button type="button" class="tb" data-apaga="' + i + '">Excluir</button></div></details>';
        }).join("");
    }
    $("historico").addEventListener("click", function (e) {
        var b = e.target.closest("button"); if (!b || rodando) return;
        var d = b.dataset;
        if (d.copia) F.copiar(hist[d.copia].x);
        else if (d.apaga) { hist.splice(+d.apaga, 1); gravarHist(); }
        else if (d.usar) {
            var h = hist[d.usar], alvo = DO_MODO[h.modo] && h.modo;
            if (!alvo) return;
            por(h.est); $("nomeSorteio").value = h.nome || "";
            mudarAba(alvo); contar(); salvar();
            document.querySelector(".st-form").scrollIntoView({ block: "nearest" });
            F.toast("Lista e opções daquele sorteio de volta");
        }
    });

    // ------------------------------------------------------------ roleta e lista passante
    function conjLista(l) { return { n: l.length, get: function (i) { return l[i]; } }; }
    // faixa de números menos os que já saíram (poucos), sem montar a lista na memória
    function conjFaixa(a, b, fora) {
        fora = fora.slice().sort(function (x, y) { return x - y; });
        return { n: b - a + 1 - fora.length, get: function (i) { var v = a + i; fora.forEach(function (f) { if (v >= f) v++; }); return v; },
            onde: function (v) { return v - a - fora.filter(function (f) { return f < v; }).length; } };
    }
    function tipoPara(n) {
        var a = $("anima").value;
        if (a === "nao") return "";
        if (a === "auto" && matchMedia("(prefers-reduced-motion:reduce)").matches) return "";
        return a === "lista" || n > (a === "roleta" ? MAX_RODA : AUTO_RODA) ? "lista" : "roleta";
    }
    // o que aparece antes de sortear
    function previa() {
        if (rodando) return;
        var c = null, a = inteiro("numMin"), b = inteiro("numMax");
        if (modo === "numeros") { if (!isNaN(a) && !isNaN(b)) c = conjFaixa(Math.min(a, b), Math.max(a, b), []); }
        else c = conjLista(lista({ nomes: "txtNomes", pares: "txtB", duplas: "txtDuplas", equipes: "txtEquipes" }[modo]));
        var t = c && c.n ? tipoPara(c.n) : "";
        ultimo = null; $("palco").classList.remove("varios");
        document.querySelectorAll(".com-res").forEach(function (e) { e.hidden = true; });
        if (t) M.parado(c, t); else M.limpar();
        $("vez").textContent = "";
        $("resultado").innerHTML = t ? "" : '<p class="st-vazio">' + (c && c.n ? "O resultado aparece aqui." : modo === "pares" ? "Preencha as duas listas para montar a roleta." : "Digite ou importe a lista para montar a roleta.") + "</p>";
    }
    // Um giro por sorteado: { rot, conj, i, parcial }
    function giros(r) {
        var g = [], k, base, saiu = [];
        function tira(v) { base = base.slice(); base.splice(base.indexOf(v), 1); }
        if (r.itens) {
            var ordem = r.ordem || r.itens, um = ordem.length === 1; base = r.base;
            for (k = 0; k < ordem.length && k < MAX_GIROS; k++) {
                var c = r.num ? conjFaixa(r.faixa[0], r.faixa[1], r.repete ? [] : saiu) : conjLista(base);
                g.push({ rot: um ? "" : (k + 1) + "º de " + ordem.length, conj: c, i: r.num ? c.onde(ordem[k]) : base.indexOf(ordem[k]), parcial: { itens: ordem.slice(0, k + 1), num: r.num } });
                saiu.push(ordem[k]); if (!r.num && !r.repete) tira(ordem[k]);
            }
        } else if (r.pares) {
            base = r.base;
            for (k = 0; k < r.pares.length && k < MAX_GIROS; k++) { g.push({ rot: r.pares[k][0] + " ↔ ?", conj: conjLista(base), i: base.indexOf(r.pares[k][1]), parcial: { pares: r.pares.slice(0, k + 1) } }); tira(r.pares[k][1]); }
        } else {
            base = r.base; // uma pessoa por grupo a cada rodada
            var parc = r.grupos.map(function () { return []; }), maior = Math.max.apply(null, r.grupos.map(function (x) { return x.length; }));
            for (var v = 0; v < maior; v++) for (k = 0; k < r.grupos.length && g.length < MAX_GIROS; k++) if (r.grupos[k][v] !== undefined) {
                parc[k].push(r.grupos[k][v]);
                g.push({ rot: r.nome + " " + (k + 1), conj: conjLista(base), i: base.indexOf(r.grupos[k][v]), parcial: { grupos: parc.map(function (x) { return x.slice(); }), nome: r.nome } });
                tira(r.grupos[k][v]);
            }
        }
        return g;
    }
    function esperar(ms) { return new Promise(function (ok) { var t = setTimeout(ok, ms); solta = function () { clearTimeout(t); ok(); }; }); }
    var solta = null;

    // forca (0 a 1, ou null): muda só a duração e as voltas. O resultado, r, já está decidido.
    async function animar(r, tipo, forca) {
        var g = giros(r), n = g.length, ms = n === 1 ? 5000 : Math.max(900, Math.min(3500, 24000 / n)), impulso = 1;
        if (forca !== null) { impulso = 0.7 + 0.6 * forca; ms = n === 1 ? 2500 + 6500 * forca : ms * (0.7 + 0.5 * forca); }
        $("palco").classList.toggle("varios", n > 1);
        for (var k = 0; k < n && !pulou; k++) {
            $("vez").textContent = g[k].rot;
            await M.girar(g[k].conj, g[k].i, tipo, ms, sortear(1000) / 1000, impulso);
            if (n > 1) $("resultado").innerHTML = html(g[k].parcial);
            if (!pulou) await esperar(n === 1 ? 500 : Math.min(900, ms * 0.35));
        }
    }

    function mostrar(r) {
        ultimo = r;
        var soUm = r.itens && r.itens.length === 1;
        // com um sorteado a roleta fica parada nele; com vários, o resultado ocupa o espaço
        if (!soUm) M.limpar();
        $("vez").textContent = "";
        $("resultado").innerHTML = "<h2>" + F.esc($("nomeSorteio").value.trim() || r.titulo) + "</h2>" + html(r) + '<p class="st-quando">Sorteado em ' + new Date().toLocaleString("pt-BR") + "</p>";
        document.querySelectorAll(".com-res").forEach(function (e) { e.hidden = false; });
        if (!document.fullscreenElement && $("acoes").getBoundingClientRect().bottom > innerHeight) $("acoes").scrollIntoView({ block: "end" });
    }
    function travar(sim) {
        rodando = sim; $("btnSortear").disabled = $("btnGirar").disabled = sim; $("btnPular").hidden = !sim;
        document.querySelector(".st-form").inert = $("modos").inert = sim;
        $("palco").classList.toggle("girando", sim);
    }
    // mostra o erro da lista ou das opções; devolve false se não dá para sortear
    function conferir() {
        if (rodando) return false;
        try { fazer(); $("erro").textContent = ""; return true; }
        catch (e) { if (typeof e !== "string") throw e; if (document.fullscreenElement) document.exitFullscreen(); $("erro").textContent = e; $("erro").scrollIntoView({ block: "nearest" }); return false; }
    }
    function temForca() {
        var a = inteiro("numMin"), b = inteiro("numMax");
        return !rodando && $("comForca").checked && !!tipoPara(modo === "numeros" ? Math.abs(b - a) + 1 : 2);
    }
    async function sortearAgora(forca) {
        if (rodando) return;
        var r, antes = {};
        // as opções podem ter mudado enquanto a barra enchia
        if (!conferir()) { barra.zerar(); return; }
        r = fazer();
        salvar();
        DO_MODO[modo].concat("sep", "sepOutro").forEach(function (c) { var e = $(c); antes[c] = e.type === "checkbox" ? e.checked : e.value; });
        // guarda já: se a página for fechada no meio do giro, o resultado não se perde
        guardar(r, antes);
        var tipo = tipoPara(r.faixa ? r.faixa[1] - r.faixa[0] + 1 : r.base.length);
        document.querySelectorAll(".com-res").forEach(function (e) { e.hidden = true; });
        $("resultado").innerHTML = ""; pulou = false;
        travar(true);
        var c = $("palco").getBoundingClientRect();
        if (c.bottom > innerHeight + 80 || c.top < 0) $("palco").scrollIntoView({ block: c.height > innerHeight ? "start" : "center" });
        try { if (tipo) await animar(r, tipo, forca); else M.limpar(); }
        finally { travar(false); barra.zerar(); }
        mostrar(r);
        if (modo === "nomes" && $("tirar").checked) {
            // tira uma ocorrência de cada sorteado, para o próximo sorteio
            var l = lista("txtNomes");
            r.itens.forEach(function (x) { var i = l.indexOf(x); if (i >= 0) l.splice(i, 1); });
            escrever("txtNomes", l, true);
        }
    }

    // ------------------------------------------------------------ importar e embaralhar
    var alvoImp = "";
    function importar(arq, id) {
        if (!arq) return;
        if (arq.size > 5e6) { F.toast("Arquivo grande demais: use até 5 MB."); return; }
        F.lerTexto(arq).then(function (t) {
            if (t.texto.indexOf("\u0000") >= 0) { F.toast("Este tipo de arquivo não serve. Salve a lista como .txt ou .csv."); return; }
            var l = separar(t.texto.replace(/^\ufeff/, "")).map(function (x) { return x.replace(/^"(.*)"$/, "$1").replace(/""/g, '"').trim(); }).filter(Boolean), n = lista(id).length;
            if (!l.length) { F.toast("O arquivo está vazio."); return; }
            if (n && !confirm("Trocar a lista atual (" + n + (n === 1 ? " item" : " itens") + ") pela do arquivo (" + l.length + (l.length === 1 ? " item" : " itens") + ")?")) return;
            escrever(id, l); F.toast(l.length + (l.length === 1 ? " item importado" : " itens importados"));
        }).catch(function () { F.toast("Não foi possível ler o arquivo."); });
    }
    document.querySelectorAll("[data-importar]").forEach(function (b) { b.addEventListener("click", function () { alvoImp = b.dataset.importar; $("arqLista").click(); }); });
    $("arqLista").addEventListener("change", function () { var f = this.files[0]; this.value = ""; importar(f, alvoImp); });
    ["txtNomes", "txtA", "txtB", "txtDuplas", "txtEquipes"].forEach(function (id) { F.soltar($(id), function (fs) { importar(fs[0], id); }); });
    document.querySelectorAll("[data-mistura]").forEach(function (b) { b.addEventListener("click", function () {
        var l = lista(b.dataset.mistura);
        if (l.length < 2) { F.toast("A lista precisa de pelo menos 2 itens."); return; }
        escrever(b.dataset.mistura, embaralhar(l));
    }); });

    var mudarAba = F.abas($("modos"), function (n) { modo = n; $("erro").textContent = ""; $("caixaSep").hidden = n === "numeros"; salvar(); previa(); });
    var barra = root.SorteioForca({ botoes: ["btnSortear", "btnGirar", "maquina"].map($), barras: Array.from(document.querySelectorAll(".st-forca")), vale: temForca, comecar: conferir, soltar: sortearAgora });
    function mostrarBarra() { document.querySelectorAll(".st-forca").forEach(function (b) { b.hidden = !$("comForca").checked || !tipoPara(2); }); }
    $("comForca").addEventListener("input", mostrarBarra); $("anima").addEventListener("input", mostrarBarra); mostrarBarra();
    $("btnPular").addEventListener("click", function () { pulou = true; M.pular(); if (solta) solta(); });
    $("btnCopiar").addEventListener("click", function () { F.copiar(texto(ultimo)); });
    $("btnBaixar").addEventListener("click", function () { F.baixar("\ufeff" + texto(ultimo).replace(/\n/g, "\r\n"), "sorteio.txt"); });
    $("btnTela").addEventListener("click", function () { var p = $("palco"); if (document.fullscreenElement) document.exitFullscreen(); else if (p.requestFullscreen) p.requestFullscreen(); });
    $("btnLimparHist").addEventListener("click", function () { if (!confirm("Excluir todos os sorteios guardados?")) return; hist = []; F.gravar("sorteador-historico", hist); desenharHist(); });
    CAMPOS.forEach(function (c) { $(c).addEventListener("input", function () { $("sepOutro").hidden = $("sep").value !== "outro"; contar(); salvar(); if (c !== "nomeSorteio") previa(); }); });
    document.querySelectorAll("[data-limpar]").forEach(function (b) { b.addEventListener("click", function () { b.dataset.limpar.split(" ").forEach(function (i) { $(i).value = ""; }); contar(); salvar(); previa(); }); });
    mudarAba(["nomes", "numeros", "pares", "duplas", "equipes"].indexOf(est.modo) >= 0 ? est.modo : "nomes");
    contar(); desenharHist();
})(typeof window === "undefined" ? globalThis : window);
