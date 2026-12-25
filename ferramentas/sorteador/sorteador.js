/*
 * Sorteador: nomes, números, pares (lista A com lista B), duplas e equipes.
 * O sorteio usa crypto.getRandomValues, sem favorecer nenhum resultado.
 * localStorage: "sorteador-estado" (listas e opções) e "sorteador-historico" (últimos 20).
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

    var F = root.Fer, $ = F.$, ultimo = null, modo = "nomes", rodando = false;
    var CAMPOS = ["txtNomes", "qtdNomes", "repNomes", "tirar", "numMin", "numMax", "numQtd", "numRep", "numOrd", "txtA", "txtB", "txtDuplas", "sobra", "txtEquipes", "eqPor", "eqNum", "txtCabecas"];
    var est = F.ler("sorteador-estado", {}) || {}, hist = F.ler("sorteador-historico", []) || [];
    CAMPOS.forEach(function (c) { if (c in est) { var e = $(c); if (e.type === "checkbox") e.checked = est[c]; else e.value = est[c]; } });
    function salvar() { var o = { modo: modo }; CAMPOS.forEach(function (c) { var e = $(c); o[c] = e.type === "checkbox" ? e.checked : e.value; }); F.gravar("sorteador-estado", o); }

    function lista(id) {
        var t = $(id).value, l = t.split(/\n/);
        if (l.filter(function (x) { return x.trim(); }).length === 1) l = t.split(/[,;\n]/);
        return l.map(function (x) { return x.trim(); }).filter(Boolean);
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
            return { titulo: q === 1 ? "Sorteado" : "Sorteados", itens: nomes(l, q, $("repNomes").checked) };
        }
        if (modo === "numeros") {
            var a = inteiro("numMin"), b = inteiro("numMax"); q = inteiro("numQtd");
            if (isNaN(a) || isNaN(b)) throw "Preencha a faixa com números inteiros.";
            if (a > b) { var t = a; a = b; b = t; }
            if (!(q >= 1 && q <= 10000)) throw "Diga quantos números sortear (até 10.000).";
            if (!$("numRep").checked && q > b - a + 1) throw "Só existem " + (b - a + 1) + " números de " + a + " a " + b + ". Diminua a quantidade ou permita repetir.";
            r = numeros(a, b, q, $("numRep").checked);
            if ($("numOrd").checked) r.sort(function (x, y) { return x - y; });
            return { titulo: "De " + a + " a " + b, itens: r, num: true };
        }
        if (modo === "pares") {
            var la = lista("txtA"), lb = lista("txtB");
            if (!la.length || !lb.length) throw "Preencha as duas listas.";
            r = pares(la, lb);
            return { titulo: "Pares", pares: r.pares, sobra: r.sobra };
        }
        if (modo === "duplas") {
            l = lista("txtDuplas");
            if (l.length < 2) throw "São necessários pelo menos 2 nomes.";
            r = duplas(l, $("sobra").value);
            return { titulo: "Duplas", grupos: r.grupos, nome: "Dupla", sobra: r.sobra };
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
        return { titulo: "Equipes", grupos: equipes(resto, num, achadas), nome: "Equipe" };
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

    function mostrar(r) {
        ultimo = r;
        var agora = new Date();
        $("resultado").innerHTML = "<h2>" + F.esc(r.titulo) + "</h2>" + html(r) + '<p class="st-quando">Sorteado em ' + agora.toLocaleString("pt-BR") + "</p>";
        $("acoes").hidden = false;
        hist.unshift({ q: agora.getTime(), t: r.titulo, x: texto(r).slice(0, 4000) });
        hist = hist.slice(0, 20);
        F.gravar("sorteador-historico", hist);
        desenharHist();
        if (modo === "nomes" && $("tirar").checked) {
            // tira uma ocorrência de cada sorteado, para o próximo sorteio
            var l = lista("txtNomes");
            r.itens.forEach(function (x) { var i = l.indexOf(x); if (i >= 0) l.splice(i, 1); });
            $("txtNomes").value = l.join("\n"); contar(); salvar();
        }
    }
    function desenharHist() {
        $("caixaHist").hidden = !hist.length;
        $("historico").innerHTML = hist.map(function (h) { return "<details><summary>" + F.esc(h.t) + " <small>" + new Date(h.q).toLocaleString("pt-BR") + "</small></summary><pre>" + F.esc(h.x) + "</pre></details>"; }).join("");
    }

    function sortearAgora() {
        if (rodando) return;
        var r;
        try { r = fazer(); $("erro").textContent = ""; }
        catch (e) { if (typeof e !== "string") throw e; $("erro").textContent = e; return; }
        salvar();
        var parado = matchMedia("(prefers-reduced-motion:reduce)").matches;
        if (!$("suspense").checked || parado) { mostrar(r); return; }
        // suspense: passa opções na tela; o resultado já está sorteado
        rodando = true; $("btnSortear").disabled = true; $("acoes").hidden = true;
        var fonte = r.num ? null : modo === "pares" ? lista("txtA").concat(lista("txtB")) : lista({ nomes: "txtNomes", duplas: "txtDuplas", equipes: "txtEquipes" }[modo]);
        var a = Math.min(inteiro("numMin"), inteiro("numMax")), b = Math.max(inteiro("numMin"), inteiro("numMax")), i = 0;
        $("resultado").innerHTML = '<div class="st-giro" aria-hidden="true"></div>';
        var el = $("resultado").firstChild;
        (function passo() {
            if (i++ > 22) { rodando = false; $("btnSortear").disabled = false; mostrar(r); return; }
            el.textContent = r.num ? a + sortear(b - a + 1) : fonte[sortear(fonte.length)];
            setTimeout(passo, 35 + i * i * 0.45);
        })();
    }

    var mudarAba = F.abas($("modos"), function (n) { modo = n; $("erro").textContent = ""; salvar(); });
    $("btnSortear").addEventListener("click", sortearAgora);
    $("btnCopiar").addEventListener("click", function () { F.copiar(texto(ultimo)); });
    $("btnBaixar").addEventListener("click", function () { F.baixar("\ufeff" + texto(ultimo).replace(/\n/g, "\r\n"), "sorteio.txt"); });
    $("btnTela").addEventListener("click", function () { var p = $("palco"); if (document.fullscreenElement) document.exitFullscreen(); else if (p.requestFullscreen) p.requestFullscreen(); });
    $("btnLimparHist").addEventListener("click", function () { hist = []; F.gravar("sorteador-historico", hist); desenharHist(); });
    CAMPOS.forEach(function (c) { $(c).addEventListener("input", function () { contar(); salvar(); }); });
    document.querySelectorAll("[data-limpar]").forEach(function (b) { b.addEventListener("click", function () { b.dataset.limpar.split(" ").forEach(function (i) { $(i).value = ""; }); contar(); salvar(); }); });
    mudarAba(["nomes", "numeros", "pares", "duplas", "equipes"].indexOf(est.modo) >= 0 ? est.modo : "nomes");
    contar(); desenharHist();
})(typeof window === "undefined" ? globalThis : window);
