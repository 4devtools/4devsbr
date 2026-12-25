/*
 * Regras do quiz, sem tela nem rede: conferir o quiz, pontuar e classificar. No navegador, window.QuizRegras; no Node, require.
 *
 * quiz     = { id, titulo, ritmo: "junto"|"livre", trocar, rapidez, total (min, só no livre; 0 = sem limite), perguntas }
 * pergunta = { tipo: "uma"|"varias"|"sn", texto, alts: [texto], certas: [índice], tempo (s, só no junto; 0 = sem limite), pontos }
 * sala     = { quiz, fase: espera|pergunta|resposta|livre|fim, atual, part: { id: { nome, cara, resp: { i: { r: [índice], ms } } } } }
 */
(function (root) {
    "use strict";
    var MIN_ALT = 2, MAX_ALT = 6, MAX_PERG = 100, MAX_PONTOS = 1000;
    var PARES = [["Sim", "Não"], ["Verdadeiro", "Falso"], ["Certo", "Errado"]];

    function linha(s, max) { return String(s === undefined || s === null ? "" : s).replace(/[\u0000-\u001f\u007f-\u009f\u200b\u200e\u200f\u2028-\u202e\u2060-\u2069\ufeff]/g, " ").replace(/\s+/g, " ").trim().slice(0, max); }
    function entre(v, min, max, padrao) { v = Number(v); return isFinite(v) ? Math.round(Math.max(min, Math.min(max, v))) : padrao; }

    function novaPergunta(tipo, alts) {
        var n = tipo === "sn" ? 2 : alts || 4, a = [];
        while (a.length < n) a.push("");
        return { tipo: tipo, texto: "", alts: tipo === "sn" ? PARES[0].slice() : a, certas: [], tempo: 20, pontos: 100 };
    }
    // Aceita um quiz vindo de arquivo ou do navegador e devolve só o que se espera dele, ou null.
    function conferir(q) {
        if (!q || typeof q !== "object" || !Array.isArray(q.perguntas)) return null;
        return {
            titulo: linha(q.titulo, 100), ritmo: q.ritmo === "livre" ? "livre" : "junto", trocar: q.trocar !== false, rapidez: q.rapidez !== false, total: entre(q.total, 0, 600, 10),
            perguntas: q.perguntas.slice(0, MAX_PERG).filter(function (p) { return p && typeof p === "object" && Array.isArray(p.alts); }).map(function (p) {
                var tipo = p.tipo === "varias" || p.tipo === "sn" ? p.tipo : "uma", alts = p.alts.slice(0, tipo === "sn" ? 2 : MAX_ALT).map(function (a) { return linha(a, 120); });
                while (alts.length < MIN_ALT) alts.push("");
                var certas = (Array.isArray(p.certas) ? p.certas : []).filter(function (c, i, t) { return c >= 0 && c < alts.length && c % 1 === 0 && t.indexOf(c) === i; }).sort();
                return { tipo: tipo, texto: linha(p.texto, 300), alts: alts, certas: tipo === "varias" ? certas : certas.slice(0, 1), tempo: entre(p.tempo, 0, 600, 20), pontos: entre(p.pontos, 0, MAX_PONTOS, 100) };
            })
        };
    }
    // O que falta para poder abrir a sala: [{ i (pergunta, ou -1), m }]
    function faltas(q) {
        var r = [];
        if (!q.perguntas.length) r.push({ i: -1, m: "Inclua pelo menos uma pergunta." });
        q.perguntas.forEach(function (p, i) {
            var a = p.alts.map(function (x) { return linha(x, 120).toLowerCase(); });
            if (!linha(p.texto, 300)) r.push({ i: i, m: "escreva a pergunta." });
            else if (a.indexOf("") >= 0) r.push({ i: i, m: "há alternativa em branco. Preencha ou diminua a quantidade." });
            else if (a.some(function (x, j) { return a.indexOf(x) !== j; })) r.push({ i: i, m: "há alternativas repetidas." });
            else if (!p.certas.length) r.push({ i: i, m: "marque a resposta certa." });
        });
        return r;
    }
    // Resposta vinda da rede: lista de índices sem repetição, ou null se não servir
    function respostaValida(p, r) {
        if (!p || !Array.isArray(r) || !r.length || r.length > p.alts.length || (p.tipo !== "varias" && r.length > 1)) return null;
        var ok = r.every(function (x, i) { return typeof x === "number" && x % 1 === 0 && x >= 0 && x < p.alts.length && r.indexOf(x) === i; });
        return ok ? r.slice().sort() : null;
    }
    // De 0 a 1. Com mais de uma certa, cada errada marcada anula uma certa.
    function acerto(p, r) {
        if (!r || !r.length) return 0;
        var c = r.filter(function (x) { return p.certas.indexOf(x) >= 0; }).length;
        return Math.max(0, (c - (r.length - c)) / p.certas.length);
    }
    // Com rapidez, quem acerta leva de 100% (na hora) a 50% (no fim do tempo) dos pontos.
    function pontuar(p, resp, rapidez) {
        if (!resp) return 0;
        var f = rapidez && p.tempo ? 1 - 0.5 * Math.max(0, Math.min(1, resp.ms / (p.tempo * 1000))) : 1;
        return Math.round(p.pontos * acerto(p, resp.r) * f);
    }
    // Perguntas que já contam: com a pergunta ainda aberta, ela fica fora para o placar não entregar a resposta.
    function contadas(S) { return S.fase === "espera" ? 0 : S.fase === "pergunta" ? S.atual : S.fase === "resposta" ? S.atual + 1 : S.quiz.perguntas.length; }
    // Mais pontos; no empate, mais acertos; depois, menos tempo. Quem empata em tudo divide a posição.
    function classificar(S) {
        var n = contadas(S), q = S.quiz, livre = q.ritmo === "livre";
        var l = Object.keys(S.part).map(function (id) {
            var x = { id: id, nome: S.part[id].nome, cara: S.part[id].cara, pts: 0, acertos: 0, ms: 0, feitas: 0 };
            for (var i = 0; i < n; i++) {
                var p = q.perguntas[i], r = S.part[id].resp[i];
                if (!r) continue;
                x.feitas++; x.pts += pontuar(p, r, q.rapidez && !livre);
                var a = acerto(p, r.r);
                if (a === 1) x.acertos++;
                // no livre, o tempo é o da última resposta; no junto, a soma das que acertou
                if (livre) x.ms = Math.max(x.ms, r.ms); else if (a > 0) x.ms += r.ms;
            }
            return x;
        });
        function cmp(a, b) { return b.pts - a.pts || b.acertos - a.acertos || (a.feitas ? 0 : 1) - (b.feitas ? 0 : 1) || a.ms - b.ms; }
        l.sort(function (a, b) { return cmp(a, b) || a.nome.localeCompare(b.nome, "pt-BR"); });
        l.forEach(function (x, i) { x.pos = i && !cmp(l[i - 1], x) ? l[i - 1].pos : i + 1; });
        return l;
    }
    var R = { MIN_ALT: MIN_ALT, MAX_ALT: MAX_ALT, MAX_PERG: MAX_PERG, PARES: PARES, linha: linha, entre: entre, novaPergunta: novaPergunta, conferir: conferir, faltas: faltas, respostaValida: respostaValida, acerto: acerto, pontuar: pontuar, contadas: contadas, classificar: classificar };
    if (typeof module === "object" && module.exports) module.exports = R; else root.QuizRegras = R;
})(this);
