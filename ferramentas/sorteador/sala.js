/*
 * Sala do sorteador (PeerJS): liga o aparelho do organizador aos dos convidados. Só transporta mensagens;
 * o que elas significam está em sorteador.js. Convidado não manda nada além de { t:"oi", id }.
 *
 * SorteioSala.carregar() -> Promise                       baixa o PeerJS e o gerador de QR Code (só quando há sala)
 * SorteioSala.abrir(cod, nova, o) -> { enviar(m), gente(), fechar() }   o: { estado(), status(txt), gente(n), trocar() -> cod }
 * SorteioSala.entrar(cod, o) -> { sair() }                o: { recebeu(m), status(txt, erro) }
 */
(function (root) {
    "use strict";
    var PREFIXO = "4devsbr-sorteio-", ALF = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789", MAX_GENTE = 200, baixando = null;
    var SEM_LIB = "Não foi possível carregar a conexão. Verifique a internet e tente de novo.";

    function codigo(n) { var a = new Uint8Array(n || 5); root.crypto.getRandomValues(a); return Array.prototype.map.call(a, function (x) { return ALF[x % 32]; }).join(""); }
    function script(src) {
        return new Promise(function (ok, erro) {
            var s = document.createElement("script"); s.src = src; s.onload = ok; s.onerror = function () { s.remove(); erro(SEM_LIB); };
            document.head.appendChild(s);
        });
    }
    function carregar() {
        if (!baixando) baixando = Promise.all([root.Peer || script("https://unpkg.com/peerjs@1.5.4/dist/peerjs.min.js"), root.qrcode || script("/js/lib/qrcode.js")]).catch(function (e) { baixando = null; throw e; });
        return baixando;
    }
    // a tela não apaga durante o sorteio
    function acordado(vale) {
        function pede() { try { if (vale() && !document.hidden && navigator.wakeLock) navigator.wakeLock.request("screen").catch(function () {}); } catch (e) { /* sem suporte */ } }
        document.addEventListener("visibilitychange", pede); pede();
    }
    function mandar(c, m) { try { if (c.open) c.send(m); } catch (e) { /* caiu */ } }
    function religar(p, vale, ms) { setTimeout(function () { if (vale() && !p.destroyed && p.disconnected) p.reconnect(); }, ms); }

    function abrir(cod, nova, o) {
        var peer = null, conns = new Map(), viva = true;
        function ligar(tent) {
            o.status("Conectando…");
            var p = peer = new root.Peer(PREFIXO + cod, { debug: 0 });
            function vale() { return viva && peer === p; }
            p.on("open", function () { tent = 0; nova = false; o.status(""); });
            p.on("connection", function (c) {
                c.on("data", function (d) {
                    if (!viva || !d || d.t !== "oi" || c.quem) return;
                    var id = String(d.id || "").slice(0, 20);
                    if (id.length < 8) return;
                    var velha = conns.get(id);
                    if (!velha && conns.size >= MAX_GENTE) { mandar(c, { t: "cheia" }); return; }
                    c.quem = id; conns.set(id, c); if (velha && velha !== c) velha.close();
                    mandar(c, o.estado()); o.gente(conns.size);
                });
                function saiu() { if (c.quem && conns.get(c.quem) === c) { conns.delete(c.quem); if (viva) o.gente(conns.size); } }
                c.on("close", saiu); c.on("error", saiu);
            });
            p.on("disconnected", function () { if (!vale() || p.destroyed) return; o.status("Sem conexão com o servidor. Tentando de novo…"); religar(p, vale, 2500); });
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
        ligar(0); acordado(function () { return viva; });
        return {
            enviar: function (m) { conns.forEach(function (c) { mandar(c, m); }); },
            gente: function () { return conns.size; },
            fechar: function () { viva = false; conns.forEach(function (c) { mandar(c, { t: "tchau" }); }); setTimeout(function () { peer.destroy(); }, 500); }
        };
    }

    function entrar(cod, o) {
        var viva = true, host = null, entrou = false, tVolta = 0, id = codigo(12), p = new root.Peer({ debug: 0 });
        function vale() { return viva; }
        function voltar() { clearTimeout(tVolta); tVolta = setTimeout(function () { if (viva && !(host && host.open)) conectar(); }, 4000); }
        function conectar() {
            if (!viva || p.destroyed || (host && host.open)) return;
            if (p.disconnected) { voltar(); return; }
            var c = p.connect(PREFIXO + cod, { reliable: true });
            if (!c) { voltar(); return; }
            host = c;
            c.on("open", function () { c.send({ t: "oi", id: id }); });
            c.on("data", function (d) {
                if (!viva || host !== c || !d || typeof d !== "object") return;
                if (d.t === "tchau") { sair(); o.status("O organizador fechou a sala. Obrigado por assistir!"); return; }
                if (d.t === "cheia") { sair(); o.status("A sala está cheia.", true); return; }
                if (!entrou || d.t === "estado") o.status("");
                entrou = true; o.recebeu(d);
            });
            c.on("close", function () { if (viva && host === c) { o.status("Conexão perdida. Tentando de novo…", true); voltar(); } });
            c.on("error", function () {});
            voltar(); // se não abrir em 4 s, tenta outra vez
        }
        function sair() { viva = false; clearTimeout(tVolta); setTimeout(function () { p.destroy(); }, 100); }
        o.status("Entrando na sala…");
        p.on("open", conectar);
        p.on("disconnected", function () { if (viva) religar(p, vale, 2500); });
        p.on("error", function (e) {
            if (!viva) return;
            if (e.type === "peer-unavailable") { o.status(entrou ? "O organizador está fora do ar. Tentando de novo…" : "Sala não encontrada. Confira o código ou espere o organizador abrir a página.", true); voltar(); }
            else if (e.type === "browser-incompatible") o.status("Este navegador não permite entrar em salas.", true);
            else if (/network|server|socket/.test(e.type)) o.status("Sem conexão. Verifique a internet.", true);
        });
        acordado(vale);
        return { sair: sair };
    }

    root.SorteioSala = { codigo: codigo, carregar: carregar, abrir: abrir, entrar: entrar };
})(window);
