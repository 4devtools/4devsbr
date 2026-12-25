/*
 * Animações do sorteador: roleta e lista passante. Só desenham: quem ganha já vem decidido.
 *
 * conj = { n, get(i) }: os itens que ainda participam, na ordem da lista.
 * SorteioMaquina(el) -> { parado(conj, tipo), girar(conj, i, tipo, ms, sobra, impulso) -> Promise, pular(), limpar() }
 * tipo: "roleta" | "lista"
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
        function montar(conj, tipo) { cancelAnimationFrame(quadro); el.dataset.tipo = tipo; el.hidden = false; return tipo === "roleta" ? montarRoleta(conj) : montarLista(conj); }

        function parado(conj, tipo) {
            atual = [conj, tipo];
            montar(conj, tipo)(tipo === "roleta" ? -Math.PI / conj.n : Math.min(2, Math.floor((conj.n - 1) / 2)), false);
        }
        // Gira até o item i parar no ponteiro. sobra (0 a 1): em que ponto da fatia o ponteiro para.
        // impulso: 1 é o giro normal; acima disso, mais voltas no mesmo tempo.
        function girar(conj, i, tipo, ms, sobra, impulso) {
            var des = montar(conj, tipo), de, ate, ini = performance.now();
            if (tipo === "roleta") { ate = -(i + 0.12 + 0.76 * sobra) * VOLTA / conj.n; de = ate - VOLTA * Math.max(2, Math.round(ms / 800 * impulso)); }
            else { ate = i; de = i - Math.max(10, Math.round(ms / 85 * impulso)); }
            atual = null;
            return new Promise(function (ok) {
                fim = function () { cancelAnimationFrame(quadro); fim = null; des(ate, true); el.classList.add("parou"); ok(); };
                el.classList.remove("parou");
                (function passo() {
                    var t = Math.min(1, (performance.now() - ini) / ms);
                    if (t >= 1) { fim(); return; }
                    des(de + (ate - de) * (1 - Math.pow(1 - t, 3.6)), true);
                    quadro = requestAnimationFrame(passo);
                })();
            });
        }
        var tr = 0;
        root.addEventListener("resize", function () { clearTimeout(tr); tr = setTimeout(function () { if (atual && !el.hidden) parado(atual[0], atual[1]); }, 150); });
        return { parado: parado, girar: girar, pular: function () { if (fim) fim(); }, limpar: function () { cancelAnimationFrame(quadro); atual = null; el.hidden = true; el.innerHTML = ""; } };
    };
})(window);
