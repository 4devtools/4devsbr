/*
 * Tela do leitor de CSV (usa CsvMotor). As tabelas ficam só na memória: nada é gravado no navegador.
 * Só as linhas visíveis são desenhadas, para arquivos grandes não travarem.
 */
(function () {
    "use strict";
    var F = window.Fer, M = window.CsvMotor, $ = F.$, LH = 30;
    var tabs = [], ativa = -1, seq = 0;
    var OPS = [["contem", "contém"], ["naocontem", "não contém"], ["igual", "é igual a"], ["diferente", "é diferente de"], ["comeca", "começa com"], ["termina", "termina com"],
        ["maior", "maior que"], ["maiorigual", "maior ou igual a"], ["menor", "menor que"], ["menorigual", "menor ou igual a"], ["lista", "é um de (separe com ;)"], ["vazio", "está vazio"], ["naovazio", "não está vazio"]];
    var fmt = function (n) { return n.toLocaleString("pt-BR"); };
    function T() { return tabs[ativa]; }

    function nova(nome, dados, bruto) {
        var t = Object.assign({ id: ++seq, nome: nome, cols: dados.cols, rows: dados.rows, sep: dados.sep || ";", bruto: bruto || null, cabecalho: true }, zero(dados.cols.length));
        tabs.push(t);
        return t;
    }
    function zero(n) { return { filtros: [], todos: true, busca: "", ordem: [], ocultas: new Set(), unicas: false, tipos: [], larg: new Array(n).fill(0), st: 0, idx: null }; }
    function tipos(t) { return function (c) { return t.tipos[c] || (t.tipos[c] = M.tipoColuna(t.rows, c)); }; }
    function visiveis(t) { return t.cols.map(function (_, i) { return i; }).filter(function (i) { return !t.ocultas.has(i); }); }

    function calcular() {
        var t = T(), tp = tipos(t);
        var i = M.filtrar(t, t.filtros, t.todos, t.busca, tp);
        i = M.ordenar(t, i, t.ordem, tp);
        if (t.unicas) i = M.semRepetidas(t, i, visiveis(t));
        t.idx = i;
        desenharTabela();
        desenharUnicos();
    }

    // ---------------------------------------------------------------- abrir
    function abrirTexto(texto, nome, cod) {
        if (!texto.trim()) { F.toast("“" + nome + "” está vazio."); return; }
        if (texto.slice(0, 5000).indexOf("\u0000") >= 0 || /^PK\u0003\u0004/.test(texto)) { F.toast("“" + nome + "” não é um arquivo de texto. No Excel, use Salvar como → CSV."); return; }
        var d = M.ler(texto), t = nova(nome, d, texto);
        t.cod = cod; t.tortas = d.tortas;
        ativa = tabs.length - 1;
    }
    function abrir(fs) {
        Promise.all(fs.map(function (f) { return F.lerTexto(f).then(function (r) { abrirTexto(r.texto, f.name.replace(/\.(csv|tsv|txt)$/i, ""), r.cod); }, function () { F.toast("Não foi possível ler " + f.name); }); })).then(tudo);
    }
    function reler(op) {
        var t = T(), d = M.ler(t.bruto, op);
        Object.assign(t, zero(d.cols.length), { cols: d.cols, rows: d.rows, sep: d.sep, tortas: d.tortas, cabecalho: op.cabecalho !== false });
        tudo();
    }

    // ---------------------------------------------------------------- desenho
    function tudo() {
        var tem = tabs.length > 0;
        $("vazio").hidden = tem; $("area").hidden = !tem;
        if (!tem) return;
        $("tabelas").innerHTML = tabs.map(function (t, i) {
            return '<span class="cv-aba' + (i === ativa ? " on" : "") + '"><button type="button" data-i="' + i + '" title="Duplo clique para renomear">' + F.esc(t.nome) + " <small>" + fmt(t.rows.length) + '</small></button><button type="button" class="x" data-x="' + i + '" aria-label="Fechar ' + F.esc(t.nome) + '">&times;</button></span>';
        }).join("");
        var t = T();
        $("busca").value = t.busca; $("unicas").checked = t.unicas; $("juncao").value = t.todos ? "e" : "ou";
        $("sep").value = t.sep; $("sep").disabled = $("cabecalho").disabled = !t.bruto; $("cabecalho").checked = t.cabecalho;
        desenharFiltros(); desenharColunas(); desenharSelects();
        calcular();
        $("rolagem").scrollTop = t.st;
    }
    function opcoes(t, sel) { return t.cols.map(function (c, i) { return '<option value="' + i + '"' + (i === sel ? " selected" : "") + ">" + F.esc(c) + "</option>"; }).join(""); }
    function desenharFiltros() {
        var t = T();
        $("filtros").innerHTML = t.filtros.map(function (f, i) {
            var semVal = f.op === "vazio" || f.op === "naovazio";
            return '<div class="cv-f" data-f="' + i + '"><select data-k="col" aria-label="Coluna">' + opcoes(t, f.col) + '</select><select data-k="op" aria-label="Condição">' +
                OPS.map(function (o) { return '<option value="' + o[0] + '"' + (o[0] === f.op ? " selected" : "") + ">" + o[1] + "</option>"; }).join("") + "</select>" +
                (semVal ? "" : '<input type="text" data-k="val" aria-label="Valor" placeholder="valor" value="' + F.esc(f.val) + '">') + '<button type="button" class="tb" data-tira="' + i + '" aria-label="Remover filtro">&times;</button></div>';
        }).join("");
        $("juncaoCx").hidden = t.filtros.length < 2;
    }
    function desenharColunas() {
        var t = T();
        $("colunas").innerHTML = t.cols.map(function (c, i) { return '<label class="chk"><input type="checkbox" data-c="' + i + '"' + (t.ocultas.has(i) ? "" : " checked") + "> " + F.esc(c) + "</label>"; }).join("");
    }
    function desenharSelects() {
        var u = +$("uniCol").value || 0;
        $("uniCol").innerHTML = opcoes(T(), Math.min(u, T().cols.length - 1));
        $("pilha").innerHTML = tabs.map(function (t, i) { return '<label class="chk"><input type="checkbox" data-t="' + i + '" checked> ' + F.esc(t.nome) + "</label>"; }).join("");
        var a = $("jA").value, b = $("jB").value, op = tabs.map(function (t) { return '<option value="' + t.id + '">' + F.esc(t.nome) + "</option>"; }).join("");
        function por(id) { return tabs.some(function (t) { return t.id === +id; }); }
        $("jA").innerHTML = $("jB").innerHTML = op;
        $("jA").value = por(a) ? a : tabs[0].id; $("jB").value = por(b) && b !== $("jA").value ? b : (tabs[1] || tabs[0]).id;
        colsJuncao();
        $("btnPilha").disabled = $("btnJuntar").disabled = tabs.length < 2;
        $("mergeAviso").textContent = tabs.length < 2 ? "Abra pelo menos dois arquivos para juntar." : "";
    }
    function porId(id) { return tabs.filter(function (t) { return t.id === +id; })[0]; }
    function colsJuncao() {
        var a = porId($("jA").value), b = porId($("jB").value), par = [0, 0];
        // sugere colunas com o mesmo nome
        a.cols.some(function (c, i) { var j = b.cols.findIndex(function (d) { return M.norm(d) === M.norm(c); }); if (j >= 0) { par = [i, j]; return true; } return false; });
        $("jCa").innerHTML = opcoes(a, par[0]); $("jCb").innerHTML = opcoes(b, par[1]);
    }

    function larguras(t) {
        t.cols.forEach(function (c, i) {
            if (t.larg[i]) return;
            var m = c.length + 4;
            for (var k = 0; k < Math.min(300, t.rows.length); k++) m = Math.max(m, Math.min(46, t.rows[k][i].length));
            t.larg[i] = Math.max(70, Math.round(m * 7.8 + 22));
        });
    }
    function desenharTabela() {
        var t = T(), vis = visiveis(t);
        larguras(t);
        var tot = vis.reduce(function (s, c) { return s + t.larg[c]; }, 64);
        $("cab").style.width = $("corpo").style.width = tot + "px";
        $("cab").innerHTML = '<div class="n" style="width:64px">#</div>' + vis.map(function (c) {
            var o = t.ordem.findIndex(function (x) { return x.col === c; }), s = o < 0 ? "" : (t.ordem[o].desc ? "▼" : "▲") + (t.ordem.length > 1 ? o + 1 : "");
            return '<div style="width:' + t.larg[c] + 'px" aria-sort="' + (o < 0 ? "none" : t.ordem[o].desc ? "descending" : "ascending") + '"><button type="button" data-o="' + c + '" title="' + F.esc(t.cols[c]) + ' — clique para ordenar; Shift+clique ordena por mais de uma coluna"><span>' + F.esc(t.cols[c]) + "</span><b>" + s + '</b></button><i data-l="' + c + '"></i></div>';
        }).join("");
        // navegadores limitam a altura de um elemento: acima disso, a rolagem é proporcional
        var alt = Math.min(t.idx.length * LH, 12000000);
        $("corpo").style.height = alt + "px";
        linhas();
        var ct = t.idx.length === t.rows.length ? fmt(t.rows.length) + " linhas" : fmt(t.idx.length) + " de " + fmt(t.rows.length) + " linhas";
        $("conta").textContent = ct + " · " + vis.length + (vis.length < t.cols.length ? " de " + t.cols.length : "") + " colunas" + (t.cod && t.cod !== "UTF-8" ? " · " + t.cod : "") + (t.tortas ? " · " + fmt(t.tortas) + " linhas com número diferente de colunas" : "");
    }
    function linhas() {
        var t = T(); if (!t || !t.idx) return;
        var r = $("rolagem"), vis = visiveis(t), n = t.idx.length, alt = Math.min(n * LH, 12000000), vh = r.clientHeight;
        var st = Math.max(0, r.scrollTop), qt = Math.ceil(vh / LH) + 8, p0;
        if (n * LH <= alt) p0 = Math.max(0, Math.floor(st / LH) - 4);
        else p0 = Math.round(Math.min(1, st / Math.max(1, r.scrollHeight - vh)) * Math.max(0, n - Math.floor((vh - 36) / LH)));
        p0 = Math.min(p0, Math.max(0, n - 1));
        var topo = n * LH <= alt ? p0 * LH : Math.min(st, alt - Math.min(qt, n - p0) * LH), h = "";
        for (var i = p0; i < Math.min(n, p0 + qt); i++) {
            var l = t.rows[t.idx[i]];
            h += '<div class="r' + (i % 2 ? " p" : "") + '"><div class="n" style="width:64px">' + fmt(t.idx[i] + 1) + "</div>";
            for (var k = 0; k < vis.length; k++) {
                var c = vis[k], v = l[c], tp = t.tipos[c];
                h += '<div style="width:' + t.larg[c] + 'px"' + (tp && tp.tipo === "num" ? ' class="d"' : "") + (v.length > 12 ? ' title="' + F.esc(v.slice(0, 500)) + '"' : "") + ">" + F.esc(v.slice(0, 300)) + "</div>";
            }
            h += "</div>";
        }
        $("janela").style.transform = "translateY(" + topo + "px)";
        $("janela").innerHTML = h || '<p class="nada">Nenhuma linha passa nos filtros.</p>';
        t.st = r.scrollTop;
    }
    var raf = 0;
    $("rolagem").addEventListener("scroll", function () { if (!raf) raf = requestAnimationFrame(function () { raf = 0; linhas(); }); });
    window.addEventListener("resize", linhas);

    // ---------------------------------------------------------------- valores únicos
    function desenharUnicos() {
        var t = T(), c = +$("uniCol").value;
        if ($("aba-extrair").hidden || !t.cols[c]) return;
        var v = M.valores(t, t.idx, c), tp = tipos(t)(c), res = fmt(v.length) + (v.length === 1 ? " valor diferente" : " valores diferentes");
        if (tp.tipo === "num") {
            var s = 0, q = 0, mn = Infinity, mx = -Infinity;
            t.idx.forEach(function (i) { var x = tp.conv(t.rows[i][c]); if (!isNaN(x)) { s += x; q++; if (x < mn) mn = x; if (x > mx) mx = x; } });
            var f = function (x) { return x.toLocaleString("pt-BR", { maximumFractionDigits: 2 }); };
            if (q) res += " · soma " + f(s) + " · média " + f(s / q) + " · mínimo " + f(mn) + " · máximo " + f(mx);
        }
        $("uniInfo").textContent = res;
        $("uniLista").innerHTML = v.slice(0, 200).map(function (x) { return "<li><span>" + (x[0] === "" ? "<em>(vazio)</em>" : F.esc(x[0].slice(0, 120))) + "</span><b>" + fmt(x[1]) + "</b></li>"; }).join("") + (v.length > 200 ? "<li><em>… e mais " + fmt(v.length - 200) + "</em></li>" : "");
    }

    // ---------------------------------------------------------------- exportar
    function resultado() {
        var t = T(), vis = visiveis(t);
        return { nome: t.nome, cols: vis.map(function (c) { return t.cols[c]; }), rows: t.idx.map(function (i) { return vis.map(function (c) { return t.rows[i][c]; }); }) };
    }
    function arq(s) { return s.replace(/[\\/:*?"<>|]+/g, "_").slice(0, 80) || "tabela"; }
    $("btnBaixar").addEventListener("click", function () {
        var r = resultado(), f = $("formato").value, n = arq(r.nome);
        if (f === "json") F.baixar(JSON.stringify(r.rows.map(function (l) { var o = {}; r.cols.forEach(function (c, i) { Object.defineProperty(o, c, { value: l[i], enumerable: true, configurable: true }); }); return o; }), null, 2), n + ".json", "application/json");
        else F.baixar((f === "tab" ? "" : "\ufeff") + M.escrever(r, f === "tab" ? "\t" : f), n + (f === "tab" ? ".tsv" : ".csv"), "text/csv;charset=utf-8");
    });
    $("btnCopiar").addEventListener("click", function () { var r = resultado(); F.copiar(M.escrever(r, "\t", "\n"), fmt(r.rows.length) + " linhas copiadas: cole no Excel ou no Google Planilhas"); });
    $("btnNovaTab").addEventListener("click", function () { var r = resultado(); nova(r.nome + " (extraído)", r); ativa = tabs.length - 1; tudo(); });
    $("btnUni").addEventListener("click", function () {
        var t = T(), c = +$("uniCol").value;
        nova("Valores de " + t.cols[c], { cols: [t.cols[c], "Quantidade"], rows: M.valores(t, t.idx, c).map(function (x) { return [x[0], String(x[1])]; }) });
        ativa = tabs.length - 1; tudo();
    });

    // ---------------------------------------------------------------- juntar
    $("btnPilha").addEventListener("click", function () {
        var l = Array.prototype.filter.call($("pilha").querySelectorAll("input"), function (i) { return i.checked; }).map(function (i) { return tabs[+i.dataset.t]; });
        if (l.length < 2) { $("mergeAviso").textContent = "Marque pelo menos duas tabelas."; return; }
        nova("Tabelas empilhadas", M.empilhar(l, $("origem").checked)); ativa = tabs.length - 1; tudo();
        F.toast(fmt(T().rows.length) + " linhas no total");
    });
    $("btnJuntar").addEventListener("click", function () {
        var a = porId($("jA").value), b = porId($("jB").value), r;
        if (a === b) { $("mergeAviso").textContent = "Escolha duas tabelas diferentes."; return; }
        try { r = M.juntar(a, +$("jCa").value, b, +$("jCb").value, $("jTipo").value); } catch (e) { $("mergeAviso").textContent = e.message; return; }
        nova(a.nome + " + " + b.nome, r); ativa = tabs.length - 1; tudo();
        F.toast(fmt(r.com) + " linhas com par e " + fmt(r.sem) + " sem par");
    });
    ["jA", "jB"].forEach(function (i) { $(i).addEventListener("change", colsJuncao); });

    // ---------------------------------------------------------------- eventos
    $("tabelas").addEventListener("click", function (e) {
        var x = e.target.closest("[data-x]"), i = e.target.closest("[data-i]");
        if (x) { var k = +x.dataset.x; tabs.splice(k, 1); if (ativa > k || ativa >= tabs.length) ativa--; if (ativa < 0) ativa = 0; tudo(); }
        else if (i && +i.dataset.i !== ativa) { ativa = +i.dataset.i; tudo(); }
    });
    $("tabelas").addEventListener("dblclick", function (e) {
        var i = e.target.closest("[data-i]"); if (!i) return;
        var n = prompt("Nome da tabela:", tabs[+i.dataset.i].nome);
        if (n && n.trim()) { tabs[+i.dataset.i].nome = n.trim(); tudo(); }
    });
    var tm = 0;
    function depois() { clearTimeout(tm); tm = setTimeout(function () { if (T()) { $("rolagem").scrollTop = 0; calcular(); } }, T().rows.length > 50000 ? 350 : 120); }
    $("busca").addEventListener("input", function () { T().busca = this.value; depois(); });
    $("btnFiltro").addEventListener("click", function () { T().filtros.push({ col: 0, op: "contem", val: "" }); desenharFiltros(); var s = $("filtros").lastElementChild.querySelector("select"); s.focus(); });
    $("filtros").addEventListener("input", function (e) {
        var d = e.target.closest("[data-f]"), k = e.target.dataset.k; if (!d || !k) return;
        var f = T().filtros[+d.dataset.f]; f[k] = k === "col" ? +e.target.value : e.target.value;
        if (k === "op") desenharFiltros();
        depois();
    });
    $("filtros").addEventListener("click", function (e) { var b = e.target.closest("[data-tira]"); if (b) { T().filtros.splice(+b.dataset.tira, 1); desenharFiltros(); calcular(); } });
    $("juncao").addEventListener("change", function () { T().todos = this.value === "e"; calcular(); });
    $("unicas").addEventListener("change", function () { T().unicas = this.checked; calcular(); });
    $("btnLimparF").addEventListener("click", function () { Object.assign(T(), { filtros: [], busca: "", ordem: [], unicas: false }); tudo(); });
    $("sep").addEventListener("change", function () { reler({ sep: this.value, cabecalho: $("cabecalho").checked }); });
    $("cabecalho").addEventListener("change", function () { reler({ sep: T().sep, cabecalho: this.checked }); });
    $("colunas").addEventListener("change", function (e) { var c = +e.target.dataset.c; if (e.target.checked) T().ocultas.delete(c); else T().ocultas.add(c); calcular(); });
    $("todasCol").addEventListener("click", function () { T().ocultas.clear(); desenharColunas(); calcular(); });
    $("nenhumaCol").addEventListener("click", function () { T().cols.forEach(function (_, i) { T().ocultas.add(i); }); desenharColunas(); calcular(); });
    $("uniCol").addEventListener("change", desenharUnicos);

    $("cab").addEventListener("click", function (e) {
        var b = e.target.closest("[data-o]"); if (!b) return;
        var c = +b.dataset.o, t = T(), i = t.ordem.findIndex(function (x) { return x.col === c; }), at = t.ordem[i];
        if (!e.shiftKey) t.ordem = at && t.ordem.length === 1 ? (at.desc ? [] : [{ col: c, desc: true }]) : [{ col: c, desc: false }];
        else if (!at) t.ordem.push({ col: c, desc: false });
        else if (!at.desc) at.desc = true;
        else t.ordem.splice(i, 1);
        calcular();
    });
    // largura das colunas
    $("cab").addEventListener("pointerdown", function (e) {
        var l = e.target.dataset.l; if (l === undefined) return;
        e.preventDefault();
        var t = T(), x0 = e.clientX, w0 = t.larg[l];
        function mover(ev) { t.larg[l] = Math.max(40, w0 + ev.clientX - x0); desenharTabela(); }
        function fim() { removeEventListener("pointermove", mover); removeEventListener("pointerup", fim); removeEventListener("pointercancel", fim); }
        addEventListener("pointermove", mover); addEventListener("pointerup", fim); addEventListener("pointercancel", fim);
    });

    F.abas($("paineis"), function (n) { if (T()) { if (n === "extrair") desenharUnicos(); linhas(); } })("filtrar");
    document.querySelectorAll("[data-abrir]").forEach(function (b) { 
        b.addEventListener("click", function () { $("arquivos").click(); });
        if (b.tagName !== "BUTTON") b.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); $("arquivos").click(); } });
    });
    $("arquivos").addEventListener("change", function () { abrir(Array.prototype.slice.call(this.files)); this.value = ""; });
    F.soltar(document.querySelector("main"), abrir);
    document.addEventListener("paste", function (e) {
        if (/^(INPUT|TEXTAREA)$/.test(e.target.tagName)) return;
        var x = e.clipboardData && e.clipboardData.getData("text/plain");
        if (x && x.trim()) { e.preventDefault(); abrirTexto(x, "Colado " + (seq + 1)); tudo(); }
    });
    $("btnExemplo").addEventListener("click", function () {
        abrirTexto("Código;Cliente;Cidade;UF;Valor;Data\n001;Ana Souza;São Paulo;SP;1.250,90;03/02/2026\n002;Bruno Lima;Campinas;SP;89,00;15/01/2026\n003;Carla Dias;Curitiba;PR;3.400,00;22/03/2026\n004;Diego Alves;Recife;PE;415,35;09/12/2025\n005;Érica Nunes;Curitiba;PR;77,10;28/02/2026\n006;Fábio Rocha;Salvador;BA;1.999,99;11/01/2026\n", "vendas");
        abrirTexto("Código;Vendedor;Entregue\n001;Paula;sim\n002;Rui;não\n003;Paula;sim\n005;Rui;sim\n", "entregas");
        ativa = tabs.length - 2; tudo();
    });
    window.addEventListener("beforeunload", function (e) { if (tabs.some(function (t) { return !t.bruto; })) e.preventDefault(); });
    tudo();
})();
