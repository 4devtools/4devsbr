/*
 * Interface do Transformador JOLT (usa Jolt de jolt.js e os exemplos de exemplos.js).
 * Os editores são o Ace (cdnjs); se ele não carregar, a página usa caixas de texto simples.
 *
 * Fica salvo no localStorage do navegador:
 *  - "jolt-prefs": opções (transformar ao digitar, ordenar saída, visão da saída);
 *  - "jolt-tabs":  as abas, com a entrada e o spec de cada uma.
 * Um link copiado leva a entrada e o spec no endereço, depois do "#" (que não vai ao servidor).
 */
(function () {
    "use strict";

    var PREFS_KEY = "jolt-prefs";
    var TABS_KEY = "jolt-tabs";
    var ACE_BASE = "https://cdnjs.cloudflare.com/ajax/libs/ace/1.36.5/";
    var LIVE_LIMIT = 2 * 1024 * 1024;   // acima disso, só transforma no botão
    var $ = function (id) { return document.getElementById(id); };
    var EXEMPLOS = window.JOLT_EXEMPLOS || [];

    // ------------------------------------------------------------ armazenamento

    function storageGet(key) {
        try { return JSON.parse(localStorage.getItem(key)); } catch (e) { return null; }
    }
    function storageSet(key, value) {
        try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch (e) { return false; }
    }

    // ------------------------------------------------------------ editores

    function makeEditor(el, label, placeholder, readOnly) {
        if (window.ace) {
            try { return aceEditor(el, placeholder, readOnly); } catch (e) { /* cai para a caixa de texto */ }
        }
        return plainEditor(el, label, placeholder, readOnly);
    }

    function aceEditor(el, placeholder, readOnly) {
        ace.config.set("basePath", ACE_BASE);
        var ed = ace.edit(el), sess = ed.session, Range = ace.require("ace/range").Range, marker = null;
        ed.setTheme("ace/theme/chrome");
        sess.setMode("ace/mode/json5");
        sess.setUseWorker(false);
        sess.setTabSize(2);
        sess.setUseSoftTabs(true);
        ed.setOptions({ fontSize: "13px", showPrintMargin: false, displayIndentGuides: true, foldStyle: "markbegin" });
        if (readOnly) ed.setReadOnly(true);
        if (placeholder) ed.setOption("placeholder", placeholder);
        return {
            get: function () { return ed.getValue(); },
            set: function (text, keepUndo) {
                if (keepUndo) { ed.setValue(text, -1); return; }
                sess.setValue(text);   // troca de aba: começa um histórico novo
            },
            focus: function () { ed.focus(); },
            onChange: function (fn) { ed.on("change", fn); },
            command: function (name, fn) {
                ed.commands.addCommand({ name: name, bindKey: { win: "Ctrl-Enter", mac: "Command-Enter" }, exec: fn });
            },
            mark: function (line, col, msg) {
                this.unmark();
                sess.setAnnotations([{ row: line - 1, column: col - 1, text: msg, type: "error" }]);
                marker = sess.addMarker(new Range(line - 1, 0, line - 1, 1), "ace_error-line", "fullLine");
            },
            unmark: function () {
                sess.clearAnnotations();
                if (marker !== null) { sess.removeMarker(marker); marker = null; }
            },
            goTo: function (line, col) {
                ed.gotoLine(line, Math.max(0, col - 1), true);
                ed.focus();
            },
            resize: function () { ed.resize(); }
        };
    }

    function plainEditor(el, label, placeholder, readOnly) {
        var ta = document.createElement("textarea");
        if (placeholder) ta.placeholder = placeholder;
        ta.spellcheck = false;
        ta.readOnly = !!readOnly;
        ta.setAttribute("autocapitalize", "off");
        ta.setAttribute("autocomplete", "off");
        ta.setAttribute("wrap", "off");
        ta.setAttribute("aria-label", label);
        el.appendChild(ta);
        return {
            get: function () { return ta.value; },
            set: function (text) { ta.value = text; ta.dispatchEvent(new Event("input")); },
            focus: function () { ta.focus(); },
            onChange: function (fn) { ta.addEventListener("input", fn); },
            command: function (name, fn) {
                ta.addEventListener("keydown", function (e) {
                    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") { e.preventDefault(); fn(); }
                });
            },
            mark: function () {},
            unmark: function () {},
            goTo: function (line, col) {
                var lines = ta.value.split("\n"), pos = 0;
                for (var i = 0; i < line - 1 && i < lines.length; i++) pos += lines[i].length + 1;
                pos += col - 1;
                ta.focus();
                ta.setSelectionRange(pos, pos + 1);
            },
            resize: function () {}
        };
    }

    var entrada = makeEditor($("entrada"), "JSON de entrada", "Cole aqui o JSON de entrada ou arraste um arquivo");
    var spec = makeEditor($("spec"), "Spec JOLT", "Escreva o spec JOLT (uma lista de operações) ou escolha um exemplo");
    var saida = makeEditor($("saida"), "Resultado", "", true);
    var editores = { entrada: entrada, spec: spec };

    // ------------------------------------------------------------ opções

    var prefs = (function () {
        var p = { auto: true, ordenar: false, view: "resultado" };
        var saved = storageGet(PREFS_KEY) || {};
        for (var k in saved) if (k in p && saved[k] !== null) p[k] = saved[k];
        return p;
    })();
    function showPrefs() {
        $("optAuto").checked = !!prefs.auto;
        $("optOrdenar").checked = !!prefs.ordenar;
    }
    function readPrefs() {
        prefs.auto = $("optAuto").checked;
        prefs.ordenar = $("optOrdenar").checked;
        storageSet(PREFS_KEY, prefs);
    }

    // ------------------------------------------------------------ status e contagem

    var irPara = null;   // { editor, line, column } do último erro de JSON

    function setStatus(el, text, kind) {
        el.textContent = text;
        el.className = "status" + (el.id === "status" ? "" : " mini") + (kind ? " " + kind : "");
    }
    function tamanho(n) {
        if (n < 1024) return n + " bytes";
        if (n < 1024 * 1024) return (n / 1024).toFixed(1).replace(".", ",") + " KB";
        return (n / 1024 / 1024).toFixed(2).replace(".", ",") + " MB";
    }
    function plural(n, um, varios) { return n.toLocaleString("pt-BR") + " " + (n === 1 ? um : varios); }
    function contar(ed, el) {
        var t = ed.get();
        $(el).textContent = t ? plural(t.split("\n").length, "linha", "linhas") + " · " + tamanho(new Blob([t]).size) : "";
    }

    // ------------------------------------------------------------ transformação

    var ultimo = { text: "", steps: null, erroPasso: -1, erro: null };

    var NOMES_ERRO = {
        SpecException: "Spec inválido",
        TransformException: "Erro ao transformar",
        IllegalArgumentException: "Spec inválido",
        JsonParseException: "JSON inválido"
    };

    function descreverErro(e) {
        var tipo = e.javaType || e.name || "Erro";
        var txt = (NOMES_ERRO[tipo] || "Erro do JOLT") + (e.opIndex !== undefined ? " na operação " + (e.opIndex + 1) + nomeOp(e.opIndex) : "") + "\n" +
            tipo + ": " + e.message;
        if (e.cause) txt += "\nCausa: " + (e.cause.javaType || e.cause.name) + ": " + e.cause.message;
        return txt;
    }
    var opsDoSpec = [];
    function nomeOp(i) { return opsDoSpec[i] ? " (" + opsDoSpec[i] + ")" : ""; }

    function lerJson(qual) {
        var ed = editores[qual], st = $(qual === "entrada" ? "statusEntrada" : "statusSpec");
        var texto = ed.get();
        if (!texto.trim()) {
            ed.unmark();
            setStatus(st, "", "");
            return { vazio: true };
        }
        try {
            var v = Jolt.parse(texto);
            ed.unmark();
            setStatus(st, "", "");
            return { valor: v };
        } catch (e) {
            ed.mark(e.line || 1, e.column || 1, e.message);
            setStatus(st, (qual === "entrada" ? "Entrada" : "Spec") + " com JSON inválido: " + e.message, "erro link");
            st.onclick = function () { ed.goTo(e.line || 1, e.column || 1); };
            return { erro: e };
        }
    }

    function transformar(manual) {
        var st = $("status");
        var inp = lerJson("entrada"), sp = lerJson("spec");
        opsDoSpec = [];
        if (sp.valor && Array.isArray(sp.valor)) {
            opsDoSpec = sp.valor.map(function (o) { return o instanceof Map && typeof o.get("operation") === "string" ? o.get("operation") : "?"; });
        }
        if (inp.erro || sp.erro) {
            setStatus(st, "Corrija o JSON " + (inp.erro && sp.erro ? "da entrada e do spec" : inp.erro ? "da entrada" : "do spec") + " para transformar.", "erro");
            return;
        }
        if (sp.vazio) {
            mostrarSaida("", null, -1, null);
            setStatus(st, "Escreva um spec JOLT ou escolha um exemplo.", "");
            return;
        }
        var input = inp.vazio ? null : inp.valor;
        var passos = [], t0 = performance.now(), out, erro = null;
        try {
            var c = Jolt.chainr(sp.valor);
            out = c.transform(input, null, function (i, op, atual) {
                passos.push({ op: op, text: Jolt.stringify(atual) });
            });
            if (prefs.ordenar) out = Jolt.sortJson(out);
        } catch (e) {
            if (!e.javaType && e.name !== "JsonParseException") { console.error(e); }
            erro = e;
        }
        var ms = performance.now() - t0;
        if (erro) {
            mostrarSaida("", passos, erro.opIndex === undefined ? -1 : erro.opIndex, erro);
            setStatus(st, descreverErro(erro), "erro");
            return;
        }
        var texto = Jolt.stringify(out);
        mostrarSaida(texto, passos, -1, null);
        var n = plural(passos.length, "operação", "operações");
        if (out === null) {
            setStatus(st, "A saída é null: nenhuma regra encontrou dados para copiar. Confira se as chaves do shift batem com a entrada (maiúsculas e minúsculas contam).", "aviso");
        } else {
            setStatus(st, "Pronto: " + n + " em " + (ms < 10 ? ms.toFixed(1).replace(".", ",") : Math.round(ms)) + " ms" + (inp.vazio ? " (entrada vazia: usei null)" : "") + ".", "ok");
        }
    }

    function mostrarSaida(texto, passos, erroPasso, erro) {
        ultimo = { text: texto, steps: passos, erroPasso: erroPasso, erro: erro };
        saida.set(texto, false);
        if (view === "passos") renderPassos();
    }

    // ------------------------------------------------------------ passo a passo

    var view = "resultado";

    function esc(s) { return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"); }
    function realce(json) {
        return esc(json).replace(/("(?:[^"\\]|\\.)*")(\s*:)?|(-?\d+(?:\.\d+)?(?:E-?\d+)?)\b|\b(true|false|null)\b/g, function (m, s, dp, n, b) {
            if (s) return dp ? '<span class="k">' + s + "</span>" + dp : '<span class="s">' + s + "</span>";
            if (n) return '<span class="n">' + n + "</span>";
            return '<span class="b">' + b + "</span>";
        });
    }
    var DICAS = {
        "shift": "copia valores para novos caminhos",
        "default": "acrescenta campos ausentes",
        "remove": "apaga campos",
        "sort": "ordena as chaves",
        "cardinality": "ajusta listas e valores únicos",
        "modify-overwrite-beta": "grava valores e funções",
        "modify-default-beta": "grava se ausente ou null",
        "modify-define-beta": "grava se ausente"
    };
    function renderPassos() {
        var box = $("passos");
        box.innerHTML = "";
        var p = ultimo.steps;
        if (!p || (!p.length && !ultimo.erro)) {
            var v = document.createElement("div");
            v.className = "jolt-vazio";
            v.textContent = "Escreva a entrada e o spec para ver o resultado de cada operação.";
            box.appendChild(v);
            return;
        }
        var total = p.length + (ultimo.erro && ultimo.erroPasso >= 0 ? 1 : 0);
        p.forEach(function (passo, i) { box.appendChild(itemPasso(i, passo.op, passo.text, null, i === total - 1)); });
        if (ultimo.erro && ultimo.erroPasso >= 0) {
            box.appendChild(itemPasso(ultimo.erroPasso, opsDoSpec[ultimo.erroPasso] || "?", null, ultimo.erro, true));
        }
    }
    function itemPasso(i, op, texto, erro, aberto) {
        var d = document.createElement("details");
        d.className = "jolt-passo" + (erro ? " erro" : "");
        d.open = !!aberto;
        var s = document.createElement("summary");
        s.innerHTML = '<span class="num">' + (i + 1) + '</span><span class="op"></span><span class="dica"></span>';
        s.querySelector(".op").textContent = op;
        s.querySelector(".dica").textContent = erro ? "falhou" : (DICAS[op] || "");
        d.appendChild(s);
        var pre = document.createElement("pre");
        if (erro) pre.textContent = descreverErro(erro);
        else if (texto.length > 400000) pre.textContent = texto;
        else pre.innerHTML = realce(texto);
        d.appendChild(pre);
        return d;
    }
    function setView(v) {
        view = v === "passos" ? "passos" : "resultado";
        prefs.view = view;
        $("verResultado").setAttribute("aria-pressed", view === "resultado" ? "true" : "false");
        $("verPassos").setAttribute("aria-pressed", view === "passos" ? "true" : "false");
        $("saida").style.display = view === "passos" ? "none" : "";
        $("passos").hidden = view !== "passos";
        if (view === "passos") renderPassos();
        else saida.resize();
    }

    // ------------------------------------------------------------ formatar mantendo comentários

    function formatarComComentarios(texto) {
        var toks = [], i = 0, n = texto.length, linhaAntes = false;
        while (i < n) {
            var c = texto[i];
            if (c === "\n") { linhaAntes = true; i++; continue; }
            if (/\s/.test(c)) { i++; continue; }
            var t;
            if (c === "/" && texto[i + 1] === "/") {
                var f = texto.indexOf("\n", i);
                if (f < 0) f = n;
                t = { tipo: "com", v: texto.slice(i, f).replace(/\s+$/, "") };
                i = f;
            } else if (c === "/" && texto[i + 1] === "*") {
                var f2 = texto.indexOf("*/", i + 2);
                if (f2 < 0) throw new Error("Comentário /* sem fechamento");
                t = { tipo: "com", v: texto.slice(i, f2 + 2) };
                i = f2 + 2;
            } else if (c === '"') {
                var j = i + 1;
                while (j < n && texto[j] !== '"') { if (texto[j] === "\\") j++; j++; }
                t = { tipo: "str", v: texto.slice(i, j + 1) };
                i = j + 1;
            } else if ("{}[],:".indexOf(c) >= 0) {
                t = { tipo: c, v: c };
                i++;
            } else {
                var k = i;
                while (k < n && !/[\s{}\[\],:"]/.test(texto[k]) && !(texto[k] === "/" && (texto[k + 1] === "/" || texto[k + 1] === "*"))) k++;
                t = { tipo: "lit", v: texto.slice(i, k) };
                i = k;
            }
            t.nl = linhaAntes;
            linhaAntes = false;
            toks.push(t);
        }
        var out = "", nivel = 0, quebra = false, IND = "  ";
        function escreve(s) {
            if (quebra) { out = out.replace(/[ \t]+$/, "") + "\n" + IND.repeat(Math.max(0, nivel)); quebra = false; }
            out += s;
        }
        for (var x = 0; x < toks.length; x++) {
            var tk = toks[x], prox = toks[x + 1];
            switch (tk.tipo) {
                case "{": case "[":
                    if (prox && prox.tipo === (tk.tipo === "{" ? "}" : "]")) { escreve(tk.v + prox.v); x++; break; }
                    escreve(tk.v); nivel++; quebra = true; break;
                case "}": case "]":
                    nivel--; quebra = true; escreve(tk.v); break;
                case ",":
                    escreve(","); quebra = true; break;
                case ":":
                    escreve(": "); break;
                case "com":
                    if (!tk.nl && out && x > 0) { quebra = false; out = out.replace(/[ \t]+$/, "") + " " + tk.v; }
                    else { if (out) quebra = true; escreve(tk.v); }
                    quebra = true;
                    break;
                default:
                    escreve(tk.v);
            }
        }
        return out.replace(/[ \t]+$/gm, "") + "\n";
    }

    function formatar(qual) {
        var ed = editores[qual], r = lerJson(qual);
        if (r.vazio) return;
        if (r.erro) { ed.goTo(r.erro.line || 1, r.erro.column || 1); return; }
        try {
            ed.set(formatarComComentarios(ed.get()).replace(/\n$/, ""), true);
        } catch (e) {
            ed.set(Jolt.stringify(r.valor), true);
        }
    }

    // ------------------------------------------------------------ abas

    var tabs = null, saveTimer = null, applying = false;

    function newTab(name) {
        tabs.seq = (tabs.seq || 0) + 1;
        return { id: "t" + Date.now().toString(36) + tabs.seq, name: name || ("JOLT " + tabs.seq), input: "", spec: "" };
    }
    function findTab(id) {
        for (var i = 0; i < tabs.tabs.length; i++) if (tabs.tabs[i].id === id) return i;
        return -1;
    }
    function current() { return tabs ? tabs.tabs[findTab(tabs.active)] : null; }
    function capture() {
        var t = current();
        if (!t) return;
        t.input = entrada.get();
        t.spec = spec.get();
    }
    function persist() {
        if (!tabs) return;
        if (!storageSet(TABS_KEY, tabs) && !persist.warned) {
            persist.warned = true;
            setStatus($("status"), "Não foi possível salvar as abas no navegador: o espaço de armazenamento acabou. Feche abas com JSONs grandes.", "erro");
        }
    }
    function saveSoon() {
        if (applying) return;
        clearTimeout(saveTimer);
        saveTimer = setTimeout(function () { capture(); persist(); }, 400);
    }
    function applyTab() {
        var t = current();
        applying = true;
        entrada.set(t ? t.input || "" : "", false);
        spec.set(t ? t.spec || "" : "", false);
        applying = false;
        contar(entrada, "contaEntrada");
        contar(spec, "contaSpec");
        rodarSeCabe(true);
    }
    function renderTabs() {
        var list = document.querySelector(".jolt-tab-list");
        list.innerHTML = "";
        tabs.tabs.forEach(function (t) {
            var li = document.createElement("li");
            li.className = "jolt-tab" + (t.id === tabs.active ? " active" : "");
            li.setAttribute("role", "tab");
            li.setAttribute("aria-selected", t.id === tabs.active ? "true" : "false");
            li.setAttribute("tabindex", "0");
            li.dataset.id = t.id;
            li.title = "Clique para abrir, duplo clique para renomear";
            var label = document.createElement("span");
            label.className = "jolt-tab-name";
            label.textContent = t.name;
            li.appendChild(label);
            var close = document.createElement("button");
            close.type = "button";
            close.className = "jolt-tab-close";
            close.setAttribute("aria-label", "Fechar " + t.name);
            close.title = "Fechar aba";
            close.innerHTML = "&times;";
            li.appendChild(close);
            list.appendChild(li);
        });
        var act = list.querySelector(".jolt-tab.active");
        if (act && act.scrollIntoView) act.scrollIntoView({ block: "nearest", inline: "nearest" });
    }
    function activate(id) {
        if (id === tabs.active) return;
        capture();
        tabs.active = id;
        applyTab();
        persist();
        renderTabs();
    }
    function addTab(name, input, specTxt) {
        capture();
        var t = newTab(typeof name === "string" ? name : null);
        if (typeof input === "string") t.input = input;
        if (typeof specTxt === "string") t.spec = specTxt;
        tabs.tabs.push(t);
        tabs.active = t.id;
        applyTab();
        persist();
        renderTabs();
        entrada.focus();
    }
    function closeTab(id) {
        var i = findTab(id);
        if (i < 0) return;
        if (id === tabs.active) capture();
        var t = tabs.tabs[i];
        if (((t.input || "").trim() || (t.spec || "").trim()) && !confirm('Fechar a aba "' + t.name + '"? A entrada e o spec dela serão perdidos.')) return;
        tabs.tabs.splice(i, 1);
        if (!tabs.tabs.length) tabs.tabs.push(newTab());
        if (id === tabs.active) {
            tabs.active = tabs.tabs[Math.min(i, tabs.tabs.length - 1)].id;
            applyTab();
        }
        persist();
        renderTabs();
    }
    function renameTab(li) {
        var t = tabs.tabs[findTab(li.dataset.id)];
        if (!t) return;
        var label = li.querySelector(".jolt-tab-name");
        var input = document.createElement("input");
        input.type = "text";
        input.className = "jolt-tab-rename";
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
            renderTabs();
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
    // aba vazia, ou a aba de boas-vindas com o exemplo inicial sem alterações
    function abaVazia() {
        var t = current(), i = entrada.get(), s = spec.get();
        if (!t || (!i.trim() && !s.trim())) return true;
        return !!EXEMPLOS[0] && i === EXEMPLOS[0].input && s === EXEMPLOS[0].spec && tabs.tabs.length === 1;
    }
    // abre na aba atual se ela estiver vazia, senão numa aba nova
    function abrir(nome, input, specTxt) {
        if (abaVazia()) {
            var t = current();
            if (t && (/^JOLT \d+$/.test(t.name) || t.name === "Inception")) t.name = nome;
            entrada.set(input, true);
            spec.set(specTxt, true);
            capture();
            persist();
            renderTabs();
            transformar(true);
        } else {
            addTab(nome, input, specTxt);
        }
    }

    function initTabs() {
        var bar = $("jolt-tabs"), list = bar.querySelector(".jolt-tab-list");
        var saved = storageGet(TABS_KEY);
        if (saved && saved.tabs && saved.tabs.length) {
            tabs = saved;
        } else {
            tabs = { active: null, seq: 0, tabs: [] };
            var first = newTab("Inception");
            var ex = EXEMPLOS[0];
            if (ex) { first.input = ex.input; first.spec = ex.spec; }
            tabs.tabs.push(first);
            tabs.active = first.id;
        }
        if (findTab(tabs.active) < 0) tabs.active = tabs.tabs[0].id;

        list.addEventListener("click", function (e) {
            var li = e.target.closest(".jolt-tab");
            if (!li) return;
            if (e.target.closest(".jolt-tab-close")) { closeTab(li.dataset.id); return; }
            activate(li.dataset.id);
        });
        list.addEventListener("auxclick", function (e) {
            var li = e.target.closest(".jolt-tab");
            if (li && e.button === 1) { e.preventDefault(); closeTab(li.dataset.id); }
        });
        list.addEventListener("dblclick", function (e) {
            var li = e.target.closest(".jolt-tab");
            if (li && !e.target.closest(".jolt-tab-close")) renameTab(li);
        });
        list.addEventListener("keydown", function (e) {
            var li = e.target.closest(".jolt-tab");
            if (!li || e.target.tagName === "INPUT") return;
            if (e.key === "Enter" || e.key === " ") { e.preventDefault(); activate(li.dataset.id); }
            else if (e.key === "F2") { e.preventDefault(); renameTab(li); }
            else if (e.key === "Delete") { e.preventDefault(); closeTab(li.dataset.id); }
        });
        bar.querySelector(".jolt-tab-add").addEventListener("click", function () { addTab(); });

        // outra janela com a página aberta mudou as abas ou as opções
        window.addEventListener("storage", function (e) {
            if (e.key === PREFS_KEY && e.newValue) {
                var p = storageGet(PREFS_KEY);
                if (p) { prefs.auto = !!p.auto; prefs.ordenar = !!p.ordenar; showPrefs(); }
                return;
            }
            if (e.key !== TABS_KEY || !e.newValue) return;
            var s = storageGet(TABS_KEY);
            if (!s || !s.tabs || !s.tabs.length) return;
            var keep = tabs.active;
            tabs = s;
            if (findTab(keep) >= 0) {
                tabs.active = keep;
                capture();
            } else {
                tabs.active = tabs.tabs[0].id;
                applyTab();
            }
            renderTabs();
        });

        bar.hidden = false;
        renderTabs();
        applyTab();
    }

    // ------------------------------------------------------------ link compartilhável

    function b64url(bytes) {
        var s = "";
        for (var i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
        return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    }
    function deB64url(s) {
        s = s.replace(/-/g, "+").replace(/_/g, "/");
        while (s.length % 4) s += "=";
        var bin = atob(s), out = new Uint8Array(bin.length);
        for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
        return out;
    }
    function lerStream(stream) { return new Response(stream).arrayBuffer().then(function (b) { return new Uint8Array(b); }); }
    function compactar(texto) {
        var bytes = new TextEncoder().encode(texto);
        if (typeof CompressionStream === "undefined") return Promise.resolve("j=" + b64url(bytes));
        var cs = new Blob([bytes]).stream().pipeThrough(new CompressionStream("deflate-raw"));
        return lerStream(cs).then(function (z) { return "z=" + b64url(z); });
    }
    function descompactar(hash) {
        var tipo = hash.slice(0, 2), dado = hash.slice(2);
        var bytes = deB64url(dado);
        if (tipo === "j=") return Promise.resolve(new TextDecoder().decode(bytes));
        var ds = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
        return lerStream(ds).then(function (b) { return new TextDecoder().decode(b); });
    }
    function compartilhar() {
        capture();
        var t = current();
        compactar(JSON.stringify({ n: t.name, i: entrada.get(), s: spec.get() })).then(function (h) {
            var url = location.origin + location.pathname + "#" + h;
            var aviso = url.length > 8000 ? " O link ficou grande (" + tamanho(url.length) + "): alguns aplicativos de mensagem podem cortá-lo." : "";
            copiarTexto(url, "Link copiado. Quem abrir verá esta entrada e este spec numa aba nova." + aviso);
        }).catch(function () {
            setStatus($("status"), "Não foi possível gerar o link neste navegador.", "erro");
        });
    }
    function lerHash() {
        var h = location.hash.slice(1);
        if (!h) return;
        if (/^[zj]=/.test(h)) {
            descompactar(h).then(function (txt) {
                var o = JSON.parse(txt);
                abrir(o.n ? o.n + " (link)" : "Link compartilhado", o.i || "", o.s || "");
                history.replaceState(null, "", location.pathname);
            }).catch(function () {
                setStatus($("status"), "O link está incompleto ou corrompido: não consegui abrir a entrada e o spec.", "erro");
            });
            return;
        }
        // #inception, #shift... abre o exemplo, como no jolt-demo
        for (var i = 0; i < EXEMPLOS.length; i++) {
            if (EXEMPLOS[i].id === h) { carregarExemplo(EXEMPLOS[i]); return; }
        }
    }

    // ------------------------------------------------------------ ações

    function copiarTexto(texto, msg) {
        function ok() { setStatus($("status"), msg, "ok"); }
        if (navigator.clipboard && window.isSecureContext) {
            navigator.clipboard.writeText(texto).then(ok, function () { copiaAntiga(texto) ? ok() : falhou(); });
        } else if (copiaAntiga(texto)) ok();
        else falhou();
        function falhou() { setStatus($("status"), "Não foi possível copiar automaticamente. Selecione e copie com Ctrl+C.", "aviso"); }
    }
    function copiaAntiga(texto) {
        var ta = document.createElement("textarea");
        ta.value = texto;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        var r = false;
        try { r = document.execCommand("copy"); } catch (e) { r = false; }
        document.body.removeChild(ta);
        return r;
    }
    function baixar() {
        if (!ultimo.text) { setStatus($("status"), "Ainda não há resultado para baixar.", "aviso"); return; }
        var blob = new Blob([ultimo.text + "\n"], { type: "application/json" });
        var a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = (current() ? current().name.replace(/[^\w\- ]+/g, "").trim() || "saida" : "saida") + ".json";
        document.body.appendChild(a);
        a.click();
        setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    }
    function abrirArquivo(file, destino) {
        if (!file) return;
        var r = new FileReader();
        r.onload = function () {
            var ed = destino === "spec" ? spec : entrada;
            ed.set(String(r.result).replace(/^﻿/, ""), true);
            ed.focus();
        };
        r.onerror = function () { setStatus($("status"), "Não foi possível ler o arquivo " + file.name + ".", "erro"); };
        r.readAsText(file);
    }
    function carregarExemplo(ex) {
        // "shift: renomear campos" vira a aba "Renomear campos"
        var nome = ex.nome.indexOf(":") >= 0 ? ex.nome.slice(ex.nome.indexOf(":") + 1).trim() : ex.nome.replace(/\s*\(.*$/, "");
        abrir(nome.charAt(0).toUpperCase() + nome.slice(1), ex.input, ex.spec);
    }
    function rodarSeCabe(trocaDeAba) {
        var tam = entrada.get().length + spec.get().length;
        if (tam <= LIVE_LIMIT && (prefs.auto || trocaDeAba)) transformar(false);
        else if (tam > LIVE_LIMIT) setStatus($("status"), "Entrada grande (" + tamanho(tam) + "): clique em Transformar.", "aviso");
    }

    // ------------------------------------------------------------ eventos

    var liveTimer = null;
    function aoEditar(qual) {
        return function () {
            if (applying) return;
            contar(editores[qual], qual === "entrada" ? "contaEntrada" : "contaSpec");
            saveSoon();
            clearTimeout(liveTimer);
            liveTimer = setTimeout(function () {
                if (prefs.auto) rodarSeCabe(false);
                else { lerJson("entrada"); lerJson("spec"); }
            }, 350);
        };
    }
    entrada.onChange(aoEditar("entrada"));
    spec.onChange(aoEditar("spec"));

    [entrada, spec, saida].forEach(function (ed) { ed.command("transformar", function () { transformar(true); }); });
    document.addEventListener("keydown", function (e) {
        if ((e.ctrlKey || e.metaKey) && e.key === "Enter" && !e.defaultPrevented) {
            e.preventDefault();
            transformar(true);
        }
    });

    $("btnTransformar").addEventListener("click", function () { transformar(true); });
    $("optAuto").addEventListener("change", function () { readPrefs(); if (prefs.auto) transformar(false); });
    $("optOrdenar").addEventListener("change", function () { readPrefs(); transformar(false); });
    $("fmtEntrada").addEventListener("click", function () { formatar("entrada"); });
    $("fmtSpec").addEventListener("click", function () { formatar("spec"); });
    $("btnCopiar").addEventListener("click", function () {
        if (!ultimo.text) { setStatus($("status"), "Ainda não há resultado para copiar.", "aviso"); return; }
        copiarTexto(ultimo.text, "Resultado copiado.");
    });
    $("btnBaixar").addEventListener("click", baixar);
    $("btnCompartilhar").addEventListener("click", compartilhar);
    $("btnArquivo").addEventListener("click", function () { $("arquivo").click(); });
    $("arquivo").addEventListener("change", function () { abrirArquivo(this.files[0], "entrada"); this.value = ""; });
    $("btnLimpar").addEventListener("click", function () {
        if ((entrada.get().trim() || spec.get().trim()) && !confirm("Apagar a entrada e o spec desta aba?")) return;
        entrada.set("", true);
        spec.set("", true);
        mostrarSaida("", null, -1, null);
        setStatus($("status"), "", "");
        entrada.focus();
        saveSoon();
    });
    $("verResultado").addEventListener("click", function () { setView("resultado"); storageSet(PREFS_KEY, prefs); });
    $("verPassos").addEventListener("click", function () { setView("passos"); storageSet(PREFS_KEY, prefs); });

    var sel = $("exemplos");
    EXEMPLOS.forEach(function (ex, i) {
        var o = document.createElement("option");
        o.value = String(i);
        o.textContent = ex.nome;
        sel.appendChild(o);
    });
    sel.addEventListener("change", function () {
        var ex = EXEMPLOS[+sel.value];
        sel.value = "";
        if (ex) carregarExemplo(ex);
    });

    // arrastar arquivos para a entrada ou para o spec
    [["painelEntrada", "entrada"], ["painelSpec", "spec"]].forEach(function (par) {
        var painel = $(par[0]);
        painel.addEventListener("dragover", function (e) {
            if (e.dataTransfer && Array.prototype.indexOf.call(e.dataTransfer.types, "Files") >= 0) {
                e.preventDefault();
                painel.classList.add("arrastando");
            }
        });
        painel.addEventListener("dragleave", function () { painel.classList.remove("arrastando"); });
        painel.addEventListener("drop", function (e) {
            painel.classList.remove("arrastando");
            if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length) {
                e.preventDefault();
                e.stopPropagation();
                abrirArquivo(e.dataTransfer.files[0], par[1]);
            }
        }, true);
    });

    window.addEventListener("beforeunload", function () { capture(); persist(); });
    document.addEventListener("visibilitychange", function () {
        if (document.visibilityState === "hidden") { capture(); persist(); }
    });
    window.addEventListener("hashchange", lerHash);

    showPrefs();
    setView(prefs.view);
    initTabs();
    lerHash();
})();
