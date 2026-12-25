/*
 * Nuvem de palavras em sala (PeerJS). O aparelho do organizador guarda tudo: recebe as palavras,
 * confere os limites e o tempo e manda o resultado. Quem participa só conversa com ele.
 *
 * Os participantes só recebem a nuvem quando a sala encerra; antes disso, só o organizador a tem.
 *
 * Mensagens: participante -> { t:"oi", pid }, { t:"pal", w } (w é o texto digitado; quem separa é o organizador)
 *                             e { t:"tira", w } (exclui uma palavra que a própria pessoa mandou)
 *            organizador  -> { t:"estado", … } e { t:"nao", m } (palavra recusada)
 * localStorage: "nuvem-sala-CODIGO" (cada sala do organizador, para rever e continuar) e
 *               "nuvem-pid" (identifica o aparelho do participante).
 */
(function () {
    "use strict";
    var F = window.Fer, $ = F.$, PREFIXO = "4devsbr-nuvem-", ALF = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789", MAXC = 45, MAX_GENTE = 200;
    var CORES = ["#7a1fa2", "#0b6fa4", "#b3261e", "#1b7a43", "#a34a00", "#303f9f", "#ad1457"];
    var FONTE = '"Segoe UI",Roboto,Helvetica,Arial,sans-serif';
    var BASE = window.nuvemLayout.BASE;
    var peer = null, S = null, conns = new Map();
    var ctx = document.createElement("canvas").getContext("2d");
    function medir(t, tam) { ctx.font = "700 " + tam + "px " + FONTE; return ctx.measureText(t).width; }

    function limpar(w) { return String(w).normalize("NFC").replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff]/g, " ").replace(/\s+/g, " ").trim().replace(/^[.,;:!?"'()\[\]]+|[.,;:!?"'()\[\]]+$/g, "").trim(); }
    // Texto digitado -> palavras. Espaço, vírgula e ponto e vírgula separam; de 2 a 3 palavras entre aspas contam como uma.
    function separar(txt) {
        var ok = [], erros = [];
        String(txt).replace(/["\u201c\u201d\u201e\u00ab\u00bb]([^"\u201c\u201d\u201e\u00ab\u00bb]*)["\u201c\u201d\u201e\u00ab\u00bb]|[^\s,;"\u201c\u201d\u201e\u00ab\u00bb]+/g, function (tudo, aspas) {
            var w = limpar(aspas === undefined ? tudo : aspas.replace(/[,;]/g, " "));
            if (!w) return "";
            if (aspas !== undefined && w.split(" ").length > 3) erros.push("“" + w.slice(0, 60) + "”: use no máximo 3 palavras entre aspas.");
            else ok.push(w);
            return "";
        });
        return { ok: ok, erros: erros };
    }
    function barra(el, resta, total) {
        var f = total > 0 ? Math.max(0, Math.min(1, resta / total)) : 0;
        el.hidden = !(total > 0);
        el.firstElementChild.style.transform = "scaleX(" + f.toFixed(4) + ")";
        el.classList.toggle("fim", f < 0.15);
        el.setAttribute("aria-valuenow", Math.round(f * 100));
    }
    function chave(w) { return F.semAcento(w).toLowerCase(); }
    function mostrar(q) { ["telaInicio", "telaSala", "telaEntrar"].forEach(function (i) { $(i).hidden = i !== q; }); document.body.classList.toggle("em-sala", q !== "telaInicio"); }
    function relogio(ms) { var s = Math.max(0, Math.ceil(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60); s %= 60; return (h ? h + ":" + (m < 10 ? "0" : "") : "") + m + ":" + (s < 10 ? "0" : "") + s; }

    // ------------------------------------------------------------ desenho da nuvem
    var tNuvem = 0, custo = 0;
    function desenharNuvem(el, pal, clicavel) {
        var chaveN = JSON.stringify([pal, el.clientWidth, el.clientHeight]);
        clearTimeout(tNuvem);
        if (el.dataset.feito === chaveN) return; // nada mudou (alguém entrou na sala, por exemplo)
        // nuvem grande chegando em rajada: junta as mudanças em vez de travar a tela
        if (custo > 60 && el.dataset.feito) { tNuvem = setTimeout(function () { custo = 0; desenharNuvem(el, pal, clicavel); }, custo * 2); return; }
        var ini = performance.now();
        el.dataset.feito = chaveN;
        var L = window.nuvemLayout(pal, FONTE, Math.max(0.8, Math.min(2.6, el.clientWidth / (el.clientHeight || 1))));
        // área mínima: com poucas palavras elas não ficam gigantes
        var mw = Math.max(L.w, 460), mh = Math.max(L.h, 260); L.x -= (mw - L.w) / 2; L.y -= (mh - L.h) / 2; L.w = mw; L.h = mh;
        el.innerHTML = pal.length ? '<svg viewBox="' + [L.x, L.y, L.w, L.h].map(function (v) { return v.toFixed(1); }).join(" ") + '" role="img" aria-label="Nuvem com ' + pal.length + ' palavras">' + L.itens.map(function (i) {
            return '<text transform="translate(' + i.x.toFixed(1) + " " + i.y.toFixed(1) + ")" + (i.vert ? " rotate(-90)" : "") + '" y="' + (BASE * i.tam).toFixed(1) + '" text-anchor="middle" font-size="' + i.tam + '" fill="' + CORES[i.cor] + '"' + (clicavel ? ' class="cl" data-w="' + F.esc(i.t) + '"' : "") + ">" + F.esc(i.t) + "<title>" + F.esc(i.t) + ": " + i.n + "</title></text>";
        }).join("") + "</svg>" : '<p class="nv-nada">As palavras aparecem aqui.</p>';
        custo = performance.now() - ini;
    }
    // imagem de 1600 x 900: título e palavras encaixadas; serve para o PNG e o SVG
    function arte(pal, titulo) {
        var L = window.nuvemLayout(pal, FONTE, 1.8), W = 1600, H = 900, topo = titulo ? 90 : 30, e = Math.min((W - 60) / L.w, (H - topo - 30) / L.h, 4);
        return { L: L, W: W, H: H, e: e, x: W / 2 - (L.x + L.w / 2) * e, y: topo + (H - topo - 30) / 2 - (L.y + L.h / 2) * e };
    }
    function png(pal, titulo, nome) {
        var a = arte(pal, titulo), c = document.createElement("canvas"), g = c.getContext("2d");
        c.width = a.W * 2; c.height = a.H * 2; g.scale(2, 2);
        g.fillStyle = "#fff"; g.fillRect(0, 0, a.W, a.H); g.textAlign = "center"; g.textBaseline = "middle";
        if (titulo) { g.fillStyle = "#3b1650"; g.font = "700 38px " + FONTE; g.fillText(titulo, a.W / 2, 50, a.W - 80); }
        g.textBaseline = "alphabetic"; g.translate(a.x, a.y); g.scale(a.e, a.e);
        a.L.itens.forEach(function (i) { g.save(); g.translate(i.x, i.y); if (i.vert) g.rotate(-Math.PI / 2); g.fillStyle = CORES[i.cor]; g.font = "700 " + i.tam + "px " + FONTE; g.fillText(i.t, 0, BASE * i.tam); g.restore(); });
        c.toBlob(function (b) { F.baixar(b, nome + ".png"); });
    }
    // SVG com fundo transparente. A largura de cada palavra vai gravada (textLength): noutro aparelho a fonte pode mudar, sem sobrepor.
    // Sem dominant-baseline, que Inkscape, Word e PowerPoint ignoram: a altura é acertada no y.
    function svg(pal, titulo, nome) {
        var a = arte(pal, titulo), v = function (x) { return String(+x.toFixed(2)); };
        function txt(t, tam, larg, extra) { return "<text " + extra + ' y="' + v(tam * BASE) + '" font-size="' + v(tam) + '" textLength="' + v(larg) + '" lengthAdjust="spacingAndGlyphs">' + F.esc(t) + "</text>\n"; }
        var s = '<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="' + a.W + '" height="' + a.H + '" viewBox="0 0 ' + a.W + " " + a.H + '" font-family="' + F.esc(FONTE.replace(/"/g, "'")) + '" font-weight="700" text-anchor="middle">\n';
        if (titulo) { var tt = Math.min(38, 38 * (a.W - 80) / medir(titulo, 38)); s += txt(titulo, tt, medir(titulo, tt), 'transform="translate(' + a.W / 2 + ' 50)" fill="#3b1650"'); }
        a.L.itens.forEach(function (i) { s += txt(i.t, i.tam * a.e, medir(i.t, i.tam) * a.e, 'transform="translate(' + v(a.x + i.x * a.e) + " " + v(a.y + i.y * a.e) + ")" + (i.vert ? " rotate(-90)" : "") + '" fill="' + CORES[i.cor] + '"'); });
        F.baixar(s + "</svg>\n", nome + ".svg", "image/svg+xml;charset=utf-8");
    }

    // ------------------------------------------------------------ organizador
    // S = { cod, pergunta, max, dur (min, 0 = sem limite), fase: espera|aberta|fim, fimEm, total (ms, para a barra), pal: { chave: { t, n } }, dono: { pid: [chaves] }, bloq: [chaves] }
    var GUARDA = "nuvem-sala-", MAX_SALAS = 50, avisouCheio = false;
    function lista(s) { var p = (s || S).pal; return Object.keys(p).map(function (k) { return [p[k].t, p[k].n]; }); }
    function gravar() { if (!F.gravar(GUARDA + S.cod, Object.assign({}, S, { em: Date.now() })) && !avisouCheio) { avisouCheio = true; F.toast("Este navegador não deixou guardar a sala. Baixe a imagem antes de sair."); } }
    function salas() { // da mais recente para a mais antiga
        var r = [];
        for (var i = 0; i < localStorage.length; i++) { var k = localStorage.key(i), s = k.indexOf(GUARDA) === 0 && F.ler(k, null); if (s && s.cod && s.pal) r.push(s); }
        return r.sort(function (a, b) { return b.em - a.em; });
    }
    function esquecer(cod) { try { localStorage.removeItem(GUARDA + cod); } catch (e) { /* sem acesso */ } }
    function desenharSalas() {
        var l = salas();
        l.splice(MAX_SALAS).forEach(function (s) { esquecer(s.cod); });
        $("minhasSalas").hidden = !l.length;
        $("listaSalas").innerHTML = l.map(function (s) {
            var n = Object.keys(s.pal).length, vale = s.fase === "aberta" && !(s.fimEm && Date.now() >= s.fimEm);
            return '<li><div><b>' + F.esc(s.pergunta) + "</b><small>" + s.cod + " · " + new Date(s.em).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }) + " · " + (vale ? "aberta" : s.fase === "espera" ? "não começou" : "encerrada") + " · " + n + (n === 1 ? " palavra" : " palavras") + '</small></div><button type="button" class="tb pri" data-abre="' + s.cod + '">Abrir</button><button type="button" class="tb" data-exclui="' + s.cod + '" aria-label="Excluir a sala ' + s.cod + '" title="Excluir">&times;</button></li>';
        }).join("");
    }
    function reabrir(cod) {
        var s = F.ler(GUARDA + cod, null); if (!s || !s.pal) return false;
        s.pal = Object.assign(Object.create(null), s.pal); s.dono = Object.assign(Object.create(null), s.dono); s.bloq = s.bloq || []; delete s.em;
        criar(s); return true;
    }
    function nomeArq() { return "nuvem-" + (F.semAcento(S.pergunta).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 50) || S.cod); }
    function gente() { var n = 0; conns.forEach(function (c) { if (c.pid && c.open) n++; }); return n; }

    function estadoPara(pid) {
        return { t: "estado", pergunta: S.pergunta, fase: S.fase, resta: S.fase === "aberta" && S.fimEm ? Math.max(0, S.fimEm - Date.now()) : null, total: S.total || 0, max: S.max, gente: gente(),
            minhas: (S.dono[pid] || []).filter(function (k) { return S.pal[k]; }).map(function (k) { return S.pal[k].t; }), nuvem: S.fase === "fim" ? lista() : null };
    }
    var tEnvio = 0;
    function espalhar() { // no máximo 2 envios por segundo, mesmo com muita gente digitando
        if (tEnvio) return;
        tEnvio = setTimeout(function () { tEnvio = 0; conns.forEach(function (c) { if (c.pid && c.open) mandar(c, estadoPara(c.pid)); }); }, 450);
    }
    function mandar(c, m) { try { c.send(m); } catch (e) { /* conexão caindo */ } }
    function mudou() { gravar(); desenharSala(); espalhar(); }

    function receber(pid, w) {
        w = limpar(w);
        if (S.fase === "aberta" && S.fimEm && Date.now() >= S.fimEm) encerrar();
        if (S.fase === "espera") return "O organizador ainda não abriu a sala.";
        if (S.fase !== "aberta") return "O tempo acabou.";
        if (!w) return "Digite uma palavra.";
        if (w.length > MAXC) return "Use no máximo " + MAXC + " letras.";
        var k = chave(w), d = Object.prototype.hasOwnProperty.call(S.dono, pid) ? S.dono[pid] : (S.dono[pid] = []);
        if (S.bloq.indexOf(k) >= 0) return "O organizador retirou essa palavra.";
        if (d.indexOf(k) >= 0) return "Você já mandou essa palavra.";
        if (S.max && d.length >= S.max) return "Você já mandou " + S.max + (S.max === 1 ? " palavra." : " palavras.");
        d.push(k);
        if (S.pal[k]) S.pal[k].n++; else S.pal[k] = { t: w, n: 1 };
        mudou();
        return "";
    }
    // recebe o texto inteiro; o que serve entra e o resto volta como aviso
    function receberTexto(pid, txt) {
        var r = separar(txt), erros = r.erros, fora = [];
        if (!r.ok.length && !erros.length) return "Digite uma palavra.";
        r.ok.slice(0, 50).forEach(function (w) {
            var e = receber(pid, w);
            if (!e) return;
            if (/^Você já mandou \d/.test(e)) fora.push(w); else if (erros.indexOf(e) < 0) erros.push(r.ok.length > 1 && /^(Você já|O organizador retirou|Use no)/.test(e) ? "“" + w + "”: " + e.charAt(0).toLowerCase() + e.slice(1) : e);
        });
        if (fora.length) erros.push("Não entrou, passou do limite de " + S.max + ": " + fora.slice(0, 8).join(", ") + (fora.length > 8 ? "…" : "") + ".");
        return erros.join(" ");
    }
    // a pessoa exclui uma palavra dela: some só a resposta dela, e a vaga volta
    function excluir(pid, w) {
        if (S.fase !== "aberta" || (S.fimEm && Date.now() >= S.fimEm)) return "O tempo acabou.";
        var k = chave(limpar(w)), d = Object.prototype.hasOwnProperty.call(S.dono, pid) ? S.dono[pid] : [], i = d.indexOf(k);
        if (i < 0) return "";
        d.splice(i, 1);
        if (S.pal[k] && --S.pal[k].n < 1) delete S.pal[k];
        mudou();
        return "";
    }
    // o organizador retira para todos; a vaga também volta para quem mandou
    function retirar(k) { if (!S.pal[k]) return; delete S.pal[k]; Object.keys(S.dono).forEach(function (p) { S.dono[p] = S.dono[p].filter(function (x) { return x !== k; }); }); if (S.bloq.indexOf(k) < 0) S.bloq.push(k); mudou(); }
    function encerrar() { if (S.fase !== "aberta") return; S.fase = "fim"; S.fimEm = 0; mudou(); }

    function ligar(nova, tent) {
        status("Conectando…");
        var p = peer = new Peer(PREFIXO + S.cod, { debug: 0 });
        p.on("open", function () { tent = 0; status(""); });
        p.on("connection", function (c) {
            c.on("data", function (d) {
                if (!d || typeof d !== "object" || !S) return;
                if (d.t === "oi" && !c.pid) {
                    var pid = "p" + String(d.pid || "").replace(/[^\w-]/g, "").slice(0, 40);
                    if (pid.length < 9) return;
                    if (!conns.has(pid) && conns.size >= MAX_GENTE) { mandar(c, { t: "nao", m: "A sala está cheia." }); return; }
                    var velha = conns.get(pid); c.pid = pid; conns.set(pid, c);
                    if (velha && velha !== c) velha.close();
                    mandar(c, estadoPara(pid)); desenharSala();
                } else if ((d.t === "pal" || d.t === "tira") && c.pid && typeof d.w === "string") {
                    var erro = d.t === "tira" ? excluir(c.pid, d.w.slice(0, 100)) : receberTexto(c.pid, d.w.slice(0, 400));
                    mandar(c, estadoPara(c.pid));
                    if (erro) mandar(c, { t: "nao", m: erro });
                }
            });
            function saiu() { if (c.pid && conns.get(c.pid) === c) { conns.delete(c.pid); if (S) desenharSala(); } }
            c.on("close", saiu); c.on("error", saiu);
        });
        p.on("disconnected", function () { if (peer !== p || p.destroyed) return; status("Sem conexão com o servidor. Tentando de novo…"); setTimeout(function () { if (peer === p && !p.destroyed && p.disconnected) p.reconnect(); }, 2500); });
        p.on("error", function (e) {
            if (peer !== p) return;
            if (e.type === "unavailable-id") {
                p.destroy();
                if (nova) { esquecer(S.cod); S.cod = codigo(); gravar(); desenharFixo(); ligar(true, 0); }
                else if (tent < 20) { status("Reabrindo a sala…"); setTimeout(function () { if (S && peer === p) ligar(false, tent + 1); }, 3000); }
                else status("Esta sala já está aberta em outra janela.");
            } else if (e.type === "browser-incompatible") status("Este navegador não permite criar salas. Use o Chrome, o Edge, o Firefox ou o Safari atualizado.");
        });
    }
    function status(m) { $("salaStatus").textContent = m; }
    function codigo() { var a = new Uint8Array(5); crypto.getRandomValues(a); return Array.prototype.map.call(a, function (x) { return ALF[x % 32]; }).join(""); }
    function link() { return location.origin + location.pathname + "?sala=" + S.cod; }

    // a tela da sala ocupa só o que sobra da janela
    function caber() { $("telaSala").style.setProperty("--alt", Math.max(430, window.innerHeight - $("telaSala").getBoundingClientRect().top - window.scrollY - 12) + "px"); }
    function desenharFixo() {
        history.replaceState(null, "", "?dono=" + S.cod); // recarregar volta para esta sala
        $("codSala").textContent = S.cod; $("linkSala").textContent = link().replace(/^https?:\/\//, ""); $("linkSala").href = link();
        var q = window.qrcode(0, "M"); q.addData(link()); q.make();
        $("qr").innerHTML = q.createSvgTag({ cellSize: 4, margin: 8, scalable: true });
    }
    function desenharSala() {
        var n = lista(), tot = n.reduce(function (s, x) { return s + x[1]; }, 0), g = gente();
        $("salaPergunta").textContent = S.pergunta;
        $("nums").textContent = g + (g === 1 ? " pessoa" : " pessoas") + " na sala · " + tot + (tot === 1 ? " resposta" : " respostas") + " · " + n.length + (n.length === 1 ? " palavra" : " palavras");
        $("btnAbrirSala").hidden = S.fase === "aberta"; $("btnAbrirSala").textContent = S.fase === "fim" ? "Reabrir a sala" : "▶ Começar";
        $("btnEncerrar").hidden = S.fase !== "aberta"; $("btnMais").hidden = S.fase !== "aberta" || !S.fimEm;
        ["btnSvg", "btnPng", "btnCsv", "btnZerar"].forEach(function (b) { $(b).disabled = !n.length; });
        desenharNuvem($("nuvem"), n, true);
        $("ranking").innerHTML = n.sort(function (a, b) { return b[1] - a[1] || a[0].localeCompare(b[0], "pt-BR"); }).slice(0, 200).map(function (x) { return "<li><span>" + F.esc(x[0]) + "</span><b>" + x[1] + '</b><button type="button" data-w="' + F.esc(x[0]) + '" aria-label="Retirar ' + F.esc(x[0]) + '" title="Retirar da nuvem">&times;</button></li>'; }).join("");
        tempo();
    }
    function tempo() {
        if (!S) return;
        if (S.fase === "aberta" && S.fimEm && Date.now() >= S.fimEm) { encerrar(); return; }
        var r = S.fimEm - Date.now();
        $("tempo").textContent = S.fase === "espera" ? (S.dur ? relogio(S.dur * 60000) : "Sem limite") : S.fase === "fim" ? "Encerrada" : S.fimEm ? relogio(r) : "Aberta";
        barra($("barraS"), S.fase === "aberta" ? r : S.fase === "espera" ? 1 : 0, S.fase === "espera" ? (S.dur ? 1 : 0) : S.total);
        $("tempo").className = "nv-tempo" + (S.fase === "aberta" ? (S.fimEm && r < 10000 ? " fim" : " on") : "");
    }

    function criar(estado) {
        S = estado; conns.clear();
        mostrar("telaSala"); window.scrollTo(0, 0); caber(); desenharFixo(); desenharSala(); gravar();
        if (!window.Peer) { status("Não foi possível carregar a conexão. Verifique a internet e recarregue a página."); return; }
        ligar(estado.nova, 0); delete S.nova;
        try { if (navigator.wakeLock) navigator.wakeLock.request("screen").catch(function () {}); } catch (e) { /* sem suporte */ }
    }
    $("formCriar").addEventListener("submit", function (e) {
        e.preventDefault();
        var d = Math.max(0, Math.min(1440, parseFloat($("dur").value === "outro" ? $("durOutro").value : $("dur").value) || 0));
        if ($("dur").value === "outro" && !d) { F.toast("Diga quantos minutos a sala fica aberta."); return; }
        criar({ nova: true, cod: codigo(), pergunta: limparPergunta($("pergunta").value), max: +$("maxPal").value, dur: d, fase: "espera", fimEm: 0, total: 0, pal: Object.create(null), dono: Object.create(null), bloq: [] });
    });
    function limparPergunta(s) { return s.replace(/\s+/g, " ").trim().slice(0, 140) || "Digite uma palavra"; }
    $("dur").addEventListener("change", function () { $("durOutro").hidden = this.value !== "outro"; });
    $("btnAbrirSala").addEventListener("click", function () { S.fase = "aberta"; S.total = S.dur * 60000; S.fimEm = S.dur ? Date.now() + S.total : 0; mudou(); });
    $("btnMais").addEventListener("click", function () { S.fimEm += 60000; S.total += 60000; mudou(); });
    $("btnEncerrar").addEventListener("click", encerrar);
    $("btnZerar").addEventListener("click", function () { if (confirm("Apagar todas as palavras e recomeçar com a mesma sala?")) { S.pal = Object.create(null); S.dono = Object.create(null); S.bloq = []; S.fase = "espera"; S.fimEm = 0; mudou(); } });
    $("btnFechar").addEventListener("click", function () {
        if (!confirm("Fechar a sala para os participantes? Ela continua guardada em “Minhas salas”.")) return;
        if (S.fase === "aberta") { S.fase = "fim"; S.fimEm = 0; }
        gravar();
        conns.forEach(function (c) { if (c.pid) mandar(c, estadoPara(c.pid)); mandar(c, { t: "tchau" }); });
        var p = peer; peer = null; S = null; history.replaceState(null, "", location.pathname);
        setTimeout(function () { if (p) p.destroy(); }, 500);
        mostrar("telaInicio"); desenharSalas();
    });
    $("btnPng").addEventListener("click", function () { png(lista(), S.pergunta, nomeArq()); });
    $("btnSvg").addEventListener("click", function () { svg(lista(), S.pergunta, nomeArq()); });
    $("listaSalas").addEventListener("click", function (e) {
        var a = e.target.closest("[data-abre]"), x = e.target.closest("[data-exclui]");
        if (a) reabrir(a.dataset.abre);
        else if (x && confirm("Excluir a sala " + x.dataset.exclui + " e as palavras dela? Não dá para desfazer.")) { esquecer(x.dataset.exclui); desenharSalas(); }
    });
    $("btnCsv").addEventListener("click", function () { F.baixar("\ufeffPalavra;Quantidade\r\n" + lista().sort(function (a, b) { return b[1] - a[1]; }).map(function (x) { return '"' + x[0].replace(/"/g, '""') + '";' + x[1]; }).join("\r\n") + "\r\n", nomeArq() + ".csv", "text/csv;charset=utf-8"); });
    $("btnLink").addEventListener("click", function () { F.copiar(link(), "Link copiado"); });
    $("btnTela").addEventListener("click", function () { var p = $("telaSala"); if (document.fullscreenElement) document.exitFullscreen(); else if (p.requestFullscreen) p.requestFullscreen(); });
    $("ranking").addEventListener("click", function (e) { var b = e.target.closest("[data-w]"); if (b) retirar(chave(b.dataset.w)); });
    $("nuvem").addEventListener("click", function (e) { var b = e.target.closest("[data-w]"); if (b && confirm("Retirar “" + b.dataset.w + "” da nuvem?")) retirar(chave(b.dataset.w)); });
    // o organizador também pode colocar palavras (sem limite por pessoa)
    $("formOrg").addEventListener("submit", function (e) {
        e.preventDefault();
        var m = S.max; S.max = 0; var erro = receberTexto("org", $("palOrg").value); S.max = m;
        gravar();
        if (erro) F.toast(erro); else $("palOrg").value = "";
    });

    // ------------------------------------------------------------ participante
    var host = null, G = null, codG = "", limite = 0, tVolta = 0, pid = "", avisoAte = 0, minhasH = "", fechouAjuda = false;
    function entrar(c) {
        codG = c; mostrar("telaEntrar"); $("codEntrou").textContent = c; $("formPal").hidden = true; msg("Entrando na sala…");
        if (!window.Peer) { msg("Não foi possível carregar a conexão. Verifique a internet e recarregue a página.", true); return; }
        pid = F.ler("nuvem-pid", ""); if (!pid) { var a = new Uint8Array(12); crypto.getRandomValues(a); pid = Array.prototype.map.call(a, function (x) { return ALF[x % 32]; }).join(""); F.gravar("nuvem-pid", pid); }
        var p = peer = new Peer({ debug: 0 });
        p.on("open", conectar);
        p.on("disconnected", function () { setTimeout(function () { if (peer === p && !p.destroyed && p.disconnected) p.reconnect(); }, 2500); });
        p.on("error", function (e) {
            if (e.type === "peer-unavailable") { msg(G ? "O organizador está fora do ar. Tentando de novo…" : "Sala não encontrada. Confira o código ou espere o organizador abrir a página.", true); voltar(); }
            else if (e.type === "browser-incompatible") msg("Este navegador não permite entrar em salas.", true);
            else if (/network|server|socket/.test(e.type)) msg("Sem conexão. Verifique a internet.", true);
        });
    }
    function voltar() { clearTimeout(tVolta); tVolta = setTimeout(function () { if (codG && !(host && host.open)) conectar(); }, 4000); }
    function conectar() {
        if (!codG || !peer || peer.destroyed || (host && host.open)) return;
        if (peer.disconnected) { voltar(); return; }
        var c = peer.connect(PREFIXO + codG, { reliable: true });
        if (!c) { voltar(); return; }
        host = c;
        c.on("open", function () { c.send({ t: "oi", pid: pid }); });
        c.on("data", function (d) {
            if (host !== c || !d) return;
            if (d.t === "estado") { G = d; limite = typeof d.resta === "number" ? Date.now() + d.resta : 0; desenharG(); }
            else if (d.t === "nao") { avisoAte = Date.now() + 6000; msg(String(d.m), true); setTimeout(function () { if (G && codG && Date.now() >= avisoAte) desenharG(); }, 6050); }
            else if (d.t === "tchau") { codG = ""; $("formPal").hidden = true; msg("O organizador fechou a sala. Obrigado por participar!"); }
        });
        c.on("close", function () { if (host === c && codG) { msg("Conexão perdida. Tentando de novo…", true); voltar(); } });
        c.on("error", function () {});
        voltar(); // se não abrir em 4 s, tenta outra vez
    }
    function msg(t, erro) { $("msgG").textContent = t; $("msgG").className = "aviso" + (erro ? " alerta" : ""); }
    function desenharG() {
        var m = Array.isArray(G.minhas) ? G.minhas : [], falta = G.max ? G.max - m.length : Infinity, pode = G.fase === "aberta" && falta > 0;
        $("pergG").textContent = String(G.pergunta || "");
        $("formPal").hidden = !pode;
        if (Date.now() >= avisoAte || G.fase !== "aberta") msg(G.fase === "espera" ? "Você entrou! Espere o organizador começar." : G.fase === "fim" ? "Tempo encerrado. Veja como ficou a nuvem!" : falta <= 0 ? "Pronto, você já mandou todas as suas palavras. ✔ A nuvem aparece aqui quando o tempo acabar." : falta === Infinity ? "A nuvem aparece aqui quando o tempo acabar." : falta === 1 ? "Você pode mandar mais 1 palavra. A nuvem aparece quando o tempo acabar." : "Você pode mandar " + (m.length ? "mais " : "") + falta + " palavras. A nuvem aparece quando o tempo acabar.");
        var h = m.map(function (w) { return "<li><span>" + F.esc(w) + "</span>" + (G.fase === "aberta" ? '<button type="button" data-w="' + F.esc(w) + '" aria-label="Excluir ' + F.esc(w) + '" title="Excluir">&times;</button>' : "") + "</li>"; }).join("");
        if (h !== minhasH) $("minhas").innerHTML = minhasH = h; // só quando muda: redesenhar no meio do toque perderia o clique
        $("regraMax").textContent = G.max ? (G.max === 1 ? "Você pode mandar 1 palavra." : "Você pode mandar até " + G.max + " palavras.") : "Mande quantas palavras quiser.";
        $("ajudaG").hidden = G.fase === "fim";
        if (m.length && !fechouAjuda) { fechouAjuda = true; $("ajudaG").open = false; } // já aprendeu; reabre com um toque
        $("nuvemG").hidden = !Array.isArray(G.nuvem);
        if (Array.isArray(G.nuvem)) desenharNuvem($("nuvemG"), G.nuvem.filter(function (x) { return Array.isArray(x) && typeof x[0] === "string" && x[1] > 0; }).map(function (x) { return [x[0].slice(0, MAXC), +x[1]]; }), false);
        tempoG();
    }
    function tempoG() { if (!G) return; var a = G.fase === "aberta" && limite; $("tempoG").textContent = a ? relogio(limite - Date.now()) : ""; barra($("barraG"), a ? limite - Date.now() : 0, a ? +G.total || 0 : 0); }
    $("formPal").addEventListener("submit", function (e) {
        e.preventDefault();
        var w = $("palavra").value.trim();
        if (!w) return;
        avisoAte = 0;
        if (!host || !host.open) { msg("Sem conexão com a sala. Tentando de novo…", true); voltar(); return; }
        host.send({ t: "pal", w: w }); $("palavra").value = ""; $("palavra").focus();
    });
    $("minhas").addEventListener("click", function (e) {
        var b = e.target.closest("[data-w]"); if (!b) return;
        avisoAte = 0;
        if (!host || !host.open) { msg("Sem conexão com a sala. Tentando de novo…", true); voltar(); return; }
        host.send({ t: "tira", w: b.dataset.w });
    });
    $("formEntrar").addEventListener("submit", function (e) {
        e.preventDefault();
        var c = $("codigo").value.toUpperCase().replace(/[^A-Z0-9]/g, "");
        if (c.length !== 5) { F.toast("O código tem 5 letras ou números."); return; }
        history.replaceState(null, "", "?sala=" + c); entrar(c);
    });
    $("btnSair").addEventListener("click", function () { codG = ""; if (peer) peer.destroy(); peer = host = G = null; history.replaceState(null, "", location.pathname); mostrar("telaInicio"); desenharSalas(); });

    // ------------------------------------------------------------ início
    setInterval(function () { if (S) tempo(); else tempoG(); }, 250);
    var tr = 0;
    window.addEventListener("resize", function () { clearTimeout(tr); tr = setTimeout(function () { if (S) { caber(); desenharSala(); } else if (G) desenharG(); }, 200); });
    var antiga = F.ler("nuvem-sala", null); // versão anterior guardava uma sala só
    if (antiga && antiga.cod && antiga.pal) { F.gravar(GUARDA + antiga.cod, antiga); localStorage.removeItem("nuvem-sala"); }
    var url = new URLSearchParams(location.search), dono = url.get("dono"), param = url.get("sala") || dono;
    if (dono && reabrir(dono)) { /* sala deste navegador */ }
    else if (param && /^[A-Z0-9]{5}$/i.test(param)) { // inclui quem recebeu o endereço do organizador
        param = param.toUpperCase(); $("codigo").value = param; if (dono) history.replaceState(null, "", "?sala=" + param);
        entrar(param);
    } else { mostrar("telaInicio"); desenharSalas(); }
})();
