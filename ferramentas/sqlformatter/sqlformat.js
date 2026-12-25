/*
 * Formatador de SQL do 4DevsBR.
 *
 * Roda no navegador (window.SqlFormat) e no Node (module.exports), sem dependências.
 *
 *   SqlFormat.format(sql, opcoes)   -> texto formatado
 *   SqlFormat.minify(sql, opcoes)   -> um comando por linha
 *   SqlFormat.verify(a, b, opcoes)  -> true se os dois textos têm os mesmos tokens
 *   SqlFormat.TEMPLATES             -> estilos prontos
 *
 * Regras que valem para todos os estilos:
 *  - a indentação é sempre feita com espaços (tabulações viram espaços);
 *  - strings, identificadores entre aspas e comentários são mantidos como estão;
 *  - um comentário de linha (-- ...) nunca fica com código depois dele na mesma linha;
 *  - o formatador não descarta nem reordena tokens: só muda espaços e quebras de linha
 *    (e a caixa das palavras-chave, se pedido).
 */
(function (root) {
    "use strict";

    // ------------------------------------------------------------------ estilos

    var TEMPLATES = [
        {
            id: "padrao", nome: "Padrão (blocos)", layout: "block", comma: "trailing", andOr: "before",
            desc: "Cada cláusula em uma linha e o conteúdo indentado abaixo dela. Fácil de ler e de comparar em diffs."
        },
        {
            id: "compacto", nome: "Compacto", layout: "compact", comma: "trailing", andOr: "before",
            desc: "Cláusula e conteúdo na mesma linha enquanto couber na largura; quebra só o que é comprido."
        },
        {
            id: "rio", nome: "Rio (palavras-chave à direita)", layout: "river", comma: "trailing", andOr: "before",
            desc: "As palavras-chave ficam alinhadas à direita, formando um \"rio\" que separa comando e conteúdo."
        },
        {
            id: "virgula", nome: "Vírgula à esquerda", layout: "river", comma: "leading", andOr: "before",
            desc: "Como o Rio, mas com a vírgula no começo da linha: fica fácil comentar ou mover uma coluna."
        },
        {
            id: "tabular", nome: "Tabular (coluna fixa)", layout: "tabular", comma: "trailing", andOr: "before",
            desc: "Palavras-chave à esquerda e o conteúdo sempre começando na mesma coluna."
        },
        {
            id: "blocos-virgula", nome: "Blocos com vírgula à esquerda", layout: "block", comma: "leading", andOr: "before",
            desc: "O estilo Padrão com vírgulas no início da linha."
        },
        {
            id: "and-fim", nome: "Blocos com AND/OR no fim", layout: "block", comma: "trailing", andOr: "after",
            desc: "O estilo Padrão, mas com AND e OR no fim da linha em vez do início."
        }
    ];

    var DEFAULTS = {
        template: "padrao",
        keywordCase: "upper",   // upper | lower | preserve
        indent: 4,              // espaços
        width: 100,             // largura usada para decidir o que cabe em uma linha
        dialect: "padrao",      // padrao | mysql
        removeComments: false,
        fixGlued: true,         // separa palavras-chave coladas: ZPDWHERE -> ZPD WHERE (SQL copiado de log)
        linesBetween: 2         // linhas em branco entre comandos
    };

    // ------------------------------------------------------------------ palavras

    function set(list) {
        var s = Object.create(null);
        list.split(/\s+/).forEach(function (w) { if (w) s[w] = true; });
        return s;
    }

    var KEYWORDS = set(
        "SELECT FROM WHERE GROUP BY HAVING ORDER LIMIT OFFSET FETCH FIRST NEXT ROWS ROW ONLY UNION ALL DISTINCT " +
        "DISTINCTROW INTERSECT EXCEPT MINUS WITH RECURSIVE AS ON USING JOIN INNER LEFT RIGHT FULL OUTER CROSS NATURAL " +
        "APPLY LATERAL STRAIGHT_JOIN INSERT IGNORE INTO VALUES UPDATE SET DELETE MERGE MATCHED REPLACE RETURNING " +
        "CONFLICT DO NOTHING DUPLICATE KEY AND OR NOT IN IS NULL LIKE ILIKE BETWEEN EXISTS ANY SOME CASE WHEN THEN " +
        "ELSE END ASC DESC NULLS LAST TOP PERCENT TIES OVER PARTITION WINDOW RANGE PRECEDING FOLLOWING UNBOUNDED " +
        "CURRENT FILTER WITHIN QUALIFY CREATE ALTER DROP TABLE VIEW INDEX UNIQUE PRIMARY FOREIGN REFERENCES CONSTRAINT " +
        "DEFAULT CHECK TRUNCATE IF ADD COLUMN RENAME TO CASCADE RESTRICT TEMPORARY TEMP MATERIALIZED SEQUENCE " +
        "TRIGGER FUNCTION PROCEDURE RETURNS RETURN BEGIN COMMIT ROLLBACK TRANSACTION DECLARE GRANT REVOKE EXEC " +
        "EXECUTE CALL TRUE FALSE COLLATE ESCAPE SIMILAR REGEXP RLIKE DIV MOD XOR FOR SHARE NOWAIT SKIP LOCKED OF " +
        "EACH BEFORE AFTER INSTEAD DATABASE SCHEMA AUTO_INCREMENT IDENTITY GENERATED ALWAYS STORED VIRTUAL " +
        "INTERVAL ARRAY CAST CONVERT TRY_CAST EXTRACT COALESCE NULLIF GREATEST LEAST COUNT SUM AVG MIN MAX ROUND " +
        "FLOOR CEIL CEILING ABS UPPER LOWER TRIM LTRIM RTRIM LENGTH LEN SUBSTRING SUBSTR CONCAT CONCAT_WS POSITION " +
        "NOW CURRENT_DATE CURRENT_TIME CURRENT_TIMESTAMP DATE_TRUNC DATEADD DATEDIFF DATE_FORMAT TO_CHAR TO_DATE " +
        "TO_NUMBER NVL NVL2 IFNULL ISNULL IIF DECODE ROW_NUMBER RANK DENSE_RANK NTILE LAG LEAD FIRST_VALUE " +
        "LAST_VALUE STRING_AGG GROUP_CONCAT ARRAY_AGG LISTAGG JSON_AGG JSONB_AGG INT INTEGER BIGINT SMALLINT " +
        "TINYINT DECIMAL NUMERIC FLOAT REAL DOUBLE PRECISION VARCHAR NVARCHAR CHAR NCHAR TEXT BOOLEAN BOOL DATE " +
        "TIME TIMESTAMP DATETIME DATETIME2 BLOB CLOB JSON JSONB UUID SERIAL BIGSERIAL BIT VARBINARY BINARY ZONE " +
        "AT UNSIGNED NOLOCK ROLLUP CUBE GROUPING SETS DESCRIBE EXPLAIN ANALYZE SHOW USE VACUUM"
    );

    // Palavras-chave que levam espaço antes de "(" mesmo quando vieram coladas: IN(1,2) -> IN (1, 2).
    var SPACE_BEFORE_PAREN = set(
        "IN VALUES AS ON AND OR NOT EXISTS FROM JOIN USING WHERE SELECT INTO THEN WHEN ELSE CASE ALL ANY SOME " +
        "OVER HAVING BY IS LIKE ILIKE BETWEEN RETURNING SET UNION INTERSECT EXCEPT MINUS WITH LATERAL TABLE"
    );

    // Depois destas palavras, "-" e "+" são sinais (unários): WHERE x = -1, THEN -1.
    var NOT_VALUE_WORDS = set("END NULL TRUE FALSE CURRENT_DATE CURRENT_TIME CURRENT_TIMESTAMP NOW");

    // Operadores de JSON do PostgreSQL/MySQL: mantêm o espaçamento original (data->>'x').
    var GLUE_OPS = set("-> ->> #> #>> ? ?| ?& @");

    var OPERATORS = [
        "->>", "#>>", "<=>", "!~*", "::", "<>", "<=", ">=", "!=", "||", "->", "#>", "@>", "<@", ":=", "=>",
        "&&", "~*", "!~", "**", "<<", ">>", "|/", "?|", "?&"
    ];

    // Cláusulas: frases que começam uma nova linha no nível do comando.
    // kind: list (itens separados por vírgula), cond (condições com AND/OR), join, setop (UNION...)
    // inline: prefere manter os itens na mesma linha quando couber.
    var CLAUSES = [];
    function clause(words, kind, inline) {
        CLAUSES.push({ words: words.split(" "), phrase: words, kind: kind, inline: !!inline });
    }
    clause("SELECT", "list");
    clause("FROM", "list");
    clause("WHERE", "cond");
    clause("GROUP BY", "list", true);
    clause("HAVING", "cond");
    clause("ORDER BY", "list", true);
    clause("LIMIT", "list", true);
    clause("OFFSET", "list", true);
    clause("FETCH FIRST", "list", true);
    clause("FETCH NEXT", "list", true);
    clause("WINDOW", "list");
    clause("QUALIFY", "cond");
    clause("UNION ALL", "setop");
    clause("UNION DISTINCT", "setop");
    clause("UNION", "setop");
    clause("INTERSECT ALL", "setop");
    clause("INTERSECT", "setop");
    clause("EXCEPT ALL", "setop");
    clause("EXCEPT", "setop");
    clause("MINUS", "setop");
    clause("WITH RECURSIVE", "list");
    clause("WITH", "list");
    clause("INSERT INTO", "list", true);
    clause("INSERT IGNORE INTO", "list", true);
    clause("INSERT", "list", true);
    clause("REPLACE INTO", "list", true);
    clause("VALUES", "list");
    clause("UPDATE", "list", true);
    clause("SET", "list");
    clause("DELETE FROM", "list", true);
    clause("DELETE", "list", true);
    clause("MERGE INTO", "list", true);
    clause("USING", "list", true);
    clause("WHEN", "list", true);
    clause("RETURNING", "list", true);
    clause("ON CONFLICT", "list", true);
    clause("DO UPDATE SET", "list");
    clause("DO NOTHING", "list", true);
    clause("ON DUPLICATE KEY UPDATE", "list");
    clause("INTO", "list", true);
    clause("FOR UPDATE", "list", true);
    clause("FOR NO KEY UPDATE", "list", true);
    clause("FOR SHARE", "list", true);
    clause("FOR KEY SHARE", "list", true);
    ["JOIN", "INNER JOIN", "LEFT JOIN", "LEFT OUTER JOIN", "RIGHT JOIN", "RIGHT OUTER JOIN", "FULL JOIN",
        "FULL OUTER JOIN", "CROSS JOIN", "NATURAL JOIN", "NATURAL LEFT JOIN", "NATURAL LEFT OUTER JOIN",
        "NATURAL RIGHT JOIN", "NATURAL RIGHT OUTER JOIN", "NATURAL INNER JOIN", "NATURAL FULL JOIN",
        "LEFT SEMI JOIN", "LEFT ANTI JOIN", "CROSS APPLY", "OUTER APPLY", "STRAIGHT_JOIN"
    ].forEach(function (j) { clause(j, "join"); });
    CLAUSES.sort(function (a, b) { return b.words.length - a.words.length; });

    var DML = set("INSERT UPDATE DELETE MERGE REPLACE");
    var DML_ALLOWED_AFTER = set("AS THEN BEGIN ELSE");

    // ------------------------------------------------------------------ tokens

    var MARK = "\u0000"; // fim de comentário de linha: o que vier depois vai para a próxima linha

    function isSpace(c) {
        return c === " " || c === "\t" || c === "\n" || c === "\r" || c === "\f" || c === "\v" || c === " " || c === "﻿";
    }

    function isWordStart(c) {
        return /[A-Za-z_À-￿]/.test(c);
    }

    function isWordChar(c) {
        return /[A-Za-z0-9_$À-￿]/.test(c);
    }

    /*
     * Quebra o texto em tokens: {type, text, nl, sp, col, start, end}
     *  type: lc (comentário --), bc (comentário /* *\/), str, qid (identificador entre aspas), num, word,
     *        op, "(", ")", ",", ";", "."
     *  nl: quantas quebras de linha havia antes; sp: se havia qualquer espaço antes; col: coluna original.
     */
    function tokenize(src, opt) {
        opt = opt || {};
        var mysql = opt.dialect === "mysql";
        var toks = [], warnings = [], repairs = [];
        var i = 0, n = src.length, nl = 0, sp = false, lineStart = 0;
        var escapedLines = src.indexOf("\n") < 0 && /\\n/.test(src);

        function push(type, end) {
            toks.push({ type: type, text: src.slice(i, end), nl: nl, sp: sp, col: i - lineStart, start: i, end: end });
            // comentários e strings com várias linhas mudam a linha atual
            var k = src.lastIndexOf("\n", end - 1);
            if (k >= i) lineStart = k + 1;
            i = end;
            nl = 0;
            sp = false;
        }

        function quoted(q, from, backslash) {
            // procura o fechamento de q a partir de from; aspas duplicadas ('') são escape
            var j = from;
            while (j < n) {
                var c = src.charAt(j);
                if (backslash && c === "\\") { j += 2; continue; }
                if (c === q) {
                    if (src.charAt(j + 1) === q) { j += 2; continue; }
                    return j + 1;
                }
                j++;
            }
            return -1;
        }

        while (i < n) {
            var c = src.charAt(i), d = src.charAt(i + 1), j, m;
            if (isSpace(c)) {
                if (c === "\n") { nl++; lineStart = i + 1; }
                sp = true;
                i++;
                continue;
            }
            // \n, \r e \t escritos como texto (SQL copiado de log, JSON ou string de código):
            // fora de strings e comentários contam como quebra de linha e espaço.
            // Só minúsculas: no MySQL \N é NULL.
            if (c === "\\" && (d === "n" || d === "r" || d === "t")) {
                if (d === "n") { nl++; lineStart = i + 2; }
                sp = true;
                i += 2;
                continue;
            }
            // comentários
            if ((c === "-" && d === "-") || (c === "#" && mysql) || (c === "/" && d === "/" && false)) {
                j = src.indexOf("\n", i);
                if (j < 0) j = n;
                // SQL numa linha só com \n escrito como texto: o comentário acaba no \n
                if (escapedLines) {
                    m = /\\[rn]/.exec(src.slice(i, j));
                    if (m) j = i + m.index;
                }
                while (j > i && isSpace(src.charAt(j - 1))) j--;
                push("lc", j);
                continue;
            }
            if (c === "/" && d === "*") {
                j = src.indexOf("*/", i + 2);
                if (j < 0) { j = n; warnings.push("Comentário /* sem o */ de fechamento."); }
                else j += 2;
                push("bc", j);
                continue;
            }
            // strings com prefixo: N'..', E'..', X'..', B'..', U&'..', q'[..]' (Oracle)
            if (/[NnEeXxBbRr]/.test(c) && d === "'") {
                j = quoted("'", i + 2, mysql || c === "E" || c === "e");
                if (j < 0) { j = n; warnings.push("String sem a aspa de fechamento."); }
                push("str", j);
                continue;
            }
            if ((c === "U" || c === "u") && d === "&" && src.charAt(i + 2) === "'") {
                j = quoted("'", i + 3, false);
                if (j < 0) { j = n; warnings.push("String sem a aspa de fechamento."); }
                push("str", j);
                continue;
            }
            if ((c === "q" || c === "Q") && d === "'" && src.charAt(i + 2)) {
                var open = src.charAt(i + 2);
                var close = { "[": "]", "(": ")", "{": "}", "<": ">" }[open] || open;
                j = src.indexOf(close + "'", i + 3);
                if (j >= 0) { push("str", j + 2); continue; }
            }
            if (c === "'") {
                j = quoted("'", i + 1, mysql);
                if (j < 0) { j = n; warnings.push("String sem a aspa de fechamento."); }
                push("str", j);
                continue;
            }
            // dollar quoting do PostgreSQL: $$ ... $$ ou $tag$ ... $tag$
            if (c === "$" && (m = /^\$([A-Za-z_][A-Za-z_0-9]*)?\$/.exec(src.slice(i, i + 64)))) {
                j = src.indexOf(m[0], i + m[0].length);
                if (j < 0) { j = n; warnings.push("Bloco " + m[0] + " sem fechamento."); }
                else j += m[0].length;
                push("str", j);
                continue;
            }
            // identificadores entre aspas
            if (c === '"' || c === "`") {
                j = quoted(c, i + 1, false);
                if (j < 0) { j = n; warnings.push("Identificador " + c + " sem fechamento."); }
                push("qid", j);
                continue;
            }
            if (c === "[") {
                j = src.indexOf("]", i + 1);
                if (j < 0) j = n; else j++;
                push("qid", j);
                continue;
            }
            // números
            if ((m = /^(0x[0-9A-Fa-f]+|\d+(\.\d*)?([eE][+-]?\d+)?|\.\d+([eE][+-]?\d+)?)/.exec(src.slice(i, i + 400)))) {
                j = i + m[0].length;
                while (j < n && isWordChar(src.charAt(j))) j++; // 1st, 10k: deixa colado
                // 7500ROWS, 1AND: número colado numa palavra-chave
                var suf = src.slice(i + m[0].length, j);
                if (opt.fixGlued && suf && /^[A-Za-z_]+$/.test(suf) && KEYWORDS[suf.toUpperCase()] && !/^0x/i.test(m[0])) {
                    repairs.push(src.slice(i, j) + " \u2192 " + m[0] + " " + suf);
                    j = i + m[0].length;
                }
                push("num", j);
                continue;
            }
            // palavras, variáveis (@x, @@x, #tmp, $1, :nome) e parâmetros (?)
            if (isWordStart(c) ||
                ((c === "@" || (c === "#" && !mysql)) && (isWordStart(d) || d === "@" || d === "#")) ||
                (c === "$" && /\d/.test(d)) ||
                (c === ":" && isWordStart(d) && (!toks.length || toks[toks.length - 1].end !== i || toks[toks.length - 1].type !== "word"))) {
                j = i + 1;
                while (j < n && (isWordChar(src.charAt(j)) || src.charAt(j) === "#" || src.charAt(j) === "@")) j++;
                push("word", j);
                continue;
            }
            if (c === "(" || c === ")" || c === "," || c === ";" || c === ".") {
                push(c, i + 1);
                continue;
            }
            var op = null;
            for (var k = 0; k < OPERATORS.length; k++) {
                if (src.substr(i, OPERATORS[k].length) === OPERATORS[k]) { op = OPERATORS[k]; break; }
            }
            push("op", i + (op ? op.length : 1));
        }

        // palavras coladas a um ponto são nomes (t.date, schema.order): não mudam de caixa
        for (var t = 0; t < toks.length; t++) {
            if (toks[t].type !== "word") continue;
            toks[t].upper = toks[t].text.toUpperCase();
            if ((toks[t + 1] && toks[t + 1].type === ".") || (toks[t - 1] && toks[t - 1].type === ".")) toks[t].ident = true;
        }
        if (opt.fixGlued) repairGlued(toks, repairs);
        toks.warnings = warnings;
        toks.repairs = repairs;
        return toks;
    }

    /*
     * SQL copiado de logs às vezes perde as quebras de linha e a palavra-chave gruda no nome:
     *   ... ZPD_XDIGB1FROM VW_CLIENTES ZPDWHERE FIL = '01'
     * Só separa quando o contexto não deixa dúvida, porque há nomes que terminam assim de verdade
     * (VALIDFROM, ANYWHERE):
     *   - ...FROM: dentro de um SELECT que não tem outro FROM depois, seguido de um nome de tabela;
     *   - ...WHERE: depois de FROM/JOIN/UPDATE/SET, sem outro WHERE depois, seguido de mais SQL;
     *   - ...ORDER / ...GROUP: seguidos de BY.
     */
    var STOP_SCAN = set("UNION INTERSECT EXCEPT MINUS");
    var WHERE_CTX = set("FROM JOIN UPDATE SET DELETE USING");

    function repairGlued(toks, repairs) {
        var stack = [{ clause: null }];

        function sigAfter(i) {
            for (var k = i + 1; k < toks.length; k++) if (!isComment(toks[k])) return toks[k];
            return null;
        }
        // existe a palavra w mais adiante, no mesmo nível de parênteses e no mesmo comando?
        function later(i, w) {
            var depth = 0;
            for (var k = i + 1; k < toks.length; k++) {
                var t = toks[k];
                if (t.type === "(") depth++;
                else if (t.type === ")") { if (--depth < 0) return false; }
                else if (t.type === ";") return false;
                else if (depth === 0 && t.type === "word" && !t.ident) {
                    if (t.upper === w) return true;
                    if (STOP_SCAN[t.upper]) return false;
                }
            }
            return false;
        }
        function split(i, kw) {
            var t = toks[i], cut = t.text.length - kw.length;
            var a = { type: "word", text: t.text.slice(0, cut), nl: t.nl, sp: t.sp, col: t.col, start: t.start, end: t.start + cut };
            var b = { type: "word", text: t.text.slice(cut), nl: 0, sp: false, col: t.col + cut, start: t.start + cut, end: t.end };
            a.upper = a.text.toUpperCase();
            b.upper = b.text.toUpperCase();
            repairs.push(t.text + " \u2192 " + a.text + " " + b.text);
            toks.splice(i, 1, a, b);
        }

        for (var i = 0; i < toks.length; i++) {
            var t = toks[i], st = stack[stack.length - 1];
            if (t.type === "(") { stack.push({ clause: null }); continue; }
            if (t.type === ")") { if (stack.length > 1) stack.pop(); continue; }
            if (t.type === ";") { st.clause = null; continue; }
            if (t.type !== "word" || t.ident || /^[@#:$]/.test(t.text)) continue;
            var up = t.upper, next = sigAfter(i);
            if (KEYWORDS[up]) {
                if (up === "JOIN" || up === "FROM" || up === "WHERE" || up === "SELECT" || up === "UPDATE" ||
                    up === "SET" || up === "DELETE" || up === "USING" || up === "ORDER" || up === "GROUP" || STOP_SCAN[up]) st.clause = up;
                continue;
            }
            var m;
            if (up.length > 4 && /FROM$/.test(up) && st.clause === "SELECT" && !later(i, "FROM") &&
                next && (next.type === "word" || next.type === "qid" || next.type === "(") && !(next.type === "word" && KEYWORDS[next.upper] && next.upper !== "LATERAL")) {
                split(i, "FROM");
            } else if (up.length > 5 && /WHERE$/.test(up) && WHERE_CTX[st.clause] && !later(i, "WHERE") &&
                next && next.type !== ";" && next.type !== ")") {
                split(i, "WHERE");
            } else if ((m = /(ORDER|GROUP)$/.exec(up)) && up.length > 5 && next && next.type === "word" && next.upper === "BY") {
                split(i, m[1]);
            }
            // a palavra separada (FROM, WHERE...) é tratada na próxima volta e muda o contexto
        }
    }

    function isComment(n) { return n && (n.type === "lc" || n.type === "bc"); }
    function isWord(n, w) { return n && n.type === "word" && !n.ident && (w ? n.upper === w : true); }

    // ------------------------------------------------------------------ árvore

    /*
     * A árvore é bem simples:
     *  - um comando (statement) é uma lista de cláusulas;
     *  - uma cláusula tem as palavras-chave e um corpo (lista de nós);
     *  - um nó é um token, um grupo entre parênteses ou um CASE.
     */

    function buildNodes(toks, warnings) {
        var pos = 0;
        function seq(inGroup) {
            var out = [];
            while (pos < toks.length) {
                var t = toks[pos];
                if (t.type === ")") {
                    if (inGroup) return out;
                    warnings.push("Há um \")\" sem o \"(\" correspondente.");
                    out.push(t);
                    pos++;
                    continue;
                }
                if (t.type === "(") {
                    pos++;
                    var body = seq(true), close = null;
                    if (pos < toks.length && toks[pos].type === ")") close = toks[pos++];
                    else warnings.push("Há um \"(\" sem o \")\" correspondente.");
                    out.push(makeGroup(t, body, close));
                    continue;
                }
                out.push(t);
                pos++;
            }
            return out;
        }
        return foldCase(seq(false));
    }

    function firstSig(nodes) {
        for (var i = 0; i < nodes.length; i++) if (!isComment(nodes[i])) return nodes[i];
        return null;
    }

    function makeGroup(open, body, close) {
        body = foldCase(body);
        var g = { type: "group", open: open, close: close, nodes: body, sp: open.sp, nl: open.nl };
        var f = firstSig(body);
        if (f && f.type === "word" && /^(SELECT|WITH|VALUES|INSERT|UPDATE|DELETE)$/.test(f.upper)) {
            g.query = parseQuery(body);
        }
        return g;
    }

    function foldCase(nodes) {
        var out = [];
        for (var i = 0; i < nodes.length; i++) {
            var n = nodes[i];
            if (isWord(n, "CASE")) {
                var depth = 0, j;
                for (j = i; j < nodes.length; j++) {
                    if (isWord(nodes[j], "CASE")) depth++;
                    else if (isWord(nodes[j], "END") && --depth === 0) break;
                }
                if (j < nodes.length) {
                    out.push(makeCase(n, foldCase(nodes.slice(i + 1, j)), nodes[j]));
                    i = j;
                    continue;
                }
            }
            out.push(n);
        }
        return out;
    }

    function makeCase(caseTok, inner, endTok) {
        var c = { type: "case", caseTok: caseTok, endTok: endTok, subject: [], whens: [], elseTok: null, elseExpr: null, sp: caseTok.sp, nl: caseTok.nl };
        var cur = c.subject, w = null;
        inner.forEach(function (n) {
            if (isWord(n, "WHEN")) { w = { whenTok: n, cond: [], thenTok: null, res: [] }; c.whens.push(w); cur = w.cond; return; }
            if (isWord(n, "THEN") && w && !w.thenTok) { w.thenTok = n; cur = w.res; return; }
            if (isWord(n, "ELSE") && !c.elseTok) { c.elseTok = n; c.elseExpr = []; cur = c.elseExpr; return; }
            cur.push(n);
        });
        // comentários no fim do CASE ficam antes do END
        c.tail = [];
        return c;
    }

    function prevSigOf(list) {
        for (var i = list.length - 1; i >= 0; i--) if (!isComment(list[i])) return list[i];
        return null;
    }

    function matchClause(nodes, i, st) {
        var n = nodes[i];
        if (!isWord(n) || st.noClauses) return null;
        for (var k = 0; k < CLAUSES.length; k++) {
            var cl = CLAUSES[k], ok = true;
            for (var w = 0; w < cl.words.length; w++) {
                var t = nodes[i + w];
                if (!isWord(t) || t.upper !== cl.words[w]) { ok = false; break; }
            }
            if (!ok) continue;
            if (startsNewStatement(cl, st)) return { cl: cl, split: true };
            if (allowed(cl, st)) return { cl: cl, split: false };
        }
        return null;
    }

    /*
     * Comandos sem ";" entre eles: um SELECT (ou INSERT, UPDATE...) depois de um comando já completo
     * começa outro comando. Depois de UNION/INTERSECT/EXCEPT continua o mesmo, e INSERT INTO t SELECT
     * também (o INSERT ainda não está completo).
     */
    var COMPLETES = set("SELECT FROM WHERE HAVING LIMIT OFFSET SET VALUES RETURNING QUALIFY WINDOW");
    var NO_SPLIT_AFTER = set("THEN ELSE BEGIN AS FOR ON BEFORE AFTER OF OR KEY INTO EXISTS IN NOT ALL ANY SOME");

    function startsNewStatement(cl, st) {
        var first = cl.words[0];
        if (first !== "SELECT" && !DML[first]) return false;
        if (!st.complete || !st.prev) return false;
        if (st.cur && st.cur.cl && st.cur.cl.kind === "setop") return false;
        var prev = st.prev;
        if (prev.type === "op" || prev.type === ",") return false;
        if (prev.type === "word" && !prev.ident && NO_SPLIT_AFTER[prev.upper]) return false;
        return true;
    }

    function allowed(cl, st) {
        var first = cl.words[0], prev = st.prev, prevUp = prev && prev.type === "word" ? prev.upper : null;
        if (first === "WITH") return !prev || prevUp === "AS";
        if (DML[first]) {
            if (!prev || DML_ALLOWED_AFTER[prevUp]) return true;
            return prev.type === "group" && st.cur && st.cur.cl && st.cur.cl.words[0] === "WITH";
        }
        if (first === "FROM" && prevUp === "DISTINCT") return false; // IS [NOT] DISTINCT FROM
        if (first === "SET" && cl.words.length === 1) return !prev || st.hasUpdate;
        if (first === "VALUES") return !prev || prev.type === "word" || prev.type === "group" || prev.type === "qid";
        if (first === "USING") return !(st.cur && st.cur.cl && st.cur.cl.kind === "join");
        if (first === "WHEN" || first === "INTO") return !!prev;
        if (cl.kind === "join" || cl.kind === "setop") return !!prev;
        return true;
    }

    function parseQuery(nodes) {
        var clauses = [];
        var cur = { cl: null, kw: [], body: [], lead: [] };
        var st = { prev: null, cur: cur, hasUpdate: false, noClauses: false };
        var f = firstSig(nodes);
        if (isWord(f) && /^(GRANT|REVOKE|CREATE|ALTER|DROP|COMMENT)$/.test(f.upper)) {
            // DDL: só procura cláusulas depois de "AS" (CREATE VIEW ... AS SELECT)
            st.noClauses = true;
        }
        for (var i = 0; i < nodes.length; i++) {
            var n = nodes[i];
            if (st.noClauses && isWord(n, "AS")) {
                var nx = firstSig(nodes.slice(i + 1));
                if (isWord(nx) && /^(SELECT|WITH|VALUES)$/.test(nx.upper)) st.noClauses = false;
            }
            var m = matchClause(nodes, i, st);
            var cl = m && m.cl;
            if (cl) {
                // condição do JOIN: ON / USING dentro do próprio JOIN
                var target = cur.on ? cur.onBody : cur.body;
                var lead = [];
                while (target.length && isComment(target[target.length - 1]) && target[target.length - 1].nl > 0) {
                    lead.unshift(target.pop());
                }
                // comentários em linha própria antes de outros comentários também vão junto
                if (cur.cl || cur.body.length || cur.lead.length) clauses.push(cur);
                cur = { cl: cl, kw: nodes.slice(i, i + cl.words.length), body: [], lead: lead, split: m.split };
                st.cur = cur;
                if (m.split) { st.complete = false; st.hasUpdate = false; }
                if (COMPLETES[cl.words[0]] || cl.phrase === "ORDER BY" || cl.phrase === "GROUP BY" || cl.phrase === "DELETE FROM") st.complete = true;
                if (cl.words[0] === "UPDATE" || cl.phrase === "DO UPDATE SET") st.hasUpdate = true;
                i += cl.words.length - 1;
                st.prev = nodes[i];
                continue;
            }
            if (cur.cl && cur.cl.kind === "join" && !cur.on && (isWord(n, "ON") || isWord(n, "USING"))) {
                cur.on = n;
                cur.onBody = [];
                st.prev = n;
                continue;
            }
            (cur.on ? cur.onBody : cur.body).push(n);
            if (!isComment(n)) st.prev = n;
        }
        if (cur.cl || cur.body.length || cur.lead.length) clauses.push(cur);

        // SELECT DISTINCT / TOP 10 / DISTINCT ON (...): ficam junto da palavra-chave
        clauses.forEach(function (c) {
            c.mods = [];
            if (!c.cl || c.cl.phrase !== "SELECT") return;
            var b = c.body;
            while (b.length) {
                var x = b[0];
                if (isWord(x) && /^(DISTINCT|ALL|DISTINCTROW|SQL_CALC_FOUND_ROWS|SQL_NO_CACHE|HIGH_PRIORITY|STRAIGHT_JOIN|PERCENT)$/.test(x.upper)) {
                    c.mods.push(b.shift());
                    if (x.upper === "DISTINCT" && isWord(b[0], "ON") && b[1] && b[1].type === "group") c.mods.push(b.shift(), b.shift());
                } else if (isWord(x, "TOP") && b[1] && (b[1].type === "num" || b[1].type === "group" || b[1].type === "word")) {
                    c.mods.push(b.shift(), b.shift());
                } else if (isWord(x, "WITH") && isWord(b[1], "TIES")) {
                    c.mods.push(b.shift(), b.shift());
                } else break;
            }
        });
        return { clauses: clauses };
    }

    // Divide em comandos pelo ";" (fora de parênteses e de BEGIN/CASE não importa: ";" encerra o comando).
    function parseScript(toks, warnings) {
        var stmts = [], cur = [], depth = 0;
        for (var i = 0; i < toks.length; i++) {
            var t = toks[i];
            if (t.type === "(") depth++;
            else if (t.type === ")") depth = Math.max(0, depth - 1);
            if (t.type === ";" && depth === 0) {
                var s = { toks: cur, semi: t, trail: [] };
                while (isComment(toks[i + 1]) && toks[i + 1].nl === 0) s.trail.push(toks[++i]);
                stmts.push(s);
                cur = [];
                continue;
            }
            cur.push(t);
        }
        if (cur.length) stmts.push({ toks: cur, semi: null, trail: [] });
        stmts.forEach(function (s) {
            var nodes = buildNodes(s.toks, warnings);
            s.nl = s.toks.length ? s.toks[0].nl : (s.semi ? s.semi.nl : 0);
            s.query = parseQuery(nodes);
        });
        // comandos sem ";" entre eles viram comandos separados
        var out = [];
        stmts.forEach(function (s) {
            var cls = s.query.clauses, start = 0;
            for (var k = 1; k <= cls.length; k++) {
                if (k < cls.length && !cls[k].split) continue;
                var last = k === cls.length;
                out.push({
                    query: { clauses: cls.slice(start, k) },
                    semi: last ? s.semi : null,
                    trail: last ? s.trail : [],
                    nl: start === 0 ? s.nl : 2
                });
                start = k;
            }
            if (!cls.length) out.push(s);
        });
        return out;
    }

    // ------------------------------------------------------------------ texto

    function pad(n) { return n > 0 ? new Array(n + 1).join(" ") : ""; }

    function vis(s) { return s.split(MARK).join(""); }

    function lastLineLen(s) {
        var k = s.lastIndexOf("\n");
        return vis(k < 0 ? s : s.slice(k + 1)).length;
    }

    function endsMark(s) { return s.charAt(s.length - 1) === MARK; }

    function stripMark(s) { return endsMark(s) ? s.slice(0, -1) : s; }

    function hasLineComment(s) { return s.indexOf(MARK) >= 0; }

    // ------------------------------------------------------------------ formatação

    function Formatter(o) {
        var tpl = findTemplate(o.template);
        this.o = o;
        this.layout = tpl.layout;
        this.lead = tpl.comma === "leading";
        this.andAfter = tpl.andOr === "after";
        this.ind = Math.max(1, Math.min(8, +o.indent || 4));
        this.W = Math.max(40, +o.width || 100);
    }

    var F = Formatter.prototype;

    F.word = function (t) {
        if (t.ident || !KEYWORDS[t.upper] || this.o.keywordCase === "preserve") return t.text;
        return this.o.keywordCase === "lower" ? t.text.toLowerCase() : t.upper;
    };

    F.kwText = function (toks) {
        var self = this;
        return toks.map(function (t) { return self.word(t); }).join(" ");
    };

    F.comment = function (t, col) {
        if (t.type === "lc") return t.text + MARK;
        // comentário de bloco com várias linhas: desloca as linhas seguintes junto com a primeira
        var lines = t.text.split("\n");
        if (lines.length === 1) return t.text;
        var delta = col - t.col, ind = this.ind;
        return lines.map(function (l, i) {
            l = l.replace(/\s+$/, "");
            if (i === 0) return l;
            var m = /^[ \t]*/.exec(l)[0];
            var width = 0;
            for (var k = 0; k < m.length; k++) width = m.charAt(k) === "\t" ? (Math.floor(width / ind) + 1) * ind : width + 1;
            var rest = l.slice(m.length);
            if (!rest) return "";
            return pad(Math.max(0, width + delta)) + rest;
        }).join("\n");
    };

    // Junta "b" depois de "a": se "a" termina com comentário de linha, "b" vai para a linha seguinte.
    function cat(a, b, col) {
        if (endsMark(a) && b && b.charAt(0) !== "\n") return a + "\n" + pad(col) + b.replace(/^ +/, "");
        return a + b;
    }

    F.needSpace = function (prev, n, prevUnary) {
        if (!prev || prevUnary) return false;
        var t = n.type;
        if (t === "," || t === ";" || t === "." || prev.type === ".") return false;
        if ((t === "op" && n.text === "::") || (prev.type === "op" && prev.text === "::")) return false;
        if (t === "group") {
            if (prev.type === "word" || prev.type === "qid") {
                if (n.sp) return true;
                return !!(prev.type === "word" && !prev.ident && SPACE_BEFORE_PAREN[prev.upper]);
            }
            if ((prev.type === "group" || prev.type === "qid") && !n.sp) return false;
            return true;
        }
        if (t === "qid" && n.text.charAt(0) === "[" && !n.sp) return false;
        if (t === "op" && GLUE_OPS[n.text] && !n.sp) return false;
        if (prev.type === "op" && GLUE_OPS[prev.text] && !n.sp) return false;
        return true;
    };

    F.isUnary = function (prev, n) {
        if (n.type !== "op" || (n.text !== "-" && n.text !== "+" && n.text !== "~")) return false;
        if (!prev) return true;
        if (prev.type === "op" || prev.type === ",") return true;
        if (prev.type === "word" && !prev.ident && KEYWORDS[prev.upper] && !NOT_VALUE_WORDS[prev.upper]) return true;
        return false;
    };

    F.tokText = function (t) {
        return t.type === "word" ? this.word(t) : t.text;
    };

    /*
     * Expressão: devolve o texto sem o recuo da primeira linha (o chamador já está na coluna col);
     * as linhas seguintes trazem o recuo absoluto. col é também a coluna de continuação.
     */
    F.expr = function (nodes, col, base) {
        var s = "", prev = null, prevUnary = false, self = this;
        if (base === undefined) base = col;
        function cur() { var k = s.lastIndexOf("\n"); return k < 0 ? col + vis(s).length : vis(s.slice(k + 1)).length; }
        for (var i = 0; i < nodes.length; i++) {
            var n = nodes[i];
            if (isComment(n)) {
                if (s && (n.nl > 0 || endsMark(s))) s = stripMark(s) + "\n" + pad(col);
                else if (s) s += " ";
                s += self.comment(n, cur());
                continue;
            }
            var sep = self.needSpace(prev, n, prevUnary) ? " " : "";
            if (endsMark(s)) { s = s + "\n" + pad(col); sep = ""; }
            s += sep;
            if (n.type === "group") s += self.group(n, cur(), base);
            else if (n.type === "case") s += self.caseExpr(n, cur());
            else s += self.tokText(n);
            prevUnary = self.isUnary(prev, n);
            prev = n;
        }
        return s;
    };

    // Versão em uma linha (para medir se cabe). Devolve null se não puder ficar em uma linha.
    F.flat = function (nodes) {
        var saveW = this.W;
        this.W = 1e9;
        var s = this.expr(nodes, 0);
        this.W = saveW;
        return s.indexOf("\n") >= 0 || hasLineComment(s) ? null : s;
    };

    F.group = function (g, at, contCol) {
        var open = "(", close = g.close ? ")" : "";
        var ind = this.ind;
        if (!g.nodes.length) return open + close;
        var flat = this.flat(g.nodes);
        if (flat !== null && at + flat.length + 2 <= this.W && !(g.query && this.hasSubquery(g.query) && this.layout === "block")) {
            return open + flat + close;
        }
        if (g.query) {
            if (this.layout === "river" || this.layout === "tabular") {
                var q = this.query(g.query, at + 1);
                return cat(open + q.slice(at + 1), close, at + 1);
            }
            return open + "\n" + stripMark(this.query(g.query, contCol + ind)) + "\n" + pad(contCol) + close;
        }
        var body = this.groupBody(g.nodes, contCol + ind);
        return open + "\n" + stripMark(body) + "\n" + pad(contCol) + close;
    };

    F.hasSubquery = function (q) {
        var found = false;
        function walk(nodes) {
            nodes.forEach(function (n) {
                if (n.type === "group") { if (n.query) found = true; else walk(n.nodes); }
                else if (n.type === "case") {
                    walk(n.subject);
                    n.whens.forEach(function (w) { walk(w.cond); walk(w.res); });
                    if (n.elseExpr) walk(n.elseExpr);
                }
            });
        }
        q.clauses.forEach(function (c) { walk(c.body); if (c.onBody) walk(c.onBody); });
        return found;
    };

    // Conteúdo de um parêntese quebrado em várias linhas, com recuo em col.
    F.groupBody = function (nodes, col) {
        var items = splitItems(nodes);
        if (items.length > 1) {
            if (this.fillable(items)) return pad(col) + this.fill(items, col);
            return this.list(items, col, false);
        }
        var conds = splitConds(nodes);
        if (conds.length > 1) return this.conds(conds, col, col, "block");
        return pad(col) + this.expr(nodes, col);
    };

    // Listas só de valores simples (IN (1, 2, 3, ...)) são preenchidas até a largura, em vez de um por linha.
    F.fillable = function (items) {
        if (items.length < 4) return false;
        return items.every(function (it) {
            return !it.lead.length && !it.trail.length && it.nodes.length <= 2 &&
                it.nodes.every(function (n) { return n.type === "num" || n.type === "str" || (n.type === "op" && n.text === "-"); });
        });
    };

    F.fill = function (items, col) {
        var self = this, s = "", lineLen = col;
        items.forEach(function (it, i) {
            var t = self.expr(it.nodes, 0) + (i < items.length - 1 ? "," : "");
            if (i > 0) {
                if (lineLen + 1 + t.length > self.W) { s += "\n" + pad(col); lineLen = col; }
                else { s += " "; lineLen++; }
            }
            s += t;
            lineLen += t.length;
        });
        return s;
    };

    F.caseExpr = function (c, at) {
        var self = this, ind = this.ind;
        var K = function (t) { return self.word(t); };
        // tenta em uma linha
        if (c.whens.length <= 1) {
            var parts = [K(c.caseTok)];
            var ok = true;
            function add(nodes) { var f = self.flat(nodes); if (f === null) ok = false; else if (f) parts.push(f); }
            add(c.subject);
            c.whens.forEach(function (w) {
                parts.push(K(w.whenTok)); add(w.cond);
                if (w.thenTok) { parts.push(K(w.thenTok)); add(w.res); }
            });
            if (c.elseTok) { parts.push(K(c.elseTok)); add(c.elseExpr); }
            parts.push(K(c.endTok));
            var one = parts.join(" ");
            if (ok && at + one.length <= this.W) return one;
        }
        var s = K(c.caseTok);
        if (c.subject.length) s = cat(s, " " + this.expr(c.subject, at + s.length + 1), at + ind);
        var wcol = at + ind;
        c.whens.forEach(function (w) {
            s = stripMark(s) + "\n" + pad(wcol) + K(w.whenTok);
            var cc = wcol + K(w.whenTok).length + 1;
            if (w.cond.length) s = cat(s, " " + self.expr(w.cond, cc), cc);
            if (w.thenTok) {
                s = cat(s, " " + K(w.thenTok), wcol + ind);
                var rc = lastLineLen(s) + 1;
                if (w.res.length) s = cat(s, " " + self.expr(w.res, rc), wcol + ind);
            }
        });
        if (c.elseTok) {
            s = stripMark(s) + "\n" + pad(wcol) + K(c.elseTok);
            if (c.elseExpr.length) s = cat(s, " " + this.expr(c.elseExpr, wcol + K(c.elseTok).length + 1), wcol + ind);
        }
        s = stripMark(s) + "\n" + pad(at) + K(c.endTok);
        return s;
    };

    // ---- itens de lista e condições

    // Divide por vírgulas no nível atual. Cada item: {lead: [comentários antes], nodes, trail: [comentários depois]}
    function splitItems(nodes) {
        var items = [], cur = [];
        for (var i = 0; i < nodes.length; i++) {
            var n = nodes[i];
            if (n.type === ",") {
                var it = { nodes: cur, trail: [] };
                // comentário logo depois da vírgula, na mesma linha, é do item anterior
                while (isComment(nodes[i + 1]) && nodes[i + 1].nl === 0) it.trail.push(nodes[++i]);
                items.push(it);
                cur = [];
                continue;
            }
            cur.push(n);
        }
        items.push({ nodes: cur, trail: [] });
        items.forEach(function (it) {
            it.lead = [];
            while (it.nodes.length && isComment(it.nodes[0])) it.lead.push(it.nodes.shift());
            // comentários no fim do item: na mesma linha ficam como comentário do item
            var tail = [];
            while (it.nodes.length && isComment(it.nodes[it.nodes.length - 1])) tail.unshift(it.nodes.pop());
            it.trail = tail.concat(it.trail);
        });
        moveOwnLineComments(items);
        return items;
    }

    // Comentário em linha própria no fim de um item é sobre o item seguinte: vai para antes dele.
    function moveOwnLineComments(items) {
        for (var i = 0; i < items.length - 1; i++) {
            var tr = items[i].trail, k = 0;
            while (k < tr.length && tr[k].nl === 0) k++;
            if (k < tr.length) items[i + 1].lead = tr.splice(k).concat(items[i + 1].lead);
        }
    }

    function splitConds(nodes) {
        var conds = [], cur = { op: null, nodes: [] }, between = 0;
        for (var i = 0; i < nodes.length; i++) {
            var n = nodes[i];
            if (isWord(n, "BETWEEN")) between++;
            if (isWord(n) && (n.upper === "AND" || n.upper === "OR")) {
                if (n.upper === "AND" && between > 0) { between--; cur.nodes.push(n); continue; }
                // comentário logo depois do AND/OR, na mesma linha, fica com a condição anterior
                var after = [];
                while (isComment(nodes[i + 1]) && nodes[i + 1].nl === 0) after.push(nodes[++i]);
                cur.after = after;
                conds.push(cur);
                cur = { op: n, nodes: [] };
                continue;
            }
            cur.nodes.push(n);
        }
        conds.push(cur);
        conds.forEach(function (c) {
            c.lead = [];
            while (c.nodes.length && isComment(c.nodes[0]) && c.nodes[0].nl > 0) c.lead.push(c.nodes.shift());
            c.trail = [];
            while (c.nodes.length && isComment(c.nodes[c.nodes.length - 1])) c.trail.unshift(c.nodes.pop());
            if (c.after) c.trail = c.trail.concat(c.after);
        });
        moveOwnLineComments(conds);
        return conds;
    }

    F.trailText = function (trail, col) {
        var self = this, s = "";
        trail.forEach(function (t) {
            if (endsMark(s) || (t.nl > 0 && s)) s = stripMark(s) + "\n" + pad(col);
            else s += " ";
            s += self.comment(t, col);
        });
        return s;
    };

    F.leadText = function (lead, col, blankFirst) {
        var self = this;
        return lead.map(function (t, i) {
            // uma linha em branco antes do comentário, se havia no original
            return ((i > 0 || blankFirst) && t.nl > 1 ? "\n" : "") + pad(col) + stripMark(self.comment(t, col)) + "\n";
        }).join("");
    };

    // Lista com um item por linha. A primeira linha também leva o recuo (col).
    F.list = function (items, col, leadComma) {
        var self = this, lines = [];
        var lc = leadComma === undefined ? this.lead : leadComma;
        var commaCol = Math.max(0, col - 2);
        items.forEach(function (it, i) {
            var last = i === items.length - 1;
            var s = self.leadText(it.lead, lc && i > 0 ? commaCol : col);
            var prefix = lc && i > 0 ? pad(commaCol) + ", " : pad(col);
            var body = self.expr(it.nodes, col);
            var line = prefix + body;
            if (!lc && !last) line = cat(line, ",", col);
            line += self.trailText(it.trail, col);
            lines.push(s + stripMark(line));
        });
        return lines.join("\n");
    };

    /*
     * Condições (WHERE, HAVING, ON): uma por linha.
     * style: block (AND na coluna do conteúdo), river (AND alinhado à direita), tabular (AND na coluna da palavra-chave)
     */
    F.conds = function (conds, col, kwCol, style) {
        var self = this, lines = [];
        conds.forEach(function (c, i) {
            var s = self.leadText(c.lead, col);
            var line, bodyCol = col;
            if (!c.op) {
                line = pad(col);
            } else if (self.andAfter) {
                line = pad(col);
            } else {
                var op = self.word(c.op);
                if (style === "river") line = pad(Math.max(0, col - 1 - op.length)) + op + " ";
                else if (style === "tabular") line = pad(kwCol) + op + pad(Math.max(1, col - kwCol - op.length));
                else line = pad(col) + op + " ";
                bodyCol = vis(line).length;
            }
            line += self.expr(c.nodes, bodyCol, style === "block" ? col : bodyCol);
            if (self.andAfter && conds[i + 1]) line = cat(line, " " + self.word(conds[i + 1].op), bodyCol);
            line += self.trailText(c.trail, bodyCol);
            lines.push(s + stripMark(line));
        });
        return lines.join("\n");
    };

    // ---- comandos

    F.condStyle = function () {
        return this.layout === "river" ? "river" : this.layout === "tabular" ? "tabular" : "block";
    };

    F.query = function (q, col) {
        var self = this, out = [];
        var ind = this.ind, layout = this.layout;
        // largura do "rio": maior primeira palavra das cláusulas (exceto JOINs)
        var R = 0;
        q.clauses.forEach(function (c) {
            if (c.cl && c.cl.kind !== "join") R = Math.max(R, c.kw[0].text.length);
        });
        var TAB = 10;

        q.clauses.forEach(function (c, i) {
            var text = self.clause(c, col, R, TAB);
            out.push(self.leadText(c.lead, col, i > 0) + stripMark(text) + (endsMark(text) ? MARK : ""));
        });
        // o último texto pode terminar com comentário de linha: mantém a marca para quem vier depois
        var s = "";
        out.forEach(function (t, i) { s += (i ? "\n" : "") + (i < out.length - 1 ? stripMark(t) : t); });
        return s;
    };

    F.clause = function (c, col, R, TAB) {
        var self = this, ind = this.ind, layout = this.layout;
        if (!c.cl) {
            // trecho sem cláusula conhecida (DDL, comandos diversos)
            if (!c.body.length) return "";
            return pad(col) + this.expr(c.body, col);
        }
        var kw = this.kwText(c.kw);
        if (c.mods.length) kw += " " + this.flatOr(c.mods, 0);
        var kind = c.cl.kind;

        if (kind === "setop") {
            var start = layout === "river" ? col + Math.max(0, R - c.kw[0].text.length) : col;
            var s = pad(start) + kw;
            if (c.body.length) s += "\n" + pad(col) + this.expr(c.body, col);
            return s;
        }

        if (kind === "join") return this.join(c, col, R, TAB, kw);

        // cabeçalho e coluna do conteúdo
        var head, bodyCol, sameLine;
        if (layout === "river") {
            var start2 = col + Math.max(0, R - c.kw[0].text.length);
            head = pad(start2) + kw;
            bodyCol = start2 + kw.length + 1;
            sameLine = true;
        } else if (layout === "tabular") {
            head = pad(col) + kw;
            bodyCol = col + Math.max(TAB, kw.length + 1);
            sameLine = true;
        } else {
            head = pad(col) + kw;
            bodyCol = col + ind;
            sameLine = false;
        }
        if (!c.body.length) return head;

        // comentários logo depois da palavra-chave, na mesma linha
        var body = c.body.slice(), kwTrail = [];
        while (isComment(body[0]) && body[0].nl === 0) kwTrail.push(body.shift());
        if (kwTrail.length) {
            head += this.trailText(kwTrail, bodyCol);
            if (!body.length) return head;
        }
        var headBroken = hasLineComment(head);

        var sep = layout === "tabular" ? pad(bodyCol - vis(head).length) : " ";

        if (kind === "cond") {
            var conds = splitConds(body);
            // condição única ou estilo compacto: tenta na mesma linha
            var flat = this.flatConds(conds);
            if (!headBroken && flat !== null && (layout !== "block" || false) &&
                (conds.length === 1 || layout === "compact") && vis(head).length + 1 + flat.length <= this.W) {
                return head + sep + flat;
            }
            if (layout === "compact" || layout === "block") {
                if (layout === "compact" && conds.length === 1 && !headBroken) {
                    return head + " " + this.expr(body, vis(head).length + 1);
                }
                return stripMark(head) + "\n" + this.conds(conds, col + ind, col, "block");
            }
            var t = this.conds(conds, bodyCol, col, this.condStyle());
            return joinHead(head, t, bodyCol, headBroken);
        }

        // listas
        var items = splitItems(body);
        var preferInline = c.cl.inline || (layout === "compact" && c.cl.phrase !== "WITH" && c.cl.phrase !== "VALUES" && c.cl.phrase !== "WITH RECURSIVE");
        if (preferInline && !headBroken) {
            var f = this.flatItems(items);
            if (f !== null && vis(head).length + 1 + f.length <= this.W) return head + sep + f;
        }
        if (layout === "compact" && items.length === 1 && !headBroken && !items[0].lead.length) {
            var e = this.expr(items[0].nodes, vis(head).length + 1);
            return head + " " + e + this.trailText(items[0].trail, col + ind);
        }
        if (layout === "block" || layout === "compact") {
            var bc = col + ind + (this.lead && items.length > 1 ? 2 : 0);
            if (items.length === 1 && items[0].nodes.length && this.layout === "block" && this.singleLineClause(c)) {
                var one = this.flatItems(items);
                if (one !== null && !headBroken && vis(head).length + 1 + one.length <= this.W) return head + " " + one;
            }
            return stripMark(head) + "\n" + this.list(items, bc);
        }
        var bodyColL = bodyCol;
        if (this.lead && items.length > 1 && layout === "tabular" && bodyColL - 2 < vis(head).length) bodyColL += 2;
        return joinHead(head, this.list(items, bodyColL), bodyColL, headBroken, sep);
    };

    // No estilo de blocos, cláusulas com um único valor curto ficam na mesma linha: LIMIT 10, INSERT INTO t (...)
    F.singleLineClause = function (c) {
        return /^(LIMIT|OFFSET|FETCH|FOR |DO NOTHING|INTO)/.test(c.cl.phrase);
    };

    // Junta o cabeçalho com o corpo cuja primeira linha começa com recuo bodyCol.
    function joinHead(head, body, bodyCol, headBroken, sep) {
        if (headBroken || /^ *\n/.test(body) || body.slice(0, bodyCol).trim() !== "") return stripMark(head) + "\n" + body;
        var h = vis(head).length;
        if (h >= bodyCol) return head + " " + body.slice(bodyCol);
        return head + pad(bodyCol - h) + body.slice(bodyCol);
    }

    F.flatOr = function (nodes, col) {
        var f = this.flat(nodes);
        return f === null ? this.expr(nodes, col) : f;
    };

    F.flatItems = function (items) {
        var parts = [];
        for (var i = 0; i < items.length; i++) {
            var it = items[i];
            if (it.lead.length || it.trail.length) return null;
            var f = this.flat(it.nodes);
            if (f === null) return null;
            parts.push(f);
        }
        return parts.join(", ");
    };

    F.flatConds = function (conds) {
        var self = this, parts = [];
        for (var i = 0; i < conds.length; i++) {
            var c = conds[i];
            if (c.lead.length || c.trail.length) return null;
            var f = this.flat(c.nodes);
            if (f === null) return null;
            parts.push((c.op ? self.word(c.op) + " " : "") + f);
        }
        return parts.join(" ");
    };

    F.join = function (c, col, R, TAB, kw) {
        var ind = this.ind, layout = this.layout;
        var jcol = layout === "block" ? col + ind : layout === "river" ? col + R + 1 : col;
        var s = pad(jcol) + kw;
        var tcol;
        if (layout === "tabular") {
            tcol = col + Math.max(TAB, kw.length + 1);
            if (c.body.length) s += pad(tcol - vis(s).length);
        } else {
            tcol = jcol + kw.length + 1;
            if (c.body.length) s += " ";
        }
        if (c.body.length) s += this.expr(c.body, tcol);
        if (!c.on) return s;

        var on = this.word(c.on);
        var conds = splitConds(c.onBody);
        var flat = this.flatConds(conds);
        if (!hasLineComment(s) && flat !== null && vis(s).length + on.length + 2 + flat.length <= this.W && s.indexOf("\n") < 0) {
            return s + " " + on + " " + flat;
        }
        var ocol = layout === "tabular" ? col : jcol + ind;
        var line;
        var bodyCol;
        if (layout === "tabular") {
            bodyCol = col + TAB;
            line = pad(ocol) + on + pad(bodyCol - ocol - on.length);
        } else {
            bodyCol = ocol + on.length + 1;
            line = pad(ocol) + on + " ";
        }
        if (isWord(c.on, "USING") || conds.length === 1) {
            return stripMark(s) + "\n" + line + this.expr(c.onBody, bodyCol);
        }
        var t = this.conds(conds, bodyCol, ocol, layout === "tabular" ? "tabular" : layout === "river" ? "river" : "block");
        return stripMark(s) + "\n" + line + t.slice(bodyCol);
    };

    F.statement = function (s) {
        var q = s.query;
        var text = this.query(q, 0);
        if (s.semi) text = cat(text, ";", 0);
        if (s.trail.length) text += this.trailText(s.trail, 0);
        return text;
    };

    // ------------------------------------------------------------------ API

    function findTemplate(id) {
        for (var i = 0; i < TEMPLATES.length; i++) if (TEMPLATES[i].id === id) return TEMPLATES[i];
        return TEMPLATES[0];
    }

    function options(o) {
        var r = {};
        for (var k in DEFAULTS) r[k] = DEFAULTS[k];
        if (o) for (var k2 in o) if (o[k2] !== undefined && o[k2] !== null) r[k2] = o[k2];
        return r;
    }

    function prepare(sql, o) {
        var toks = tokenize(String(sql || ""), o);
        var warnings = toks.warnings.slice();
        var repairs = toks.repairs.slice();
        if (o.removeComments) toks = toks.filter(function (t) { return !isComment(t); });
        return { toks: toks, warnings: warnings, repairs: repairs };
    }

    function format(sql, opts) {
        var o = options(opts);
        var p = prepare(sql, o);
        var stmts = parseScript(p.toks, p.warnings);
        var fmt = new Formatter(o);
        var parts = [];
        stmts.forEach(function (s, i) {
            var t = fmt.statement(s);
            if (!vis(t).trim()) return;
            // linha em branco entre comandos; comentários soltos entre comandos ficam colados no seguinte
            if (parts.length) {
                var blank = o.linesBetween;
                if (!s.semi && !s.query.clauses.some(function (c) { return c.cl || c.body.some(function (n) { return !isComment(n); }); })) blank = s.nl > 1 ? 1 : 0;
                parts.push(new Array(blank + 2).join("\n"));
            }
            parts.push(stripMark(t));
        });
        var out = vis(parts.join(""));
        return { text: out, warnings: uniq(p.warnings), repairs: p.repairs };
    }

    function uniq(a) {
        var seen = {}, r = [];
        a.forEach(function (x) { if (!seen[x]) { seen[x] = true; r.push(x); } });
        return r;
    }

    // Um comando por linha, com o mínimo de espaços. Comentários de linha viram /* */.
    function minify(sql, opts) {
        var o = options(opts);
        var p = prepare(sql, o);
        var fmt = new Formatter(o);
        var lines = [], s = "", prev = null, prevUnary = false;
        // comandos sem ";" entre eles também vão para linhas separadas
        var starts = [];
        parseScript(p.toks, []).forEach(function (st, i) {
            var c = st.query.clauses[0];
            if (i > 0 && c && c.split) starts.push((c.lead && c.lead[0]) || c.kw[0]);
        });
        p.toks.forEach(function (t) {
            if (t.type === ";") { s += ";"; lines.push(s); s = ""; prev = null; return; }
            if (starts.indexOf(t) >= 0 && s.trim()) { lines.push(s); s = ""; prev = null; }
            var text;
            if (t.type === "lc") {
                var body = t.text.replace(/^(--|#)/, "").replace(/\*\//g, "* /").trim();
                text = "/* " + body + " */";
            } else if (t.type === "bc") {
                text = t.text.replace(/\s*\n\s*/g, " ");
            } else {
                text = fmt.tokText(t);
            }
            var space;
            if (!prev) space = false;
            else if (t.type === ")" || prev.type === "(") space = false;
            else if (t.type === "(") space = (prev.type === "word" && !prev.ident && SPACE_BEFORE_PAREN[prev.upper]) || (t.sp && (prev.type === "word" || prev.type === "qid")) || prev.type === "op" || prev.type === "," || isComment(prev);
            else if (t.type === ",") space = false;
            else if (prev.type === ",") space = true;
            else space = fmt.needSpace(prev, t, prevUnary);
            s += (space ? " " : "") + text;
            prevUnary = fmt.isUnary(prev && prev.type !== "(" ? prev : (prev ? { type: "op", text: "(" } : null), t);
            prev = t;
        });
        if (s.trim()) lines.push(s);
        return { text: lines.join("\n"), warnings: uniq(p.warnings), repairs: p.repairs };
    }

    /*
     * Confere se dois textos têm o mesmo SQL: mesmos tokens na mesma ordem (palavras sem diferenciar
     * maiúsculas) e os mesmos comentários. A posição dos comentários pode mudar (a vírgula à esquerda
     * passa para depois de um comentário de linha, por exemplo), então eles são comparados à parte.
     */
    function verify(a, b, opts) {
        var o = options(opts);
        function keys(text) {
            var code = [], notes = [];
            tokenize(text, o).forEach(function (t) {
                if (isComment(t)) {
                    if (!o.removeComments) notes.push(t.text.replace(/^(--|#|\/\*)|\*\/$/g, "").replace(/\s+/g, ""));
                } else {
                    code.push(t.type === "word" ? "w:" + t.upper : t.type + ":" + t.text);
                }
            });
            return code.join("\u0001") + "\u0002" + notes.sort().join("\u0001");
        }
        return keys(a) === keys(b);
    }

    var api = {
        TEMPLATES: TEMPLATES,
        DEFAULTS: DEFAULTS,
        KEYWORDS: KEYWORDS,
        tokenize: tokenize,
        format: function (sql, opts) { return format(sql, opts).text; },
        formatFull: format,
        minify: function (sql, opts) { return minify(sql, opts).text; },
        minifyFull: minify,
        verify: verify
    };

    if (typeof module === "object" && module.exports) module.exports = api;
    else root.SqlFormat = api;
})(this);
