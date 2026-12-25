/*
 * Sala do quiz (PeerJS): liga o aparelho do anfitrião aos dos convidados. Só transporta mensagens;
 * o que elas significam está em quiz.js.
 *
 * QuizSala.abrir(cod, nova, o) -> { enviar(id, m), ligado(id), tirar(id, m), fechar() }
 *     o: { entrou(id, d) -> "" ou motivo da recusa, recebeu(id, d), saiu(id), status(txt), trocar() -> cod }
 * QuizSala.entrar(cod, id, oi, o) -> { enviar(m) -> bool, sair() }
 *     oi: dados mandados ao entrar; o: { recebeu(m, primeira), status(txt, erro), fora(txt) }
 */
(function (root) {
    "use strict";
    var PREFIXO = "4devsbr-quiz-", ALF = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789", MAX_GENTE = 200;

    function codigo(n) { var a = new Uint8Array(n || 5); root.crypto.getRandomValues(a); return Array.prototype.map.call(a, function (x) { return ALF[x % 32]; }).join(""); }
    // a tela não apaga durante o quiz
    var querTela = false;
    function acordado() { try { if (querTela && !document.hidden && navigator.wakeLock) navigator.wakeLock.request("screen").catch(function () {}); } catch (e) { /* sem suporte */ } }
    document.addEventListener("visibilitychange", acordado);
    function mandar(c, m) { try { if (c && c.open) { c.send(m); return true; } } catch (e) { /* caiu */ } return false; }
    function religar(p, vale) { setTimeout(function () { if (vale() && !p.destroyed && p.disconnected) p.reconnect(); }, 2500); }

    function abrir(cod, nova, o) {
        var peer = null, conns = new Map(), viva = true;
        function ligar(tent) {
            o.status("Conectando…");
            var p = peer = new root.Peer(PREFIXO + cod, { debug: 0 });
            function vale() { return viva && peer === p; }
            p.on("open", function () { tent = 0; nova = false; o.status(""); });
            p.on("connection", function (c) {
                c.on("data", function (d) {
                    if (!viva || !d || typeof d !== "object") return;
                    if (c.quem) { if (conns.get(c.quem) === c) o.recebeu(c.quem, d); return; }
                    if (d.t !== "oi" || !/^[A-Z0-9]{12}$/.test(d.id)) return;
                    var velha = conns.get(d.id), nao = !velha && conns.size >= MAX_GENTE ? "A sala está cheia." : o.entrou(d.id, d);
                    if (nao) { mandar(c, { t: "fora", m: nao }); return; }
                    c.quem = d.id; conns.set(d.id, c);
                    if (velha) { mandar(velha, { t: "fora", m: "Você entrou nesta sala por outra janela." }); setTimeout(function () { velha.close(); }, 500); }
                    o.recebeu(d.id, d);
                });
                function saiu() { if (c.quem && conns.get(c.quem) === c) { conns.delete(c.quem); if (viva) o.saiu(c.quem); } }
                c.on("close", saiu); c.on("error", saiu);
            });
            p.on("disconnected", function () { if (!vale() || p.destroyed) return; o.status("Sem conexão com o servidor. Tentando de novo…"); religar(p, vale); });
            p.on("error", function (e) {
                if (!vale()) return;
                if (e.type === "unavailable-id") {
                    p.destroy();
                    if (nova) { cod = o.trocar(); ligar(0); }
                    else if (tent < 20) { o.status("Reabrindo a sala…"); setTimeout(function () { if (vale()) ligar(tent + 1); }, 3000); }
                    else o.status("Esta sala já está aberta em outra janela.");
                } else if (e.type === "browser-incompatible") o.status("Este navegador não permite abrir salas. Use o Chrome, o Edge, o Firefox ou o Safari atualizado.");
            });
        }
        ligar(0); querTela = true; acordado();
        return {
            enviar: function (id, m) { return mandar(conns.get(id), m); },
            ligado: function (id) { return conns.has(id); },
            tirar: function (id, m) { var c = conns.get(id); conns.delete(id); if (c) { mandar(c, { t: "fora", m: m }); setTimeout(function () { c.close(); }, 500); } },
            fechar: function () { viva = querTela = false; conns.forEach(function (c) { mandar(c, { t: "tchau" }); }); setTimeout(function () { peer.destroy(); }, 500); }
        };
    }

    function entrar(cod, id, oi, o) {
        var viva = true, host = null, entrou = false, tVolta = 0, p = new root.Peer({ debug: 0 });
        function vale() { return viva; }
        function voltar() { clearTimeout(tVolta); tVolta = setTimeout(function () { if (viva && !(host && host.open)) conectar(); }, 4000); }
        function conectar() {
            if (!viva || p.destroyed || (host && host.open)) return;
            if (p.disconnected) { voltar(); return; }
            var c = p.connect(PREFIXO + cod, { reliable: true }), primeira = true;
            if (!c) { voltar(); return; }
            host = c;
            c.on("open", function () { c.send(Object.assign({}, oi, { t: "oi", id: id })); });
            c.on("data", function (d) {
                if (!viva || host !== c || !d || typeof d !== "object") return;
                if (d.t === "fora" || d.t === "tchau") { sair(); o.fora(d.t === "tchau" ? "" : String(d.m)); return; }
                if (primeira) o.status("");
                entrou = true; o.recebeu(d, primeira); primeira = false;
            });
            c.on("close", function () { if (viva && host === c) { o.status("Conexão perdida. Tentando de novo…", true); voltar(); } });
            c.on("error", function () {});
            voltar(); // se não abrir em 4 s, tenta outra vez
        }
        function sair() { viva = querTela = false; clearTimeout(tVolta); setTimeout(function () { p.destroy(); }, 100); }
        o.status("Entrando na sala…");
        p.on("open", conectar);
        p.on("disconnected", function () { if (viva) religar(p, vale); });
        p.on("error", function (e) {
            if (!viva) return;
            if (e.type === "peer-unavailable") { o.status(entrou ? "O anfitrião está fora do ar. Tentando de novo…" : "Sala não encontrada. Confira o código ou espere o anfitrião abrir a página.", true); voltar(); }
            else if (e.type === "browser-incompatible") o.status("Este navegador não permite entrar em salas.", true);
            else if (/network|server|socket/.test(e.type)) o.status("Sem conexão. Verifique a internet.", true);
        });
        querTela = true; acordado();
        return { enviar: function (m) { return mandar(host, m); }, sair: sair };
    }

    root.QuizSala = { codigo: codigo, abrir: abrir, entrar: entrar };
})(window);
