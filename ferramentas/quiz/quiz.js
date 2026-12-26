/*
 * Quiz ao vivo: editor, tela do anfitrião e tela do convidado. As contas ficam em regras.js e a conexão em sala.js.
 *
 * O aparelho do anfitrião guarda tudo, marca o tempo e corrige. O convidado só recebe a resposta certa
 * depois que a pergunta fecha (ou no fim, no ritmo livre).
 *
 * Mensagens: convidado -> { t:"oi", id, nome, cara }, { t:"resp", i, r } e { t:"entrega" }
 *            anfitrião -> { t:"estado", … } (veja estadoPara), { t:"nao", m }, { t:"fora", m } e { t:"tchau" }
 * localStorage: "quiz-q-ID" (cada quiz), "quiz-sala-CODIGO" (cada sala, com o resultado), "quiz-eu" (nome e carinha) e "quiz-id".
 */
(function () {
    "use strict";
    var F = window.Fer, $ = F.$, R = window.QuizRegras, SL = window.QuizSala, esc = F.esc;
    var CARAS = ["😀", "😎", "🤓", "🥳", "🤠", "😇", "🤖", "👽", "👻", "🐶", "🐱", "🦊", "🐼", "🐸", "🦁", "🐵", "🐧", "🦉", "🦄", "🐙", "🐢", "🐝", "🌻", "🍕"];
    var GQ = "quiz-q-", GS = "quiz-sala-", MAX_SALAS = 30;
    var TIPOS = { uma: "Uma certa", varias: "Mais de uma certa", sn: "Sim ou não" };
    var TEMPOS = [10, 15, 20, 30, 45, 60, 90, 120, 180, 300, 0], PONTOS = [0, 50, 100, 150, 200, 300, 500];

    function mostrar(q) { ["telaInicio", "telaEditor", "telaSala", "telaConvidado"].forEach(function (i) { $(i).hidden = i !== q; }); document.body.classList.toggle("em-sala", q !== "telaInicio"); window.scrollTo(0, 0); }
    function relogio(ms) { var s = Math.max(0, Math.ceil(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60); s %= 60; return (h ? h + ":" + (m < 10 ? "0" : "") : "") + m + ":" + (s < 10 ? "0" : "") + s; }
    function plural(n, um, varios) { return n + " " + (n === 1 ? um : varios); }
    function letra(i) { return String.fromCharCode(65 + i); }
    function quando(ms) { return new Date(ms).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }); }
    function medalha(pos) { return ["🥇", "🥈", "🥉"][pos - 1] || pos + "º"; }
    function por(el, html) { if (el.dataset.h !== html) { el.dataset.h = html; el.innerHTML = html; } } // só quando muda: redesenhar no meio do toque perderia o clique
    function barra(el, resta, total) {
        var f = total > 0 ? Math.max(0, Math.min(1, resta / total)) : 0;
        el.hidden = !(total > 0); el.firstElementChild.style.transform = "scaleX(" + f.toFixed(4) + ")"; el.classList.toggle("fim", f < 0.2);
    }
    function guardados(pref) {
        var r = [];
        try { for (var i = 0; i < localStorage.length; i++) { var k = localStorage.key(i), v = k.indexOf(pref) === 0 && F.ler(k, null); if (v) r.push(v); } } catch (e) { /* sem acesso */ }
        return r.sort(function (a, b) { return (b.em || 0) - (a.em || 0); });
    }
    function esquecer(k) { try { localStorage.removeItem(k); } catch (e) { /* sem acesso */ } }
    function nomeArq(t) { return "quiz-" + (F.semAcento(t || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 50) || "sem-titulo"); }
    function url(q) { history.replaceState(null, "", location.pathname + (q || "")); }

    // ------------------------------------------------------------ início
    function inicio() {
        url(); mostrar("telaInicio"); $("erroArq").textContent = "";
        var qs = guardados(GQ), ss = guardados(GS).filter(function (s) { return s.cod && s.part && s.quiz; });
        ss.splice(MAX_SALAS).forEach(function (s) { esquecer(GS + s.cod); });
        $("meusQuizzes").hidden = !qs.length; $("minhasSalas").hidden = !ss.length;
        $("listaQuizzes").innerHTML = qs.map(function (q) {
            return '<li data-id="' + esc(q.id) + '"><div><b>' + esc(q.titulo || "Sem título") + "</b><small>" + plural(q.perguntas.length, "pergunta", "perguntas") + " · " + quando(q.em) + '</small></div><button type="button" class="tb pri" data-f="sala">Abrir sala</button><button type="button" class="tb" data-f="editar">Editar</button><button type="button" class="tb" data-f="copiar">Duplicar</button><button type="button" class="tb" data-f="excluir" aria-label="Excluir ' + esc(q.titulo) + '" title="Excluir">&times;</button></li>';
        }).join("");
        $("listaSalas").innerHTML = ss.map(function (s) {
            return '<li data-cod="' + esc(s.cod) + '"><div><b>' + esc(s.quiz.titulo || "Quiz") + "</b><small>" + esc(s.cod) + " · " + quando(s.em) + " · " + (s.fase === "fim" ? "terminou" : s.fase === "espera" ? "não começou" : "em andamento") + " · " + plural(Object.keys(s.part).length, "convidado", "convidados") + '</small></div><button type="button" class="tb" data-f="abrir">' + (s.fase === "fim" ? "Ver resultado" : "Continuar") + '</button><button type="button" class="tb" data-f="excluir" aria-label="Excluir a sala ' + esc(s.cod) + '" title="Excluir">&times;</button></li>';
        }).join("");
    }
    $("listaQuizzes").addEventListener("click", function (e) {
        var b = e.target.closest("[data-f]"); if (!b) return;
        var id = b.closest("li").dataset.id, q = F.ler(GQ + id, null), f = b.dataset.f;
        if (f === "excluir") { if (confirm("Excluir o quiz “" + (q.titulo || "Sem título") + "”? Não dá para desfazer.")) { esquecer(GQ + id); inicio(); } }
        else if (f === "copiar") { var c = R.conferir(q); c.titulo = R.linha(c.titulo + " (cópia)", 100); editar(c); }
        else { editar(q); if (f === "sala") abrirSala(); }
    });
    $("listaSalas").addEventListener("click", function (e) {
        var b = e.target.closest("[data-f]"); if (!b) return;
        var cod = b.closest("li").dataset.cod;
        if (b.dataset.f === "abrir") reabrir(cod);
        else if (confirm("Excluir a sala " + cod + " e o resultado dela? Não dá para desfazer.")) { esquecer(GS + cod); inicio(); }
    });
    $("btnNovo").addEventListener("click", function () { var q = R.conferir({ perguntas: [R.novaPergunta("uma")] }); editar(q); $("qTitulo").focus(); });
    $("btnImportar").addEventListener("click", function () { $("arquivo").click(); });
    $("arquivo").addEventListener("change", function () {
        var a = this.files[0]; this.value = ""; if (!a) return;
        $("erroArq").textContent = "";
        F.lerTexto(a).then(function (t) {
            var q;
            if (/^\s*[{[]\s*"/.test(t.texto)) { // baixado do editor
                try { q = R.conferir(JSON.parse(t.texto)); } catch (e) { q = null; }
                if (!q || !q.perguntas.length) throw new Error("Este arquivo não é um quiz baixado daqui.");
            } else q = R.deTexto(t.texto);
            editar(q); F.toast(plural(q.perguntas.length, "pergunta aberta", "perguntas abertas"));
        }).catch(function (e) { $("erroArq").textContent = e.message; });
    });

    $("btnModelo").addEventListener("click", function () { F.baixar("\ufeff" + $("modelo").textContent.trim().replace(/\n/g, "\r\n") + "\r\n", "modelo-quiz.txt"); });
    $("btnCopiaModelo").addEventListener("click", function () { F.copiar($("modelo").textContent.trim(), "Modelo copiado"); });

    // ------------------------------------------------------------ editor
    var Q = null, avisou = false;
    function gravarQ() { Q.em = Date.now(); if (!F.gravar(GQ + Q.id, Q) && !avisou) { avisou = true; F.toast("Este navegador não deixou guardar o quiz. Baixe o arquivo antes de sair."); } }
    function editar(q) {
        var id = q.id || SL.codigo(8); Q = R.conferir(q); Q.id = id; gravarQ();
        mostrar("telaEditor"); url("?quiz=" + id);
        $("qTitulo").value = Q.titulo; $("qTrocar").checked = Q.trocar; $("qRapidez").checked = Q.rapidez; $("qTotal").value = String(Q.total);
        if (!$("qTotal").value) { $("qTotal").add(new Option(Q.total + " minutos", Q.total)); $("qTotal").value = String(Q.total); }
        document.querySelector('[name=ritmo][value="' + Q.ritmo + '"]').checked = true;
        $("faltas").textContent = ""; opcoes(); desenharEditor();
    }
    function opcoes() { var l = Q.ritmo === "livre"; $("cTotal").hidden = !l; $("cRapidez").hidden = l; document.body.classList.toggle("ritmo-livre", l); }
    function escolha(lista, v, nome) { if (lista.indexOf(v) < 0) lista = lista.concat(v); return lista.map(function (x) { return '<option value="' + x + '"' + (x === v ? " selected" : "") + ">" + nome(x) + "</option>"; }).join(""); }
    function cartao(p, i) {
        var n = i + 1, tipoMarca = p.tipo === "varias" ? "checkbox" : "radio", par = R.PARES.map(function (x) { return x[0]; }).indexOf(p.alts[0]);
        return '<li class="caixa qz-perg" data-i="' + i + '"><div class="qz-cab"><b>' + n + '</b><input type="text" data-c="texto" maxlength="300" placeholder="Escreva a pergunta" aria-label="Pergunta ' + n + '" value="' + esc(p.texto) + '"></div>' +
            '<ul class="qz-alts">' + p.alts.map(function (a, j) {
                return '<li><label title="Marcar como certa"><input type="' + tipoMarca + '" name="certa' + i + '" data-c="certa" data-j="' + j + '"' + (p.certas.indexOf(j) >= 0 ? " checked" : "") + ' aria-label="A alternativa ' + letra(j) + ' é certa"></label>' +
                    (p.tipo === "sn" ? "<span>" + esc(a) + "</span>" : '<input type="text" data-c="alt" data-j="' + j + '" maxlength="120" placeholder="Alternativa ' + letra(j) + '" aria-label="Alternativa ' + letra(j) + '" value="' + esc(a) + '">') + "</li>";
            }).join("") + '</ul><div class="barra qz-op"><label class="campo">Tipo<select data-c="tipo">' + escolha(Object.keys(TIPOS), p.tipo, function (t) { return TIPOS[t]; }) + "</select></label>" +
            (p.tipo === "sn" ? '<label class="campo">Opções<select data-c="par">' + escolha([0, 1, 2], Math.max(0, par), function (x) { return R.PARES[x].join(" / "); }) + "</select></label>"
                : '<label class="campo">Alternativas<select data-c="qtd">' + escolha([2, 3, 4, 5, 6], p.alts.length, String) + "</select></label>") +
            '<label class="campo so-junto">Tempo<select data-c="tempo">' + escolha(TEMPOS, p.tempo, function (t) { return !t ? "Sem limite" : t < 60 ? t + " s" : t % 60 ? relogio(t * 1000) : t / 60 + " min"; }) + '</select></label><label class="campo">Pontos<select data-c="pontos">' + escolha(PONTOS, p.pontos, String) + "</select></label>" +
            '<span class="fim"><button type="button" class="tb" data-f="sobe"' + (i ? "" : " disabled") + ' aria-label="Subir a pergunta ' + n + '" title="Subir">↑</button> <button type="button" class="tb" data-f="desce"' + (n < Q.perguntas.length ? "" : " disabled") + ' aria-label="Descer a pergunta ' + n + '" title="Descer">↓</button> <button type="button" class="tb" data-f="nova" title="Incluir uma pergunta logo abaixo">+ Nova pergunta</button> <button type="button" class="tb" data-f="copia">Duplicar</button> <button type="button" class="tb" data-f="tira">Excluir</button></span></div></li>';
    }
    function desenharEditor() {
        $("perguntas").innerHTML = Q.perguntas.map(cartao).join("");
        $("qConta").textContent = plural(Q.perguntas.length, "pergunta", "perguntas") + " · " + Q.perguntas.reduce(function (s, p) { return s + p.pontos; }, 0) + " pontos";
    }
    $("telaEditor").addEventListener("input", function (e) {
        var el = e.target, c = el.dataset.c, li = el.closest(".qz-perg");
        if (el.id === "qTitulo") Q.titulo = el.value;
        else if (el.id === "qTrocar") Q.trocar = el.checked;
        else if (el.id === "qRapidez") Q.rapidez = el.checked;
        else if (el.id === "qTotal") Q.total = +el.value;
        else if (el.name === "ritmo") { Q.ritmo = el.value; opcoes(); }
        else if (li && c) {
            var i = +li.dataset.i, p = Q.perguntas[i], j = +el.dataset.j, redesenha = false;
            if (c === "texto") p.texto = el.value;
            else if (c === "alt") p.alts[j] = el.value;
            else if (c === "certa") { if (p.tipo === "varias") p.certas = p.certas.filter(function (x) { return x !== j; }).concat(el.checked ? j : []).sort(); else p.certas = [j]; }
            else if (c === "tempo" || c === "pontos") { p[c] = +el.value; redesenha = c === "pontos"; }
            else if (c === "par") { p.alts = R.PARES[+el.value].slice(); redesenha = true; }
            else if (c === "qtd") {
                var n = +el.value; while (p.alts.length < n) p.alts.push("");
                p.alts.length = n; p.certas = p.certas.filter(function (x) { return x < n; }); redesenha = true;
            } else if (c === "tipo") {
                if (el.value === "sn" || p.tipo === "sn") { p.alts = R.novaPergunta(el.value).alts; p.certas = []; }
                p.tipo = el.value; if (p.tipo !== "varias") p.certas = p.certas.slice(0, 1); redesenha = true;
            }
            if (redesenha) { desenharEditor(); var volta = document.querySelector('.qz-perg[data-i="' + i + '"] [data-c="' + c + '"]'); if (volta) volta.focus(); }
        } else return;
        $("faltas").textContent = ""; gravarQ();
    });
    $("perguntas").addEventListener("click", function (e) {
        var b = e.target.closest("[data-f]"); if (!b) return;
        var i = +b.closest(".qz-perg").dataset.i, l = Q.perguntas, f = b.dataset.f, p = l[i];
        if (f === "nova") { incluir("uma", i + 1); return; }
        if (f === "tira") { if ((p.texto || p.alts.join("") && p.tipo !== "sn") && !confirm("Excluir a pergunta " + (i + 1) + "?")) return; l.splice(i, 1); }
        else if (f === "copia") { if (l.length >= R.MAX_PERG) return; l.splice(i + 1, 0, JSON.parse(JSON.stringify(p))); }
        else { l.splice(i, 1); l.splice(f === "sobe" ? i - 1 : i + 1, 0, p); }
        $("faltas").textContent = ""; gravarQ(); desenharEditor();
    });
    // pergunta nova, na posição k: repete a quantidade de alternativas, o tempo e os pontos da anterior
    function incluir(tipo, k) {
        if (Q.perguntas.length >= R.MAX_PERG) { F.toast("O limite é de " + R.MAX_PERG + " perguntas."); return; }
        var u = Q.perguntas[k - 1], a = Q.perguntas.slice(0, k).filter(function (p) { return p.tipo !== "sn"; }).pop(), p = R.novaPergunta(tipo, a && a.alts.length);
        if (u) { p.tempo = u.tempo; p.pontos = u.pontos; }
        Q.perguntas.splice(k, 0, p); $("faltas").textContent = ""; gravarQ(); desenharEditor();
        var el = $("perguntas").children[k]; el.querySelector("[data-c=texto]").focus(); el.scrollIntoView({ block: "center" });
    }
    $("incluir").addEventListener("click", function (e) { var b = e.target.closest("[data-novo]"); if (b) incluir(b.dataset.novo, Q.perguntas.length); });
    $("btnInicio").addEventListener("click", inicio);
    $("btnBaixar").addEventListener("click", function () { var q = R.conferir(Q); F.baixar(JSON.stringify(q, null, 2), nomeArq(q.titulo) + ".json", "application/json"); });
    $("btnSala").addEventListener("click", abrirSala);

    // ------------------------------------------------------------ anfitrião
    // S = { cod, quiz, fase, atual, iniEm, fimEm (0 = sem limite), dur (ms, para a barra), part: { id: { nome, cara, ini, resp, entregou } }, fora: [id] }
    var S = null, sala = null, TOLERA = 500; // ms a mais para a resposta que saiu no último segundo
    function gravarS() { F.gravar(GS + S.cod, Object.assign({}, S, { em: Date.now() })); }
    function abrirSala() {
        var f = R.faltas(Q);
        if (f.length) {
            $("faltas").innerHTML = f.slice(0, 5).map(function (x) { return esc(x.i < 0 ? x.m : "Pergunta " + (x.i + 1) + ": " + x.m); }).join("<br>") + (f.length > 5 ? "<br>E mais " + (f.length - 5) + "." : "");
            var el = document.querySelector('.qz-perg[data-i="' + f[0].i + '"]'); if (el) el.scrollIntoView({ block: "center" });
            return;
        }
        ligarSala({ cod: SL.codigo(), quiz: R.conferir(Q), fase: "espera", atual: 0, iniEm: 0, fimEm: 0, dur: 0, part: {}, fora: [] }, true);
    }
    function reabrir(cod) {
        var s = F.ler(GS + cod, null), q = s && R.conferir(s.quiz); if (!q || !s.part) return false;
        s.quiz = q; ligarSala(s, false); return true;
    }
    function ligarSala(s, nova) {
        S = s; gravarS(); mostrar("telaSala"); desenharFixo(); desenharSala();
        if (!window.Peer) { status("Não foi possível carregar a conexão. Verifique a internet e recarregue a página."); return; }
        sala = SL.abrir(S.cod, nova, {
            status: status, trocar: function () { esquecer(GS + S.cod); S.cod = SL.codigo(); gravarS(); desenharFixo(); return S.cod; },
            entrou: entrou, recebeu: recebeu, saiu: desenharSala
        });
    }
    function status(m) { $("salaStatus").textContent = m; }
    function link() { return location.origin + location.pathname + "?sala=" + S.cod; }
    function desenharFixo() {
        url("?dono=" + S.cod); // recarregar volta para esta sala
        $("codSala").textContent = S.cod; $("linkSala").textContent = link().replace(/^https?:\/\//, ""); $("linkSala").href = link();
        var q = window.qrcode(0, "M"); q.addData(link()); q.make(); $("qr").innerHTML = q.createSvgTag({ cellSize: 4, margin: 8, scalable: true });
    }
    function on(id) { return !!sala && sala.ligado(id); }
    function entrou(id, d) {
        if (S.fora.indexOf(id) >= 0) return "O anfitrião retirou você desta sala.";
        var p = Object.prototype.hasOwnProperty.call(S.part, id) ? S.part[id] : null;
        if (p && S.fase !== "espera") return ""; // voltou: continua como estava
        if (!p && S.fase === "fim") return "Este quiz já terminou.";
        var base = R.linha(d.nome, 20) || "Convidado", nome = base, n = 2;
        function usado(x) { return Object.keys(S.part).some(function (k) { return k !== id && S.part[k].nome.toLowerCase() === x.toLowerCase(); }); }
        while (usado(nome)) nome = base + " " + n++;
        S.part[id] = { nome: nome, cara: CARAS.indexOf(d.cara) >= 0 ? d.cara : CARAS[0], ini: Date.now(), resp: {}, entregou: false };
        gravarS(); return "";
    }
    function recebeu(id, d) {
        var p = S.part[id], erro = ""; if (!p) return;
        venceu();
        if (d.t === "resp") erro = responder(p, d);
        else if (d.t === "entrega" && S.fase === "livre") { p.entregou = true; gravarS(); }
        sala.enviar(id, estadoPara(id));
        if (erro) sala.enviar(id, { t: "nao", m: erro });
        // sem troca, não há o que esperar quando todos já responderam
        if (S.fase === "pergunta" && !S.quiz.trocar && d.t === "resp" && !erro && faltam() === 0) { fecharPergunta(); return; }
        desenharSala();
    }
    function responder(p, d) {
        var livre = S.fase === "livre", i = livre ? d.i : S.atual, r;
        if ((!livre && (S.fase !== "pergunta" || d.i !== S.atual)) || p.entregou) return "O tempo desta pergunta acabou.";
        r = typeof i === "number" && R.respostaValida(S.quiz.perguntas[i], d.r);
        if (!r) return "Resposta inválida.";
        if (p.resp[i]) { if (!S.quiz.trocar) return "Você já respondeu."; if (String(p.resp[i].r) === String(r)) return ""; }
        p.resp[i] = { r: r, ms: Math.max(0, Date.now() - (livre ? Math.max(S.iniEm, p.ini) : S.iniEm)) };
        gravarS(); return "";
    }
    function faltam() { return Object.keys(S.part).filter(function (id) { return on(id) && !S.part[id].resp[S.atual]; }).length; }
    function publica(p) { return { tipo: p.tipo, texto: p.texto, alts: p.alts, pontos: p.pontos }; }
    function estadoPara(id, rank) {
        var q = S.quiz, p = S.part[id], m = { t: "estado", titulo: q.titulo, ritmo: q.ritmo, trocar: q.trocar, fase: S.fase, i: S.atual, n: q.perguntas.length, nome: p.nome, cara: p.cara,
            resta: S.fimEm && (S.fase === "pergunta" || S.fase === "livre") ? Math.max(0, S.fimEm - Date.now()) : null, dur: S.dur };
        function minha(i) { return p.resp[i] ? p.resp[i].r : null; }
        function corrigida(x, i) { return Object.assign(publica(x), { certas: x.certas, minha: minha(i), acerto: R.acerto(x, minha(i)), ganhou: R.pontuar(x, p.resp[i], q.rapidez && q.ritmo !== "livre") }); }
        if (S.fase === "pergunta") m.pergs = [Object.assign(publica(q.perguntas[S.atual]), { minha: minha(S.atual) })];
        else if (S.fase === "livre") { m.pergs = q.perguntas.map(function (x, i) { return Object.assign(publica(x), { minha: minha(i) }); }); m.entregou = p.entregou; }
        else if (S.fase !== "espera") {
            rank = rank || R.classificar(S);
            var eu = rank.filter(function (x) { return x.id === id; })[0];
            m.pos = eu.pos; m.pts = eu.pts; m.acertos = eu.acertos; m.de = rank.length;
            if (S.fase === "resposta") m.pergs = [corrigida(q.perguntas[S.atual], S.atual)];
            else { m.pergs = q.perguntas.map(corrigida); m.rank = rank.map(function (x) { return [x.pos, x.cara, x.nome, x.pts, x.id === id ? 1 : 0]; }); }
        }
        return m;
    }
    function mudou() {
        gravarS(); desenharSala();
        var rank = S.fase === "resposta" || S.fase === "fim" ? R.classificar(S) : null;
        Object.keys(S.part).forEach(function (id) { if (on(id)) sala.enviar(id, estadoPara(id, rank)); });
    }
    function marcar(ms) { S.iniEm = Date.now(); S.dur = ms; S.fimEm = ms ? S.iniEm + ms : 0; }
    function abrirPergunta(i) { S.atual = i; S.fase = "pergunta"; marcar(S.quiz.perguntas[i].tempo * 1000); mudou(); }
    function fecharPergunta() { S.fase = "resposta"; S.fimEm = 0; mudou(); }
    function terminar() { S.fase = "fim"; S.fimEm = 0; mudou(); }
    function venceu() { if (!S.fimEm || Date.now() < S.fimEm + TOLERA) return false; if (S.fase === "pergunta") fecharPergunta(); else if (S.fase === "livre") terminar(); return true; }
    function avancar() {
        if (S.fase === "espera") {
            Object.keys(S.part).forEach(function (id) { if (!on(id)) delete S.part[id]; }); // quem saiu antes de começar
            if (!Object.keys(S.part).length && !confirm("Ninguém entrou ainda. Começar mesmo assim?")) return;
            if (S.quiz.ritmo === "livre") { S.fase = "livre"; marcar(S.quiz.total * 60000); mudou(); } else abrirPergunta(0);
        } else if (S.fase === "pergunta") fecharPergunta();
        else if (S.fase === "resposta") { if (S.atual + 1 < S.quiz.perguntas.length) abrirPergunta(S.atual + 1); else terminar(); }
        else if (S.fase === "livre") { if (Object.keys(S.part).every(function (id) { return S.part[id].entregou; }) || confirm("Encerrar agora? Quem ainda não entregou fica com o que já respondeu.")) terminar(); }
        else if (confirm("Recomeçar com a mesma sala? O resultado atual será apagado. Se precisar dele, baixe antes.")) {
            Object.keys(S.part).forEach(function (id) { S.part[id].resp = {}; S.part[id].entregou = false; }); S.fase = "espera"; S.atual = 0; mudou();
        }
    }
    function desenharAlts(p, votos) { // votos: quantos marcaram cada uma, só depois de fechada
        var max = votos ? Math.max.apply(null, votos.concat(1)) : 1;
        return '<ol class="qz-lista">' + p.alts.map(function (a, j) {
            var certa = votos && p.certas.indexOf(j) >= 0;
            return '<li class="' + (certa ? "certa" : votos ? "apagada" : "") + '">' + (votos ? '<i style="width:' + Math.round(votos[j] / max * 100) + '%"></i>' : "") + "<b>" + letra(j) + "</b><span>" + esc(a) + (certa ? ' <em aria-label="certa">✔</em>' : "") + "</span>" + (votos ? "<strong>" + votos[j] + "</strong>" : "") + "</li>";
        }).join("") + "</ol>";
    }
    function desenharSala() {
        if (!S) return;
        var q = S.quiz, f = S.fase, ids = Object.keys(S.part), n = q.perguntas.length, rank = R.classificar(S), p = q.perguntas[S.atual], h;
        if (f === "espera") rank = rank.filter(function (x) { return on(x.id); });
        $("salaTitulo").textContent = q.titulo || "Quiz";
        $("salaOnde").textContent = f === "pergunta" || f === "resposta" ? "Pergunta " + (S.atual + 1) + " de " + n : plural(n, "pergunta", "perguntas") + (f === "fim" ? " · resultado final" : "");
        if (f === "espera") h = rank.length ? '<ul class="qz-gente">' + rank.map(function (x) { return "<li><i>" + x.cara + "</i>" + esc(x.nome) + "</li>"; }).join("") + "</ul>" : '<p class="qz-nada">Mostre o QR Code ou o código da sala.<br>Quem entrar aparece aqui.</p>';
        else if (f === "pergunta") h = '<h3 class="qz-texto">' + esc(p.texto) + "</h3>" + (p.tipo === "varias" ? '<p class="qz-dica">Pode haver mais de uma certa.</p>' : "") + desenharAlts(p);
        else if (f === "resposta") {
            var v = p.alts.map(function (a, j) { return ids.filter(function (id) { var r = S.part[id].resp[S.atual]; return r && r.r.indexOf(j) >= 0; }).length; });
            h = '<h3 class="qz-texto">' + esc(p.texto) + "</h3>" + desenharAlts(p, v);
        } else if (f === "livre") h = ids.length ? '<ul class="qz-anda">' + ids.map(function (id) { var x = S.part[id], k = Object.keys(x.resp).length; return "<li" + (on(id) ? "" : ' class="off"') + "><i>" + x.cara + "</i><span>" + esc(x.nome) + '</span><progress max="' + n + '" value="' + k + '"></progress><b>' + (x.entregou ? "entregou" : k + "/" + n) + "</b></li>"; }).join("") + "</ul>" : '<p class="qz-nada">Ninguém entrou ainda.</p>';
        else h = tabelaRank(rank.map(function (x) { return [x.pos, x.cara, x.nome, x.pts, 0, x.acertos + "/" + n, x.feitas ? relogio(x.ms) : "–"]; }), true);
        por($("palco"), h);
        // fora da pergunta, o lado mostra o placar; durante, quem já respondeu
        $("tGente").textContent = plural(rank.length, "convidado", "convidados");
        por($("placar"), rank.map(function (x) {
            var info = f === "pergunta" ? (S.part[x.id].resp[S.atual] ? "✔" : "…") : f === "resposta" || f === "fim" ? x.pts : "";
            return "<li" + (on(x.id) ? "" : ' class="off" title="Sem conexão"') + "><i>" + x.cara + "</i><span>" + esc(x.nome) + "</span><b>" + info + '</b><button type="button" data-id="' + x.id + '" aria-label="Retirar ' + esc(x.nome) + '" title="Retirar da sala">&times;</button></li>';
        }).join(""));
        var ultima = S.atual + 1 >= n;
        $("btnAvancar").textContent = f === "espera" ? "▶ Começar" : f === "pergunta" ? "Encerrar pergunta" : f === "resposta" ? (ultima ? "Ver resultado final" : "Próxima pergunta") : f === "livre" ? "Encerrar quiz" : "Recomeçar";
        $("btnAvancar").classList.toggle("pri", f !== "fim");
        $("btnMais").hidden = !S.fimEm; $("btnMais").textContent = f === "livre" ? "+1 minuto" : "+10 s";
        $("btnCsv").hidden = f !== "fim"; $("btnCsv").classList.toggle("pri", f === "fim");
        var resp = f === "pergunta" ? ids.filter(function (id) { return S.part[id].resp[S.atual]; }).length : f === "livre" ? ids.filter(function (id) { return S.part[id].entregou; }).length : -1;
        $("nums").textContent = resp < 0 ? "" : resp + " de " + ids.length + (f === "livre" ? " entregaram" : " responderam");
        tempo();
    }
    function tabelaRank(l, completo) {
        return '<table class="qz-rank"><thead><tr><th>Posição</th><th>Nome</th>' + (completo ? "<th>Acertos</th><th>Tempo</th>" : "") + "<th>Pontos</th></tr></thead><tbody>" + l.map(function (x) {
            return "<tr" + (x[4] ? ' class="eu"' : "") + "><td>" + medalha(+x[0]) + "</td><td>" + esc(x[1]) + " " + esc(x[2]) + "</td>" + (completo ? "<td>" + x[5] + "</td><td>" + x[6] + "</td>" : "") + "<td><b>" + (+x[3] || 0) + "</b></td></tr>";
        }).join("") + "</tbody></table>";
    }
    function tempo() {
        if (!S || venceu()) return;
        var a = S.fase === "pergunta" || S.fase === "livre", r = S.fimEm - Date.now();
        $("tempo").textContent = a && S.fimEm ? relogio(r) : ""; $("tempo").classList.toggle("fim", a && r < 5000);
        barra($("barraS"), a ? r : 0, a && S.fimEm ? S.dur : 0);
    }
    $("btnAvancar").addEventListener("click", avancar);
    $("btnMais").addEventListener("click", function () { if (!S.fimEm) return; var m = S.fase === "livre" ? 60000 : 10000; S.fimEm += m; S.dur += m; mudou(); });
    $("btnTela").addEventListener("click", function () { var t = $("telaSala"); if (document.fullscreenElement) document.exitFullscreen(); else if (t.requestFullscreen) t.requestFullscreen(); });
    $("btnLink").addEventListener("click", function () { F.copiar(link(), "Link copiado"); });
    $("placar").addEventListener("click", function (e) {
        var b = e.target.closest("[data-id]"), id = b && b.dataset.id;
        if (!b || !S.part[id] || !confirm("Retirar " + S.part[id].nome + " da sala? A pessoa não consegue voltar.")) return;
        delete S.part[id]; S.fora.push(id); if (sala) sala.tirar(id, "O anfitrião retirou você desta sala."); gravarS(); desenharSala();
    });
    $("btnFechar").addEventListener("click", function () {
        if (S.fase !== "espera" && S.fase !== "fim" && !confirm("Fechar a sala no meio do quiz? Dá para continuar depois em “Minhas salas”.")) return;
        if (S.fase === "espera" && !Object.keys(S.part).length) esquecer(GS + S.cod); else gravarS();
        if (sala) sala.fechar();
        sala = S = null; if (document.fullscreenElement) document.exitFullscreen(); inicio();
    });
    $("btnCsv").addEventListener("click", function () {
        function c(v) { v = String(v); if (/^[=+\-@]/.test(v)) v = "'" + v; return '"' + v.replace(/"/g, '""') + '"'; } // nome que começa com = viraria fórmula na planilha
        var ps = S.quiz.perguntas, l = [["Posição", "Nome", "Pontos", "Acertos", "Tempo (s)"].concat(ps.map(function (p, i) { return (i + 1) + ". " + p.texto; }))];
        l.push(["", "Resposta certa", "", "", ""].concat(ps.map(function (p) { return p.certas.map(function (j) { return p.alts[j]; }).join(" | "); })));
        R.classificar(S).forEach(function (x) { l.push([x.pos, x.nome, x.pts, x.acertos, Math.round(x.ms / 1000)].concat(ps.map(function (p, i) { var r = S.part[x.id].resp[i]; return r ? r.r.map(function (j) { return p.alts[j]; }).join(" | ") : ""; }))); });
        F.baixar("\ufeff" + l.map(function (x) { return x.map(c).join(";"); }).join("\r\n") + "\r\n", nomeArq(S.quiz.titulo) + "-resultado.csv", "text/csv;charset=utf-8");
    });

    // ------------------------------------------------------------ convidado
    var C = null, G = null, codG = "", limite = 0, vendo = 0, rasc = {}, pend = {}, cara = "", tAviso = 0;
    // Aba nova no mesmo aparelho volta a ser a mesma pessoa, a não ser que outra aba já esteja usando o código.
    function meuId(ok) {
        var id = null; try { id = sessionStorage.getItem("quiz-id"); } catch (e) { /* sem acesso */ }
        id = id || F.ler("quiz-id", ""); if (!/^[A-Z0-9]{12}$/.test(id)) { id = SL.codigo(12); F.gravar("quiz-id", id); }
        function usar(x) { try { sessionStorage.setItem("quiz-id", x); } catch (e) { /* sem acesso */ } ok(x); }
        if (!navigator.locks) { usar(id); return; }
        navigator.locks.request("quiz-" + id, { ifAvailable: true }, function (l) {
            usar(l ? id : (id = SL.codigo(12)));
            return l ? new Promise(function () {}) : undefined; // segura até a aba fechar
        }).catch(function () { usar(id); });
    }
    var idG = "";
    function convite(cod) { // tela de nome e carinha
        codG = cod; mostrar("telaConvidado"); url("?sala=" + cod); $("codEntrou").textContent = cod;
        $("formEu").hidden = false; $("jogo").hidden = true; msg("");
        var eu = F.ler("quiz-eu", {}) || {}; $("meuNome").value = R.linha(eu.nome, 20); cara = CARAS.indexOf(eu.cara) >= 0 ? eu.cara : CARAS[Math.floor(Math.random() * CARAS.length)];
        $("caras").innerHTML = CARAS.map(function (c) { return '<label><input type="radio" name="cara" value="' + c + '"' + (c === cara ? " checked" : "") + "><span>" + c + "</span></label>"; }).join("");
        var dentro = ""; try { dentro = sessionStorage.getItem("quiz-dentro"); } catch (e) { /* sem acesso */ }
        if (dentro === cod && $("meuNome").value) entrar(); // recarregou a página no meio do quiz
    }
    function entrar() {
        var oi = { nome: R.linha($("meuNome").value, 20), cara: cara };
        if (!oi.nome) { msg("Escreva o seu nome.", true); return; }
        F.gravar("quiz-eu", oi); try { sessionStorage.setItem("quiz-dentro", codG); } catch (e) { /* sem acesso */ }
        $("formEu").hidden = true; $("jogo").hidden = false; por($("jogo"), "");
        if (!window.Peer) { msg("Não foi possível carregar a conexão. Verifique a internet e recarregue a página.", true); return; }
        function ligar(id) {
            idG = id; if (!codG || C) return;
            C = SL.entrar(codG, id, oi, {
                status: msg,
                fora: function (t) { C = null; limite = 0; esquecerDentro(); if (!(G && G.fase === "fim")) { G = null; por($("jogo"), ""); } msg(t || "O anfitrião fechou a sala. Obrigado por participar!", !!t); },
                recebeu: function (d, primeira) {
                    if (d.t === "nao") { pend = {}; rasc = {}; msg(String(d.m), true); clearTimeout(tAviso); tAviso = setTimeout(function () { msg(""); }, 5000); if (G) desenharG(); return; }
                    if (d.t !== "estado" || !Array.isArray(d.pergs || [])) return;
                    if (!G || G.fase !== d.fase || (d.fase === "pergunta" && G.i !== d.i)) { rasc = {}; if (d.fase !== "livre") pend = {}; if (!G || d.fase !== "livre") vendo = 0; }
                    G = d; limite = typeof d.resta === "number" ? Date.now() + d.resta : 0;
                    // a conexão caiu antes de a resposta chegar: manda de novo
                    if (primeira) Object.keys(pend).forEach(function (i) { C.enviar({ t: "resp", i: +i, r: pend[i] }); });
                    lista(d.pergs).forEach(function (p, k) { var i = d.fase === "livre" ? k : d.i; if (pend[i] && String(pend[i]) === String(p.minha)) { delete pend[i]; delete rasc[i]; } });
                    desenharG();
                }
            });
        }
        if (idG) ligar(idG); else meuId(ligar);
    }
    function lista(v) { return Array.isArray(v) ? v : []; }
    function esquecerDentro() { try { sessionStorage.removeItem("quiz-dentro"); } catch (e) { /* sem acesso */ } }
    function msg(t, erro) { $("msgG").textContent = t; $("msgG").className = "aviso" + (erro ? " alerta" : ""); }
    function marcada(i, p) { return rasc[i] || lista(p.minha); }
    function pontosTxt(n) { return plural(n, "ponto", "pontos"); }
    function perguntaG(p, i) {
        var m = marcada(i, p), feita = lista(p.minha).length > 0 || !!pend[i], preso = feita && !G.trocar, mudouR = !!rasc[i] && String(rasc[i]) !== String(pend[i] || p.minha || "");
        return '<p class="qz-num">Pergunta ' + (i + 1) + " de " + (+G.n) + " · " + (+p.pontos ? pontosTxt(+p.pontos) : "não vale pontos") + '</p><h2 class="qz-texto">' + esc(p.texto) + "</h2>" + (p.tipo === "varias" ? '<p class="qz-dica">Só pontua quem marcar todas as certas e nenhuma errada.</p>' : "") +
            '<div class="qz-botoes">' + lista(p.alts).map(function (a, j) { return '<button type="button" data-j="' + j + '" aria-pressed="' + (m.indexOf(j) >= 0) + '"' + (preso ? " disabled" : "") + "><b>" + letra(j) + "</b><span>" + esc(a) + "</span></button>"; }).join("") + "</div>" +
            (p.tipo === "varias" && !preso ? '<p><button type="button" class="tb pri grande" data-f="envia"' + (mudouR && m.length ? "" : " disabled") + ">" + (feita ? "Trocar resposta" : "Enviar resposta") + "</button></p>" : "") +
            '<p class="qz-dica" role="status">' + (pend[i] ? "Enviando…" : feita && !mudouR ? "✔ Resposta enviada." + (G.trocar ? " Dá para trocar até o fim do tempo." + (G.ritmo === "junto" ? " Vale o tempo da última." : "") : "") : "") + "</p>";
    }
    function corrigidaG(p, i) {
        var m = lista(p.minha), c = lista(p.certas);
        return '<p class="qz-num">Pergunta ' + (i + 1) + " de " + (+G.n) + '</p><h2 class="qz-texto">' + esc(p.texto) + '</h2><ol class="qz-lista">' + lista(p.alts).map(function (a, j) {
            var certa = c.indexOf(j) >= 0, minha = m.indexOf(j) >= 0;
            return '<li class="' + (certa ? "certa" : minha ? "errada" : "apagada") + '"><b>' + letra(j) + "</b><span>" + esc(a) + "</span>" + (certa ? "<em>✔ certa</em>" : "") + (minha ? "<em>" + (certa ? "· " : "✘ ") + "sua resposta</em>" : "") + "</li>";
        }).join("") + "</ol>";
    }
    function veredito(p) { return !lista(p.minha).length ? "Você não respondeu." : p.acerto === 1 ? "Você acertou!" + (+p.ganhou ? " +" + +p.ganhou : "") : "Não foi desta vez."; }
    function desenharG() {
        var ps = lista(G.pergs), h = "", f = G.fase;
        $("euG").textContent = G.cara + " " + G.nome;
        if (f === "espera") h = '<div class="qz-meio"><div class="qz-carona">' + esc(G.cara) + "</div><h2>" + esc(G.titulo || "Quiz") + "</h2><p>Você entrou! Espere o anfitrião começar.</p></div>";
        else if (f === "pergunta" && ps[0]) h = perguntaG(ps[0], G.i);
        else if (f === "resposta" && ps[0]) h = '<div class="aviso qz-ver ' + (ps[0].acerto > 0 ? "ok" : "erro") + '">' + veredito(ps[0]) + "</div>" + corrigidaG(ps[0], G.i) + '<p class="qz-pos">' + (+G.pos) + "º de " + (+G.de) + " · " + pontosTxt(+G.pts || 0) + "</p>";
        else if (f === "livre" && G.entregou) h = '<div class="qz-meio"><div class="qz-carona">' + esc(G.cara) + "</div><h2>Respostas entregues ✔</h2><p>O resultado aparece aqui quando o anfitrião encerrar.</p></div>";
        else if (f === "livre" && ps.length) {
            vendo = Math.max(0, Math.min(ps.length - 1, vendo));
            h = '<nav class="qz-nav" aria-label="Perguntas">' + ps.map(function (p, i) { return '<button type="button" data-v="' + i + '" class="' + (pend[i] || lista(p.minha).length ? "feita" : "") + '"' + (i === vendo ? ' aria-current="true"' : "") + ">" + (i + 1) + "</button>"; }).join("") + "</nav>" + perguntaG(ps[vendo], vendo) +
                '<div class="barra"><button type="button" class="tb grande" data-v="' + (vendo - 1) + '"' + (vendo ? "" : " disabled") + ">← Anterior</button>" + (vendo < ps.length - 1 ? '<button type="button" class="tb grande" data-v="' + (vendo + 1) + '">Próxima →</button>' : "") + '<button type="button" class="tb grande fim" data-f="entrega">Entregar</button></div>';
        } else if (f === "fim") h = '<div class="qz-meio"><div class="qz-carona">' + esc(G.cara) + "</div><h2>" + (+G.pos) + "º de " + (+G.de) + " · " + pontosTxt(+G.pts || 0) + "</h2><p>" + (+G.acertos) + " de " + plural(+G.n, "acerto", "acertos") + "</p></div>" + tabelaRank(lista(G.rank).filter(Array.isArray)) +
            '<details class="qz-gab"><summary>Ver as respostas</summary>' + ps.map(function (p, i) { return corrigidaG(p, i) + '<p class="qz-dica">' + veredito(p) + "</p>"; }).join("") + "</details>";
        por($("jogo"), h); tempoG();
    }
    function tempoG() { var a = G && limite && (G.fase === "pergunta" || (G.fase === "livre" && !G.entregou)); $("tempoG").textContent = a ? relogio(limite - Date.now()) : ""; barra($("barraG"), a ? limite - Date.now() : 0, a ? +G.dur || 0 : 0); }
    $("jogo").addEventListener("click", function (e) {
        var b = e.target.closest("button"); if (!b || !G) return;
        var i = G.fase === "livre" ? vendo : G.i, p = lista(G.pergs)[G.fase === "livre" ? vendo : 0];
        function envia(r) { pend[i] = r; if (!C || !C.enviar({ t: "resp", i: i, r: r })) msg("Sem conexão. A resposta vai quando a sala voltar.", true); }
        if (b.dataset.v !== undefined) { delete rasc[vendo]; vendo = +b.dataset.v; }
        else if (b.dataset.f === "envia") envia(marcada(i, p).slice().sort());
        else if (b.dataset.f === "entrega") {
            var falta = G.pergs.filter(function (x, k) { return !lista(x.minha).length && !pend[k]; }).length;
            if (!confirm((falta ? "Falta responder " + plural(falta, "pergunta", "perguntas") + ". " : "") + "Entregar? Depois não dá para mudar.")) return;
            if (!C || !C.enviar({ t: "entrega" })) msg("Sem conexão. Tente de novo quando a sala voltar.", true);
        } else if (b.dataset.j !== undefined) {
            var j = +b.dataset.j, m = marcada(i, p);
            if (p.tipo === "varias") rasc[i] = m.indexOf(j) >= 0 ? m.filter(function (x) { return x !== j; }) : m.concat(j).sort();
            else if (m[0] !== j) { rasc[i] = [j]; envia([j]); }
        }
        desenharG();
    });
    $("caras").addEventListener("change", function (e) { cara = e.target.value; });
    $("formEu").addEventListener("submit", function (e) { e.preventDefault(); entrar(); });
    $("formEntrar").addEventListener("submit", function (e) {
        e.preventDefault();
        var c = $("codigo").value.toUpperCase().replace(/[^A-Z0-9]/g, "");
        if (c.length !== 5) { F.toast("O código tem 5 letras ou números."); return; }
        convite(c);
    });
    $("btnSair").addEventListener("click", function () {
        if (G && (G.fase === "pergunta" || G.fase === "livre") && !confirm("Sair no meio do quiz?")) return;
        if (C) C.sair(); C = G = null; codG = ""; limite = 0; rasc = {}; pend = {}; $("euG").textContent = ""; tempoG(); esquecerDentro(); inicio();
    });

    // ------------------------------------------------------------ começo
    setInterval(function () { if (S) tempo(); else if (codG) tempoG(); }, 250);
    var u = new URLSearchParams(location.search), dono = u.get("dono"), cod = (u.get("sala") || dono || "").toUpperCase(), qz = u.get("quiz") && F.ler(GQ + u.get("quiz"), null);
    if (dono && reabrir(dono)) { /* sala deste navegador */ }
    else if (/^[A-Z0-9]{5}$/.test(cod)) convite(cod); // inclui quem recebeu o endereço do anfitrião
    else if (qz) editar(qz);
    else inicio();
})();
