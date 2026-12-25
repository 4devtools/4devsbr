/*
 * Motor do leitor de CSV, sem tela. window.CsvMotor no navegador, require no Node.
 * Uma tabela é { cols: [nomes], rows: [[textos]] }. Os valores são sempre texto, para não perder
 * zeros à esquerda nem o formato original.
 */
(function (root) {
    "use strict";
    var F = root.Fer || (typeof require === "function" ? require("../../js/ferramenta.js") : null);

    // Lê o texto inteiro respeitando aspas (separador e quebra de linha dentro delas).
    function registros(texto, sep, max) {
        var out = [], lin = [], campo = "", i = 0, n = texto.length, aspas = false, ini = true;
        function fechaLinha() { lin.push(campo); campo = ""; if (lin.length > 1 || lin[0] !== "") out.push(lin); lin = []; ini = true; }
        while (i < n) {
            if (aspas) {
                var j = texto.indexOf('"', i);
                if (j < 0) { campo += texto.slice(i); i = n; break; }
                campo += texto.slice(i, j);
                if (texto[j + 1] === '"') { campo += '"'; i = j + 2; } else { aspas = false; i = j + 1; }
                continue;
            }
            var c = texto[i];
            if (c === '"' && ini) { aspas = true; ini = false; i++; }
            else if (c === sep) { lin.push(campo); campo = ""; ini = true; i++; }
            else if (c === "\n" || c === "\r") { if (c === "\r" && texto[i + 1] === "\n") i++; i++; fechaLinha(); if (max && out.length >= max) return out; }
            else {
                var k = i + 1;
                while (k < n) { var d = texto[k]; if (d === sep || d === "\n" || d === "\r") break; k++; }
                campo += texto.slice(i, k); ini = false; i = k;
            }
        }
        if (campo !== "" || lin.length || !ini) fechaLinha();
        return out;
    }

    // Separador que dá mais colunas em mais linhas iguais.
    function detectarSep(texto) {
        var melhor = ",", nota = 0, amostra = texto.slice(0, 200000);
        [";", ",", "\t", "|"].forEach(function (s) {
            var r = registros(amostra, s, 50);
            if (amostra.length < texto.length && r.length > 1 && r.length < 50) r.pop();
            if (!r.length) return;
            var cont = {}, moda = 0, vezes = 0;
            r.forEach(function (l) { cont[l.length] = (cont[l.length] || 0) + 1; });
            Object.keys(cont).forEach(function (k) { if (cont[k] > vezes || (cont[k] === vezes && +k > moda)) { vezes = cont[k]; moda = +k; } });
            var p = moda > 1 ? (vezes / r.length) * 100 + Math.min(moda, 50) / 10 : 0;
            if (p > nota) { nota = p; melhor = s; }
        });
        return melhor;
    }

    function nomesUnicos(l) {
        var usados = new Set();
        return l.map(function (c, i) {
            var b = String(c).trim() || "Coluna " + (i + 1), n = b, k = 2;
            while (usados.has(n)) n = b + " (" + (k++) + ")";
            usados.add(n);
            return n;
        });
    }

    function ler(texto, op) {
        op = op || {};
        texto = texto.replace(/^\ufeff/, "");
        var sep = op.sep, m = /^sep=(.)\r?\n/i.exec(texto);
        if (m) { texto = texto.slice(m[0].length); sep = sep || m[1]; }
        sep = sep || detectarSep(texto);
        var r = registros(texto, sep), larg = 0, tortas = 0;
        r.forEach(function (l) { if (l.length > larg) larg = l.length; });
        var base = r.length ? r[0].length : 0;
        r.forEach(function (l) { if (l.length !== base) tortas++; while (l.length < larg) l.push(""); });
        var cab = op.cabecalho === false ? null : r.shift();
        return { cols: nomesUnicos(cab || new Array(larg).fill("")), rows: r, sep: sep, tortas: tortas };
    }

    function escrever(t, sep, eol) {
        function q(v) { v = String(v); return v.indexOf(sep) >= 0 || /["\r\n]/.test(v) || /^\s|\s$/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }
        return [t.cols].concat(t.rows).map(function (l) { return l.map(q).join(sep); }).join(eol || "\r\n") + (eol || "\r\n");
    }

    // ---- tipos: número (1.234,56 · 1,234.56 · R$ · %) e data (dd/mm/aaaa · aaaa-mm-dd)
    function limpa(s) { return s.replace(/^\(?-?\s*(R\$|US\$|\$|€)\s*/, function (m) { return /-|\(/.test(m) ? "-" : ""; }).replace(/[\s\u00a0%]/g, ""); }
    function numero(s, br) {
        var v = limpa(s);
        if (br) { if (!/^[+-]?(\d{1,3}(\.\d{3})+|\d+)(,\d+)?$/.test(v)) return NaN; v = v.replace(/\./g, "").replace(",", "."); }
        else { if (!/^[+-]?(\d{1,3}(,\d{3})+|\d+)?(\.\d+)?$/.test(v) || !/\d/.test(v)) return NaN; v = v.replace(/,/g, ""); }
        return parseFloat(v);
    }
    function data(s) {
        var m = /^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{4}|\d{2})(?:[ T,]+(\d{1,2}):(\d{2})(?::(\d{2}))?.*)?$/.exec(s.trim()), a, b, d;
        if (m) { a = +m[3]; if (a < 100) a += a < 50 ? 2000 : 1900; b = +m[2]; d = +m[1]; }
        else { m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?.*)?$/.exec(s.trim()); if (!m) return NaN; a = +m[1]; b = +m[2]; d = +m[3]; }
        if (b < 1 || b > 12 || d < 1 || d > new Date(a, b, 0).getDate()) return NaN;
        return Date.UTC(a, b - 1, d, +m[4] || 0, +m[5] || 0, +m[6] || 0);
    }
    // Olha a coluna inteira para decidir o formato. "1.234" sozinho é milhar, a não ser que a coluna mostre ponto decimal.
    function tipoColuna(rows, c) {
        var n = 0, br = 0, us = 0, dt = 0, pontoDec = false, virgDec = false;
        for (var i = 0; i < rows.length; i++) {
            var s = rows[i][c].trim();
            if (!s) continue;
            n++;
            if (!isNaN(data(s))) { dt++; continue; }
            var v = limpa(s);
            if (!isNaN(numero(s, true))) br++;
            if (!isNaN(numero(s, false))) us++;
            if (/^[+-]?\d*\.(\d{1,2}|\d{4,})$/.test(v) || /,\d{3}\./.test(v)) pontoDec = true;
            if (/^[+-]?\d*,(\d{1,2}|\d{4,})$/.test(v) || /\.\d{3},/.test(v)) virgDec = true;
        }
        if (!n) return { tipo: "texto" };
        if (dt / n >= 0.9) return { tipo: "data", conv: data };
        var usaBr = virgDec && !pontoDec ? true : pontoDec && !virgDec ? false : br >= us;
        if ((usaBr ? br : us) / n >= 0.9) return { tipo: "num", br: usaBr, conv: function (s) { return numero(s.trim(), usaBr); } };
        return { tipo: "texto" };
    }

    var norm = function (s) { return F.semAcento(s).toLowerCase().trim(); };

    // filtros: [{ col, op, val }]; todos = true exige todos, false basta um. Devolve os índices das linhas.
    function filtrar(t, filtros, todos, busca, tipos) {
        var b = norm(busca || "");
        var fs = filtros.filter(function (f) { return f.op === "vazio" || f.op === "naovazio" || String(f.val).trim() !== ""; }).map(function (f) {
            var v = norm(String(f.val)), tp = tipos(f.col), c = f.col;
            var lista = f.op === "lista" ? new Set(String(f.val).split(/[;\n]/).map(norm).filter(Boolean)) : null;
            var ref = tp.conv ? tp.conv(String(f.val).trim()) : NaN;
            // na coluna numérica aceita 1234.5 e 1234,5 no filtro
            if (tp.tipo === "num" && isNaN(ref)) ref = numero(String(f.val).trim(), !tp.br);
            function cmp(s) { if (tp.conv) { var x = tp.conv(s); return isNaN(x) || isNaN(ref) ? NaN : x - ref; } return norm(s) === "" ? NaN : norm(s).localeCompare(v, "pt-BR", { numeric: true }); }
            return function (l) {
                var s = l[c], k = norm(s);
                switch (f.op) {
                    case "contem": return k.indexOf(v) >= 0;
                    case "naocontem": return k.indexOf(v) < 0;
                    case "igual": return k === v || cmp(s) === 0;
                    case "diferente": return !(k === v || cmp(s) === 0);
                    case "comeca": return k.slice(0, v.length) === v;
                    case "termina": return k.length >= v.length && k.slice(k.length - v.length) === v;
                    case "maior": return cmp(s) > 0;
                    case "maiorigual": return cmp(s) >= 0;
                    case "menor": return cmp(s) < 0;
                    case "menorigual": return cmp(s) <= 0;
                    case "lista": return lista.has(k);
                    case "vazio": return k === "";
                    case "naovazio": return k !== "";
                }
                return true;
            };
        });
        var out = [];
        t.rows.forEach(function (l, i) {
            if (b && !l.some(function (s) { return norm(s).indexOf(b) >= 0; })) return;
            if (fs.length && !(todos ? fs.every(function (f) { return f(l); }) : fs.some(function (f) { return f(l); }))) return;
            out.push(i);
        });
        return out;
    }

    // ordem: [{ col, desc }]. Vazios e valores fora do tipo ficam sempre no fim.
    function ordenar(t, idx, ordem, tipos) {
        if (!ordem.length) return idx;
        var col = new Intl.Collator("pt-BR", { numeric: true, sensitivity: "base" });
        var ks = ordem.map(function (o) {
            var tp = tipos(o.col), m = new Map();
            idx.forEach(function (i) { var s = t.rows[i][o.col], v = tp.conv ? tp.conv(s) : s; m.set(i, tp.conv ? (isNaN(v) ? null : v) : (s.trim() === "" ? null : s)); });
            return { m: m, desc: o.desc, num: !!tp.conv };
        });
        return idx.slice().sort(function (x, y) {
            for (var q = 0; q < ks.length; q++) {
                var k = ks[q], a = k.m.get(x), b = k.m.get(y), r;
                if (a === null || b === null) { if (a === b) continue; return a === null ? 1 : -1; }
                r = k.num ? a - b : col.compare(a, b);
                if (r) return k.desc ? -r : r;
            }
            return x - y;
        });
    }

    function semRepetidas(t, idx, cols) {
        var v = new Set();
        return idx.filter(function (i) { var k = JSON.stringify(cols.map(function (c) { return t.rows[i][c]; })); if (v.has(k)) return false; v.add(k); return true; });
    }

    function valores(t, idx, c) {
        var m = new Map();
        idx.forEach(function (i) { var s = t.rows[i][c]; m.set(s, (m.get(s) || 0) + 1); });
        return Array.from(m).sort(function (a, b) { return b[1] - a[1] || a[0].localeCompare(b[0], "pt-BR", { numeric: true }); });
    }

    // Empilha tabelas, casando as colunas pelo nome (sem diferenciar maiúsculas e acentos).
    function empilhar(ts, origem) {
        var cols = [], pos = new Map();
        ts.forEach(function (t) { t.cols.forEach(function (c) { var k = norm(c); if (!pos.has(k)) { pos.set(k, cols.length); cols.push(c); } }); });
        var rows = [];
        ts.forEach(function (t) {
            var mapa = t.cols.map(function (c) { return pos.get(norm(c)); });
            t.rows.forEach(function (l) {
                var n = new Array(cols.length).fill("");
                l.forEach(function (v, i) { n[mapa[i]] = v; });
                if (origem) n.push(t.nome || "");
                rows.push(n);
            });
        });
        return { cols: nomesUnicos(origem ? cols.concat("Arquivo") : cols), rows: rows };
    }

    // Junta duas tabelas por uma coluna em comum. tipo: "esquerda" | "comum" | "tudo" | "semPar"
    function juntar(a, ca, b, cb, tipo) {
        var m = new Map(), usadas = new Set(), rows = [], LIM = 2000000;
        b.rows.forEach(function (l, i) { var k = norm(l[cb]); if (k === "") return; if (!m.has(k)) m.set(k, []); m.get(k).push(i); });
        var outras = b.cols.map(function (_, i) { return i; }).filter(function (i) { return i !== cb; });
        var vazio = outras.map(function () { return ""; }), com = 0, sem = 0;
        a.rows.forEach(function (l) {
            var ach = m.get(norm(l[ca]));
            if (ach) {
                com++;
                if (tipo === "semPar") return;
                ach.forEach(function (i) { usadas.add(i); rows.push(l.concat(outras.map(function (c) { return b.rows[i][c]; }))); });
                if (rows.length > LIM) throw new Error("O resultado passaria de 2 milhões de linhas: a coluna escolhida se repete demais nas duas tabelas.");
            } else { sem++; if (tipo === "semPar") rows.push(l.slice()); else if (tipo !== "comum") rows.push(l.concat(vazio)); }
        });
        if (tipo === "tudo") b.rows.forEach(function (l, i) {
            if (usadas.has(i)) return;
            var n = a.cols.map(function (_, c) { return c === ca ? l[cb] : ""; });
            rows.push(n.concat(outras.map(function (c) { return l[c]; })));
        });
        return { cols: nomesUnicos(tipo === "semPar" ? a.cols : a.cols.concat(outras.map(function (c) { return b.cols[c]; }))), rows: rows, com: com, sem: sem };
    }

    var api = { ler: ler, escrever: escrever, detectarSep: detectarSep, tipoColuna: tipoColuna, numero: numero, data: data, filtrar: filtrar, ordenar: ordenar, semRepetidas: semRepetidas, valores: valores, empilhar: empilhar, juntar: juntar, norm: norm };
    if (typeof module === "object" && module.exports) module.exports = api; else root.CsvMotor = api;
})(typeof window === "undefined" ? globalThis : window);
