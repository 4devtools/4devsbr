/*
 * XmlFormat – formatação, minificação, validação e conversão de XML para JSON.
 * Sem dependências. Funciona no navegador (window.XmlFormat) e no Node (require).
 *
 * A validação segue as regras de "XML bem formado": tags fechadas na ordem certa,
 * um único elemento raiz, atributos entre aspas e sem repetição, '&' e '<' escapados,
 * comentários, CDATA e instruções de processamento fechados.
 */
(function (root, factory) {
    if (typeof module === "object" && module.exports) module.exports = factory();
    else root.XmlFormat = factory();
})(typeof self !== "undefined" ? self : this, function () {
    "use strict";

    var NAME = /[A-Za-z_:À-￿][\w.\-:·À-￿]*/y;
    var WS = /[ \t\r\n]/;
    var PREDEFINED = { lt: "<", gt: ">", amp: "&", quot: "\"", apos: "'" };

    // ------------------------------------------------------------ erros

    function XmlError(message, pos) {
        this.name = "XmlError";
        this.message = message;
        this.pos = pos;
    }
    XmlError.prototype = Object.create(Error.prototype);
    XmlError.prototype.constructor = XmlError;

    function lineCol(s, pos) {
        var line = 1, last = -1;
        pos = Math.max(0, Math.min(pos || 0, s.length));
        for (var i = 0; i < pos; i++) {
            if (s.charCodeAt(i) === 10) { line++; last = i; }
        }
        return { line: line, col: pos - last };
    }

    function preview(s, pos) {
        var t = s.slice(pos, pos + 30).split(/\r?\n/)[0];
        return t.length >= 30 ? t + "…" : t;
    }

    // ------------------------------------------------------------ tokenizador

    function readName(s, i) {
        NAME.lastIndex = i;
        var m = NAME.exec(s);
        return m ? m[0] : null;
    }

    function skipWs(s, i) {
        while (i < s.length && WS.test(s.charAt(i))) i++;
        return i;
    }

    function tokenize(s) {
        var toks = [], n = s.length, i = 0, start = 0;
        if (s.charCodeAt(0) === 0xFEFF) { i = 1; start = 1; }

        while (i < n) {
            var lt = s.indexOf("<", i);
            if (lt === -1) lt = n;
            if (lt > i) {
                toks.push({ t: "text", text: s.slice(i, lt), pos: i, end: lt });
                i = lt;
                continue;
            }
            var e, j;
            if (s.startsWith("<!--", i)) {
                e = s.indexOf("-->", i + 4);
                if (e < 0) throw new XmlError("Comentário sem fechamento: falta o -->.", i);
                var body = s.slice(i + 4, e), dd = body.indexOf("--");
                if (dd >= 0) throw new XmlError("Não é permitido '--' dentro de um comentário.", i + 4 + dd);
                if (body.charAt(body.length - 1) === "-") throw new XmlError("Um comentário não pode terminar com '--->'.", e - 1);
                toks.push({ t: "comment", text: s.slice(i, e + 3), pos: i, end: e + 3 });
                i = e + 3;
            } else if (s.startsWith("<![CDATA[", i)) {
                e = s.indexOf("]]>", i + 9);
                if (e < 0) throw new XmlError("Bloco CDATA sem fechamento: falta o ]]>.", i);
                toks.push({ t: "cdata", text: s.slice(i, e + 3), pos: i, end: e + 3 });
                i = e + 3;
            } else if (s.startsWith("<!DOCTYPE", i)) {
                var depth = 0, quote = null;
                for (j = i + 9; j < n; j++) {
                    var c = s.charAt(j);
                    if (quote) { if (c === quote) quote = null; }
                    else if (c === "\"" || c === "'") quote = c;
                    else if (c === "[") depth++;
                    else if (c === "]") depth--;
                    else if (c === ">" && depth <= 0) break;
                }
                if (j >= n) throw new XmlError("Declaração DOCTYPE sem fechamento: falta o '>'.", i);
                toks.push({ t: "doctype", text: s.slice(i, j + 1), pos: i, end: j + 1 });
                i = j + 1;
            } else if (s.startsWith("<!", i)) {
                throw new XmlError("Declaração desconhecida: " + preview(s, i), i);
            } else if (s.startsWith("<?", i)) {
                e = s.indexOf("?>", i + 2);
                if (e < 0) throw new XmlError("Instrução de processamento sem fechamento: falta o ?>.", i);
                var target = readName(s, i + 2);
                if (!target) throw new XmlError("Esperado um nome logo depois de '<?'.", i + 2);
                if (target === "xml" && i !== start) {
                    throw new XmlError("A declaração <?xml ...?> só pode aparecer no começo do documento, sem nada antes (nem espaços ou linhas em branco).", i);
                }
                toks.push({ t: target === "xml" ? "decl" : "pi", text: s.slice(i, e + 2), pos: i, end: e + 2 });
                i = e + 2;
            } else if (s.charAt(i + 1) === "/") {
                var cname = readName(s, i + 2);
                if (!cname) throw new XmlError("Esperado o nome da tag depois de '</'.", i + 2);
                j = skipWs(s, i + 2 + cname.length);
                if (s.charAt(j) !== ">") throw new XmlError("Tag de fechamento </" + cname + "> mal formada: esperado '>'.", j);
                toks.push({ t: "close", name: cname, pos: i, end: j + 1 });
                i = j + 1;
            } else {
                var name = readName(s, i + 1);
                if (!name) {
                    throw new XmlError("Esperado o nome de uma tag depois de '<'. Se for um '<' no meio do texto, escreva &lt;.", i);
                }
                j = i + 1 + name.length;
                var attrs = [], seen = {}, self = false;
                for (;;) {
                    var k = skipWs(s, j), hadWs = k > j;
                    j = k;
                    if (j >= n) throw new XmlError("A tag <" + name + "> não foi fechada com '>'.", i);
                    var ch = s.charAt(j);
                    if (ch === ">") { j++; break; }
                    if (ch === "/") {
                        if (s.charAt(j + 1) !== ">") throw new XmlError("Esperado '/>' para fechar a tag <" + name + ">.", j);
                        self = true; j += 2; break;
                    }
                    var an = readName(s, j);
                    if (!an) {
                        if (ch === "<") throw new XmlError("A tag <" + name + "> não foi fechada com '>' antes da próxima tag.", j);
                        throw new XmlError("Caractere inesperado '" + ch + "' na tag <" + name + ">.", j);
                    }
                    if (!hadWs) throw new XmlError("Falta um espaço antes do atributo '" + an + "'.", j);
                    var apos = j;
                    j = skipWs(s, j + an.length);
                    if (s.charAt(j) !== "=") throw new XmlError("O atributo '" + an + "' precisa de um valor: " + an + "=\"...\".", j);
                    j = skipWs(s, j + 1);
                    var q = s.charAt(j);
                    if (q !== "\"" && q !== "'") throw new XmlError("O valor do atributo '" + an + "' precisa estar entre aspas.", j);
                    var qe = s.indexOf(q, j + 1);
                    if (qe < 0) throw new XmlError("O valor do atributo '" + an + "' não fecha as aspas.", j);
                    var v = s.slice(j + 1, qe), bad = v.indexOf("<");
                    if (bad >= 0) throw new XmlError("O valor do atributo '" + an + "' não pode conter '<': use &lt;.", j + 1 + bad);
                    if (seen[an]) throw new XmlError("Atributo '" + an + "' repetido na tag <" + name + ">.", apos);
                    seen[an] = true;
                    attrs.push({ name: an, value: v, q: q, pos: apos, vpos: j + 1 });
                    j = qe + 1;
                }
                toks.push({ t: "open", name: name, attrs: attrs, self: self, pos: i, end: j });
                i = j;
            }
        }
        return toks;
    }

    // ------------------------------------------------------------ árvore

    var REF = /&(#[0-9]+;|#x[0-9a-fA-F]+;|[A-Za-z_:][\w.\-:]*;)?/g;

    function checkRefs(text, base, hasDoctype) {
        REF.lastIndex = 0;
        var m;
        while ((m = REF.exec(text))) {
            if (!m[1]) throw new XmlError("'&' solto: para escrever o caractere &, use &amp;.", base + m.index);
            var ref = m[1].slice(0, -1);
            if (ref.charAt(0) !== "#" && !PREDEFINED.hasOwnProperty(ref) && !hasDoctype) {
                throw new XmlError("Entidade &" + ref + "; não declarada. Sem DTD, só valem &lt; &gt; &amp; &quot; &apos; e códigos como &#233;.", base + m.index);
            }
        }
    }

    // Lê o XML e devolve a árvore { type: "doc", children, stats }. Lança XmlError.
    function parse(s) {
        s = String(s == null ? "" : s);
        if (!s.trim()) throw new XmlError("Nenhum XML para processar.", 0);
        var toks = tokenize(s);
        var doc = { type: "doc", children: [], source: s };
        var stack = [doc], hasDoctype = false, rootEl = null;
        var stats = { elements: 0, attributes: 0, depth: 0, comments: 0 };

        for (var i = 0; i < toks.length; i++) {
            var tk = toks[i], cur = stack[stack.length - 1];
            switch (tk.t) {
                case "text":
                    if (stack.length === 1) {
                        var nw = tk.text.search(/\S/);
                        if (nw >= 0) {
                            throw new XmlError(rootEl
                                ? "Texto depois do fim do elemento raiz </" + rootEl.name + ">."
                                : "Texto antes do elemento raiz. Um XML começa com <?xml ...?>, um comentário ou a tag raiz.",
                                tk.pos + nw);
                        }
                        continue;
                    }
                    var gt = tk.text.indexOf("]]>");
                    if (gt >= 0) throw new XmlError("A sequência ']]>' não é permitida no texto: use ]]&gt;.", tk.pos + gt);
                    checkRefs(tk.text, tk.pos, hasDoctype);
                    cur.children.push({ type: "text", text: tk.text, pos: tk.pos });
                    break;
                case "cdata":
                    if (stack.length === 1) throw new XmlError("Bloco CDATA fora do elemento raiz.", tk.pos);
                    cur.children.push({ type: "cdata", text: tk.text, pos: tk.pos });
                    break;
                case "comment":
                    stats.comments++;
                    cur.children.push({ type: "comment", text: tk.text, pos: tk.pos });
                    break;
                case "pi":
                case "decl":
                    cur.children.push({ type: tk.t, text: tk.text, pos: tk.pos });
                    break;
                case "doctype":
                    if (rootEl) throw new XmlError("O DOCTYPE precisa vir antes do elemento raiz.", tk.pos);
                    if (hasDoctype) throw new XmlError("Só pode haver um DOCTYPE.", tk.pos);
                    hasDoctype = true;
                    cur.children.push({ type: "doctype", text: tk.text, pos: tk.pos });
                    break;
                case "open":
                    if (stack.length === 1) {
                        if (rootEl) {
                            throw new XmlError("Só pode haver um elemento raiz, mas aqui começa outro: <" + tk.name +
                                ">. Envolva tudo numa tag, por exemplo <itens>...</itens>.", tk.pos);
                        }
                    }
                    for (var a = 0; a < tk.attrs.length; a++) checkRefs(tk.attrs[a].value, tk.attrs[a].vpos, hasDoctype);
                    var el = { type: "el", name: tk.name, attrs: tk.attrs, self: tk.self, children: [], pos: tk.pos, inner: tk.end };
                    if (stack.length === 1) rootEl = el;
                    stats.elements++;
                    stats.attributes += tk.attrs.length;
                    if (stack.length > stats.depth) stats.depth = stack.length;
                    cur.children.push(el);
                    if (!tk.self) stack.push(el);
                    break;
                case "close":
                    if (stack.length === 1) throw new XmlError("Tag de fechamento </" + tk.name + "> sem a tag de abertura correspondente.", tk.pos);
                    if (cur.name !== tk.name) {
                        throw new XmlError("Esperado </" + cur.name + "> (aberta na linha " + lineCol(s, cur.pos).line +
                            "), mas foi encontrado </" + tk.name + ">.", tk.pos);
                    }
                    cur.innerEnd = tk.pos;
                    stack.pop();
                    break;
            }
        }
        if (stack.length > 1) {
            var open = stack[stack.length - 1];
            throw new XmlError("A tag <" + open.name + "> aberta na linha " + lineCol(s, open.pos).line + " não foi fechada.", s.length);
        }
        if (!rootEl) throw new XmlError("Nenhum elemento encontrado: um XML precisa ter uma tag raiz.", 0);
        doc.root = rootEl;
        doc.stats = stats;
        return doc;
    }

    // ------------------------------------------------------------ utilidades

    function isPreserve(el) {
        for (var i = 0; i < el.attrs.length; i++) {
            if (el.attrs[i].name === "xml:space") return el.attrs[i].value === "preserve";
        }
        return false;
    }

    function attrText(a) { return a.name + "=" + a.q + a.value + a.q; }

    // Tira a indentação comum das linhas 2..n e põe `pad` no lugar.
    function reindent(text, pad) {
        var lines = text.split(/\r?\n/);
        if (lines.length === 1) return pad + text.trim();
        var min = Infinity;
        for (var i = 1; i < lines.length; i++) {
            if (!lines[i].trim()) continue;
            var m = /^[ \t]*/.exec(lines[i])[0].length;
            if (m < min) min = m;
        }
        if (min === Infinity) min = 0;
        var out = [pad + lines[0].trim()];
        for (var k = 1; k < lines.length; k++) {
            out.push(lines[k].trim() ? pad + lines[k].slice(min).replace(/\s+$/, "") : "");
        }
        return out.join("\n");
    }

    function indentUnit(v) {
        if (v === "tab" || v === "\t") return "\t";
        var n = parseInt(v, 10);
        if (!(n >= 0)) n = 2;
        return new Array(Math.min(n, 8) + 1).join(" ");
    }

    function visualLen(str) {
        return str.replace(/\t/g, "    ").length;
    }

    var DEFAULTS = { indent: 2, attrs: "inline", width: 100, removeComments: false };

    function options(o) {
        var r = {};
        for (var k in DEFAULTS) r[k] = DEFAULTS[k];
        if (o) for (var k2 in o) if (o[k2] !== undefined && o[k2] !== null) r[k2] = o[k2];
        return r;
    }

    // ------------------------------------------------------------ formatar

    function format(s, opts) {
        var o = options(opts), doc = parse(s), unit = indentUnit(o.indent), out = [];
        var src = doc.source;

        function openTag(el, pad) {
            var head = "<" + el.name;
            if (!el.attrs.length) return head;
            var inline = el.attrs.map(function (a) { return " " + attrText(a); }).join("");
            if (o.attrs === "inline" || el.attrs.length < 2 || visualLen(pad + head + inline + ">") <= o.width) {
                return head + inline;
            }
            // um atributo por linha, alinhado ao primeiro
            var align = "\n" + pad + new Array(el.name.length + 3).join(" ");
            return head + " " + el.attrs.map(attrText).join(align);
        }

        function kidsOf(el) {
            return el.children.filter(function (k) {
                if (k.type === "text") return /\S/.test(k.text);
                if (k.type === "comment") return !o.removeComments;
                return true;
            });
        }

        function node(k, depth) {
            var pad = new Array(depth + 1).join(unit);
            switch (k.type) {
                case "text":
                    k.text.trim().split(/\r?\n/).forEach(function (l) {
                        if (l.trim()) out.push(pad + l.trim());
                    });
                    return;
                case "comment":
                    if (!o.removeComments) out.push(reindent(k.text, pad));
                    return;
                case "pi":
                case "decl":
                    out.push(reindent(k.text, pad));
                    return;
                case "doctype":
                case "cdata":
                    out.push(pad + k.text);   // conteúdo mantido exatamente como está
                    return;
                case "el":
                    var open = openTag(k, pad);
                    if (k.self) { out.push(pad + open + "/>"); return; }
                    if (isPreserve(k)) {
                        out.push(pad + open + ">" + src.slice(k.inner, k.innerEnd) + "</" + k.name + ">");
                        return;
                    }
                    var kids = kidsOf(k);
                    if (!kids.length) { out.push(pad + open + "></" + k.name + ">"); return; }
                    var onlyText = kids.every(function (c) { return c.type === "text" || c.type === "cdata"; });
                    if (onlyText) {
                        var inner = kids.map(function (c) {
                            return c.type === "text" ? c.text.replace(/\s+/g, function (w) { return /\n/.test(w) ? "\n" : w; }) : c.text;
                        }).join("").trim();
                        var multiLine = kids.some(function (c) { return c.type === "text" && /\n/.test(c.text.trim()); });
                        if (!multiLine) { out.push(pad + open + ">" + inner + "</" + k.name + ">"); return; }
                    }
                    // conteúdo misto (texto com tags no meio) curto fica numa linha só
                    if (kids.some(function (c) { return c.type === "text"; })) {
                        var line = inlineEl(k, o, src);
                        if (line.indexOf("\n") < 0 && visualLen(pad + line) <= o.width) { out.push(pad + line); return; }
                    }
                    out.push(pad + open + ">");
                    kids.forEach(function (c) { node(c, depth + 1); });
                    out.push(pad + "</" + k.name + ">");
                    return;
            }
        }

        doc.children.forEach(function (k) { node(k, 0); });
        return out.join("\n");
    }

    // ------------------------------------------------------------ minificar

    // Tira a indentação (espaços com quebra de linha) das pontas e junta as linhas
    // do meio com um espaço. Espaços sem quebra de linha ficam: "Texto <b>x</b>".
    function squeeze(text) {
        return text.replace(/^\s*\n\s*/, "").replace(/\s*\n\s*$/, "").replace(/[ \t]*\r?\n\s*/g, " ");
    }

    function inlineEl(el, o, src) {
        var out = [];
        (function node(k) {
            switch (k.type) {
                case "text":
                    if (/\S/.test(k.text)) out.push(squeeze(k.text));
                    return;
                case "comment":
                    if (!o.removeComments) out.push(k.text);
                    return;
                case "el":
                    var head = "<" + k.name + k.attrs.map(function (a) { return " " + attrText(a); }).join("");
                    if (k.self) { out.push(head + "/>"); return; }
                    if (isPreserve(k)) { out.push(head + ">" + src.slice(k.inner, k.innerEnd) + "</" + k.name + ">"); return; }
                    out.push(head + ">");
                    k.children.forEach(node);
                    out.push("</" + k.name + ">");
                    return;
                default:
                    out.push(k.text);
            }
        })(el);
        return out.join("");
    }

    function minify(s, opts) {
        var o = options(opts), doc = parse(s);
        return doc.children.map(function (k) { return inlineEl(k, o, doc.source); }).join("");
    }

    // ------------------------------------------------------------ XML -> JSON

    function decode(text) {
        return text.replace(/&(#x[0-9a-fA-F]+|#[0-9]+|[A-Za-z_:][\w.\-:]*);/g, function (all, ref) {
            if (ref.charAt(0) === "#") {
                var code = ref.charAt(1) === "x" ? parseInt(ref.slice(2), 16) : parseInt(ref.slice(1), 10);
                try { return String.fromCodePoint(code); } catch (e) { return all; }
            }
            return PREDEFINED.hasOwnProperty(ref) ? PREDEFINED[ref] : all;
        });
    }

    /*
     * Convenção: atributos viram "@nome", o texto de um elemento que também tem
     * atributos ou filhos vira "#text", elementos repetidos viram arrays e um
     * elemento só com texto vira uma string. Comentários e instruções são ignorados.
     * Os valores ficam sempre como texto (nada de conversão para número).
     */
    function toObject(s) {
        var doc = parse(s);

        function conv(el) {
            var obj = {}, hasKeys = false, text = "";
            el.attrs.forEach(function (a) { obj["@" + a.name] = decode(a.value); hasKeys = true; });
            el.children.forEach(function (c) {
                if (c.type === "text") text += decode(c.text);
                else if (c.type === "cdata") text += c.text.slice(9, -3);
                else if (c.type === "el") {
                    var v = conv(c);
                    if (Object.prototype.hasOwnProperty.call(obj, c.name)) {
                        // conv nunca devolve array, então um array aqui é sempre o de repetidos
                        if (!Array.isArray(obj[c.name])) obj[c.name] = [obj[c.name]];
                        obj[c.name].push(v);
                    } else {
                        obj[c.name] = v;
                    }
                    hasKeys = true;
                }
            });
            text = text.trim();
            if (!hasKeys) return text;
            if (text) obj["#text"] = text;
            return obj;
        }

        var r = {};
        r[doc.root.name] = conv(doc.root);
        return r;
    }

    function toJson(s, opts) {
        var o = options(opts), unit = indentUnit(o.indent);
        return JSON.stringify(toObject(s), null, unit || undefined);
    }

    // ------------------------------------------------------------ validar

    function validate(s) {
        try {
            var doc = parse(s);
            return { ok: true, stats: doc.stats, root: doc.root.name };
        } catch (e) {
            if (!(e instanceof XmlError)) throw e;
            var lc = lineCol(String(s == null ? "" : s), e.pos);
            return { ok: false, message: e.message, pos: e.pos, line: lc.line, col: lc.col };
        }
    }

    return {
        parse: parse,
        format: format,
        minify: minify,
        toJson: toJson,
        toObject: toObject,
        validate: validate,
        decode: decode,
        lineCol: lineCol,
        XmlError: XmlError,
        DEFAULTS: DEFAULTS
    };
});
