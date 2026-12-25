/*
 * Barra de força do sorteio. Só mede o gesto: devolve um número de 0 a 1, usado na duração e nas voltas da animação.
 * O resultado do sorteio não recebe esse número (sorteador.js).
 *
 * SorteioForca({ botoes, barras, vale() -> bool, comecar() -> bool, soltar(forca), mudou(forca) }) -> { zerar(), mostrar(forca) }
 * mudou: a cada quadro, para a sala; mostrar: só desenha a barra (tela do convidado).
 * - Segurar (mouse, toque, Espaço ou Enter): enche em 2 s, depois desce e sobe. Dispara ao soltar.
 * - Cliques rápidos: cada um soma; a barra escorre devagar. Dispara 0,9 s depois do último.
 */
(function (root) {
    "use strict";
    var CLIQUE = 0.15, SEGURA = 230, ESPERA = 900, ENCHE = 2000;
    function frase(f) { return f < 0.25 ? "Fraquinho" : f < 0.5 ? "Vai pegando ritmo" : f < 0.8 ? "Boa!" : f < 0.96 ? "Que força!" : "Força máxima!"; }

    root.SorteioForca = function (o) {
        var f = 0, sobe = true, apertado = null, desde = 0, solto = 0, quadro = 0, antes = 0, ultimoGesto = 0;
        function pinta(txt) {
            o.barras.forEach(function (b) {
                b.style.setProperty("--f", f.toFixed(3));
                b.querySelector("span").textContent = txt === undefined ? Math.round(f * 100) + "% · " + frase(f) : txt;
            });
        }
        function zerar() {
            cancelAnimationFrame(quadro); quadro = 0; f = 0; sobe = true; apertado = null;
            document.body.classList.remove("st-carrega"); pinta(o.parada());
        }
        // tela do convidado: a força vem do organizador
        function mostrar(v) {
            if (!(v > 0)) { zerar(); return; }
            f = Math.min(1, v); document.body.classList.add("st-carrega"); document.body.style.setProperty("--forca", f.toFixed(2)); pinta();
        }
        function desiste() { zerar(); o.mudou(0); }
        function passo(t) {
            var d = Math.min(100, t - antes); antes = t;
            if (apertado !== null) {
                if (t - desde > SEGURA) { f += (sobe ? 1 : -1) * d / ENCHE; if (f >= 1) { f = 1; sobe = false; } else if (f <= 0.1 && !sobe) { f = 0.1; sobe = true; } }
            } else {
                if (t - solto > ESPERA) { dispara(); return; }
                f = Math.max(0.05, f - d * 0.00009);
            }
            document.body.style.setProperty("--forca", f.toFixed(2)); pinta(); o.mudou(f);
            quadro = requestAnimationFrame(passo);
        }
        function dispara() {
            var v = f;
            cancelAnimationFrame(quadro); quadro = 0; apertado = null; sobe = true;
            document.body.classList.remove("st-carrega"); pinta();
            o.soltar(v);
        }
        function aperta(id) {
            if (apertado !== null) return true;
            if (!quadro) { if (!o.comecar()) return false; f = 0; sobe = true; antes = performance.now(); document.body.classList.add("st-carrega"); quadro = requestAnimationFrame(passo); }
            apertado = id; desde = performance.now(); return true;
        }
        function larga(id) {
            if (apertado !== id) return;
            var t = performance.now(); apertado = null; solto = t;
            if (t - desde > SEGURA) dispara(); else { f = Math.min(1, f + CLIQUE); pinta(); }
        }
        o.botoes.forEach(function (b) {
            b.addEventListener("pointerdown", function (e) {
                ultimoGesto = performance.now();
                if (e.button || !e.isPrimary || !o.vale()) return;
                if (aperta("p" + e.pointerId) && e.pointerType === "mouse") e.preventDefault(); // não seleciona texto ao clicar rápido
            });
            b.addEventListener("contextmenu", function (e) { if (o.vale() && quadro) e.preventDefault(); });
            b.addEventListener("keydown", function (e) {
                if ((e.key !== " " && e.key !== "Enter") || !o.vale()) return;
                e.preventDefault(); if (!e.repeat) aperta("t" + e.key);
            });
            b.addEventListener("keyup", function (e) { if (e.key !== " " && e.key !== "Enter") return; if (o.vale() || quadro) e.preventDefault(); larga("t" + e.key); });
            // clique sem gesto: barra desligada, leitor de tela ou outro programa
            b.addEventListener("click", function (e) {
                if (!o.vale()) { if (o.comecar()) o.soltar(null); return; }
                if (e.detail === 0 && performance.now() - ultimoGesto > 700 && apertado === null && !quadro && o.comecar()) o.soltar(null);
            });
        });
        root.addEventListener("pointerup", function (e) { ultimoGesto = performance.now(); larga("p" + e.pointerId); });
        // rolagem com o dedo, troca de janela: desiste sem sortear
        root.addEventListener("pointercancel", function (e) { if (apertado === "p" + e.pointerId) desiste(); });
        root.addEventListener("blur", function () { if (apertado !== null) desiste(); });
        document.addEventListener("visibilitychange", function () { if (document.hidden && quadro) desiste(); });
        zerar();
        return { zerar: zerar, mostrar: mostrar };
    };
})(window);
