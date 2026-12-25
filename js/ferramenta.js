/* Funções comuns das ferramentas novas (listas, pdf, csv, sorteador, nuvem): window.Fer */
(function (root) {
    "use strict";
    var Fer = {
        $: function (id) { return document.getElementById(id); },
        esc: function (s) {
            return String(s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; });
        },
        semAcento: function (s) { return String(s).normalize("NFD").replace(/[\u0300-\u036f]/g, ""); },
        ler: function (k, padrao) { try { var v = JSON.parse(localStorage.getItem(k)); return v === null ? padrao : v; } catch (e) { return padrao; } },
        gravar: function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } },
        toast: function (msg) {
            var a = document.querySelector(".fx-toast");
            if (a) a.remove();
            var d = document.createElement("div");
            d.className = "fx-toast"; d.setAttribute("role", "status"); d.textContent = msg;
            document.body.appendChild(d);
            setTimeout(function () { d.remove(); }, 2600);
        },
        copiar: function (texto, msg) {
            function ok() { Fer.toast(msg || "Copiado!"); }
            function alt() {
                var t = document.createElement("textarea");
                t.value = texto; t.style.position = "fixed"; t.style.opacity = "0";
                document.body.appendChild(t); t.select();
                var deu = false;
                try { deu = document.execCommand("copy"); } catch (e) { /* sem permissão */ }
                t.remove();
                if (deu) ok(); else Fer.toast("Não foi possível copiar.");
            }
            if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(texto).then(ok, alt); else alt();
        },
        baixar: function (dados, nome, tipo) {
            var url = URL.createObjectURL(dados instanceof Blob ? dados : new Blob([dados], { type: tipo || "text/plain;charset=utf-8" }));
            var a = document.createElement("a");
            a.href = url; a.download = nome;
            document.body.appendChild(a); a.click(); a.remove();
            setTimeout(function () { URL.revokeObjectURL(url); }, 5000);
        },
        // bytes -> texto: UTF-8 (com ou sem BOM), UTF-16 com BOM ou Windows-1252
        decodificar: function (bytes) {
            if (bytes[0] === 0xFF && bytes[1] === 0xFE) return { texto: new TextDecoder("utf-16le").decode(bytes), cod: "UTF-16" };
            if (bytes[0] === 0xFE && bytes[1] === 0xFF) return { texto: new TextDecoder("utf-16be").decode(bytes), cod: "UTF-16" };
            try { return { texto: new TextDecoder("utf-8", { fatal: true }).decode(bytes), cod: "UTF-8" }; }
            catch (e) { return { texto: new TextDecoder("windows-1252").decode(bytes), cod: "Windows-1252" }; }
        },
        lerTexto: function (arquivo) {
            return arquivo.arrayBuffer().then(function (b) { return Fer.decodificar(new Uint8Array(b)); });
        },
        // arrastar e soltar arquivos num elemento
        soltar: function (el, cb) {
            el.addEventListener("dragover", function (e) {
                if (e.dataTransfer && Array.prototype.indexOf.call(e.dataTransfer.types, "Files") >= 0) { e.preventDefault(); el.classList.add("soltar"); }
            });
            el.addEventListener("dragleave", function (e) { if (!el.contains(e.relatedTarget)) el.classList.remove("soltar"); });
            el.addEventListener("drop", function (e) {
                el.classList.remove("soltar");
                if (e.dataTransfer && e.dataTransfer.files.length) { e.preventDefault(); cb(Array.prototype.slice.call(e.dataTransfer.files)); }
            });
        },
        // abas simples: botões [data-aba] dentro de el; mostra #aba-<nome>
        abas: function (el, aoMudar) {
            function mudar(nome) {
                el.querySelectorAll("[data-aba]").forEach(function (b) {
                    var a = b.dataset.aba === nome;
                    b.setAttribute("aria-selected", a ? "true" : "false");
                    var p = Fer.$("aba-" + b.dataset.aba);
                    if (p) p.hidden = !a;
                });
                if (aoMudar) aoMudar(nome);
            }
            el.addEventListener("click", function (e) { var b = e.target.closest("[data-aba]"); if (b) mudar(b.dataset.aba); });
            return mudar;
        }
    };
    if (typeof module === "object" && module.exports) module.exports = Fer; else root.Fer = Fer;
})(this);
