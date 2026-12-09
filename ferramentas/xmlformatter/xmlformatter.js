/*
 * Interface do formatador e validador de XML (usa XmlFormat de xmlformat.js).
 * Os editores são o Ace (cdnjs); se ele não carregar, a página usa caixas de texto simples.
 *
 * Fica salvo no localStorage do navegador:
 *  - "xmlf-prefs": opções escolhidas (indentação, atributos, quebra de linha...);
 *  - "xmlf-tabs":  as abas, com o XML de entrada, o resultado, a última ação
 *                  (formatar / minificar / json) e a visão (código ou árvore) de cada uma.
 */
(function () {
    "use strict";

    var PREFS_KEY = "xmlf-prefs";
    var TABS_KEY = "xmlf-tabs";
    var ACE_BASE = "https://cdnjs.cloudflare.com/ajax/libs/ace/1.36.5/";
    var LIVE_LIMIT = 3 * 1024 * 1024;   // acima disso, só valida ao clicar
    var $ = function (id) { return document.getElementById(id); };

    var status = $("status"), arvore = $("arvore"), saidaBox = $("saida");

    var EXEMPLO =
        '<?xml version="1.0" encoding="UTF-8"?>\n' +
        '<!-- Pedido de exemplo -->\n' +
        '<pedido id="1042" data="2026-12-09" xmlns:pg="urn:4devsbr:pagamento"><cliente tipo="PF"><nome>Ana Souza</nome>' +
        '<email>ana@exemplo.com</email><endereco cidade="São Paulo" uf="SP" cep="01310-100"/></cliente><itens>' +
        '<item sku="A1" qtd="2"><descricao>Caneca &amp; pires</descricao><preco moeda="BRL">29.90</preco></item>' +
        '<item sku="B7" qtd="1"><descricao>Café em grãos 1 kg</descricao><preco moeda="BRL">74.50</preco></item></itens>' +
        '<obs><![CDATA[Entregar após as 14h <portaria>]]></obs><nota>Cliente <b>VIP</b> desde 2021</nota>' +
        '<pg:pagamento pg:forma="pix" pg:status="aprovado"><pg:valor>134.30</pg:valor></pg:pagamento></pedido>';

    // ------------------------------------------------------------ armazenamento

    function storageGet(key) {
        try { return JSON.parse(localStorage.getItem(key)); } catch (e) { return null; }
    }

    function storageSet(key, value) {
        try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch (e) { return false; }
    }

    // ------------------------------------------------------------ editores

    function makeEditor(el, label, placeholder) {
        if (window.ace) {
            try { return aceEditor(el, placeholder); } catch (e) { /* cai para a caixa de texto */ }
        }
        return plainEditor(el, label, placeholder);
    }

    function aceEditor(el, placeholder) {
        ace.config.set("basePath", ACE_BASE);
        var ed = ace.edit(el), sess = ed.session, Range = ace.require("ace/range").Range, marker = null;
        ed.setTheme("ace/theme/chrome");
        sess.setMode("ace/mode/xml");
        sess.setUseWorker(false);
        sess.setTabSize(2);
        sess.setUseSoftTabs(true);
        ed.setOptions({ fontSize: "13px", showPrintMargin: false, displayIndentGuides: true, foldStyle: "markbegin" });
        if (placeholder) ed.setOption("placeholder", placeholder);
        return {
            get: function () { return ed.getValue(); },
            set: function (text, keepUndo) {
                if (keepUndo) { ed.setValue(text, -1); return; }
                sess.setValue(text);   // troca de aba: começa um histórico novo
            },
            mode: function (m) { sess.setMode("ace/mode/" + m); },
            wrap: function (on) { sess.setUseWrapMode(!!on); },
            indent: function (unit) {
                sess.setUseSoftTabs(unit !== "tab");
                sess.setTabSize(unit === "tab" ? 4 : parseInt(unit, 10) || 2);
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

    function plainEditor(el, label, placeholder) {
        var ta = document.createElement("textarea");
        if (placeholder) ta.placeholder = placeholder;
        ta.spellcheck = false;
        ta.setAttribute("autocapitalize", "off");
        ta.setAttribute("autocomplete", "off");
        ta.setAttribute("wrap", "off");
        ta.setAttribute("aria-label", label);
        el.appendChild(ta);
        return {
            get: function () { return ta.value; },
            set: function (text) { ta.value = text; ta.dispatchEvent(new Event("input")); },
            mode: function () {},
            wrap: function (on) { ta.setAttribute("wrap", on ? "soft" : "off"); ta.style.whiteSpace = on ? "pre-wrap" : "pre"; },
            indent: function () {},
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

    var entrada = makeEditor($("entrada"), "Cole seu XML aqui",
        "Cole seu XML aqui, arraste um arquivo ou use Mais opções > Exemplo");
    var saida = makeEditor(saidaBox, "Resultado");

    // ------------------------------------------------------------ opções

    var prefs = (function () {
        var p = { indent: "2", attrs: "inline", wrap: false, removeComments: false, painel: false };
        var saved = storageGet(PREFS_KEY) || {};
        for (var k in saved) if (k in p && saved[k] !== null) p[k] = saved[k];
        return p;
    })();

    function fmtOptions() {
        return { indent: prefs.indent, attrs: prefs.attrs, width: 100, removeComments: !!prefs.removeComments };
    }

    function showPrefs() {
        $("optIndent").value = String(prefs.indent);
        $("optAttrs").value = prefs.attrs;
        $("optWrap").checked = !!prefs.wrap;
        $("optRemoveComments").checked = !!prefs.removeComments;
        $("maisOpcoes").open = !!prefs.painel;
        entrada.wrap(prefs.wrap);
        saida.wrap(prefs.wrap);
        entrada.indent(prefs.indent);
        saida.indent(prefs.indent);
    }

    function readPrefs() {
        prefs.indent = $("optIndent").value;
        prefs.attrs = $("optAttrs").value;
        prefs.wrap = $("optWrap").checked;
        prefs.removeComments = $("optRemoveComments").checked;
        prefs.painel = $("maisOpcoes").open;
        storageSet(PREFS_KEY, prefs);
    }

    // ------------------------------------------------------------ status e contagem

    var lastError = null;

    function setStatus(text, kind) {
        status.textContent = text;
        status.className = "status" + (kind ? " " + kind : "");
        status.title = kind === "erro" && lastError ? "Clique para ir até o erro" : "";
    }

    function tamanho(n) {
        if (n < 1024) return n + " bytes";
        if (n < 1024 * 1024) return (n / 1024).toFixed(1).replace(".", ",") + " KB";
        return (n / 1024 / 1024).toFixed(2).replace(".", ",") + " MB";
    }

    function plural(n, um, varios) {
        return n.toLocaleString("pt-BR") + " " + (n === 1 ? um : varios);
    }

    function resumo(stats) {
        return plural(stats.elements, "elemento", "elementos") + " · " +
            plural(stats.attributes, "atributo", "atributos") + " · profundidade " + stats.depth;
    }

    function countInput() {
        var t = entrada.get();
        $("contaEntrada").textContent = t ? plural(t.split("\n").length, "linha", "linhas") + " · " + tamanho(new Blob([t]).size) : "";
    }

    // ------------------------------------------------------------ validação

    var parsed = null;   // árvore do último XML de entrada válido

    function check(text, showOk) {
        var r = XmlFormat.validate(text);
        if (r.ok) {
            lastError = null;
            entrada.unmark();
            try { parsed = XmlFormat.parse(text); } catch (e) { parsed = null; }
            if (showOk) setStatus("XML válido · raiz <" + r.root + "> · " + resumo(r.stats), "ok");
        } else {
            parsed = null;
            if (!text.trim()) {
                lastError = null;
                entrada.unmark();
                setStatus("", "");
            } else {
                lastError = r;
                entrada.mark(r.line, r.col, r.message);
                setStatus("Linha " + r.line + ", coluna " + r.col + ": " + r.message, "erro");
            }
        }
        if (view === "tree") renderTree();
        return r;
    }

    status.addEventListener("click", function () {
        if (lastError && status.classList.contains("erro")) entrada.goTo(lastError.line, lastError.col);
    });

    // ------------------------------------------------------------ ações

    var action = "";   // última ação da aba: "format" | "minify" | "json" | ""
    var view = "code"; // "code" | "tree"

    function setOutput(text, mode) {
        saida.mode(mode === "json" ? "json" : "xml");
        saida.set(text, false);
        outMode = mode === "json" ? "json" : "xml";
    }
    var outMode = "xml";

    function run(kind, quiet) {
        var text = entrada.get();
        if (!text.trim()) {
            setStatus("Cole um XML no quadro da esquerda.", "aviso");
            entrada.focus();
            return;
        }
        clearTimeout(liveTimer);   // a validação ao digitar não deve apagar a mensagem desta ação
        var r = check(text, false);
        if (!r.ok) {
            if (!quiet) entrada.goTo(r.line, r.col);
            return;
        }
        var o = fmtOptions(), out;
        try {
            if (kind === "format") out = XmlFormat.format(text, o);
            else if (kind === "minify") out = XmlFormat.minify(text, o);
            else out = XmlFormat.toJson(text, o);
        } catch (e) {
            setStatus("Não foi possível processar o XML: " + e.message, "erro");
            return;
        }
        action = kind;
        setOutput(out, kind === "json" ? "json" : "xml");
        var nome = kind === "format" ? "XML formatado" : kind === "minify" ? "XML minificado" : "Convertido para JSON";
        setStatus(nome + " · " + resumo(r.stats) + " · " + tamanho(new Blob([out]).size), "ok");
        if (kind === "json" && view === "tree") setView("code");
        saveSoon();
    }

    function validar() {
        var text = entrada.get();
        if (!text.trim()) { setStatus("Cole um XML no quadro da esquerda.", "aviso"); return; }
        var r = check(text, true);
        if (!r.ok) entrada.goTo(r.line, r.col);
    }

    function copiar() {
        var t = saida.get();
        if (!t) { setStatus("Não há resultado para copiar.", "aviso"); return; }
        function ok() { setStatus("Copiado para a área de transferência.", "ok"); }
        if (navigator.clipboard && window.isSecureContext) {
            navigator.clipboard.writeText(t).then(ok, function () { fallbackCopy(t); ok(); });
        } else {
            fallbackCopy(t);
            ok();
        }
    }

    function fallbackCopy(t) {
        var ta = document.createElement("textarea");
        ta.value = t;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        try { document.execCommand("copy"); } catch (e) {}
        document.body.removeChild(ta);
    }

    function baixar() {
        var t = saida.get() || entrada.get();
        if (!t) { setStatus("Não há nada para baixar.", "aviso"); return; }
        var json = saida.get() && outMode === "json";
        var tab = current(), base = (tab && tab.name || "resultado").replace(/\.(xml|json)$/i, "").replace(/[\\/:*?"<>|]+/g, "_");
        var blob = new Blob([t], { type: json ? "application/json" : "application/xml" });
        var a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = base + (json ? ".json" : ".xml");
        document.body.appendChild(a);
        a.click();
        setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    }

    function abrirArquivo(file) {
        if (!file) return;
        if (file.size > 20 * 1024 * 1024) { setStatus("Arquivo grande demais (máximo de 20 MB).", "erro"); return; }
        var reader = new FileReader();
        reader.onload = function () {
            var tab = current();
            // aba em uso: abre o arquivo numa aba nova
            if (tab && entrada.get().trim()) addTab(file.name);
            else if (tab) { tab.name = file.name; renderTabs(); }
            entrada.set(String(reader.result), true);
            run("format", true);
        };
        reader.onerror = function () { setStatus("Não foi possível ler o arquivo.", "erro"); };
        reader.readAsText(file);
    }

    // ------------------------------------------------------------ árvore

    function el(tag, cls, text) {
        var e = document.createElement(tag);
        if (cls) e.className = cls;
        if (text !== undefined) e.textContent = text;
        return e;
    }

    function tagLabel(n, parent) {
        parent.appendChild(el("span", "tg", "<" + n.name));
        n.attrs.forEach(function (a) {
            parent.appendChild(document.createTextNode(" "));
            parent.appendChild(el("span", "an", a.name));
            parent.appendChild(document.createTextNode("="));
            parent.appendChild(el("span", "av", a.q + a.value + a.q));
        });
        parent.appendChild(el("span", "tg", n.self ? "/>" : ">"));
    }

    function visibleKids(n) {
        return n.children.filter(function (k) { return k.type !== "text" || /\S/.test(k.text); });
    }

    function shortText(t, max) {
        t = t.replace(/\s+/g, " ").trim();
        return t.length > max ? t.slice(0, max) + "…" : t;
    }

    function treeItem(n, depth) {
        var li = el("li");
        if (n.type === "el") {
            var kids = n.self ? [] : visibleKids(n);
            var onlyText = kids.length === 1 && (kids[0].type === "text" || kids[0].type === "cdata");
            if (!kids.length || onlyText) {
                li.className = "folha";
                tagLabel(n, li);
                if (onlyText) {
                    var k = kids[0];
                    li.appendChild(el("span", "tx", k.type === "cdata" ? k.text : k.text.trim()));
                }
                if (!n.self) li.appendChild(el("span", "tg", "</" + n.name + ">"));
                return li;
            }
            var det = el("details"), sum = el("summary");
            tagLabel(n, sum);
            var nEl = kids.filter(function (k) { return k.type === "el"; }).length;
            sum.appendChild(el("span", "ct", "  " + (nEl ? plural(nEl, "filho", "filhos") : plural(kids.length, "item", "itens"))));
            det.appendChild(sum);
            var built = false;
            function build() {
                if (built) return;
                built = true;
                var ul = el("ul");
                kids.forEach(function (k) { ul.appendChild(treeItem(k, depth + 1)); });
                det.appendChild(ul);
            }
            det.addEventListener("toggle", function () { if (det.open) build(); });
            if (depth < 2) { build(); det.open = true; }
            li.appendChild(det);
            return li;
        }
        li.className = "folha";
        if (n.type === "text") li.appendChild(el("span", "tx", n.text.trim()));
        else if (n.type === "cdata") li.appendChild(el("span", "tx", n.text));
        else li.appendChild(el("span", "cm", shortText(n.text, 200)));
        return li;
    }

    function renderTree() {
        arvore.innerHTML = "";
        if (!entrada.get().trim()) {
            arvore.appendChild(el("div", "vazio", "Cole um XML no quadro da esquerda para ver a árvore."));
            return;
        }
        if (!parsed) {
            arvore.appendChild(el("div", "vazio", "Corrija o erro no XML para ver a árvore."));
            return;
        }
        var ul = el("ul");
        parsed.children.forEach(function (k) {
            if (k.type === "decl" || (k.type === "comment" && prefs.removeComments)) return;
            ul.appendChild(treeItem(k, 0));
        });
        arvore.appendChild(ul);
    }

    function setView(v) {
        view = v === "tree" ? "tree" : "code";
        $("verCodigo").setAttribute("aria-pressed", view === "code" ? "true" : "false");
        $("verArvore").setAttribute("aria-pressed", view === "tree" ? "true" : "false");
        saidaBox.hidden = view === "tree";
        saidaBox.style.display = view === "tree" ? "none" : "";
        arvore.hidden = view !== "tree";
        if (view === "tree") {
            if (!parsed && entrada.get().trim()) check(entrada.get(), false);
            renderTree();
        } else {
            saida.resize();
        }
    }

    // ------------------------------------------------------------ abas

    var tabs = null, saveTimer = null, applying = false;

    function newTab(name) {
        tabs.seq = (tabs.seq || 0) + 1;
        return { id: "t" + Date.now().toString(36) + tabs.seq, name: name || ("XML " + tabs.seq), input: "", output: "", outMode: "xml", action: "", view: "code" };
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
        t.output = saida.get();
        t.outMode = outMode;
        t.action = action;
        t.view = view;
    }

    function persist() {
        if (!tabs) return;
        if (!storageSet(TABS_KEY, tabs) && !persist.warned) {
            persist.warned = true;
            setStatus("Não foi possível salvar as abas no navegador: o espaço de armazenamento acabou. Feche abas com XMLs grandes.", "erro");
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
        action = t ? t.action || "" : "";
        setOutput(t ? t.output || "" : "", t ? t.outMode : "xml");
        applying = false;
        countInput();
        setStatus("", "");
        var text = entrada.get();
        if (text.trim() && text.length <= LIVE_LIMIT) check(text, !!(t && t.output));
        else { parsed = null; lastError = null; entrada.unmark(); }
        setView(t ? t.view : "code");
    }

    function renderTabs() {
        var list = document.querySelector(".xmlf-tab-list");
        list.innerHTML = "";
        tabs.tabs.forEach(function (t) {
            var li = document.createElement("li");
            li.className = "xmlf-tab" + (t.id === tabs.active ? " active" : "");
            li.setAttribute("role", "tab");
            li.setAttribute("aria-selected", t.id === tabs.active ? "true" : "false");
            li.setAttribute("tabindex", "0");
            li.dataset.id = t.id;
            li.title = "Clique para abrir, duplo clique para renomear";
            var label = document.createElement("span");
            label.className = "xmlf-tab-name";
            label.textContent = t.name;
            li.appendChild(label);
            var close = document.createElement("button");
            close.type = "button";
            close.className = "xmlf-tab-close";
            close.setAttribute("aria-label", "Fechar " + t.name);
            close.title = "Fechar aba";
            close.innerHTML = "&times;";
            li.appendChild(close);
            list.appendChild(li);
        });
        var act = list.querySelector(".xmlf-tab.active");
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

    function addTab(name) {
        capture();
        var t = newTab(typeof name === "string" ? name : null);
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
        if ((t.input || "").trim() && !confirm('Fechar a aba "' + t.name + '"? O XML dela será perdido.')) return;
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
        var label = li.querySelector(".xmlf-tab-name");
        var input = document.createElement("input");
        input.type = "text";
        input.className = "xmlf-tab-rename";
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

    function initTabs() {
        var bar = $("xmlf-tabs"), list = bar.querySelector(".xmlf-tab-list");
        var saved = storageGet(TABS_KEY);
        if (saved && saved.tabs && saved.tabs.length) {
            tabs = saved;
        } else {
            tabs = { active: null, seq: 0, tabs: [] };
            var first = newTab();
            tabs.tabs.push(first);
            tabs.active = first.id;
        }
        if (findTab(tabs.active) < 0) tabs.active = tabs.tabs[0].id;

        list.addEventListener("click", function (e) {
            var li = e.target.closest(".xmlf-tab");
            if (!li) return;
            if (e.target.closest(".xmlf-tab-close")) { closeTab(li.dataset.id); return; }
            activate(li.dataset.id);
        });
        list.addEventListener("auxclick", function (e) {
            // clique do meio fecha a aba, como no navegador
            var li = e.target.closest(".xmlf-tab");
            if (li && e.button === 1) { e.preventDefault(); closeTab(li.dataset.id); }
        });
        list.addEventListener("dblclick", function (e) {
            var li = e.target.closest(".xmlf-tab");
            if (li && !e.target.closest(".xmlf-tab-close")) renameTab(li);
        });
        list.addEventListener("keydown", function (e) {
            var li = e.target.closest(".xmlf-tab");
            if (!li || e.target.tagName === "INPUT") return;
            if (e.key === "Enter" || e.key === " ") { e.preventDefault(); activate(li.dataset.id); }
            else if (e.key === "F2") { e.preventDefault(); renameTab(li); }
            else if (e.key === "Delete") { e.preventDefault(); closeTab(li.dataset.id); }
        });
        bar.querySelector(".xmlf-tab-add").addEventListener("click", function () { addTab(); });

        // outra janela com a página aberta mudou as abas ou as opções: atualiza
        window.addEventListener("storage", function (e) {
            if (e.key === PREFS_KEY && e.newValue) {
                var p = storageGet(PREFS_KEY);
                if (p) { for (var k in p) if (k in prefs) prefs[k] = p[k]; showPrefs(); }
                return;
            }
            if (e.key !== TABS_KEY || !e.newValue) return;
            var s = storageGet(TABS_KEY);
            if (!s || !s.tabs || !s.tabs.length) return;
            var keep = tabs.active;
            tabs = s;
            if (findTab(keep) >= 0) {
                // a aba aberta aqui continua existindo: mantém o que está nos editores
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

    // ------------------------------------------------------------ eventos

    var liveTimer = null;
    entrada.onChange(function () {
        if (applying) return;
        countInput();
        saveSoon();
        clearTimeout(liveTimer);
        liveTimer = setTimeout(function () {
            var text = entrada.get();
            if (text.length <= LIVE_LIMIT) check(text, true);
            else { parsed = null; setStatus("XML grande: clique em Validar para conferir.", "aviso"); }
        }, 450);
    });
    saida.onChange(function () { if (!applying) saveSoon(); });

    entrada.command("formatar", function () { run("format"); });
    saida.command("formatar", function () { run("format"); });
    document.addEventListener("keydown", function (e) {
        if ((e.ctrlKey || e.metaKey) && e.key === "Enter" && !e.defaultPrevented) {
            e.preventDefault();
            run("format");
        }
    });

    $("btnFormatar").addEventListener("click", function () { run("format"); });
    $("btnValidar").addEventListener("click", validar);
    $("btnMinificar").addEventListener("click", function () { run("minify"); });
    $("btnJson").addEventListener("click", function () { run("json"); });
    $("btnCopiar").addEventListener("click", copiar);
    $("btnBaixar").addEventListener("click", baixar);
    $("btnArquivo").addEventListener("click", function () { $("arquivo").click(); });
    $("arquivo").addEventListener("change", function () { abrirArquivo(this.files[0]); this.value = ""; });
    $("btnExemplo").addEventListener("click", function () {
        entrada.set(EXEMPLO, true);
        run("format", true);
    });
    $("btnLimpar").addEventListener("click", function () {
        entrada.set("", true);
        action = "";
        setOutput("", "xml");
        setStatus("", "");
        entrada.focus();
        saveSoon();
    });
    $("verCodigo").addEventListener("click", function () { setView("code"); saveSoon(); });
    $("verArvore").addEventListener("click", function () { setView("tree"); saveSoon(); });

    ["optIndent", "optAttrs", "optWrap", "optRemoveComments"].forEach(function (id) {
        $(id).addEventListener("change", function () {
            readPrefs();
            showPrefs();
            // refaz o resultado com as novas opções
            if (action && entrada.get().trim()) run(action, true);
            else if (view === "tree") renderTree();
        });
    });
    $("maisOpcoes").addEventListener("toggle", readPrefs);

    // arrastar um arquivo para o quadro de entrada
    var painel = $("painelEntrada");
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
            abrirArquivo(e.dataTransfer.files[0]);
        }
    }, true);

    window.addEventListener("beforeunload", function () { capture(); persist(); });
    document.addEventListener("visibilitychange", function () {
        if (document.visibilityState === "hidden") { capture(); persist(); }
    });

    showPrefs();
    initTabs();
})();
