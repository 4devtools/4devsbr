/*
 * Animações do sorteador: roleta, globo de bolinhas e lista passante. Só desenham: quem ganha já vem decidido.
 *
 * conj = { n, get(i) }: os itens que ainda participam, na ordem da lista.
 * SorteioMaquina(el) -> { parado(conj, tipo), girar(conj, i, tipo, ms, sobra, impulso) -> Promise, pular(), limpar() }
 * tipo: "roleta" | "globo" | "lista"
 */
(function (root) {
    "use strict";
    var FONTE = '"Segoe UI",Roboto,Helvetica,Arial,sans-serif', VOLTA = Math.PI * 2, LINHAS = 5;
    var CORES = [["#e07b00", "#fff"], ["#4a2a0a", "#fff"], ["#ffd08a", "#4a2a0a"], ["#b3261e", "#fff"], ["#fff1dc", "#4a2a0a"], ["#a85400", "#fff"], ["#ffb760", "#4a2a0a"], ["#7a3b12", "#fff"]];

    function cor(i, n) { return CORES[i === n - 1 && n > 1 && i % CORES.length === 0 ? 2 : i % CORES.length]; }
    function cortar(g, t, larg) {
        if (g.measureText(t).width <= larg) return t;
        var a = 0, b = t.length;
        while (a < b) { var m = (a + b + 1) >> 1; if (g.measureText(t.slice(0, m) + "…").width <= larg) a = m; else b = m - 1; }
        return t.slice(0, a).trim() + "…";
    }

    root.SorteioMaquina = function (el) {
        var atual = null, quadro = 0, fim = null;

        // ------------------------------------------------------------ roleta: o ponteiro fica à direita, onde o nome é lido na horizontal
        function disco(conj, D) {
            var c = document.createElement("canvas"), g = c.getContext("2d"), R = D / 2, r = R * 0.96, n = conj.n, f = VOLTA / n;
            c.width = c.height = D;
            g.translate(R, R);
            var tam = Math.max(R * 0.045, Math.min(R * 0.12, f * r * 0.8 * 0.55));
            for (var i = 0; i < n; i++) {
                var k = cor(i, n);
                g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, r, i * f, (i + 1) * f); g.closePath();
                g.fillStyle = k[0]; g.fill(); g.strokeStyle = "#fffaf3"; g.lineWidth = R * 0.006; if (n > 1) g.stroke();
                g.save(); g.rotate((i + 0.5) * f); g.fillStyle = k[1]; g.font = "700 " + tam + "px " + FONTE; g.textAlign = "right"; g.textBaseline = "middle";
                g.fillText(cortar(g, String(conj.get(i)), r * 0.7), r * 0.93, 0); g.restore();
            }
            g.beginPath(); g.arc(0, 0, r, 0, VOLTA); g.strokeStyle = "#4a2a0a"; g.lineWidth = R * 0.03; g.stroke();
            g.beginPath(); g.arc(0, 0, R * 0.13, 0, VOLTA); g.fillStyle = "#fff"; g.fill(); g.lineWidth = R * 0.025; g.stroke();
            return c;
        }
        function montarRoleta(conj) {
            el.innerHTML = '<div class="st-roda"><canvas></canvas><i></i></div><div class="st-no"></div>';
            var c = el.querySelector("canvas"), no = el.querySelector(".st-no"), D = Math.round(Math.max(200, c.clientWidth) * Math.min(2, root.devicePixelRatio || 1));
            c.width = c.height = D;
            var g = c.getContext("2d"), img = disco(conj, D), f = VOLTA / conj.n, antes = -1;
            return function (ang, mostrarNome) { // ang: quanto o disco girou
                g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, D, D); g.translate(D / 2, D / 2); g.rotate(ang); g.drawImage(img, -D / 2, -D / 2);
                if (!mostrarNome) return;
                var i = Math.floor((((-ang) % VOLTA + VOLTA) % VOLTA) / f) % conj.n;
                if (i !== antes) { antes = i; no.textContent = conj.get(i); }
            };
        }

        // ------------------------------------------------------------ lista passante: dois antes, um no ponteiro, dois depois
        function montarLista(conj) {
            el.innerHTML = '<div class="st-fita"><div class="st-mira"></div>' + new Array(LINHAS + 3).join("<div class=\"st-linha\"></div>") + "</div>";
            var ls = Array.prototype.slice.call(el.querySelectorAll(".st-linha")), H = el.querySelector(".st-mira").offsetHeight;
            return function (pos) { // pos: índice (com fração) no centro
                var b = Math.floor(pos) - 3;
                ls.forEach(function (l, k) {
                    var i = b + k, d = i - pos, t = String(conj.get(((i % conj.n) + conj.n) % conj.n));
                    if (l.textContent !== t) l.textContent = t;
                    l.style.transform = "translateY(" + ((d + 2) * H).toFixed(1) + "px) scale(" + (1 - Math.min(Math.abs(d), 2) * 0.13).toFixed(3) + ")";
                    l.style.opacity = Math.max(0, 1 - Math.abs(d) * 0.3).toFixed(2);
                    l.classList.toggle("no", Math.abs(d) < 0.5);
                });
            };
        }
        // ------------------------------------------------------------ globo: a física é só visual; no fim, a bolinha i sai
        function bola(txt, k, r) {
            var c = document.createElement("canvas"), g = c.getContext("2d"), t = r * 0.72;
            c.width = c.height = Math.ceil(r * 2 + 2); g.translate(c.width / 2, c.height / 2);
            var s = g.createRadialGradient(-r * 0.35, -r * 0.4, r * 0.1, 0, 0, r);
            s.addColorStop(0, "rgba(255,255,255,.75)"); s.addColorStop(0.35, "rgba(255,255,255,0)"); s.addColorStop(1, "rgba(0,0,0,.28)");
            g.beginPath(); g.arc(0, 0, r, 0, VOLTA); g.fillStyle = k[0]; g.fill(); g.fillStyle = s; g.fill();
            g.save(); g.clip(); g.fillStyle = "rgba(255,255,255,.94)"; g.fillRect(-r, -r * 0.42, r * 2, r * 0.84); g.restore();
            g.lineWidth = Math.max(1, r * 0.04); g.strokeStyle = "rgba(74,42,10,.55)"; g.stroke();
            g.fillStyle = "#3b2108"; g.textAlign = "center"; g.textBaseline = "middle"; g.font = "700 " + t + "px " + FONTE;
            t = Math.max(r * 0.24, Math.min(t, t * r * 1.72 / (g.measureText(txt).width || 1))); g.font = "700 " + t + "px " + FONTE;
            g.fillText(cortar(g, txt, r * 1.76), 0, r * 0.03);
            return c;
        }
        function montarGlobo(conj) {
            el.innerHTML = '<div class="st-globo"><canvas></canvas></div><div class="st-no"></div>';
            var c = el.querySelector("canvas"), no = el.querySelector(".st-no"), D = Math.round(Math.max(200, c.clientWidth) * Math.min(2, root.devicePixelRatio || 1));
            c.width = c.height = D;
            var g = c.getContext("2d"), n = conj.n, R = D * 0.4, X = D / 2, Y = D * 0.41, r = Math.min(R * 0.24, R * Math.sqrt(0.46 / n)), GRANDE = D * 0.31;
            var bs = [], antes = 0, saida = null, grande = null, k;
            for (k = 0; k < n; k++) {
                var a = Math.random() * VOLTA, d = Math.sqrt(Math.random()) * (R - r);
                bs.push({ x: X + Math.cos(a) * d, y: Y + Math.sin(a) * d, vx: 0, vy: 0, img: bola(String(conj.get(k)), cor(k, n), r) });
            }
            function andar(dt, sopro) {
                var i, j, b, o, dx, dy, d, v;
                for (i = 0; i < n; i++) {
                    b = bs[i]; if (b.fora) continue;
                    b.vy += D * 2.4 * dt;
                    // jatos de ar, mais fortes perto do fundo
                    if (sopro && Math.random() < dt * (b.y > Y ? 9 : 2.5)) { b.vx += (Math.random() - 0.5) * D * 2.6 * sopro; b.vy -= Math.random() * D * 2.1 * sopro; }
                    b.vx *= 1 - 0.5 * dt; b.vy *= 1 - 0.5 * dt; b.x += b.vx * dt; b.y += b.vy * dt;
                }
                for (i = 0; i < n; i++) {
                    b = bs[i]; if (b.fora) continue;
                    for (j = i + 1; j < n; j++) {
                        o = bs[j]; if (o.fora) continue;
                        dx = o.x - b.x; dy = o.y - b.y; d = dx * dx + dy * dy;
                        if (d >= 4 * r * r) continue;
                        d = Math.sqrt(d) || 0.01; dx /= d; dy /= d; v = r - d / 2;
                        b.x -= dx * v; b.y -= dy * v; o.x += dx * v; o.y += dy * v;
                        v = ((b.vx - o.vx) * dx + (b.vy - o.vy) * dy) * 0.85;
                        if (v > 0) { b.vx -= v * dx; b.vy -= v * dy; o.vx += v * dx; o.vy += v * dy; }
                    }
                    dx = b.x - X; dy = b.y - Y; d = Math.sqrt(dx * dx + dy * dy);
                    if (d > R - r) {
                        dx /= d; dy /= d; b.x = X + dx * (R - r); b.y = Y + dy * (R - r);
                        v = b.vx * dx + b.vy * dy; if (v > 0) { b.vx -= 1.6 * v * dx; b.vy -= 1.6 * v * dy; }
                    }
                }
            }
            function pintar(vez) { // vez: { b, x, y, r } da sorteada
                g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, D, D);
                // base e saída
                g.fillStyle = "#4a2a0a"; g.beginPath(); g.moveTo(D * 0.3, D * 0.995); g.lineTo(D * 0.36, D * 0.79); g.lineTo(D * 0.64, D * 0.79); g.lineTo(D * 0.7, D * 0.995); g.closePath(); g.fill();
                g.fillStyle = "#2b1704"; g.beginPath(); g.arc(X, D * 0.9, Math.min(D * 0.075, r * 1.25), 0, VOLTA); g.fill();
                g.beginPath(); g.arc(X, Y, R, 0, VOLTA); g.fillStyle = "#fffdf8"; g.fill();
                bs.forEach(function (b) {
                    if (b.fora) return;
                    g.setTransform(1, 0, 0, 1, b.x, b.y); g.rotate(Math.max(-0.6, Math.min(0.6, b.vx / D * 0.35))); g.drawImage(b.img, -b.img.width / 2, -b.img.height / 2);
                });
                g.setTransform(1, 0, 0, 1, 0, 0);
                var s = g.createRadialGradient(X - R * 0.4, Y - R * 0.45, R * 0.05, X, Y, R);
                s.addColorStop(0, "rgba(255,255,255,.55)"); s.addColorStop(0.3, "rgba(255,255,255,0)"); s.addColorStop(1, "rgba(224,123,0,.16)");
                g.beginPath(); g.arc(X, Y, R, 0, VOLTA); g.fillStyle = s; g.fill(); g.lineWidth = D * 0.012; g.strokeStyle = "#a85400"; g.stroke();
                if (vez) { g.shadowColor = "rgba(0,0,0,.4)"; g.shadowBlur = D * 0.03; g.drawImage(vez.img, vez.x - vez.r, vez.y - vez.r, vez.r * 2, vez.r * 2); g.shadowBlur = 0; g.shadowColor = "transparent"; }
            }
            function vai(t) { return t < 0 ? 0 : t > 1 ? 1 : t * t * (3 - 2 * t); }
            for (k = 0; k < 160; k++) andar(1 / 60, 0); // começa com as bolinhas no fundo
            function sair(i) { grande = bola(String(conj.get(i)), cor(i, n), GRANDE); saida = { x: bs[i].x, y: bs[i].y }; bs[i].fora = true; }
            return {
                parado: function () { pintar(null); },
                gira: function (ms, total, i, impulso) {
                    var dt = Math.min(0.05, (ms - antes) / 1000), t = ms - (total - 1500); antes = ms; // o último 1,5 s é a saída da bolinha
                    if (t > 0 && !saida) sair(i);
                    andar(dt / 2, t > 0 ? 0 : impulso); andar(dt / 2, t > 0 ? 0 : impulso);
                    if (!saida) { pintar(null); return; }
                    var a = vai(t / 350), b = vai((t - 350) / 300), z = vai((t - 800) / 600);
                    pintar({ img: grande, x: saida.x + (X - saida.x) * a, y: (saida.y + (Y + R - r - saida.y) * a) * (1 - b) + D * 0.9 * b + (Y - D * 0.9) * z, r: r + (GRANDE - r) * z });
                },
                fim: function (i) { if (!saida) sair(i); for (var j = 0; j < 60; j++) andar(1 / 60, 0); no.textContent = conj.get(i); pintar({ img: grande, x: X, y: Y, r: GRANDE }); }
            };
        }
        function montar(conj, tipo) { cancelAnimationFrame(quadro); el.dataset.tipo = tipo; el.hidden = false; return tipo === "globo" ? montarGlobo(conj) : tipo === "roleta" ? montarRoleta(conj) : montarLista(conj); }

        function parado(conj, tipo) {
            atual = [conj, tipo];
            if (tipo === "globo") { montar(conj, tipo).parado(); return; }
            montar(conj, tipo)(tipo === "roleta" ? -Math.PI / conj.n : Math.min(2, Math.floor((conj.n - 1) / 2)), false);
        }
        // Gira até o item i parar no ponteiro. sobra (0 a 1): em que ponto da fatia o ponteiro para.
        // impulso: 1 é o giro normal; acima disso, mais voltas no mesmo tempo.
        function girar(conj, i, tipo, ms, sobra, impulso) {
            var des = montar(conj, tipo), de, ate, ini = performance.now();
            var globo = tipo === "globo";
            if (globo) { ate = de = 0; }
            else if (tipo === "roleta") { ate = -(i + 0.12 + 0.76 * sobra) * VOLTA / conj.n; de = ate - VOLTA * Math.max(2, Math.round(ms / 800 * impulso)); }
            else { ate = i; de = i - Math.max(10, Math.round(ms / 85 * impulso)); }
            atual = null;
            return new Promise(function (ok) {
                fim = function () { cancelAnimationFrame(quadro); fim = null; if (globo) des.fim(i); else des(ate, true); el.classList.add("parou"); ok(); };
                el.classList.remove("parou");
                (function passo() {
                    var t = Math.min(1, (performance.now() - ini) / ms);
                    if (t >= 1) { fim(); return; }
                    if (globo) des.gira(t * ms, ms, i, impulso);
                    else des(de + (ate - de) * (1 - Math.pow(1 - t, 3.6)), true);
                    quadro = requestAnimationFrame(passo);
                })();
            });
        }
        var tr = 0;
        root.addEventListener("resize", function () { clearTimeout(tr); tr = setTimeout(function () { if (atual && !el.hidden) parado(atual[0], atual[1]); }, 150); });
        return { parado: parado, girar: girar, pular: function () { if (fim) fim(); }, limpar: function () { cancelAnimationFrame(quadro); atual = null; el.hidden = true; el.innerHTML = ""; } };
    };
})(window);
