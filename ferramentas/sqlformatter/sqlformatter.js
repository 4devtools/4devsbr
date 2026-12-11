/*
 * Interface do formatador de SQL (usa SqlFormat de sqlformat.js).
 *
 * Fica salvo no localStorage do navegador:
 *  - "sqlf-prefs": estilo e opções escolhidas;
 *  - "sqlf-tabs":  as abas, com o SQL de entrada de cada uma e o último modo usado
 *                  (formatar / uma linha). O resultado é refeito ao abrir a aba.
 */
(function () {
    "use strict";

    var PREFS_KEY = "sqlf-prefs";
    var TABS_KEY = "sqlf-tabs";
    var $ = function (id) { return document.getElementById(id); };

    var entrada = $("entrada"), saida = $("saida"), status = $("status");
    var outText = "";            // texto do resultado (sem destaque)
    var mode = "";               // "format" | "minify" | "" (nada gerado)

    var EXEMPLO =
        "-- Clientes com mais compras no ano, por estado\n" +
        "select c.id, c.nome, e.uf, count(p.id) as pedidos, sum(p.valor_total) total_gasto, /* valores em R$ */\n" +
        "case when sum(p.valor_total) >= 10000 then 'ouro' when sum(p.valor_total) >= 2000 then 'prata' else 'bronze' end as faixa\n" +
        "from clientes c inner join pedidos p on p.cliente_id = c.id and p.status <> 'cancelado' left join enderecos e on e.cliente_id = c.id and e.principal = true\n" +
        "where p.criado_em between '2026-01-01' and '2026-12-31' -- só este ano\n" +
        "and e.uf in ('SP','RJ','MG','PR','SC','RS') and c.id not in (select cliente_id from bloqueios where ativo = 1)\n" +
        "group by c.id, c.nome, e.uf having count(p.id) > 3 order by total_gasto desc limit 50;\n\n" +
        "update produtos set preco = preco * 1.05, atualizado_em = now() where categoria_id = 7 and preco < 100;";

    var GALERIA_SQL =
        "select c.nome, count(*) as pedidos, sum(p.valor) total -- resumo\n" +
        "from clientes c join pedidos p on p.cliente_id = c.id\n" +
        "where p.status = 'pago' and p.valor > 0\n" +
        "group by c.nome order by total desc";

    // ------------------------------------------------------------ armazenamento

    function storageGet(key) {
        try { return JSON.parse(localStorage.getItem(key)); } catch (e) { return null; }
    }

    function storageSet(key, value) {
        try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch (e) { return false; }
    }

    // ------------------------------------------------------------ opções

    var prefs = (function () {
        var p = {}, d = SqlFormat.DEFAULTS, saved = storageGet(PREFS_KEY) || {};
        for (var k in d) p[k] = d[k];
        p.wrap = false;
        p.painel = false;   // painel "Mais opções" aberto
        for (var k2 in saved) if (k2 in p && saved[k2] !== null) p[k2] = saved[k2];
        if (!SqlFormat.TEMPLATES.some(function (t) { return t.id === p.template; })) p.template = d.template;
        return p;
    })();

    var sel = {
        template: $("optTemplate"), keywordCase: $("optCase"), indent: $("optIndent"),
        width: $("optWidth"), dialect: $("optDialect"), linesBetween: $("optLines")
    };

    SqlFormat.TEMPLATES.forEach(function (t) {
        var o = document.createElement("option");
        o.value = t.id;
        o.textContent = t.nome;
        sel.template.appendChild(o);
    });

    function showPrefs() {
        for (var k in sel) sel[k].value = String(prefs[k]);
        if (sel.width.value !== String(prefs.width)) sel.width.value = "100";
        $("optWrap").checked = !!prefs.wrap;
        $("maisOpcoes").open = !!prefs.painel;
        $("optRemoveComments").checked = !!prefs.removeComments;
        $("optFixGlued").checked = !!prefs.fixGlued;
        var t = template(prefs.template);
        $("descTemplate").textContent = t.desc;
        entrada.classList.toggle("quebra", !!prefs.wrap);
        entrada.setAttribute("wrap", prefs.wrap ? "soft" : "off");
        saida.classList.toggle("quebra", !!prefs.wrap);
    }

    function readPrefs() {
        prefs.template = sel.template.value;
        prefs.keywordCase = sel.keywordCase.value;
        prefs.indent = +sel.indent.value;
        prefs.width = +sel.width.value;
        prefs.dialect = sel.dialect.value;
        prefs.linesBetween = +sel.linesBetween.value;
        prefs.wrap = $("optWrap").checked;
        prefs.removeComments = $("optRemoveComments").checked;
        prefs.fixGlued = $("optFixGlued").checked;
        storageSet(PREFS_KEY, prefs);
    }

    function template(id) {
        for (var i = 0; i < SqlFormat.TEMPLATES.length; i++) if (SqlFormat.TEMPLATES[i].id === id) return SqlFormat.TEMPLATES[i];
        return SqlFormat.TEMPLATES[0];
    }

    function options() {
        return {
            template: prefs.template, keywordCase: prefs.keywordCase, indent: prefs.indent,
            width: prefs.width, dialect: prefs.dialect, removeComments: prefs.removeComments,
            fixGlued: prefs.fixGlued,
            linesBetween: prefs.linesBetween
        };
    }

    // ------------------------------------------------------------ destaque de sintaxe

    function esc(s) {
        return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    }

    function cls(t) {
        switch (t.type) {
            case "lc": case "bc": return "c";
            case "str": return "s";
            case "num": return "n";
            case "qid": return "q";
            case "op": return "o";
            case "word":
                if (/^[@:$#?]/.test(t.text)) return "v";
                return !t.ident && SqlFormat.KEYWORDS[t.upper] ? "k" : "";
            default: return "";
        }
    }

    // Devolve o HTML de cada linha do texto, com os tokens coloridos.
    function highlightLines(text) {
        var toks = SqlFormat.tokenize(text, { dialect: prefs.dialect });
        var lines = [""], pos = 0;
        function emit(piece, c) {
            var parts = piece.split("\n");
            parts.forEach(function (p, i) {
                if (i > 0) lines.push("");
                if (p) lines[lines.length - 1] += c ? '<span class="' + c + '">' + esc(p) + "</span>" : esc(p);
            });
        }
        toks.forEach(function (t) {
            if (t.start > pos) emit(text.slice(pos, t.start), "");
            emit(text.slice(t.start, t.end), cls(t));
            pos = t.end;
        });
        if (pos < text.length) emit(text.slice(pos), "");
        return lines;
    }

    function renderOutput(text) {
        outText = text;
        if (!text) {
            saida.innerHTML = '<div class="vazio">O SQL formatado aparece aqui.</div>';
            return;
        }
        var html = highlightLines(text);
        var raw = text.split("\n");
        var digits = String(raw.length).length;
        saida.style.setProperty("--g", (digits + 3) + "ch");
        var out = ['<div class="linhas">'];
        for (var i = 0; i < html.length; i++) {
            // recuo da linha + 4: na quebra automática, a continuação fica alinhada um pouco à frente
            var lead = /^ */.exec(raw[i] || "")[0].length;
            out.push('<div class="l" style="--h:' + (lead + 4) + 'ch">' + (html[i] || "") + "</div>");
        }
        out.push("</div>");
        saida.innerHTML = out.join("");
    }

    // ------------------------------------------------------------ ações

    function setStatus(msg, kind) {
        status.textContent = msg;
        status.className = "status" + (kind ? " " + kind : "");
    }

    function plural(n, um, varios) {
        return n.toLocaleString("pt-BR") + " " + (n === 1 ? um : varios);
    }

    function countInput() {
        var v = entrada.value;
        $("contaEntrada").textContent = v ? plural(v.split("\n").length, "linha", "linhas") + " · " + plural(v.length, "caractere", "caracteres") : "";
    }

    function run(newMode, silent) {
        var sql = entrada.value;
        mode = newMode;
        if (!sql.trim()) {
            renderOutput("");
            if (!silent) setStatus("Cole um SQL no quadro da esquerda.", "aviso");
            else setStatus("", "");
            return;
        }
        var r, t0 = Date.now();
        try {
            r = newMode === "minify" ? SqlFormat.minifyFull(sql, options()) : SqlFormat.formatFull(sql, options());
        } catch (e) {
            renderOutput("");
            setStatus("Não foi possível formatar este SQL: " + e.message, "erro");
            return;
        }
        renderOutput(r.text);
        var ok = SqlFormat.verify(sql, r.text, options()) || newMode === "minify";
        var linhas = r.text ? r.text.split("\n").length : 0;
        if (!ok) {
            setStatus("Atenção: o resultado ficou diferente do SQL de entrada além dos espaços. Confira antes de usar e, se puder, nos mande o exemplo pela página de contato.", "erro");
        } else if (r.warnings.length) {
            setStatus("Formatado, mas confira o SQL: " + r.warnings.join(" "), "aviso");
        } else if (r.repairs && r.repairs.length) {
            var lista = r.repairs.slice(0, 6).join(", ") + (r.repairs.length > 6 ? " e mais " + (r.repairs.length - 6) : "");
            setStatus("Formatado. Separei palavras-chave que estavam coladas: " + lista + ". Confira.", "aviso");
        } else {
            var nome = newMode === "minify" ? "uma linha por comando" : "estilo " + template(prefs.template).nome;
            setStatus("Formatado (" + nome + ") · " + plural(linhas, "linha", "linhas") + " · " + (Date.now() - t0) + " ms", "ok");
        }
        saveSoon();
    }

    function copy() {
        if (!outText) { setStatus("Nada para copiar: formate um SQL primeiro.", "aviso"); return; }
        function done() { setStatus("Resultado copiado para a área de transferência.", "ok"); }
        if (navigator.clipboard && window.isSecureContext) {
            navigator.clipboard.writeText(outText).then(done, fallback);
        } else fallback();
        function fallback() {
            var ta = document.createElement("textarea");
            ta.value = outText;
            ta.style.cssText = "position:fixed;left:-9999px;top:0";
            document.body.appendChild(ta);
            ta.select();
            try { document.execCommand("copy"); done(); } catch (e) { setStatus("Não foi possível copiar. Selecione o texto e use Ctrl+C.", "erro"); }
            document.body.removeChild(ta);
        }
    }

    // Leva o resultado para o quadro de entrada (Ctrl+Z no quadro desfaz).
    function aplicar() {
        if (!outText) { setStatus("Nada para aplicar: formate um SQL primeiro.", "aviso"); return; }
        if (entrada.value === outText) { setStatus("O quadro de entrada já está igual ao resultado.", "ok"); return; }
        entrada.focus();
        entrada.select();
        var ok = false;
        try { ok = document.execCommand("insertText", false, outText); } catch (e) {}
        if (!ok || entrada.value !== outText) entrada.value = outText;
        entrada.setSelectionRange(0, 0);
        entrada.scrollTop = 0;
        countInput();
        saveSoon();
        setStatus("Resultado aplicado no quadro de entrada. Use Ctrl+Z no quadro para desfazer.", "ok");
    }

    function download() {
        var text = outText || entrada.value;
        if (!text) { setStatus("Nada para baixar.", "aviso"); return; }
        var t = tabs && current();
        var nome = ((t && t.name) || "consulta").replace(/[\\/:*?"<>|]+/g, "_").trim() || "consulta";
        if (!/\.sql$/i.test(nome)) nome += ".sql";
        var blob = new Blob([text.replace(/\n/g, "\r\n") + "\r\n"], { type: "application/sql;charset=utf-8" });
        var a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = nome;
        document.body.appendChild(a);
        a.click();
        setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    }

    function openFile(file) {
        if (!file) return;
        if (file.size > 20 * 1024 * 1024) { setStatus("Arquivo grande demais (máximo de 20 MB).", "erro"); return; }
        var reader = new FileReader();
        reader.onload = function () {
            entrada.value = String(reader.result).replace(/\r\n?/g, "\n");
            countInput();
            var t = current();
            if (t && (!t.input || !t.input.trim())) { t.name = file.name.replace(/\.(sql|txt)$/i, "").slice(0, 40) || t.name; renderTabs(); }
            run("format");
        };
        reader.onerror = function () { setStatus("Não foi possível ler o arquivo.", "erro"); };
        reader.readAsText(file);
    }

    // Tab no quadro de entrada insere espaços (nunca tabulação). Shift+Tab tira o recuo.
    function onTabKey(e) {
        if (e.key !== "Tab" || e.ctrlKey || e.altKey || e.metaKey) return;
        e.preventDefault();
        var v = entrada.value, a = entrada.selectionStart, b = entrada.selectionEnd, n = prefs.indent;
        var spaces = new Array(n + 1).join(" ");
        var ls = v.lastIndexOf("\n", a - 1) + 1;
        if (!e.shiftKey && a === b) {
            var col = a - ls, add = n - (col % n);
            replaceRange(a, b, new Array(add + 1).join(" "), a + add, a + add);
            return;
        }
        // várias linhas selecionadas: indenta ou desindenta todas
        var end = b > a && v.charAt(b - 1) === "\n" ? b - 1 : b;
        var block = v.slice(ls, end), lines = block.split("\n"), first = 0, total = 0;
        lines = lines.map(function (l, i) {
            if (e.shiftKey) {
                var m = /^ */.exec(l)[0].length, cut = Math.min(m, n);
                if (i === 0) first = -cut;
                total -= cut;
                return l.slice(cut);
            }
            if (i === 0) first = n;
            total += n;
            return spaces + l;
        });
        replaceRange(ls, end, lines.join("\n"), Math.max(ls, a + first), end + total);
    }

    function replaceRange(a, b, text, selA, selB) {
        entrada.focus();
        entrada.setSelectionRange(a, b);
        // execCommand mantém o Ctrl+Z funcionando; se não existir, troca o valor direto
        var ok = false;
        try { ok = document.execCommand("insertText", false, text); } catch (e) {}
        if (!ok) entrada.value = entrada.value.slice(0, a) + text + entrada.value.slice(b);
        entrada.setSelectionRange(selA, selB);
        countInput();
        saveSoon();
    }

    // ------------------------------------------------------------ galeria de estilos

    function renderGallery() {
        var box = $("galeria");
        if (!box) return;
        box.innerHTML = "";
        SqlFormat.TEMPLATES.forEach(function (t) {
            var o = options();
            o.template = t.id;
            o.width = 60;
            var text = SqlFormat.format(GALERIA_SQL, o);
            var card = document.createElement("div");
            card.className = "sqlf-estilo" + (t.id === prefs.template ? " atual" : "");
            card.innerHTML = "<h3></h3><p></p><pre></pre>";
            card.querySelector("h3").textContent = t.nome;
            card.querySelector("p").textContent = t.desc;
            card.querySelector("pre").innerHTML = highlightLines(text).join("\n");
            var b = document.createElement("button");
            b.type = "button";
            b.className = "tb" + (t.id === prefs.template ? " pri" : "");
            b.textContent = t.id === prefs.template ? "Estilo atual" : "Usar este estilo";
            b.addEventListener("click", function () {
                sel.template.value = t.id;
                onOptionChange();
                document.querySelector(".sqlf-tool").scrollIntoView({ behavior: "smooth", block: "start" });
            });
            card.appendChild(b);
            box.appendChild(card);
        });
    }

    function onOptionChange() {
        readPrefs();
        showPrefs();
        renderGallery();
        if (mode && entrada.value.trim()) run(mode, true);
        else if (outText) renderOutput(outText);
    }

    // ------------------------------------------------------------ abas

    var tabs = null, saveTimer = null;

    function newTab(name, input) {
        tabs.seq = (tabs.seq || 0) + 1;
        return { id: "t" + Date.now().toString(36) + tabs.seq, name: name || ("SQL " + tabs.seq), input: input || "", mode: "" };
    }

    function findTab(id) {
        for (var i = 0; i < tabs.tabs.length; i++) if (tabs.tabs[i].id === id) return i;
        return -1;
    }

    function current() { return tabs ? tabs.tabs[findTab(tabs.active)] : null; }

    function capture() {
        var t = current();
        if (!t) return;
        t.input = entrada.value;
        t.mode = mode;
    }

    function persist() {
        if (!tabs) return;
        if (!storageSet(TABS_KEY, tabs) && !persist.warned) {
            persist.warned = true;
            setStatus("Não foi possível salvar as abas no navegador: o espaço de armazenamento acabou. Feche abas com SQLs grandes.", "erro");
        }
    }

    function saveSoon() {
        clearTimeout(saveTimer);
        saveTimer = setTimeout(function () { capture(); persist(); }, 400);
    }

    function applyTab() {
        var t = current();
        entrada.value = t ? t.input || "" : "";
        countInput();
        mode = t ? t.mode || "" : "";
        if (mode && entrada.value.trim()) run(mode, true);
        else { renderOutput(""); setStatus("", ""); }
    }

    function renderTabs() {
        var list = document.querySelector(".sqlf-tab-list");
        list.innerHTML = "";
        tabs.tabs.forEach(function (t) {
            var li = document.createElement("li");
            li.className = "sqlf-tab" + (t.id === tabs.active ? " active" : "");
            li.setAttribute("role", "tab");
            li.setAttribute("aria-selected", t.id === tabs.active ? "true" : "false");
            li.setAttribute("tabindex", "0");
            li.dataset.id = t.id;
            li.title = "Clique para abrir, duplo clique para renomear";
            var label = document.createElement("span");
            label.className = "sqlf-tab-name";
            label.textContent = t.name;
            li.appendChild(label);
            var close = document.createElement("button");
            close.type = "button";
            close.className = "sqlf-tab-close";
            close.setAttribute("aria-label", "Fechar " + t.name);
            close.title = "Fechar aba";
            close.innerHTML = "&times;";
            li.appendChild(close);
            list.appendChild(li);
        });
        var act = list.querySelector(".sqlf-tab.active");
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

    function addTab() {
        capture();
        var t = newTab();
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
        if ((t.input || "").trim() && !confirm('Fechar a aba "' + t.name + '"? O SQL dela será perdido.')) return;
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
        var label = li.querySelector(".sqlf-tab-name");
        var input = document.createElement("input");
        input.type = "text";
        input.className = "sqlf-tab-rename";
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
        var bar = $("sqlf-tabs"), list = bar.querySelector(".sqlf-tab-list");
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
            var li = e.target.closest(".sqlf-tab");
            if (!li) return;
            if (e.target.closest(".sqlf-tab-close")) { closeTab(li.dataset.id); return; }
            activate(li.dataset.id);
        });
        list.addEventListener("auxclick", function (e) {
            var li = e.target.closest(".sqlf-tab");
            if (li && e.button === 1) { e.preventDefault(); closeTab(li.dataset.id); }
        });
        list.addEventListener("dblclick", function (e) {
            var li = e.target.closest(".sqlf-tab");
            if (li && !e.target.closest(".sqlf-tab-close")) renameTab(li);
        });
        list.addEventListener("keydown", function (e) {
            var li = e.target.closest(".sqlf-tab");
            if (!li || e.target.tagName === "INPUT") return;
            if (e.key === "Enter" || e.key === " ") { e.preventDefault(); activate(li.dataset.id); }
            else if (e.key === "F2") { e.preventDefault(); renameTab(li); }
            else if (e.key === "Delete") { e.preventDefault(); closeTab(li.dataset.id); }
        });
        bar.querySelector(".sqlf-tab-add").addEventListener("click", addTab);

        // outra janela com a página aberta mudou as abas: atualiza a lista
        window.addEventListener("storage", function (e) {
            if (e.key === PREFS_KEY && e.newValue) {
                var p = storageGet(PREFS_KEY);
                if (p) { for (var k in p) if (k in prefs) prefs[k] = p[k]; showPrefs(); renderGallery(); }
                return;
            }
            if (e.key !== TABS_KEY || !e.newValue) return;
            var s = storageGet(TABS_KEY);
            if (!s || !s.tabs || !s.tabs.length) return;
            var keep = tabs.active;
            tabs = s;
            if (findTab(keep) >= 0) { tabs.active = keep; capture(); }
            else { tabs.active = tabs.tabs[0].id; applyTab(); }
            renderTabs();
        });

        renderTabs();
        bar.hidden = false;
        applyTab();
    }

    // ------------------------------------------------------------ eventos

    $("btnFormatar").addEventListener("click", function () { run("format"); });
    $("btnMinificar").addEventListener("click", function () { run("minify"); });
    $("btnCopiar").addEventListener("click", copy);
    $("btnCopiar2").addEventListener("click", copy);
    $("btnAplicar").addEventListener("click", aplicar);
    $("btnBaixar").addEventListener("click", download);
    $("btnArquivo").addEventListener("click", function () { $("arquivo").value = ""; $("arquivo").click(); });
    $("arquivo").addEventListener("change", function () { openFile(this.files[0]); });
    $("btnExemplo").addEventListener("click", function () {
        entrada.value = EXEMPLO;
        countInput();
        run("format");
    });
    $("btnLimpar").addEventListener("click", function () {
        entrada.value = "";
        countInput();
        mode = "";
        renderOutput("");
        setStatus("", "");
        saveSoon();
        entrada.focus();
    });

    for (var k in sel) sel[k].addEventListener("change", onOptionChange);
    $("optWrap").addEventListener("change", onOptionChange);
    $("maisOpcoes").addEventListener("toggle", function () {
        prefs.painel = this.open;
        storageSet(PREFS_KEY, prefs);
    });
    $("optRemoveComments").addEventListener("change", onOptionChange);
    $("optFixGlued").addEventListener("change", onOptionChange);

    entrada.addEventListener("keydown", function (e) {
        if ((e.ctrlKey || e.metaKey) && e.key === "Enter") { e.preventDefault(); run("format"); return; }
        onTabKey(e);
    });
    entrada.addEventListener("input", function () { countInput(); saveSoon(); });
    document.addEventListener("keydown", function (e) {
        if ((e.ctrlKey || e.metaKey) && e.key === "Enter" && e.target !== entrada) { e.preventDefault(); run("format"); }
    });

    // arrastar um arquivo .sql para o quadro de entrada
    entrada.addEventListener("dragover", function (e) { if (e.dataTransfer && e.dataTransfer.types.indexOf("Files") >= 0) e.preventDefault(); });
    entrada.addEventListener("drop", function (e) {
        if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length) {
            e.preventDefault();
            openFile(e.dataTransfer.files[0]);
        }
    });

    window.addEventListener("beforeunload", function () { capture(); persist(); });
    document.addEventListener("visibilitychange", function () {
        if (document.visibilityState === "hidden") { capture(); persist(); }
    });

    showPrefs();
    renderGallery();
    initTabs();
})();
