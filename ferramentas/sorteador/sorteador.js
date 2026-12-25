/*
 * Sorteador: nomes, números, pares (lista A com lista B), duplas e equipes.
 * O sorteio usa crypto.getRandomValues, sem favorecer nenhum resultado.
 * Lista e números: cada giro sorteia um, na hora do clique (rodadas). Pares, duplas e equipes: um clique sorteia tudo.
 * O resultado é sorteado antes da animação; a roleta, o globo e a lista passante (maquina.js) só mostram.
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
    function igual(a, b) { return chave(a) === chave(b); }
    function chave(x) { return String(x).normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase(); }
    // Quem está nas duas listas não forma par com o próprio nome. Devolve null se for impossível.
    function pares(a, b) {
        var n = Math.min(a.length, b.length), o, i, j, k, ca, cb;
        function choca(x, y) { return ca[x] === cb[y]; }
        function troca(x, y) { var t = b[x]; b[x] = b[y]; b[y] = t; t = cb[x]; cb[x] = cb[y]; cb[y] = t; }
        // embaralha de novo até não haver choque: todos os arranjos válidos têm a mesma chance
        for (k = Math.max(20, Math.min(200, Math.floor(40000 / (n || 1)))); k > 0; k--) {
            a = embaralhar(a); b = embaralhar(b); ca = a.map(chave); cb = b.map(chave);
            for (i = 0; i < n && !choca(i, i); i++);
            if (i === n) break;
        }
        // muitos nomes repetidos: desfaz os choques trocando com outra posição que sirva
        if (!k) for (i = 0; i < n; i++) if (choca(i, i)) {
            var de = sortear(b.length);
            for (k = 0; k < b.length; k++) { j = (de + k) % b.length; if (!choca(i, j) && (j >= n || !choca(j, i))) { troca(i, j); break; } }
            if (choca(i, i)) return null;
        }
        for (o = [], i = 0; i < n; i++) o.push([a[i], b[i]]);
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

    var F = root.Fer, $ = F.$, ultimo = null, modo = "nomes", rodando = false, pulou = false, convidado = false, sala = null, noPalco = null, serie = null, M = root.SorteioMaquina($("maquina"));
    var MAX_RODA = 60, AUTO_RODA = 24, MAX_GIROS = 24, MAX_HIST = 50, MAX_SALAS = 50, GUARDA = "sorteador-sala-";
    var CAMPOS = ["txtNomes", "qtdNomes", "repNomes", "tirar", "numMin", "numMax", "numQtd", "numRep", "numOrd", "txtA", "txtB", "txtDuplas", "sobra", "txtEquipes", "eqPor", "eqNum", "txtCabecas", "sep", "sepOutro", "anima", "nomeSorteio", "comForca", "auto", "autoSeg"];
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
        n = lista("txtNomes").length; if (n) $("qtdNomes").max = n; else $("qtdNomes").removeAttribute("max");
        resumo();
    }

    // o que está ligado dentro das opções avançadas, para ninguém esquecer
    function resumo() {
        var l = [];
        if ((modo === "nomes" && $("repNomes").checked) || (modo === "numeros" && $("numRep").checked)) l.push("pode repetir");
        if (modo !== "numeros" && $("sep").value !== "auto") l.push("separador escolhido");
        if ($("anima").value !== "auto") l.push($("anima").selectedOptions[0].textContent.toLowerCase());
        if ($("auto").checked) l.push("giro automático");
        if (!$("comForca").checked) l.push("sem barra de força");
        $("avResumo").textContent = l.join(", ");
    }
    function segundos() { return $("auto").checked ? Math.max(1, Math.min(60, inteiro("autoSeg") || 3)) : 0; }

    // Lista e números: devolve a série pronta para a primeira rodada, { total, base | faixa, ordem: [] }.
    // Outros modos: faz o sorteio. Devolve { titulo, itens | grupos, sobra } ou lança o texto do erro.
    function fazer() {
        var l, q, r;
        if (modo === "nomes") {
            l = lista("txtNomes"); q = inteiro("qtdNomes");
            if (!l.length) throw "Digite os nomes ou itens da lista, um por linha.";
            if (!(q >= 1)) throw "Diga quantos itens sortear.";
            if (q > l.length) throw "A lista tem " + l.length + (l.length === 1 ? " item" : " itens") + ". “Quantos sortear” não pode passar disso.";
            return { titulo: q === 1 ? "Sorteado" : "Sorteados", total: q, ordem: [], itens: [], base: l, repete: $("repNomes").checked, tira: $("tirar").checked };
        }
        if (modo === "numeros") {
            var a = inteiro("numMin"), b = inteiro("numMax"); q = inteiro("numQtd");
            if (isNaN(a) || isNaN(b)) throw "Preencha a faixa com números inteiros.";
            if (a > b) { var t = a; a = b; b = t; }
            if (!(q >= 1 && q <= 10000)) throw "Diga quantos números sortear (até 10.000).";
            if (!$("numRep").checked && q > b - a + 1) throw "Só existem " + (b - a + 1) + " números de " + a + " a " + b + ". Diminua a quantidade ou permita repetir.";
            return { titulo: "De " + a + " a " + b, total: q, ordem: [], itens: [], num: true, cresce: $("numOrd").checked, faixa: [a, b], repete: $("numRep").checked };
        }
        if (modo === "pares") {
            var la = lista("txtA"), lb = lista("txtB");
            if (!la.length || !lb.length) throw "Preencha as duas listas.";
            r = pares(la, lb);
            if (!r) throw "Não dá para formar os pares: sobraria alguém com o próprio nome. Inclua mais itens diferentes nas listas.";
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
        if (r.grupos) h = '<div class="st-grupos">' + r.grupos.map(function (g, i) { return "<section><h3>" + F.esc(r.nome) + " " + (i + 1) + "</h3><ul>" + g.map(function (x) { return "<li>" + F.esc(x) + "</li>"; }).join("") + "</ul></section>"; }).join("") + "</div>";
        if (r.x) h = '<pre class="st-x">' + F.esc(r.x) + "</pre>"; // resultado enorme, na tela do convidado
        if (r.sobra && r.sobra.length) h += '<p class="aviso alerta">Ficou de fora: ' + r.sobra.map(F.esc).join(", ") + "</p>";
        return h;
    }
    function texto(r) {
        var t = r.x || "";
        if (r.itens) t = r.itens.join(r.num ? ", " : "\n");
        if (r.pares) t = r.pares.map(function (p) { return p.join(" ↔ "); }).join("\n");
        if (r.grupos) t = r.grupos.map(function (g, i) { return r.nome + " " + (i + 1) + ":\n" + g.map(function (x) { return "- " + x; }).join("\n"); }).join("\n\n");
        if (r.sobra && r.sobra.length) t += "\n\nDe fora: " + r.sobra.join(", ");
        return t;
    }

    // ------------------------------------------------------------ guardar os sorteios
    function guardar(r, antes, q) {
        var n = { q: q, t: r.titulo, x: texto(r).slice(0, 100000), nome: $("nomeSorteio").value.trim(), modo: modo };
        if (JSON.stringify(antes).length < 60000) n.est = antes; // com lista muito grande, guarda só o resultado
        if (hist[0] && hist[0].q === q) hist[0] = n; else hist.unshift(n); // a série inteira é um sorteio só
        gravarHist();
    }
    function gravarHist() {
        hist = hist.slice(0, MAX_HIST);
        while (hist.length > 1 && JSON.stringify(hist).length > 1500000) hist.pop();
        while (!F.gravar("sorteador-historico", hist) && hist.length > 1) hist.pop();
        desenharHist();
    }
    function desenharHist() {
        if (rodando) return; // o resultado não aparece aqui antes de o giro parar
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
        if (d.usar && serie) { F.toast("Termine ou encerre o sorteio atual antes."); return; }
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
    function conjLista(l) { return { n: l.length, lista: l, get: function (i) { return l[i]; } }; }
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
        return a === "lista" || n > (a === "auto" ? AUTO_RODA : MAX_RODA) ? "lista" : a === "globo" ? "globo" : "roleta";
    }
    // quem participa agora: { l: [itens] }, { f: [de, até] } ou null
    function participam() {
        if (modo === "numeros") { var a = inteiro("numMin"), b = inteiro("numMax"); return isNaN(a) || isNaN(b) ? null : { f: [Math.min(a, b), Math.max(a, b)] }; }
        return { l: lista({ nomes: "txtNomes", pares: "txtB", duplas: "txtDuplas", equipes: "txtEquipes" }[modo]) };
    }
    function conjDe(p) { return !p ? null : p.f ? conjFaixa(p.f[0], p.f[1], []) : conjLista(p.l); }
    // o que aparece antes de sortear
    function previa() {
        if (rodando || convidado) return;
        mostrarPrevia(conjDe(participam()));
        noPalco = null; avisarSala();
    }
    function mostrarPrevia(c, tipo) {
        var t = c && c.n ? tipo === undefined ? tipoPara(c.n) : tipo : "";
        ultimo = null; clearTimeout(tRoda); aRoda = null; $("palco").classList.remove("varios");
        document.querySelectorAll(".com-res").forEach(function (e) { e.hidden = true; });
        if (t) M.parado(c, t); else M.limpar();
        $("vez").textContent = "";
        $("resultado").innerHTML = t ? "" : '<p class="st-vazio">' + (convidado ? "O sorteio aparece aqui." : c && c.n ? "O resultado aparece aqui." : modo === "pares" ? "Preencha as duas listas para montar a roleta." : "Digite ou importe a lista para montar a roleta.") + "</p>";
    }
    function semItens(l, fora) {
        if (!fora.length) return l;
        var m = new Map(); fora.forEach(function (x) { m.set(x, (m.get(x) || 0) + 1); });
        return l.filter(function (x) { var n = m.get(x); if (n) m.set(x, n - 1); return !n; });
    }
    // quem está na roleta depois de k rodadas da série
    function conjRodada(r, k) {
        var fora = r.repete ? [] : r.ordem.slice(0, k);
        return r.num ? conjFaixa(r.faixa[0], r.faixa[1], fora) : conjLista(semItens(r.base, fora));
    }
    // sorteia mais m, na hora, entre os que ainda estão na roleta
    function puxar(r, m) {
        var c = conjRodada(r, r.ordem.length), novos = numeros(0, c.n - 1, m, r.repete).map(c.get);
        var ordem = r.ordem.concat(novos), itens = r.cresce ? ordem.slice().sort(function (x, y) { return x - y; }) : ordem;
        return Object.assign({}, r, { ordem: ordem, itens: itens });
    }
    // Os giros de uma animação: { rot, conj, i, parcial }. Na série, só o da última rodada.
    function giros(r) {
        var g = [], k, base;
        function tira(v) { base = base.slice(); base.splice(base.indexOf(v), 1); }
        if (r.itens) {
            k = r.ordem.length - 1; var c = conjRodada(r, k), v0 = r.ordem[k];
            g.push({ rot: r.total > 1 ? (k + 1) + "º de " + r.total : "", conj: c, i: r.num ? c.onde(v0) : c.lista.indexOf(v0) });
        } else if (r.pares) {
            base = r.base;
            for (k = 0; k < r.pares.length && k < MAX_GIROS; k++) {
                var p = r.pares[k], outros = base.filter(function (x) { return !igual(x, p[0]); }); // o próprio nome não entra na roleta
                g.push({ rot: p[0] + " ↔ ?", conj: conjLista(outros), i: outros.indexOf(p[1]), parcial: { pares: r.pares.slice(0, k + 1) } }); tira(p[1]);
            }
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
    function pular() { pulou = true; M.pular(); if (solta) solta(); }

    // forca (0 a 1, ou null): muda só a duração e as voltas. O resultado, r, já está decidido.
    async function animar(r, tipo, forca, sobras) {
        var g = giros(r), n = g.length, ms = n === 1 ? 5000 : Math.max(900, Math.min(3500, 24000 / n)), impulso = 1;
        if (forca !== null) { impulso = 0.7 + 0.6 * forca; ms = n === 1 ? 2500 + 6500 * forca : ms * (0.7 + 0.5 * forca); }
        clearTimeout(tRoda); aRoda = null;
        $("palco").classList.toggle("varios", n > 1 || r.total > 1);
        for (var k = 0; k < n && !pulou; k++) {
            $("vez").textContent = g[k].rot;
            await M.girar(g[k].conj, g[k].i, tipo, ms, sobras[k], impulso);
            if (n > 1) $("resultado").innerHTML = html(g[k].parcial);
            if (!pulou) await esperar(n === 1 ? 500 : r.pausa && k < n - 1 ? r.pausa * 1000 : Math.min(900, ms * 0.35));
        }
    }

    // Depois do giro, quem saiu some da roleta: espera um pouco para todos verem onde parou.
    var tRoda = 0, aRoda = null;
    function trocarRoda() { clearTimeout(tRoda); if (aRoda && !rodando) aRoda(); aRoda = null; }
    function mostrar(r, nome, q, tipo) {
        ultimo = r; clearTimeout(tRoda); aRoda = null;
        var n = r.total ? r.ordem.length : 0, falta = n && n < r.total;
        // na série a roleta fica; nos outros modos o resultado ocupa o espaço
        if (!n || !tipo) M.limpar();
        else if (!r.repete && (falta || r.tira)) {
            var c = conjRodada(r, n), t = convidado ? tipoG(tipo, c.n) : tipoPara(c.n);
            if (c.n && t) { aRoda = function () { M.parado(c, t); }; tRoda = setTimeout(trocarRoda, falta && segundos() ? Math.min(2500, segundos() * 600) : 2500); }
        }
        $("vez").textContent = falta ? (n === 1 ? "Saiu 1" : "Saíram " + n) + " de " + r.total : "";
        $("resultado").innerHTML = "<h2>" + F.esc(nome || r.titulo) + "</h2>" + (n > 1 && tipo ? '<p class="st-ult">' + F.esc(r.ordem[n - 1]) + "</p>" : "") + html(r) + '<p class="st-quando">Sorteado em ' + new Date(q).toLocaleString("pt-BR") + "</p>";
        document.querySelectorAll(".com-res").forEach(function (e) { e.hidden = false; });
        if (!document.fullscreenElement && $("acoes").getBoundingClientRect().bottom > innerHeight) $("acoes").scrollIntoView({ block: "end" });
    }
    var foco = null;
    function travar(sim) {
        if (sim) foco = [$("btnSortear"), $("btnGirar")].indexOf(document.activeElement) >= 0 ? document.activeElement : null;
        rodando = sim; $("btnSortear").disabled = $("btnGirar").disabled = sim; $("btnPular").hidden = !sim;
        document.querySelector(".st-form").inert = sim;
        $("palco").classList.toggle("girando", sim);
        desenharSerie();
        if (!sim) { desenharHist(); desenharSalas(); if (foco) foco.focus({ preventScroll: true }); foco = null; }
    }
    // Entre as rodadas, a lista e as opções ficam presas: só dá para girar, sortear o resto ou encerrar.
    function desenharSerie() {
        $("modos").inert = rodando || !!serie;
        Array.prototype.forEach.call(document.querySelector(".st-form").children, function (e) { if (!e.classList.contains("st-ir")) e.inert = !!serie; });
        document.querySelector(".st-form").classList.toggle("presa", !!serie);
        $("btnSortear").textContent = $("btnGirar").textContent = serie ? "Girar " + (serie.r.ordem.length + (rodando ? 0 : 1)) + "ª de " + serie.r.total : "Sortear";
        $("btnTudo").hidden = $("btnEncerra").hidden = rodando || !serie;
    }
    // mostra o erro da lista ou das opções; devolve false se não dá para sortear
    function conferir() {
        if (rodando || convidado) return false;
        if (serie) return true;
        try { fazer(); $("erro").textContent = ""; return true; }
        catch (e) { if (typeof e !== "string") throw e; if (document.fullscreenElement) document.exitFullscreen(); $("erro").textContent = e; $("erro").scrollIntoView({ block: "nearest" }); return false; }
    }
    // o botão foi apertado: para a contagem e já mostra a roleta desta rodada
    function comecar() { if (!conferir()) return false; pararEspera(); trocarRoda(); return true; }
    function temForca() {
        var a = inteiro("numMin"), b = inteiro("numMax");
        return !rodando && !convidado && $("comForca").checked && !!tipoPara(modo === "numeros" ? Math.abs(b - a) + 1 : 2);
    }
    // Gira uma vez. Na lista e nos números, sorteia só o desta rodada; tudo = true sorteia o que falta, sem animação.
    async function sortearAgora(forca, tudo) {
        if (rodando) return;
        // as opções podem ter mudado enquanto a barra enchia
        if (!conferir()) { barra.zerar(); return; }
        pararEspera();
        var r, c = serie;
        if (!c) {
            r = fazer(); salvar();
            c = { r: r, q: Date.now(), nome: $("nomeSorteio").value.trim(), antes: {} };
            DO_MODO[modo].concat("sep", "sepOutro").forEach(function (k) { var e = $(k); c.antes[k] = e.type === "checkbox" ? e.checked : e.value; });
            if (r.total) serie = c; else r.pausa = segundos();
        }
        var antes = c.r.total ? c.r.ordem.length : 0, tipo;
        if (serie) { r = serie.r = puxar(serie.r, tudo ? serie.r.total - antes : 1); tipo = tudo ? "" : tipoPara(conjRodada(r, antes).n); }
        else tipo = tipoPara(r.base.length);
        var sobras = [];
        for (var k = 0; k < MAX_GIROS; k++) sobras.push(sortear(1000) / 1000);
        document.querySelectorAll(".com-res").forEach(function (e) { e.hidden = true; });
        $("resultado").innerHTML = ""; pulou = false;
        travar(true);
        // guarda já: se a página for fechada no meio do giro, o resultado não se perde
        guardar(r, c.antes, c.q);
        noPalco = pacote(r, tipo, forca, sobras, c.q, c.nome);
        if (sala) { registrar(c.q, c.nome, r); sala.enviar(Object.assign({ t: "giro" }, noPalco)); }
        var cx = $("palco").getBoundingClientRect();
        if (cx.bottom > innerHeight + 80 || cx.top < 0) $("palco").scrollIntoView({ block: cx.height > innerHeight ? "start" : "center" });
        try { if (tipo) await animar(r, tipo, forca, sobras); else M.limpar(); }
        finally { if (serie && r.ordem.length >= r.total) serie = null; travar(false); barra.zerar(); }
        mostrar(r, c.nome, c.q, tipo);
        if (r.tira) {
            // tira uma ocorrência de cada sorteado nesta rodada, para o próximo sorteio
            escrever("txtNomes", semItens(lista("txtNomes"), r.ordem.slice(antes)), true);
            var n = lista("txtNomes").length; if (!serie && n && inteiro("qtdNomes") > n) { $("qtdNomes").value = n; salvar(); }
        }
        if (sala) sala.enviar(estadoSala());
        if (serie && segundos()) contagem(segundos(), forca);
    }
    // giro automático: repete a força da última rodada
    var tEspera = 0;
    function pararEspera() { clearTimeout(tEspera); tEspera = 0; }
    function contagem(n, forca) {
        if (!serie || rodando) return;
        if (n <= 0) { tEspera = 0; sortearAgora(forca); return; }
        $("vez").textContent = "Próximo giro em " + n + "…";
        tEspera = setTimeout(function () { contagem(n - 1, forca); }, 1000);
    }
    $("btnTudo").addEventListener("click", function () { if (serie) sortearAgora(null, true); });
    $("btnEncerra").addEventListener("click", function () {
        if (!serie || rodando) return;
        var c = serie, r = Object.assign({}, c.r, { total: c.r.ordem.length });
        pararEspera(); serie = null; barra.zerar(); desenharSerie(); ultimo = r;
        $("vez").textContent = "";
        if (noPalco) noPalco.r = Object.assign({}, noPalco.r, { total: r.total });
        if (sala) sala.enviar(estadoSala());
    });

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

    var mudarAba = F.abas($("modos"), function (n) { modo = n; $("erro").textContent = ""; $("caixaSep").hidden = n === "numeros";
        document.querySelectorAll("[data-modo]").forEach(function (e) { e.hidden = e.dataset.modo !== n; });
        salvar(); resumo(); previa(); });
    var barra = root.SorteioForca({ botoes: ["btnSortear", "btnGirar", "maquina"].map($), barras: Array.from(document.querySelectorAll(".st-forca")), vale: temForca, comecar: comecar, soltar: sortearAgora, mudou: mandarForca,
        parada: function () { return convidado ? "Força do giro" : "Segure ou clique rápido para dar força"; } });
    function mostrarBarra() { document.querySelectorAll(".st-forca").forEach(function (b) { b.hidden = !$("comForca").checked || !tipoPara(2); }); }
    $("comForca").addEventListener("input", mostrarBarra); $("anima").addEventListener("input", mostrarBarra); mostrarBarra();
    // repetir e tirar da lista não combinam
    $("repNomes").addEventListener("change", function () { if (this.checked) $("tirar").checked = false; salvar(); });
    $("tirar").addEventListener("change", function () { if (this.checked) $("repNomes").checked = false; contar(); salvar(); });
    $("qtdNomes").addEventListener("change", function () {
        var n = lista("txtNomes").length;
        if (n && inteiro("qtdNomes") > n) { this.value = n; salvar(); F.toast("A lista tem " + n + (n === 1 ? " item." : " itens.")); }
    });
    $("btnPular").addEventListener("click", function () { pular(); if (sala) sala.enviar({ t: "pula" }); });
    $("btnCopiar").addEventListener("click", function () { F.copiar(texto(ultimo)); });
    $("btnBaixar").addEventListener("click", function () { F.baixar("\ufeff" + texto(ultimo).replace(/\n/g, "\r\n"), "sorteio.txt"); });
    $("btnTela").addEventListener("click", function () { var p = $("palco"); if (document.fullscreenElement) document.exitFullscreen(); else if (p.requestFullscreen) p.requestFullscreen(); });
    $("btnLimparHist").addEventListener("click", function () { if (!confirm("Excluir todos os sorteios guardados?")) return; hist = []; F.gravar("sorteador-historico", hist); desenharHist(); });
    CAMPOS.forEach(function (c) { $(c).addEventListener("input", function () { $("sepOutro").hidden = $("sep").value !== "outro"; contar(); salvar(); if (["nomeSorteio", "auto", "autoSeg", "comForca", "tirar", "qtdNomes", "numQtd"].indexOf(c) < 0) previa(); }); });
    document.querySelectorAll("[data-limpar]").forEach(function (b) { b.addEventListener("click", function () { b.dataset.limpar.split(" ").forEach(function (i) { $(i).value = ""; }); contar(); salvar(); previa(); }); });
    mudarAba(["nomes", "numeros", "pares", "duplas", "equipes"].indexOf(est.modo) >= 0 ? est.modo : "nomes");
    contar(); desenharHist(); desenharSalas();

    // ------------------------------------------------------------ sala: organizador
    // Os convidados recebem o sorteio pronto (quem ganhou, força, ponto de parada) e repetem a mesma animação.
    var S = null, tLista = 0, tForca = 0, previo = null; // previo: a série atual até a rodada anterior
    function guardarSala() {
        F.gravar(GUARDA + S.cod, S);
        salas().slice(MAX_SALAS).forEach(function (s) { if (s.cod !== S.cod) localStorage.removeItem(GUARDA + s.cod); });
    }
    function registrar(q, nome, r) {
        var n = { q: q, nome: nome, t: r.titulo, x: texto(r).slice(0, 4000) };
        if (S.sorteios[0] && S.sorteios[0].q === q) { previo = S.sorteios[0]; S.sorteios[0] = n; } else { previo = null; S.sorteios.unshift(n); }
        S.sorteios = S.sorteios.slice(0, MAX_HIST); S.quando = q; guardarSala(); desenharSalas();
    }
    // Lista grande demais vai sem a animação; resultado grande demais vai só como texto.
    function pacote(r, tipo, forca, sobras, q, nome) {
        var c = r;
        if (r.base && JSON.stringify(r.base).length > 60000) { c = Object.assign({}, r, { base: null }); tipo = ""; }
        if (JSON.stringify(c).length > 150000) { c = { titulo: r.titulo, x: texto(r).slice(0, 60000) }; tipo = ""; }
        return { q: q, nome: nome, r: c, tipo: tipo, forca: forca, sobras: sobras };
    }
    function estadoSala() {
        var p = participam(), c = conjDe(p), n = c ? c.n : 0;
        if (p && p.l && JSON.stringify(p.l).length > 60000) p = null;
        return { t: "estado", nome: S.nome, n: n, lista: p, tipo: n ? tipoPara(n) : "", girando: rodando, palco: rodando ? null : noPalco,
            sorteios: rodando ? (previo ? [previo] : []).concat(S.sorteios.slice(1)) : S.sorteios }; // quem chega no meio do giro não vê o resultado antes
    }
    function avisarSala() { if (!sala) return; clearTimeout(tLista); tLista = setTimeout(function () { if (sala && !rodando) sala.enviar(estadoSala()); }, 400); }
    function mandarForca(f) { var t = Date.now(); if (!sala || (f && t - tForca < 90)) return; tForca = t; sala.enviar({ t: "forca", f: f }); }
    function linkSala() { return location.origin + location.pathname + "?sala=" + S.cod; }
    function desenharSala() {
        var q = root.qrcode(0, "M"); q.addData(linkSala()); q.make();
        $("salaQr").innerHTML = q.createSvgTag({ cellSize: 4, margin: 8, scalable: true });
        $("salaCod").textContent = $("telaCod").textContent = S.cod; $("salaLink").href = linkSala(); $("salaLink").textContent = linkSala().replace(/^https?:\/\//, "");
        history.replaceState(null, "", "?dono=" + S.cod); // recarregar volta para esta sala
    }
    function gente(n) { $("salaGente").textContent = $("telaGente").textContent = n + (n === 1 ? " pessoa assistindo" : " pessoas assistindo"); }
    async function abrirSala(s) {
        if (sala || convidado || $("btnSala").disabled) return;
        $("btnSala").disabled = true;
        try { await root.SorteioSala.carregar(); } catch (e) { F.toast(String(e)); return; } finally { $("btnSala").disabled = false; }
        var nova = !s;
        S = s || { cod: root.SorteioSala.codigo(), nome: "", quando: Date.now(), sorteios: [] };
        $("salaNome").value = S.nome; $("caixaSala").hidden = $("telaSala").hidden = false; $("salaIr").hidden = true;
        guardarSala(); desenharSala(); desenharSalas(); gente(0);
        sala = root.SorteioSala.abrir(S.cod, nova, {
            estado: estadoSala, gente: gente, status: function (t) { $("salaStatus").textContent = t; },
            trocar: function () { localStorage.removeItem(GUARDA + S.cod); S.cod = root.SorteioSala.codigo(); guardarSala(); desenharSala(); desenharSalas(); return S.cod; }
        });
        $("caixaSala").scrollIntoView({ block: "nearest" });
    }
    $("btnSala").addEventListener("click", function () { abrirSala(null); });
    $("salaNome").addEventListener("input", function () { S.nome = this.value.trim(); guardarSala(); desenharSalas(); avisarSala(); });
    $("btnSalaLink").addEventListener("click", function () { F.copiar(linkSala(), "Link copiado"); });
    $("btnSalaFechar").addEventListener("click", function () {
        if (rodando || !confirm("Fechar a sala para os convidados? Ela continua guardada em “Minhas salas”.")) return;
        sala.fechar(); sala = null; S = null; history.replaceState(null, "", location.pathname);
        $("caixaSala").hidden = $("telaSala").hidden = true; $("salaIr").hidden = false; desenharSalas();
    });

    // ------------------------------------------------------------ minhas salas
    function salas() {
        var l = [];
        for (var i = 0; i < localStorage.length; i++) { var k = localStorage.key(i); if (k.indexOf(GUARDA) === 0) { var s = F.ler(k, null); if (s && s.cod && Array.isArray(s.sorteios)) l.push(s); } }
        return l.sort(function (a, b) { return b.quando - a.quando; });
    }
    function sorteiosHtml(l) { return l.map(function (h) { return "<li><b>" + F.esc(h.nome || h.t) + "</b> <small>" + new Date(h.q).toLocaleString("pt-BR") + "</small><pre>" + F.esc(h.x) + "</pre></li>"; }).join(""); }
    function desenharSalas() {
        if (rodando) return;
        var l = salas(), aberta = {};
        document.querySelectorAll("#listaSalas details[open]").forEach(function (d) { aberta[d.dataset.cod] = 1; });
        $("caixaSalas").hidden = !l.length;
        $("listaSalas").innerHTML = l.map(function (s) {
            var n = s.sorteios.length, eu = S && S.cod === s.cod;
            return '<details data-cod="' + F.esc(s.cod) + '"' + (aberta[s.cod] ? " open" : "") + "><summary>" + F.esc(s.nome || "Sala " + s.cod) + " <small>" + F.esc(s.cod) + " · " + n + (n === 1 ? " sorteio" : " sorteios") + " · " + new Date(s.quando).toLocaleDateString("pt-BR") + (eu ? " · aberta agora" : "") + '</small></summary><ul class="st-saiu">' + (sorteiosHtml(s.sorteios) || "<li>Nenhum sorteio ainda.</li>") + "</ul>" +
                (eu ? "" : '<div class="barra"><button type="button" class="tb" data-reabre="' + F.esc(s.cod) + '">Abrir de novo</button><button type="button" class="tb" data-exclui="' + F.esc(s.cod) + '">Excluir</button></div>') + "</details>";
        }).join("");
    }
    $("listaSalas").addEventListener("click", function (e) {
        var b = e.target.closest("button"); if (!b) return;
        if (b.dataset.reabre) { if (sala) F.toast("Feche a sala atual antes de abrir outra."); else abrirSala(F.ler(GUARDA + b.dataset.reabre, null)); }
        else if (confirm("Excluir a sala " + b.dataset.exclui + " e os sorteios dela? Não dá para desfazer.")) { localStorage.removeItem(GUARDA + b.dataset.exclui); desenharSalas(); }
    });

    // ------------------------------------------------------------ sala: convidado
    // O que chega vem de outro aparelho: confere os tipos, e tudo o que é texto passa por F.esc.
    var pend = null, vista = "", fila = Promise.resolve(), ligacao = null;
    function txt(v, n) { return typeof v === "string" ? v.slice(0, n || 200) : ""; }
    function vetor(v) { return Array.isArray(v) ? v.slice(0, 20000).map(function (x) { return typeof x === "number" ? x : String(x).slice(0, 500); }) : null; }
    function faixa(v) { return Array.isArray(v) && Number.isSafeInteger(v[0]) && Number.isSafeInteger(v[1]) && v[1] >= v[0] ? [v[0], v[1]] : null; }
    function conferido(d) {
        var r = d && d.r; if (!r || typeof r !== "object" || !Number.isSafeInteger(d.q)) return null;
        var o = { titulo: txt(r.titulo), nome: txt(r.nome), x: txt(r.x, 60000), itens: vetor(r.itens), ordem: vetor(r.ordem), base: vetor(r.base), sobra: vetor(r.sobra), num: !!r.num, repete: !!r.repete, tira: !!r.tira, faixa: faixa(r.faixa), pausa: Math.max(0, Math.min(60, +r.pausa || 0)),
            pares: Array.isArray(r.pares) ? r.pares.slice(0, 20000).map(function (p) { return (vetor(p) || []).concat("", "").slice(0, 2); }) : null, grupos: Array.isArray(r.grupos) ? r.grupos.slice(0, 20000).map(function (g) { return vetor(g) || []; }) : null };
        if (!o.itens && !o.pares && !o.grupos && !o.x) return null;
        var n = o.base ? o.base.length : 0, s = [];
        if (o.itens) {
            if (!o.itens.length) return null;
            o.ordem = o.ordem && o.ordem.length ? o.ordem : o.itens;
            o.total = Math.max(o.ordem.length, Number.isSafeInteger(r.total) ? r.total : 0);
            n = (o.num ? o.faixa : o.base) ? conjRodada(o, o.ordem.length - 1).n : 0;
        }
        for (var i = 0; i < MAX_GIROS; i++) s.push(Math.max(0, Math.min(1, +(Array.isArray(d.sobras) && d.sobras[i]) || 0)));
        return { q: d.q, nome: txt(d.nome), r: o, sobras: s, forca: typeof d.forca === "number" ? Math.max(0, Math.min(1, d.forca)) : null, tipo: !n ? "" : tipoG(d.tipo, n) };
    }
    function tipoG(t, n) { return n > 0 && ["roleta", "globo", "lista"].indexOf(t) >= 0 ? n <= MAX_RODA ? t : "lista" : ""; }
    function chaveG(g) { return [g.q, g.r.ordem ? g.r.ordem.length : 0, g.r.total || 0].join(":"); }
    function receber(d) {
        if (d.t === "forca") { if (!rodando) barra.mostrar(+d.f || 0); }
        else if (d.t === "pula") { if (rodando) pular(); }
        else if (d.t === "giro") { var g = conferido(d); if (!g) return; pend = null; if (rodando) pular(); fila = fila.then(function () { return assistir(g); }); }
        else if (d.t === "estado") { if (rodando) pend = d; else fila = fila.then(function () { if (rodando) pend = d; else aplicar(d); }); }
    }
    async function assistir(g) {
        barra.zerar(); vista = ""; clearTimeout(tRoda); aRoda = null;
        document.querySelectorAll(".com-res").forEach(function (e) { e.hidden = true; });
        // sem animação neste aparelho, ou lista grande demais: o resultado vem quando o giro do organizador acabar
        if (!g.tipo || matchMedia("(prefers-reduced-motion:reduce)").matches) { M.limpar(); $("vez").textContent = ""; $("resultado").innerHTML = '<p class="st-vazio">Sorteando…</p>'; return; }
        $("resultado").innerHTML = ""; pulou = false; travar(true);
        try { await animar(g.r, g.tipo, g.forca, g.sobras); } catch (e) { M.limpar(); } finally { travar(false); }
        mostrar(g.r, g.nome, g.q, g.tipo); vista = chaveG(g);
        if (pend) { var d = pend; pend = null; aplicar(d); }
    }
    function aplicar(d) {
        barra.zerar();
        $("gNome").textContent = txt(d.nome, 80); $("gNome").hidden = !d.nome;
        var l = (Array.isArray(d.sorteios) ? d.sorteios : []).slice(0, MAX_HIST).filter(function (h) { return h && Number.isSafeInteger(h.q); }).map(function (h) { return { q: h.q, nome: txt(h.nome), t: txt(h.t), x: txt(h.x, 4000) }; });
        $("gSaiu").innerHTML = sorteiosHtml(l); $("gCaixaSaiu").hidden = !l.length;
        var g = conferido(d.palco);
        if (g) {
            if (chaveG(g) === vista) return;
            vista = chaveG(g); M.limpar();
            if (g.tipo && g.r.total) { var c = giros(g.r)[0]; $("palco").classList.toggle("varios", g.r.total > 1); M.girar(c.conj, c.i, g.tipo, 1, g.sobras[0], 1); M.pular(); }
            mostrar(g.r, g.nome, g.q, g.tipo); return;
        }
        vista = "";
        var p = d.lista, f = p && faixa(p.f), v = p && vetor(p.l), cj = f ? conjFaixa(f[0], f[1], []) : v ? conjLista(v) : null, n = Number.isSafeInteger(d.n) ? d.n : 0;
        mostrarPrevia(cj, cj && cj.n ? tipoG(d.tipo, cj.n) : "");
        $("vez").textContent = d.girando ? "Sorteio em andamento. O resultado já aparece aqui." : n ? n.toLocaleString("pt-BR") + (n === 1 ? " participante" : " participantes") + ". Espere o organizador sortear." : "Espere o organizador montar a lista.";
    }
    async function entrarSala(cod) {
        convidado = true; document.body.classList.add("convidado"); $("gCaixa").hidden = false; $("gCod").textContent = cod; $("maquina").title = "";
        document.querySelectorAll(".st-forca").forEach(function (b) { b.hidden = false; });
        mostrarPrevia(null); barra.zerar();
        function st(t, erro) { $("gStatus").textContent = t; $("gStatus").className = "aviso" + (erro ? " alerta" : ""); if (!t) document.body.classList.add("dentro"); }
        st("Entrando na sala…");
        try { await root.SorteioSala.carregar(); } catch (e) { st(String(e), true); return; }
        ligacao = root.SorteioSala.entrar(cod, { recebeu: receber, status: st });
    }
    $("formSala").addEventListener("submit", function (e) {
        e.preventDefault();
        var c = $("codigo").value.toUpperCase().replace(/[^A-Z0-9]/g, "");
        if (c.length !== 5) { F.toast("O código tem 5 letras ou números."); return; }
        history.replaceState(null, "", "?sala=" + c); entrarSala(c);
    });
    $("btnSair").addEventListener("click", function () { if (ligacao) ligacao.sair(); location.href = location.pathname; });

    var url = new URLSearchParams(location.search), dono = (url.get("dono") || "").toUpperCase(), cod = (url.get("sala") || dono).toUpperCase(), minha = /^[A-Z0-9]{5}$/.test(dono) && F.ler(GUARDA + dono, null);
    if (minha && Array.isArray(minha.sorteios)) abrirSala(minha);
    else if (/^[A-Z0-9]{5}$/.test(cod)) { if (dono) history.replaceState(null, "", "?sala=" + cod); entrarSala(cod); } // inclui quem recebeu o endereço do organizador
})(typeof window === "undefined" ? globalThis : window);
