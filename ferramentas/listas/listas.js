/*
 * Comparador de listas. As contas ficam em `comparar` e `separar`, sem tela (no Node, require devolve as funções).
 * localStorage: "listas-estado" (textos, nomes e opções).
 */
(function (root) {
    "use strict";
    var F = root.Fer || (typeof require === "function" ? require("../../js/ferramenta.js") : null);

    // Texto -> itens. sep: "linha" | "," | ";" | "tab" | "espaco" | "auto"
    function separar(texto, sep) {
        texto = String(texto).replace(/\r\n?/g, "\n").replace(/^\ufeff/, "");
        if (sep === "auto") {
            var linhas = texto.split("\n").filter(function (l) { return l.trim(); });
            sep = "linha";
            // uma linha só: usa o separador que mais aparece
            if (linhas.length === 1) {
                var melhor = 0;
                [";", "\t", ","].forEach(function (s) { var n = linhas[0].split(s).length - 1; if (n > melhor) { melhor = n; sep = s; } });
            }
        }
        var re = sep === "linha" ? /\n/ : sep === "tab" || sep === "\t" ? /[\t\n]/ : sep === "espaco" ? /\s+/ : sep === ";" ? /[;\n]/ : /[,\n]/;
        return texto.split(re).map(function (s) { return s.trim(); }).filter(Boolean);
    }

    function chave(item, op) {
        var s = item.replace(/\s+/g, " ");
        if (op.caixa) s = s.toLowerCase();
        if (op.acento) s = F.semAcento(s);
        if (op.pontos) s = s.replace(/[^\p{L}\p{N}]/gu, "") || s;
        if (op.zeros) s = s.replace(/^0+(?=\d)/, "");
        return s;
    }

    function comparar(a, b, op) {
        function mapa(lista) {
            var m = new Map();
            lista.forEach(function (it) {
                var k = chave(it, op), e = m.get(k);
                if (e) e.n++; else m.set(k, { item: it, n: 1 });
            });
            return m;
        }
        var A = mapa(a), B = mapa(b), r = { soA: [], soB: [], ambas: [], uniao: [], dupA: [], dupB: [], difSim: [] };
        A.forEach(function (e, k) {
            var o = B.get(k);
            (o ? r.ambas : r.soA).push({ item: e.item, outro: o && o.item !== e.item ? o.item : "", nA: e.n, nB: o ? o.n : 0 });
            r.uniao.push({ item: e.item, nA: e.n, nB: o ? o.n : 0 });
            if (e.n > 1) r.dupA.push({ item: e.item, nA: e.n, nB: 0 });
        });
        B.forEach(function (e, k) {
            if (!A.has(k)) { r.soB.push({ item: e.item, nA: 0, nB: e.n }); r.uniao.push({ item: e.item, nA: 0, nB: e.n }); }
            if (e.n > 1) r.dupB.push({ item: e.item, nA: 0, nB: e.n });
        });
        r.difSim = r.soA.concat(r.soB);
        return r;
    }

    if (typeof document === "undefined") { module.exports = { separar: separar, comparar: comparar }; return; }

    var $ = F.$, CHAVE = "listas-estado", res = null, LIM = 2000;
    var VISTAS = [["soA", "Só na A"], ["soB", "Só na B"], ["ambas", "Nas duas"], ["uniao", "União (A + B)"], ["difSim", "Diferentes (só A + só B)"], ["dupA", "Repetidos na A"], ["dupB", "Repetidos na B"]];
    var CHKS = ["caixa", "acento", "pontos", "zeros"];
    var est = F.ler(CHAVE, {}) || {};
    var vista = est.vista || "soA";

    $("listaA").value = est.a || ""; $("listaB").value = est.b || "";
    $("nomeA").value = est.nomeA || ""; $("nomeB").value = est.nomeB || "";
    if (est.sep) $("sep").value = est.sep;
    if (est.ordem) $("ordem").value = est.ordem;
    CHKS.forEach(function (c) { if (c in est) $(c).checked = est[c]; });

    function nome(k) { return $("nome" + k).value.trim() || "Lista " + k; }
    function em(k) { return $("nome" + k).value.trim() ? "em " + nome(k) : "na lista " + k; }
    function itens() {
        var l = res[vista].slice(), o = $("ordem").value;
        if (o !== "original") l.sort(function (x, y) { return x.item.localeCompare(y.item, "pt-BR", { numeric: true, sensitivity: "base" }); });
        if (o === "za") l.reverse();
        return l;
    }

    function desenhar() {
        $("vistas").innerHTML = VISTAS.map(function (v) {
            var rot = v[1].replace(/ na ([AB])$/, function (_, k) { return " " + em(k); });
            if (v[0] === "uniao") rot = "União"; if (v[0] === "difSim") rot = "Diferentes";
            return '<button type="button" class="ls-v" data-v="' + v[0] + '" aria-pressed="' + (v[0] === vista) + '"><b>' + res[v[0]].length.toLocaleString("pt-BR") + "</b>" + F.esc(rot) + "</button>";
        }).join("");
        var l = itens(), rep = vista === "dupA" || vista === "dupB";
        $("saida").innerHTML = l.length ? l.slice(0, LIM).map(function (x) {
            var n = Math.max(x.nA, x.nB), extra = rep ? n + " vezes" : "";
            if (vista === "ambas" && x.outro) extra = em("B") + ": " + x.outro;
            if (vista === "uniao" || vista === "difSim") extra = x.nA && x.nB ? "nas duas" : x.nA ? nome("A") : nome("B");
            return "<li><span>" + F.esc(x.item) + "</span>" + (extra ? "<small>" + F.esc(extra) + "</small>" : "") + "</li>";
        }).join("") + (l.length > LIM ? '<li class="mais">… e mais ' + (l.length - LIM).toLocaleString("pt-BR") + " itens. Copiar e Baixar levam todos.</li>" : "") :
            '<li class="mais">' + ($("listaA").value.trim() || $("listaB").value.trim() ? "Nenhum item neste grupo." : "O resultado aparece aqui.") + "</li>";
        $("btnCopiar").disabled = $("btnBaixar").disabled = !l.length;
    }

    function atualizar() {
        var sep = $("sep").value, op = {};
        CHKS.forEach(function (c) { op[c] = $(c).checked; });
        var a = separar($("listaA").value, sep), b = separar($("listaB").value, sep);
        res = comparar(a, b, op);
        ["A", "B"].forEach(function (k) {
            var t = (k === "A" ? a : b).length, d = res["dup" + k].reduce(function (s, x) { return s + Math.max(x.nA, x.nB) - 1; }, 0);
            $("info" + k).textContent = t + (t === 1 ? " item" : " itens") + (d ? " · " + d + (d === 1 ? " repetido" : " repetidos") : "");
        });
        var tudo = a.length && b.length, igual = tudo && !res.difSim.length;
        $("resumo").className = "aviso " + (igual ? "ok" : "");
        $("resumo").textContent = igual ? "As duas listas têm os mesmos itens" + (a.length !== b.length ? ", mas em quantidades diferentes (veja os repetidos)." : ".") : "";
        desenhar();
        F.gravar(CHAVE, Object.assign({ a: $("listaA").value, b: $("listaB").value, nomeA: $("nomeA").value, nomeB: $("nomeB").value, sep: sep, ordem: $("ordem").value, vista: vista }, op));
    }

    var t = null;
    ["listaA", "listaB", "nomeA", "nomeB"].forEach(function (id) { $(id).addEventListener("input", function () { clearTimeout(t); t = setTimeout(atualizar, 120); }); });
    ["sep", "ordem"].concat(CHKS).forEach(function (id) { $(id).addEventListener("change", atualizar); });
    $("vistas").addEventListener("click", function (e) { var b = e.target.closest("[data-v]"); if (b) { vista = b.dataset.v; atualizar(); } });

    ["A", "B"].forEach(function (k) {
        function abrir(f) { F.lerTexto(f).then(function (r) { $("lista" + k).value = r.texto.replace(/^\ufeff/, ""); if (!$("nome" + k).value) $("nome" + k).value = f.name.replace(/\.[^.]+$/, ""); atualizar(); }); }
        $("abrir" + k).addEventListener("click", function () { $("file" + k).click(); });
        $("file" + k).addEventListener("change", function () { if (this.files[0]) abrir(this.files[0]); this.value = ""; });
        F.soltar($("lista" + k), function (fs) { abrir(fs[0]); });
    });
    $("btnTrocar").addEventListener("click", function () {
        [["listaA", "listaB"], ["nomeA", "nomeB"]].forEach(function (p) { var x = $(p[0]).value; $(p[0]).value = $(p[1]).value; $(p[1]).value = x; });
        atualizar();
    });
    $("btnLimpar").addEventListener("click", function () { ["listaA", "listaB", "nomeA", "nomeB"].forEach(function (i) { $(i).value = ""; }); atualizar(); });
    $("btnExemplo").addEventListener("click", function () {
        $("nomeA").value = "Inscritos"; $("nomeB").value = "Presentes";
        $("listaA").value = "Ana Souza\nBruno Lima\nCarla Dias\nDiego Alves\nÉrica Nunes\nBruno Lima";
        $("listaB").value = "ana souza\nCarla Dias\nErica Nunes\nFábio Rocha";
        atualizar();
    });
    $("btnCopiar").addEventListener("click", function () { var l = itens(); F.copiar(l.map(function (x) { return x.item; }).join("\n"), l.length + (l.length === 1 ? " item copiado" : " itens copiados")); });
    $("btnBaixar").addEventListener("click", function () { F.baixar("\ufeff" + itens().map(function (x) { return x.item; }).join("\r\n"), "lista-" + vista + ".txt"); });
    atualizar();
})(typeof window === "undefined" ? globalThis : window);
