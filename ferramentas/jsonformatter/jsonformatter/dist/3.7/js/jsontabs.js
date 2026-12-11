/*
 * Abas do formatador JSON.
 * Cada aba guarda o conteúdo dos editores de entrada e saída. O estado fica
 * no localStorage do navegador (chave "jf-tabs") e é restaurado ao abrir a página.
 * Carregar depois de jsontools-min.js e antes do document ready.
 */
(function () {
    "use strict";

    var STORAGE_KEY = "jf-tabs";
    var state = null;      // { active: id, seq: n, tabs: [{id, name, input, output, outputMode}] }
    var ready = false;
    var saveTimer = null;
    var bar, list;

    function storageOk() {
        try { return !!window.localStorage; } catch (e) { return false; }
    }

    /*
     * Compactação para caber mais no localStorage (~5 MB por site).
     * Só remove espaços e quebras de linha fora das strings: números, escapes e a
     * ordem das chaves ficam exatamente como o usuário digitou (JSON.parse/stringify
     * arredondaria números grandes, como IDs de 64 bits).
     */
    function isJson(text) {
        if (!text || !text.trim()) return false;
        try { JSON.parse(text); return true; } catch (e) { return false; }
    }

    function stripSpaces(text) {
        var out = [], inStr = false, start = 0;
        for (var i = 0; i < text.length; i++) {
            var c = text.charAt(i);
            if (inStr) {
                if (c === "\\") i++;
                else if (c === '"') inStr = false;
            } else if (c === '"') {
                inStr = true;
            } else if (c === " " || c === "\n" || c === "\r" || c === "\t") {
                if (i > start) out.push(text.slice(start, i));
                start = i + 1;
            }
        }
        if (start < text.length) out.push(text.slice(start));
        return out.join("");
    }

    // Devolve o JSON compactado, ou o próprio texto se ele não for um JSON válido.
    function compact(text) {
        return isJson(text) ? stripSpaces(text) : (text || "");
    }

    // Indenta um JSON já compactado, mantendo o texto de cada valor intacto.
    function pretty(text, size) {
        var pad = new Array(size + 1).join(" ");
        var out = [], depth = 0, inStr = false;
        function nl() { out.push("\n" + new Array(depth + 1).join(pad)); }
        for (var i = 0; i < text.length; i++) {
            var c = text.charAt(i);
            if (inStr) {
                out.push(c);
                if (c === "\\") { out.push(text.charAt(i + 1)); i++; }
                else if (c === '"') inStr = false;
                continue;
            }
            if (c === '"') { inStr = true; out.push(c); }
            else if (c === "{" || c === "[") {
                var close = c === "{" ? "}" : "]";
                if (text.charAt(i + 1) === close) { out.push(c + close); i++; }
                else { out.push(c); depth++; nl(); }
            }
            else if (c === "}" || c === "]") { depth--; nl(); out.push(c); }
            else if (c === ",") { out.push(c); nl(); }
            else if (c === ":") out.push(": ");
            else out.push(c);
        }
        return out.join("");
    }

    // Indentação usada no texto (0 se estiver em uma linha só).
    function indentOf(text) {
        var m = /\n( +)\S/.exec(text || "");
        return m ? Math.min(m[1].length, 8) : 0;
    }

    // Estado em memória -> forma gravada no localStorage.
    function encode(st) {
        return JSON.stringify({
            active: st.active,
            seq: st.seq,
            tabs: st.tabs.map(function (t) {
                var r = { id: t.id, name: t.name, input: compact(t.input), outputMode: t.outputMode };
                if (isJson(t.output)) {
                    r.output = stripSpaces(t.output);
                    r.outputIndent = indentOf(t.output);
                } else {
                    r.output = t.output || "";
                }
                return r;
            })
        });
    }

    // Forma gravada -> estado em memória. A saída volta indentada como estava;
    // a entrada fica compactada.
    function decode(raw) {
        try {
            var s = JSON.parse(raw);
            if (!s || !s.tabs || !s.tabs.length) return null;
            s.tabs.forEach(function (t) {
                if (t.outputIndent && t.output) t.output = pretty(t.output, t.outputIndent);
                delete t.outputIndent;
            });
            return s;
        } catch (e) {
            return null;
        }
    }

    function load() {
        if (!storageOk()) return null;
        try { return decode(localStorage.getItem(STORAGE_KEY)); } catch (e) { return null; }
    }

    function persist() {
        if (!storageOk() || !state) return;
        try {
            localStorage.setItem(STORAGE_KEY, encode(state));
        } catch (e) {
            // Cota do localStorage estourada: avisa uma vez, o trabalho continua na memória.
            if (!persist.warned) {
                persist.warned = true;
                if (window.showErrorDialog) {
                    showErrorDialog("Não foi possível salvar as abas no navegador: o espaço de armazenamento acabou. Feche abas com JSONs grandes.");
                }
            }
        }
    }

    function newTab(name, input) {
        state.seq = (state.seq || 0) + 1;
        return { id: "t" + Date.now().toString(36) + state.seq, name: name || ("Aba " + state.seq), input: input || "", output: "", outputMode: "code" };
    }

    function findTab(id) {
        for (var i = 0; i < state.tabs.length; i++) if (state.tabs[i].id === id) return i;
        return -1;
    }

    function current() {
        return state.tabs[findTab(state.active)];
    }

    // Copia o conteúdo dos editores para a aba ativa.
    function capture() {
        if (!ready) return;
        var t = current();
        if (!t) return;
        try { t.input = inputEditor.getText(); } catch (e) {}
        try {
            t.outputMode = outputEditor.getMode ? outputEditor.getMode() : "code";
            t.output = outputEditor.getText();
        } catch (e) {}
    }

    // Coloca o conteúdo da aba ativa nos editores.
    function apply() {
        var t = current();
        if (!t) return;
        try { if (window.hideMessage) hideMessage(); } catch (e) {}
        try { inputEditor.setText(t.input || ""); } catch (e) {}
        try {
            if (outputEditor.setMode && t.outputMode && outputEditor.getMode() !== t.outputMode) {
                outputEditor.setMode(t.outputMode);
            }
            outputEditor.setText(t.output || "");
        } catch (e) {
            try { outputEditor.setText(""); } catch (e2) {}
        }
        // Mantém a chave antiga do formatador em sincronia com a aba ativa.
        try { if (window.saveToLocalStorage) saveToLocalStorage(t.input || ""); } catch (e) {}
    }

    function saveSoon() {
        clearTimeout(saveTimer);
        saveTimer = setTimeout(function () { capture(); persist(); }, 400);
    }

    function render() {
        list.innerHTML = "";
        state.tabs.forEach(function (t) {
            var li = document.createElement("li");
            li.className = "jf-tab" + (t.id === state.active ? " active" : "");
            li.setAttribute("role", "tab");
            li.setAttribute("aria-selected", t.id === state.active ? "true" : "false");
            li.setAttribute("tabindex", "0");
            li.dataset.id = t.id;
            li.title = "Clique para abrir, duplo clique para renomear";

            var label = document.createElement("span");
            label.className = "jf-tab-name";
            label.textContent = t.name;
            li.appendChild(label);

            var close = document.createElement("button");
            close.type = "button";
            close.className = "jf-tab-close";
            close.setAttribute("aria-label", "Fechar " + t.name);
            close.title = "Fechar aba";
            close.innerHTML = "&times;";
            li.appendChild(close);

            list.appendChild(li);
        });
        var act = list.querySelector(".jf-tab.active");
        if (act && act.scrollIntoView) act.scrollIntoView({ block: "nearest", inline: "nearest" });
    }

    function activate(id) {
        if (id === state.active) return;
        capture();
        state.active = id;
        apply();
        persist();
        render();
    }

    function addTab() {
        capture();
        var t = newTab();
        state.tabs.push(t);
        state.active = t.id;
        apply();
        persist();
        render();
        try { inputEditor.focus(); } catch (e) {}
    }

    function closeTab(id) {
        var i = findTab(id);
        if (i < 0) return;
        if (id === state.active) capture();
        var t = state.tabs[i];
        if ((t.input || "").trim() && !confirm('Fechar a aba "' + t.name + '"? O conteúdo dela será perdido.')) return;

        state.tabs.splice(i, 1);
        if (!state.tabs.length) state.tabs.push(newTab());
        if (id === state.active) {
            state.active = state.tabs[Math.min(i, state.tabs.length - 1)].id;
            apply();
        }
        persist();
        render();
    }

    function renameTab(li) {
        var t = state.tabs[findTab(li.dataset.id)];
        if (!t) return;
        var label = li.querySelector(".jf-tab-name");
        var input = document.createElement("input");
        input.type = "text";
        input.className = "jf-tab-rename";
        input.value = t.name;
        input.maxLength = 40;
        label.replaceWith(input);
        input.focus();
        input.select();

        var done = false;
        function finish(save) {
            if (done) return;
            done = true;
            var v = input.value.trim();
            if (save && v) t.name = v;
            persist();
            render();
        }
        input.addEventListener("keydown", function (e) {
            if (e.key === "Enter") finish(true);
            else if (e.key === "Escape") finish(false);
            e.stopPropagation();
        });
        input.addEventListener("blur", function () { finish(true); });
        input.addEventListener("click", function (e) { e.stopPropagation(); });
        input.addEventListener("dblclick", function (e) { e.stopPropagation(); });
    }

    function buildBar() {
        bar = document.getElementById("jf-tabs");
        if (!bar) return false;
        list = bar.querySelector(".jf-tab-list");

        list.addEventListener("click", function (e) {
            var li = e.target.closest(".jf-tab");
            if (!li) return;
            if (e.target.closest(".jf-tab-close")) { closeTab(li.dataset.id); return; }
            activate(li.dataset.id);
        });
        list.addEventListener("auxclick", function (e) {
            // Clique do meio fecha a aba, como no navegador.
            var li = e.target.closest(".jf-tab");
            if (li && e.button === 1) { e.preventDefault(); closeTab(li.dataset.id); }
        });
        list.addEventListener("dblclick", function (e) {
            var li = e.target.closest(".jf-tab");
            if (li && !e.target.closest(".jf-tab-close")) renameTab(li);
        });
        list.addEventListener("keydown", function (e) {
            var li = e.target.closest(".jf-tab");
            if (!li || e.target.tagName === "INPUT") return;
            if (e.key === "Enter" || e.key === " ") { e.preventDefault(); activate(li.dataset.id); }
            else if (e.key === "F2") { e.preventDefault(); renameTab(li); }
            else if (e.key === "Delete") { e.preventDefault(); closeTab(li.dataset.id); }
        });
        bar.querySelector(".jf-tab-add").addEventListener("click", addTab);
        return true;
    }

    function init() {
        if (ready) return;
        if (typeof inputEditor === "undefined" || !inputEditor || typeof outputEditor === "undefined" || !outputEditor) {
            // Os editores são criados no document ready pelo jsontools; tenta de novo em seguida.
            return setTimeout(init, 50);
        }
        if (!buildBar()) return;

        state = load();
        if (!state) {
            // Primeira visita com abas: aproveita o JSON que o formatador já guardava.
            state = { active: null, seq: 0, tabs: [] };
            var first = newTab(null, inputEditor.getText());
            state.tabs.push(first);
            state.active = first.id;
        }
        if (findTab(state.active) < 0) state.active = state.tabs[0].id;

        ready = true;
        apply();
        persist();
        render();
        bar.hidden = false;

        // Salva enquanto o usuário edita ou usa os botões (formatar, minificar, converter...).
        var header = document.querySelector("header");
        if (header) {
            header.addEventListener("click", saveSoon, true);
            header.addEventListener("keyup", saveSoon, true);
            header.addEventListener("paste", saveSoon, true);
            header.addEventListener("change", saveSoon, true);
        }
        window.addEventListener("beforeunload", function () { capture(); persist(); });
        document.addEventListener("visibilitychange", function () {
            if (document.visibilityState === "hidden") { capture(); persist(); }
        });

        // Outra janela do navegador com a página aberta mudou as abas: recarrega a lista.
        window.addEventListener("storage", function (e) {
            if (e.key !== STORAGE_KEY || !e.newValue) return;
            try {
                var s = decode(e.newValue);
                if (s) {
                    var keep = state.active;
                    state = s;
                    if (findTab(keep) >= 0) {
                        // A aba aberta aqui continua existindo: mantém o que está nos editores.
                        state.active = keep;
                        capture();
                    } else {
                        apply();
                    }
                    render();
                }
            } catch (err) {}
        });
    }

    // Botão "Apply": copia o resultado (painel da direita) para o painel de entrada,
    // exatamente como está, sem reprocessar o JSON.
    window.applyOutput = function () {
        if (typeof inputEditor === "undefined" || typeof outputEditor === "undefined") return;
        var text = "";
        try { text = outputEditor.getText(); } catch (e) {}
        if (!text || !text.trim()) return;
        try { if (window.hideMessage) hideMessage(); } catch (e) {}
        inputEditor.setText(text);
        try { if (window.saveToLocalStorage) saveToLocalStorage(text); } catch (e) {}
        if (ready) { capture(); persist(); }
    };

    // O jsontools também guarda a entrada na chave antiga (#viewname): grava compactada.
    if (typeof window.saveToLocalStorage === "function") {
        var originalSave = window.saveToLocalStorage;
        window.saveToLocalStorage = function (text) {
            return originalSave.call(this, compact(text));
        };
    }

    // O jsontools chama saveChanges a cada alteração no editor de entrada.
    if (typeof window.saveChanges === "function") {
        var original = window.saveChanges;
        window.saveChanges = function () {
            var r = original.apply(this, arguments);
            if (ready) saveSoon();
            return r;
        };
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", function () { setTimeout(init, 0); });
    } else {
        setTimeout(init, 0);
    }
})();
