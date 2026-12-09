/*
 * jolt.js – porte em JavaScript da biblioteca JOLT (bazaarvoice/jolt 0.1.8, licença Apache 2.0)
 * https://github.com/bazaarvoice/jolt
 *
 * Operações: shift, default, remove, sort, cardinality, modify-overwrite-beta,
 * modify-default-beta e modify-define-beta, encadeadas como no Chainr.
 *
 * O código segue as classes Java uma a uma, para dar o mesmo resultado da biblioteca original,
 * inclusive nos detalhes: números inteiros (Integer/Long) e decimais (Double) são tipos diferentes
 * (25 e 25.0), a ordem das chaves é a de um LinkedHashMap, e os pontos em que o Java usa HashMap
 * ou HashSet reproduzem a ordem de iteração do Java.
 *
 * Representação dos valores:
 *   objeto JSON -> Map (ordem de inserção)     array JSON -> Array
 *   Integer     -> number (inteiro de 32 bits)  Long -> JLong      Double -> JDouble
 *   BigInteger  -> JBigInteger                  Object[] (resultado de =sort) -> Array marcado
 *
 * Uso: Jolt.transform(specTexto, entradaTexto) ou Jolt.parse / Jolt.stringify / Jolt.chainr.
 * Funciona no navegador (window.Jolt) e no Node (require).
 */
(function (root, factory) {
    if (typeof module === 'object' && module.exports) module.exports = factory();
    else root.Jolt = factory();
}(typeof self !== 'undefined' ? self : this, function () {
    'use strict';

    /* ================================================================ valores */

    function JLong(v) { this.v = BigInt.asIntN(64, BigInt(v)); }
    function JDouble(v) { this.v = +v; }
    function JBigInteger(v) { this.v = BigInt(v); }
    var OBJARR = typeof Symbol === 'function' ? Symbol('Object[]') : '__objarr';

    // Optional vazio do Java (Optional.get() num vazio devolve null)
    var NONE = { toString: function () { return 'Optional.empty'; } };
    function val(o) { return o === NONE ? null : o; }

    // erro com o nome da exceção Java equivalente
    function JoltError(tipo, msg) {
        var e = new Error(msg);
        e.name = tipo;
        e.javaType = tipo;
        return e;
    }
    function specErr(msg) { return JoltError('SpecException', msg); }
    function transformErr(msg) { return JoltError('TransformException', msg); }

    function isMap(x) { return x instanceof Map; }
    function isList(x) { return Array.isArray(x) && !x[OBJARR]; }
    function isObjArr(x) { return Array.isArray(x) && !!x[OBJARR]; }
    function isInt(x) { return typeof x === 'number'; }
    function isNumber(x) { return typeof x === 'number' || x instanceof JLong || x instanceof JDouble || x instanceof JBigInteger; }
    function isString(x) { return typeof x === 'string'; }
    function makeObjArr(list) { var a = list.slice(); a[OBJARR] = true; return a; }

    var INT_MIN = -2147483648, INT_MAX = 2147483647;
    var LONG_MIN = -(1n << 63n), LONG_MAX = (1n << 63n) - 1n;

    function intValue(n) {
        if (typeof n === 'number') return n;
        if (n instanceof JLong || n instanceof JBigInteger) return Number(BigInt.asIntN(32, n.v));
        var d = n.v;   // JDouble: (int) d
        if (d !== d) return 0;
        if (d >= INT_MAX) return INT_MAX;
        if (d <= INT_MIN) return INT_MIN;
        return Math.trunc(d) | 0;
    }
    function longValue(n) {
        if (typeof n === 'number') return BigInt(n);
        if (n instanceof JLong) return n.v;
        if (n instanceof JBigInteger) return BigInt.asIntN(64, n.v);
        var d = n.v;
        if (d !== d) return 0n;
        if (d >= 9223372036854775807) return LONG_MAX;
        if (d <= -9223372036854775808) return LONG_MIN;
        return BigInt(Math.trunc(d));
    }
    function doubleValue(n) {
        if (typeof n === 'number') return n;
        if (n instanceof JDouble) return n.v;
        return Number(n.v);
    }

    // Double.toString do Java
    function doubleToString(d) {
        if (d !== d) return 'NaN';
        if (d === Infinity) return 'Infinity';
        if (d === -Infinity) return '-Infinity';
        if (d === 0) return (1 / d < 0) ? '-0.0' : '0.0';
        var a = Math.abs(d);
        if (a >= 1e-3 && a < 1e7) {
            var s = String(d);
            if (s.indexOf('e') >= 0) s = d.toFixed(20).replace(/0+$/, '');
            return s.indexOf('.') < 0 ? s + '.0' : s;
        }
        var ex = d.toExponential();             // "1.5e+7"
        var p = ex.split('e');
        var mant = p[0].indexOf('.') < 0 ? p[0] + '.0' : p[0];
        return mant + 'E' + parseInt(p[1], 10);
    }

    // String.valueOf / toString() do Java
    function jstr(x) {
        if (x === null || x === undefined) return 'null';
        if (typeof x === 'string') return x;
        if (typeof x === 'boolean') return x ? 'true' : 'false';
        if (typeof x === 'number') return String(x);
        if (x instanceof JLong || x instanceof JBigInteger) return x.v.toString();
        if (x instanceof JDouble) return doubleToString(x.v);
        if (isObjArr(x)) return '[Ljava.lang.Object;@' + (hashCode(x) >>> 0).toString(16);
        if (Array.isArray(x)) return '[' + x.map(jstr).join(', ') + ']';
        if (isMap(x)) {
            var partes = [];
            x.forEach(function (v, k) { partes.push(k + '=' + (v === x ? '(this Map)' : jstr(v))); });
            return '{' + partes.join(', ') + '}';
        }
        return String(x);
    }

    // equals() do Java
    function jequals(a, b) {
        if (a === b) return true;
        if (a === null || b === null || a === undefined || b === undefined) return false;
        if (a instanceof JLong) return b instanceof JLong && a.v === b.v;
        if (a instanceof JBigInteger) return b instanceof JBigInteger && a.v === b.v;
        if (a instanceof JDouble) return b instanceof JDouble && (a.v === b.v ? (a.v !== 0 || 1 / a.v === 1 / b.v) : (a.v !== a.v && b.v !== b.v));
        if (isObjArr(a) || isObjArr(b)) return false;
        if (Array.isArray(a)) {
            if (!Array.isArray(b) || a.length !== b.length) return false;
            for (var i = 0; i < a.length; i++) if (!jequals(a[i], b[i])) return false;
            return true;
        }
        if (isMap(a)) {
            if (!isMap(b) || a.size !== b.size) return false;
            var ok = true;
            a.forEach(function (v, k) { if (ok && (!b.has(k) || !jequals(v, b.get(k)))) ok = false; });
            return ok;
        }
        return false;
    }

    /* ---------- hashCode do Java, para reproduzir a ordem de HashMap/HashSet */

    function strHash(s) {
        var h = 0;
        for (var i = 0; i < s.length; i++) h = (Math.imul(31, h) + s.charCodeAt(i)) | 0;
        return h;
    }
    var dv = new DataView(new ArrayBuffer(8));
    function hashCode(x) {
        if (x === null || x === undefined) return 0;
        if (typeof x === 'string') return strHash(x);
        if (typeof x === 'boolean') return x ? 1231 : 1237;
        if (typeof x === 'number') return x | 0;
        if (x instanceof JLong) return Number(BigInt.asIntN(32, x.v ^ (BigInt.asUintN(64, x.v) >> 32n)));
        if (x instanceof JBigInteger) {
            // BigInteger.hashCode: palavras de 32 bits da magnitude, do mais significativo para o menos
            var mag = x.v < 0n ? -x.v : x.v, palavras = [], hb = 0;
            while (mag > 0n) { palavras.unshift(Number(mag & 0xffffffffn)); mag >>= 32n; }
            for (var w = 0; w < palavras.length; w++) hb = (Math.imul(31, hb) + palavras[w]) | 0;
            return x.v < 0n ? -hb | 0 : hb;
        }
        if (x instanceof JDouble) {
            var d = x.v;
            if (d !== d) d = NaN;
            dv.setFloat64(0, d);
            return (dv.getInt32(0) ^ dv.getInt32(4)) | 0;
        }
        if (isObjArr(x)) return 0;
        if (Array.isArray(x)) {
            var h = 1;
            for (var i = 0; i < x.length; i++) h = (Math.imul(31, h) + hashCode(x[i])) | 0;
            return h;
        }
        if (isMap(x)) {
            var s = 0;
            x.forEach(function (v, k) { s = (s + (strHash(k) ^ hashCode(v))) | 0; });
            return s;
        }
        return 0;
    }
    function spread(h) { return (h ^ (h >>> 16)); }
    function tableSizeFor(c) { var n = 1; while (n < c) n *= 2; return n; }
    // ordem em que um HashMap/HashSet com capacidade 'cap' devolve os itens (hashes na ordem de inserção)
    function hashOrder(itens, hashes, cap) {
        var idx = itens.map(function (_, i) { return i; });
        idx.sort(function (a, b) {
            var ba = spread(hashes[a]) & (cap - 1), bb = spread(hashes[b]) & (cap - 1);
            return ba !== bb ? ba - bb : a - b;
        });
        return idx.map(function (i) { return itens[i]; });
    }
    // capacidade final de um new HashMap() depois de n inserções
    function hashMapCapacity(n) {
        var cap = 16;
        while (n > cap * 0.75) cap *= 2;
        return cap;
    }
    // new HashSet<>(map.entrySet()) -> ordem de iteração das entradas
    function entrySetHashOrder(map) {
        var entradas = [], hashes = [];
        map.forEach(function (v, k) { entradas.push([k, v]); hashes.push(strHash(k) ^ hashCode(v)); });
        var cap = tableSizeFor(Math.max(Math.floor(entradas.length / 0.75) + 1, 16));
        while (entradas.length > cap * 0.75) cap *= 2;
        return hashOrder(entradas, hashes, cap);
    }

    function deepCopy(x) {
        if (isMap(x)) {
            var m = new Map();
            x.forEach(function (v, k) { m.set(k, deepCopy(v)); });
            return m;
        }
        if (Array.isArray(x)) {
            var a = x.map(deepCopy);
            if (x[OBJARR]) a[OBJARR] = true;
            return a;
        }
        return x;
    }

    /* ---------- parse de números como o Java (Integer.parseInt, Long.parseLong, Double.parseDouble) */

    function parseIntJava(s) {
        if (typeof s !== 'string' || !/^[+-]?\d+$/.test(s)) return null;
        var n = Number(s);
        if (n < INT_MIN || n > INT_MAX) return null;
        return n | 0;
    }
    function parseLongJava(s) {
        if (typeof s !== 'string' || !/^[+-]?\d+$/.test(s)) return null;
        var b = BigInt(s);
        if (b < LONG_MIN || b > LONG_MAX) return null;
        return b;
    }
    function javaTrim(s) {
        var a = 0, b = s.length;
        while (a < b && s.charCodeAt(a) <= 32) a++;
        while (b > a && s.charCodeAt(b - 1) <= 32) b--;
        return s.substring(a, b);
    }
    function parseDoubleJava(s) {
        if (typeof s !== 'string') return null;
        var t = javaTrim(s);
        var m = /^([+-]?)(NaN|Infinity|(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?[fFdD]?)$/.exec(t);
        if (!m) return null;
        var corpo = m[2];
        if (corpo === 'NaN') return NaN;
        if (corpo === 'Infinity') return m[1] === '-' ? -Infinity : Infinity;
        corpo = corpo.replace(/[fFdD]$/, '');
        var v = Number(corpo);
        if (/[fF]$/.test(m[2])) v = Math.fround(v);
        return m[1] === '-' ? -v : v;
    }

    /* ---------- String.split(regex) do Java */

    function toJsRegex(re, flags) {
        return new RegExp(re, flags || '');
    }
    function javaSplit(str, regex) {
        var re = toJsRegex(regex, 'g');
        var partes = [], index = 0, busca = 0, m, achou = false;
        while (busca <= str.length) {
            re.lastIndex = busca;
            m = re.exec(str);
            if (!m) break;
            var a = m.index, b = a + m[0].length;
            busca = (a === b) ? b + 1 : b;
            if (index === 0 && a === 0 && a === b) continue;   // sem item vazio no começo
            achou = true;
            partes.push(str.substring(index, a));
            index = b;
        }
        if (!achou && index === 0) return [str];
        partes.push(str.substring(index));
        var fim = partes.length;
        while (fim > 0 && partes[fim - 1] === '') fim--;
        return partes.slice(0, fim);
    }
    // split de texto literal (usado com "\\*" e "\\|")
    function splitLiteral(str, sep) {
        if (str === '') return [''];
        var p = str.split(sep);
        var fim = p.length;
        while (fim > 0 && p[fim - 1] === '') fim--;
        return p.slice(0, fim);
    }
    function countMatches(s, sub) {
        if (!s || !sub || s.length < sub.length) return 0;
        var n = 0, i = 0;
        while ((i = s.indexOf(sub, i)) >= 0) { n++; i += sub.length; }
        return n;
    }
    function isBlank(s) { return s === null || s === undefined || /^[\s\u001c-\u001f]*$/.test(s); }

    /* ================================================================ JSON (Jackson) */

    // Lê JSON como o ObjectMapper do JOLT: objetos em Map (ordem preservada), inteiros como
    // Integer/Long/BigInteger e decimais como Double. Aceita comentários // e /* */.
    function parse(texto) {
        var i = 0, n = texto.length;
        function erro(msg, pos) {
            var p = pos === undefined ? i : pos;
            var antes = texto.slice(0, p).split('\n');
            var e = new Error(msg + ' (linha ' + antes.length + ', coluna ' + (antes[antes.length - 1].length + 1) + ')');
            e.name = 'JsonParseException';
            e.line = antes.length;
            e.column = antes[antes.length - 1].length + 1;
            e.pos = p;
            return e;
        }
        function espacos() {
            for (;;) {
                var c = texto.charCodeAt(i);
                if (c === 32 || c === 9 || c === 10 || c === 13) { i++; continue; }
                if (c === 47 && texto[i + 1] === '/') {
                    while (i < n && texto[i] !== '\n') i++;
                    continue;
                }
                if (c === 47 && texto[i + 1] === '*') {
                    var fim = texto.indexOf('*/', i + 2);
                    if (fim < 0) throw erro('Comentário /* sem fechamento');
                    i = fim + 2;
                    continue;
                }
                break;
            }
        }
        function valor() {
            espacos();
            if (i >= n) throw erro('Fim inesperado do JSON');
            var c = texto[i];
            if (c === '{') return objeto();
            if (c === '[') return lista();
            if (c === '"') return texto_();
            if (c === '-' || (c >= '0' && c <= '9')) return numero();
            if (texto.startsWith('true', i)) { i += 4; return true; }
            if (texto.startsWith('false', i)) { i += 5; return false; }
            if (texto.startsWith('null', i)) { i += 4; return null; }
            throw erro("Caractere inesperado '" + c + "'");
        }
        function objeto() {
            var m = new Map();
            i++;
            espacos();
            if (texto[i] === '}') { i++; return m; }
            for (;;) {
                espacos();
                if (texto[i] !== '"') throw erro('Esperava o nome de um campo entre aspas duplas');
                var k = texto_();
                espacos();
                if (texto[i] !== ':') throw erro("Esperava ':' depois do nome do campo");
                i++;
                var v = valor();
                m.set(k, v);       // chave repetida: vale a última, na posição da primeira (Jackson + LinkedHashMap)
                espacos();
                if (texto[i] === ',') { i++; continue; }
                if (texto[i] === '}') { i++; return m; }
                throw erro("Esperava ',' ou '}'");
            }
        }
        function lista() {
            var a = [];
            i++;
            espacos();
            if (texto[i] === ']') { i++; return a; }
            for (;;) {
                a.push(valor());
                espacos();
                if (texto[i] === ',') { i++; continue; }
                if (texto[i] === ']') { i++; return a; }
                throw erro("Esperava ',' ou ']'");
            }
        }
        function texto_() {
            var ini = i;
            i++;
            var s = '';
            for (;;) {
                if (i >= n) throw erro('Texto sem aspas de fechamento', ini);
                var c = texto[i];
                if (c === '"') { i++; return s; }
                if (c === '\\') {
                    var e = texto[i + 1];
                    var mapa = { '"': '"', '\\': '\\', '/': '/', b: '\b', f: '\f', n: '\n', r: '\r', t: '\t' };
                    if (e in mapa) { s += mapa[e]; i += 2; continue; }
                    if (e === 'u' && /^[0-9a-fA-F]{4}$/.test(texto.substr(i + 2, 4))) {
                        s += String.fromCharCode(parseInt(texto.substr(i + 2, 4), 16));
                        i += 6;
                        continue;
                    }
                    throw erro('Escape inválido \\' + (e || ''));
                }
                if (texto.charCodeAt(i) < 32) throw erro('Caractere de controle dentro de texto (use \\n, \\t...)');
                s += c;
                i++;
            }
        }
        function numero() {
            var m = /^-?(0|[1-9]\d*)(\.\d+)?([eE][+-]?\d+)?/.exec(texto.slice(i, i + 400));
            if (!m || (m[0] === '-')) throw erro('Número inválido');
            i += m[0].length;
            var s = m[0];
            if (m[2] || m[3]) return new JDouble(Number(s));
            var b = BigInt(s);
            if (b >= BigInt(INT_MIN) && b <= BigInt(INT_MAX)) return Number(b);
            if (b >= LONG_MIN && b <= LONG_MAX) return new JLong(b);
            return new JBigInteger(b);
        }
        var r = valor();
        espacos();
        if (i < n) throw erro('Conteúdo depois do fim do JSON');
        return r;
    }

    function quote(s) { return JSON.stringify(s); }
    function stringify(x, indent) {
        var ind = indent === undefined ? '  ' : (typeof indent === 'number' ? ' '.repeat(indent) : indent);
        function go(v, nivel) {
            if (v === null || v === undefined) return 'null';
            if (typeof v === 'string') return quote(v);
            if (typeof v === 'boolean') return v ? 'true' : 'false';
            if (typeof v === 'number') return String(v);
            if (v instanceof JLong || v instanceof JBigInteger) return v.v.toString();
            if (v instanceof JDouble) return isFinite(v.v) ? doubleToString(v.v) : quote(doubleToString(v.v));
            var pre = ind ? '\n' + ind.repeat(nivel + 1) : '', fim = ind ? '\n' + ind.repeat(nivel) : '';
            if (Array.isArray(v)) {
                if (!v.length) return '[]';
                return '[' + v.map(function (e) { return pre + go(e, nivel + 1); }).join(',') + fim + ']';
            }
            if (isMap(v)) {
                if (!v.size) return '{}';
                var partes = [];
                v.forEach(function (e, k) { partes.push(pre + quote(k) + (ind ? ': ' : ':') + go(e, nivel + 1)); });
                return '{' + partes.join(',') + fim + '}';
            }
            return quote(String(v));
        }
        return go(x, 0);
    }

    // conversões de/para objetos JavaScript comuns
    function fromJS(x) {
        if (x === null || x === undefined) return null;
        if (typeof x === 'number') {
            if (Number.isInteger(x) && x >= INT_MIN && x <= INT_MAX && !(x === 0 && 1 / x < 0)) return x;
            if (Number.isInteger(x) && Math.abs(x) <= Number.MAX_SAFE_INTEGER) return new JLong(x);
            return new JDouble(x);
        }
        if (typeof x === 'bigint') return (x >= LONG_MIN && x <= LONG_MAX) ? new JLong(x) : new JBigInteger(x);
        if (Array.isArray(x)) return x.map(fromJS);
        if (typeof x === 'object' && !(x instanceof JLong) && !(x instanceof JDouble) && !(x instanceof JBigInteger)) {
            var m = new Map();
            Object.keys(x).forEach(function (k) { m.set(k, fromJS(x[k])); });
            return m;
        }
        return x;
    }
    function toJS(x) {
        if (x instanceof JLong || x instanceof JBigInteger) {
            var n = Number(x.v);
            return Number.isSafeInteger(n) ? n : x.v;
        }
        if (x instanceof JDouble) return x.v;
        if (Array.isArray(x)) return x.map(toJS);
        if (isMap(x)) {
            var o = {};
            x.forEach(function (v, k) { o[k] = toJS(v); });
            return o;
        }
        return x;
    }

    /* ================================================================ caminhos (common/tree) */

    function MatchedElement(key, subKeys) {
        this.rawKey = key;
        this.subKeys = [key].concat(subKeys || []);
        this.hashCount = 0;
    }
    MatchedElement.prototype.getSubKeyRef = function (i) {
        if (i < 0 || i >= this.subKeys.length) throw JoltError('IndexOutOfBoundsException', 'MatchedElement [' + this.subKeys.join(', ') + '] cannot be indexed with index ' + i);
        return this.subKeys[i];
    };
    MatchedElement.prototype.canonical = function () { return this.rawKey; };
    MatchedElement.prototype.evaluate = function () { return this.rawKey; };

    function ArrayMatchedElement(key, origSize) {
        MatchedElement.call(this, key);
        this.origSize = origSize;
    }
    ArrayMatchedElement.prototype = Object.create(MatchedElement.prototype);
    ArrayMatchedElement.prototype.getRawIndex = function () {
        var n = parseIntJava(this.rawKey);
        if (n === null) throw JoltError('NumberFormatException', 'For input string: "' + this.rawKey + '"');
        return n;
    };

    function PathStep(treeRef, me) {
        this.treeRef = treeRef;
        this.me = me;
        this.origSize = (me instanceof ArrayMatchedElement) ? me.origSize : NONE;
    }

    function WalkedPath() { this.steps = []; }
    WalkedPath.prototype.add = function (treeRef, me) { this.steps.push(new PathStep(treeRef, me)); };
    WalkedPath.prototype.removeLast = function () { this.steps.pop(); };
    WalkedPath.prototype.elementFromEnd = function (i) {
        if (!this.steps.length) return null;
        var idx = this.steps.length - 1 - i;
        if (idx < 0 || idx >= this.steps.length) throw JoltError('IndexOutOfBoundsException', 'Index ' + idx + ' out of bounds for length ' + this.steps.length);
        return this.steps[idx];
    };
    WalkedPath.prototype.last = function () {
        if (!this.steps.length) throw JoltError('IndexOutOfBoundsException', 'Index -1 out of bounds for length 0');
        return this.steps[this.steps.length - 1];
    };

    /* ================================================================ referências (& $ #) */

    function PathAndGroupRef(tok, refStr) {
        if (!refStr || refStr[0] !== tok) throw specErr('Invalid reference key=' + refStr + " either blank or doesn't start with correct character=" + tok);
        var pI = 0, kG = 0;
        if (refStr.length > 1) {
            var meat = refStr.substring(1);
            var falha = function () { return specErr("Unable to parse '" + tok + "' reference key:" + refStr); };
            if (meat.length >= 3 && meat[0] === '(' && meat[meat.length - 1] === ')') {
                var ints = splitLiteral(meat.substring(1, meat.length - 1), ',');
                if (ints.length > 2) throw specErr('Invalid Reference=' + refStr);
                pI = parseIntJava(ints[0]);
                if (pI === null) throw falha();
                if (ints.length === 2) {
                    kG = parseIntJava(ints[1]);
                    if (kG === null) throw falha();
                }
            } else {
                pI = parseIntJava(meat);
                if (pI === null) throw falha();
            }
        }
        if (pI < 0 || kG < 0) throw specErr('Reference:' + refStr + ' can not have a negative value.');
        this.tok = tok;
        this.pathIndex = pI;
        this.keyGroup = kG;
        this.hasGroup = true;
    }
    PathAndGroupRef.prototype.canonical = function () { return this.tok + '(' + this.pathIndex + ',' + this.keyGroup + ')'; };

    function HashRef(refStr) {
        if (!refStr || refStr[0] !== '#') throw specErr('Invalid reference key=' + refStr + " either blank or doesn't start with correct character=#");
        var pI = 0;
        if (refStr.length > 1) {
            pI = parseIntJava(refStr.substring(1));
            if (pI === null) throw specErr("Unable to parse '#' reference key:" + refStr);
        }
        if (pI < 0) throw specErr('Reference:' + refStr + ' can not have a negative value.');
        this.pathIndex = pI;
        this.hasGroup = false;
    }
    HashRef.prototype.canonical = function () { return '#' + this.pathIndex; };

    /* ================================================================ elementos de caminho */

    // tipos: literal, at, starAll, starSingle, starDouble, starRegex, amp, array, dollar, hash, transpose
    function LiteralPE(key) {
        this.type = 'literal';
        this.rawKey = key;
        this.canonicalForm = key.split('.').join('\\.');
    }
    LiteralPE.prototype.evaluate = function () { return this.rawKey; };
    LiteralPE.prototype.match = function (dataKey) { return this.rawKey === dataKey ? new MatchedElement(this.rawKey) : null; };

    function AtPE(key) {
        if (key !== '@') throw specErr("'References Input' key '@', can only be a single '@'.  Offending key : " + key);
        this.type = 'at';
        this.rawKey = key;
        this.canonicalForm = '@';
    }
    AtPE.prototype.match = function (dataKey, wp) { return wp.last().me; };

    function StarAllPE(key) {
        if (key !== '*') throw JoltError('IllegalArgumentException', "StarAllPathElement key should just be a single '*'.  Was: " + key);
        this.type = 'starAll';
        this.star = true;
        this.rawKey = '*';
        this.canonicalForm = '*';
    }
    StarAllPE.prototype.stringMatch = function () { return true; };
    StarAllPE.prototype.match = function (dataKey, wp) {
        var o = wp.last().origSize;
        return o !== NONE ? new ArrayMatchedElement(dataKey, o) : new MatchedElement(dataKey);
    };

    function StarSinglePE(key) {
        if (countMatches(key, '*') !== 1) throw JoltError('IllegalArgumentException', "StarSinglePathElement should only have one '*' in its key. Was: " + key);
        this.type = 'starSingle';
        this.star = true;
        this.rawKey = key;
        this.canonicalForm = key;
        if (key[0] === '*') { this.prefix = ''; this.suffix = key.substring(1); }
        else if (key[key.length - 1] === '*') { this.prefix = key.substring(0, key.length - 1); this.suffix = ''; }
        else { var sp = splitLiteral(key, '*'); this.prefix = sp[0]; this.suffix = sp[1]; }
    }
    StarSinglePE.prototype.stringMatch = function (lit) {
        return lit.startsWith(this.prefix) && lit.endsWith(this.suffix) && lit.length > this.prefix.length + this.suffix.length;
    };
    StarSinglePE.prototype.match = function (dataKey) {
        if (!this.stringMatch(dataKey)) return null;
        return new MatchedElement(dataKey, [dataKey.substring(this.prefix.length, dataKey.length - this.suffix.length)]);
    };

    function StarDoublePE(key) {
        if (countMatches(key, '*') !== 2) throw JoltError('IllegalArgumentException', "StarDoublePathElement should have two '*' in its key. Was: " + key);
        this.type = 'starDouble';
        this.star = true;
        this.rawKey = key;
        this.canonicalForm = key;
        var sp = splitLiteral(key, '*');
        var ini = key[0] === '*', fim = key[key.length - 1] === '*';
        var get = function (i) {
            if (i >= sp.length) throw JoltError('ArrayIndexOutOfBoundsException', 'Index ' + i + ' out of bounds for length ' + sp.length);
            return sp[i];
        };
        if (ini && fim) { this.prefix = ''; this.mid = get(1); this.suffix = ''; }
        else if (fim) { this.prefix = get(0); this.mid = get(1); this.suffix = ''; }
        else if (ini) { this.prefix = ''; this.mid = get(1); this.suffix = get(2); }
        else { this.prefix = get(0); this.mid = get(1); this.suffix = get(2); }
    }
    StarDoublePE.prototype.midIndex = function (lit) {
        var a = this.prefix.length + 1, b = lit.length - this.suffix.length - 1;
        if (a >= b) return -1;
        var m = lit.substring(a, b).indexOf(this.mid);
        return m >= 0 ? m + a : -1;
    };
    StarDoublePE.prototype.stringMatch = function (lit) {
        return lit.startsWith(this.prefix) && lit.endsWith(this.suffix) && this.midIndex(lit) > 0;
    };
    StarDoublePE.prototype.match = function (dataKey) {
        if (!this.stringMatch(dataKey)) return null;
        var ms = this.midIndex(dataKey), me = ms + this.mid.length;
        return new MatchedElement(dataKey, [dataKey.substring(this.prefix.length, ms), dataKey.substring(me, dataKey.length - this.suffix.length)]);
    };

    function StarRegexPE(key) {
        this.type = 'starRegex';
        this.star = true;
        this.rawKey = key;
        this.canonicalForm = key;
        var k = key, vistos = {};
        for (var i = 0; i < key.length; i++) {
            var c = key[i];
            if ('([{\\^$|)?+.'.indexOf(c) >= 0 && !vistos[c]) {
                k = k.split(c).join('\\' + c);
                vistos[c] = true;
            }
        }
        this.re = new RegExp('^' + k.split('*').join('(.+?)') + '$');
    }
    StarRegexPE.prototype.stringMatch = function (lit) { return this.re.test(lit); };
    StarRegexPE.prototype.match = function (dataKey) {
        var m = this.re.exec(dataKey);
        if (!m) return null;
        return new MatchedElement(dataKey, m.slice(1));
    };

    function AmpPE(key) {
        this.type = 'amp';
        this.rawKey = key;
        var tokens = [], canon = '', lit = '', i = 0;
        while (i < key.length) {
            var c = key[i];
            if (c === '&') {
                if (lit.length) { tokens.push(lit); canon += lit; lit = ''; }
                var resto = key.substring(i + 1), fimRef = resto.length;
                for (var j = 0; j < resto.length; j++) {
                    var d = resto[j];
                    if (!(d >= '0' && d <= '9') && d !== '(' && d !== ')' && d !== ',') { fimRef = j; break; }
                }
                var ref = new PathAndGroupRef('&', key.substring(i, i + fimRef + 1));
                canon += ref.canonical();
                tokens.push(ref);
                i += fimRef;
            } else {
                lit += c;
            }
            i++;
        }
        if (lit.length) { tokens.push(lit); canon += lit; }
        this.tokens = tokens;
        this.canonicalForm = canon;
    }
    AmpPE.prototype.evaluate = function (wp) {
        var out = '';
        for (var i = 0; i < this.tokens.length; i++) {
            var t = this.tokens[i];
            if (typeof t === 'string') out += t;
            else out += wp.elementFromEnd(t.pathIndex).me.getSubKeyRef(t.keyGroup);
        }
        return out;
    };
    AmpPE.prototype.match = function (dataKey, wp) {
        var ev = this.evaluate(wp);
        return ev === dataKey ? new MatchedElement(ev) : null;
    };

    function nonNegIntStr(key) {
        var n = parseIntJava(key);
        return (n !== null && n >= 0) ? key : null;
    }

    function ArrayPE(key) {
        if (key[0] !== '[' || key[key.length - 1] !== ']') throw specErr('Invalid ArrayPathElement key:' + key);
        this.type = 'array';
        this.rawKey = key;
        this.arrayIndex = '';
        if (key.length === 2) {
            this.apt = 'AUTO_EXPAND';
            this.canonicalForm = '[]';
        } else {
            var meat = key.substring(1, key.length - 1), f = meat[0];
            if (f === '&') {
                this.ref = new PathAndGroupRef('&', meat);
                this.apt = 'REFERENCE';
                this.canonicalForm = '[' + this.ref.canonical() + ']';
            } else if (f === '#') {
                this.ref = new HashRef(meat);
                this.apt = 'HASH';
                this.canonicalForm = '[' + this.ref.canonical() + ']';
            } else if (f === '@') {
                this.apt = 'TRANSPOSE';
                this.tpe = parseTranspose(meat);
                this.canonicalForm = '[' + this.tpe.canonicalForm + ']';
            } else {
                var ai = nonNegIntStr(meat);
                if (ai === null) throw specErr('Bad explict array index:' + meat + ' from key:' + key);
                this.apt = 'EXPLICIT_INDEX';
                this.arrayIndex = ai;
                this.canonicalForm = '[' + ai + ']';
            }
        }
    }
    ArrayPE.prototype.evaluate = function (wp) {
        switch (this.apt) {
            case 'AUTO_EXPAND': return this.canonicalForm;
            case 'EXPLICIT_INDEX': return this.arrayIndex;
            case 'HASH': return String(wp.elementFromEnd(this.ref.pathIndex).me.hashCount);
            case 'TRANSPOSE': return nonNegIntStr(this.tpe.evaluate(wp));
            case 'REFERENCE':
                var me = wp.elementFromEnd(this.ref.pathIndex).me;
                return nonNegIntStr(me.getSubKeyRef(this.ref.keyGroup));
        }
    };
    ArrayPE.prototype.isExplicit = function () { return this.apt === 'EXPLICIT_INDEX'; };
    ArrayPE.prototype.explicitIndex = function () { return parseIntJava(this.arrayIndex); };
    ArrayPE.prototype.match = function (dataKey, wp) {
        var ev = this.evaluate(wp);
        if (ev === dataKey) {      // NullPointerException do Java se ev for null: aqui apenas não casa
            var o = wp.last().origSize;
            return o !== NONE ? new ArrayMatchedElement(ev, o) : null;
        }
        if (ev === null) throw JoltError('NullPointerException', 'Cannot invoke "String.equals(Object)" because "evaled" is null');
        return null;
    };

    function DollarPE(key) {
        this.type = 'dollar';
        this.rawKey = key;
        this.ref = new PathAndGroupRef('$', key);
        this.canonicalForm = this.ref.canonical();
    }
    DollarPE.prototype.evaluate = function (wp) {
        return wp.elementFromEnd(this.ref.pathIndex).me.getSubKeyRef(this.ref.keyGroup);
    };
    DollarPE.prototype.match = function (dataKey, wp) { return new MatchedElement(this.evaluate(wp)); };

    function HashPE(key) {
        if (isBlank(key)) throw specErr('HashPathElement cannot have empty String as input.');
        if (key[0] !== '#') throw specErr('LHS # should start with a # : ' + key);
        if (key.length <= 1) throw specErr('HashPathElement input is too short : ' + key);
        this.type = 'hash';
        this.rawKey = key;
        if (key[1] === '(') {
            if (key[key.length - 1] !== ')') throw specErr('HashPathElement, mismatched parens : ' + key);
            this.keyValue = key.substring(2, key.length - 1);
        } else {
            this.keyValue = key.substring(1);
        }
        this.canonicalForm = '#(' + this.keyValue + ')';
    }
    HashPE.prototype.match = function () { return new MatchedElement(this.keyValue); };

    function TransposePE(originalKey, upLevel, subPath) {
        this.type = 'transpose';
        this.rawKey = originalKey;
        this.upLevel = upLevel;
        if (subPath === null || subPath === undefined || subPath === '') {
            this.reader = null;
            this.canonicalForm = '@(' + upLevel + ',)';
        } else {
            this.reader = new PathTraversal(subPath, 'simple');
            this.canonicalForm = '@(' + upLevel + ',' + this.reader.canonical() + ')';
        }
    }
    function parseTranspose(key) {
        if (key === null || key === undefined || key.length < 2) throw specErr("'Transpose Input' key '@', can not be null or of length 1.  Offending key : " + key);
        if (key[0] !== '@') throw specErr("'Transpose Input' key must start with an '@'.  Offending key : " + key);
        var meat = key.substring(1);
        if (meat.indexOf('@') >= 0) throw specErr('@ pathElement can not contain a nested @. Was: ' + meat);
        if (meat.indexOf('*') >= 0 || meat.indexOf('[]') >= 0) throw specErr("'Transpose Input' can not contain expansion wildcards (* and []).  Offending key : " + key);
        if (meat[0] === '(') {
            if (meat[meat.length - 1] === ')') meat = meat.substring(1, meat.length - 1);
            else throw specErr("@ path element that starts with '(' must have a matching ')'.  Offending key : " + key);
        }
        var first = meat[0];
        if (first >= '0' && first <= '9') {
            var sb = first;
            for (var i = 1; i < meat.length; i++) {
                var c = meat[i];
                if (c === ',') {
                    var up = parseIntJava(sb);
                    if (up === null) throw specErr('@ path element with non/mixed numeric key is not valid, key=' + key);
                    return new TransposePE(key, up, meat.substring(i + 1));
                } else if (c >= '0' && c <= '9') {
                    sb += c;
                } else {
                    throw specErr('@ path element with non/mixed numeric key is not valid, key=' + key);
                }
            }
            var up2 = parseIntJava(sb);
            if (up2 === null) throw JoltError('NumberFormatException', 'For input string: "' + sb + '"');
            return new TransposePE(key, up2, null);
        }
        if (first === undefined) throw JoltError('StringIndexOutOfBoundsException', 'index 0, length 0');
        return new TransposePE(key, 0, meat);
    }
    TransposePE.prototype.objectEvaluate = function (wp) {
        var step = wp.elementFromEnd(this.upLevel);
        if (step === null) return NONE;
        if (this.reader === null) return step.treeRef;
        return this.reader.read(step.treeRef, wp);
    };
    TransposePE.prototype.evaluate = function (wp) {
        var d = this.objectEvaluate(wp);
        if (d === NONE) return null;
        if (isNumber(d)) return String(intValue(d));
        if (typeof d === 'boolean') return d ? 'true' : 'false';
        if (typeof d !== 'string') return null;
        return d;
    };
    TransposePE.prototype.match = function (dataKey, wp) { return wp.last().me; };

    /* ---------- SpecStringParser / PathElementBuilder */

    function removeEscapedValues(s) {
        var sb = '', prev = false;
        for (var i = 0; i < s.length; i++) {
            var c = s[i];
            if (c === '\\') prev = !prev;
            else { if (!prev) sb += c; prev = false; }
        }
        return sb;
    }
    function removeEscapeChars(s) {
        var sb = '', prev = false;
        for (var i = 0; i < s.length; i++) {
            var c = s[i];
            if (c === '\\') {
                if (prev) { sb += c; prev = false; } else prev = true;
            } else { sb += c; prev = false; }
        }
        return sb;
    }

    function parseSingleKeyLHS(origKey) {
        var elementKey, k;
        if (origKey.indexOf('\\') >= 0) {
            k = removeEscapedValues(origKey);
            elementKey = removeEscapeChars(origKey);
        } else {
            k = origKey;
            elementKey = origKey;
        }
        if (k === '@') return new AtPE(elementKey);
        if (k === '*') return new StarAllPE(elementKey);
        if (k[0] === '[') {
            if (countMatches(k, '[') !== 1 || countMatches(k, ']') !== 1) throw specErr('Invalid key:' + origKey + ' has too many [] references.');
            return new ArrayPE(elementKey);
        }
        if (k[0] === '@' || k.indexOf('@(') >= 0) return parseTranspose(origKey);
        if (k.indexOf('@') >= 0) throw specErr('Invalid key:' + origKey + ' can not have an @ other than at the front.');
        if (k.indexOf('$') >= 0) return new DollarPE(elementKey);
        if (k.indexOf('[') >= 0) {
            if (countMatches(k, '[') !== 1 || countMatches(k, ']') !== 1) throw specErr('Invalid key:' + origKey + ' has too many [] references.');
            return new ArrayPE(elementKey);
        }
        if (k.indexOf('&') >= 0) {
            if (k.indexOf('*') >= 0) throw specErr('Invalid key:' + origKey + ", Can't mix * with & ) ");
            return new AmpPE(elementKey);
        }
        if (k.indexOf('*') >= 0) {
            var n = countMatches(k, '*');
            if (n === 1) return new StarSinglePE(elementKey);
            if (n === 2) return new StarDoublePE(elementKey);
            return new StarRegexPE(elementKey);
        }
        if (k.indexOf('#') >= 0) return new HashPE(elementKey);
        return new LiteralPE(elementKey);
    }
    var MATCHABLE = { literal: 1, at: 1, starAll: 1, starSingle: 1, starDouble: 1, starRegex: 1, amp: 1, array: 1, dollar: 1, hash: 1, transpose: 1 };
    var EVALUATABLE = { literal: 1, amp: 1, array: 1, dollar: 1, transpose: 1 };
    function buildMatchable(rawKey) {
        var pe = parseSingleKeyLHS(rawKey);
        if (!MATCHABLE[pe.type]) throw specErr('Spec LHS key=' + rawKey + ' is not a valid LHS key.');
        return pe;
    }

    function fixLeadingBracketSugar(s) {
        if (!s) return '';
        var prev = s[0], sb = prev;
        for (var i = 1; i < s.length; i++) {
            var c = s[i];
            if (c === '[' && prev !== '\\' && prev !== '@' && prev !== '.') sb += '.';
            sb += c;
            prev = c;
        }
        return sb;
    }
    function parseAtPathElement(it, ref) {
        if (!it.hasNext()) return '';
        var sb = '', parens = false, count = 0, c = it.next();
        if (c === '(') { parens = true; count++; }
        else if (c === '.') throw specErr('Unable to parse dotNotation, invalid TransposePathElement : ' + ref);
        sb += c;
        while (it.hasNext()) {
            c = it.next();
            sb += c;
            if (parens) {
                if (c === '(') throw specErr("Unable to parse dotNotation, too many open parens '(' : " + ref);
                else if (c === ')') count--;
                if (count === 0) return sb;
                if (count < 0) throw specErr("Unable to parse dotNotation, specifically the '@()' part : " + ref);
            } else if (c === '.') {
                return '(' + sb.substring(0, sb.length - 1) + ')';
            }
        }
        if (parens && count !== 0) throw specErr('Invalid @() pathElement from : ' + ref);
        return sb;
    }
    function parseDotNotation(paths, it, ref) {
        for (;;) {
            if (!it.hasNext()) return paths;
            var prevEsc = false, currEsc, sb = '', c, recomeca = false;
            while (it.hasNext()) {
                c = it.next();
                currEsc = false;
                if (c === '\\' && !prevEsc) currEsc = true;
                if (prevEsc && c !== '.' && c !== '\\') {
                    sb += '\\' + c;
                } else if (c === '@') {
                    sb += '@' + parseAtPathElement(it, ref);
                    var parteArray = sb.indexOf('[') !== -1 && sb.indexOf(']') === -1;
                    if (!parteArray) { paths.push(sb); sb = ''; }
                } else if (c === '.') {
                    if (prevEsc) sb += '.';
                    else {
                        if (sb.length) paths.push(sb);
                        recomeca = true;
                        break;
                    }
                } else if (!currEsc) {
                    sb += c;
                }
                prevEsc = currEsc;
            }
            if (recomeca) continue;
            if (sb.length) paths.push(sb);
            return paths;
        }
    }
    function iter(s) {
        var i = 0;
        return { hasNext: function () { return i < s.length; }, next: function () { return s[i++]; } };
    }
    function parseDotNotationRHS(dot) {
        var fixed = fixLeadingBracketSugar(dot);
        var strs = parseDotNotation([], iter(fixed), dot);
        return strs.map(function (key) {
            var pe = parseSingleKeyLHS(key);
            if (pe.type === 'at') throw specErr("'.@.' is not valid on the RHS: " + dot);
            return pe;
        });
    }

    /* ---------- PathEvaluatingTraversal (ShiftrWriter e TransposeReader) */

    function PathTraversal(dot, kind) {
        if ((dot.indexOf('*') >= 0 && dot.indexOf('\\*') < 0) || (dot.indexOf('$') >= 0 && dot.indexOf('\\$') < 0)) {
            throw specErr("DotNotation (write key) can not contain '*' or '$' : write key: " + dot);
        }
        var paths, trav;
        if (!isBlank(dot)) {
            paths = parseDotNotationRHS(dot);
            trav = new Traversr(paths.map(function (p) { return p.canonicalForm; }), kind);
        } else {
            paths = [];
            trav = new Traversr([''], kind);
        }
        paths.forEach(function (pe) {
            if (!EVALUATABLE[pe.type]) throw specErr('RHS key=' + pe.rawKey + ' is not a valid RHS key.');
        });
        this.elements = paths;
        this.traversr = trav;
    }
    PathTraversal.prototype.evaluate = function (wp) {
        var out = [];
        for (var i = 0; i < this.elements.length; i++) {
            var s = this.elements[i].evaluate(wp);
            if (s === null || s === undefined) return null;
            out.push(s);
        }
        return out;
    };
    PathTraversal.prototype.write = function (data, output, wp) {
        var ev = this.evaluate(wp);
        if (ev !== null) this.traversr.set(output, ev, data);
    };
    PathTraversal.prototype.read = function (data, wp) {
        var ev = this.evaluate(wp);
        if (ev === null) return NONE;
        return this.traversr.get(data, ev);
    };
    PathTraversal.prototype.canonical = function () {
        return this.elements.map(function (p) { return p.canonicalForm; }).join('.');
    };

    /* ================================================================ Traversr */

    function Traversr(paths, kind) {
        this.kind = kind;        // 'simple' ou 'shiftr'
        var steps = [];
        for (var i = 0; i < paths.length; i++) {
            var p = paths[i];
            if (p === '[]') steps.push('auto');
            else if (p[0] === '[' && p[p.length - 1] === ']') steps.push('array');
            else steps.push('map');
        }
        this.steps = steps;
    }
    function listIndex(key) {
        var n = parseIntJava(key);
        if (n === null) throw JoltError('NumberFormatException', 'For input string: "' + key + '"');
        return n;
    }
    function stepGet(tipo, tree, key) {
        if (tipo === 'map') return tree.has(key) ? tree.get(key) : NONE;
        if (tipo === 'auto') {
            if (key !== '[]') throw JoltError('TraversrException', "AutoExpandArrayTraversal expects a '[]' key. Was: " + key);
            return NONE;
        }
        var i = listIndex(key);
        if (i < tree.length) {
            if (i < 0) throw JoltError('IndexOutOfBoundsException', 'Index ' + i + ' out of bounds for length ' + tree.length);
            return tree[i];
        }
        return NONE;
    }
    function stepSet(tipo, tree, key, data) {
        if (tipo === 'map') { tree.set(key, data); return data; }
        if (tipo === 'auto') {
            if (key !== '[]') throw JoltError('TraversrException', "AutoExpandArrayTraversal expects a '[]' key. Was: " + key);
            tree.push(data);
            return data;
        }
        var i = listIndex(key);
        if (i < 0) throw JoltError('IndexOutOfBoundsException', 'Index ' + i + ' out of bounds for length ' + tree.length);
        while (tree.length <= i) tree.push(null);
        tree[i] = data;
        return data;
    }
    function stepMatches(tipo, tree) { return tipo === 'map' ? isMap(tree) : isList(tree); }
    function newContainer(tipo) { return tipo === 'map' ? new Map() : []; }

    Traversr.prototype.traverse = function (idx, tree, op, keys, data) {
        if (tree === null || tree === undefined || tree === NONE) return NONE;
        var tipo = this.steps[idx];
        if (!stepMatches(tipo, tree)) return NONE;
        var key = keys[idx];
        if (idx === this.steps.length - 1) {
            if (op === 'GET') return stepGet(tipo, tree, key);
            return this.finalSet(tipo, tree, key, data);
        }
        var sub = val(stepGet(tipo, tree, key));
        if (sub === null && op === 'SET') {
            sub = newContainer(this.steps[idx + 1]);
            stepSet(tipo, tree, key, sub);
        }
        return this.traverse(idx + 1, sub, op, keys, data);
    };
    Traversr.prototype.finalSet = function (tipo, tree, key, data) {
        if (this.kind !== 'shiftr') return stepSet(tipo, tree, key, data);
        var atual = stepGet(tipo, tree, key);
        if (atual === NONE || atual === null) stepSet(tipo, tree, key, data);
        else if (isList(atual)) atual.push(data);
        else stepSet(tipo, tree, key, [atual, data]);
        return data;
    };
    Traversr.prototype.check = function (keys) {
        if (keys.length !== this.steps.length) throw JoltError('TraversrException', 'Traversal Path and number of keys mismatch, traversalLength:' + this.steps.length + ' numKeys:' + keys.length);
    };
    Traversr.prototype.get = function (tree, keys) { this.check(keys); return this.traverse(0, tree, 'GET', keys); };
    Traversr.prototype.set = function (tree, keys, data) {
        this.check(keys);
        if (tree === null || tree === undefined) return NONE;
        return this.traverse(0, tree, 'SET', keys, data);
    };

    /* ================================================================ ExecutionStrategy */

    var ROOT = 'root';

    function applyToComputed(computed, wp, output, key, inOpt, ctx) {
        for (var i = 0; i < computed.length; i++) {
            if (computed[i].apply(key, inOpt, wp, output, ctx)) break;
        }
    }
    function applyLiteralAndComputed(spec, key, inOpt, wp, output, ctx) {
        var lit = spec.literals.get(key);
        if (lit) lit.apply(key, inOpt, wp, output, ctx);
        else applyToComputed(spec.computed, wp, output, key, inOpt, ctx);
    }
    function keyToInt(key) {
        var n = parseIntJava(key);
        return n === null ? INT_MAX : n;
    }
    function listOrig(wp) { return val(wp.last().origSize); }

    var Strategy = {
        AVAILABLE_LITERALS: {
            map: function (spec, m, wp, out, ctx) {
                spec.literals.forEach(function (child, key) {
                    if (m.has(key)) child.apply(key, m.get(key), wp, out, ctx);
                });
            },
            list: function (spec, l, wp, out, ctx) {
                var orig = listOrig(wp);
                spec.literals.forEach(function (child, key) {
                    var k = keyToInt(key);
                    if (k < l.length) {
                        if (k < 0) throw JoltError('IndexOutOfBoundsException', 'Index ' + k + ' out of bounds for length ' + l.length);
                        var sub = l[k];
                        var opt = (sub === null && orig !== null && k >= orig) ? NONE : sub;
                        child.apply(key, opt, wp, out, ctx);
                    }
                });
            },
            scalar: function (spec, s, wp, out, ctx) {
                var child = spec.literals.get(s);
                if (child) child.apply(s, NONE, wp, out, ctx);
            }
        },
        ALL_LITERALS: {
            map: function (spec, m, wp, out, ctx) {
                spec.literals.forEach(function (child, key) {
                    child.apply(key, m.has(key) ? m.get(key) : NONE, wp, out, ctx);
                });
            },
            list: function (spec, l, wp, out, ctx) {
                var orig = listOrig(wp);
                spec.literals.forEach(function (child, key) {
                    var k = keyToInt(key);
                    var opt = NONE;
                    if (k < l.length) {
                        if (k < 0) throw JoltError('IndexOutOfBoundsException', 'Index ' + k + ' out of bounds for length ' + l.length);
                        var sub = l[k];
                        if (sub !== null || orig === null || k < orig) opt = sub;
                    }
                    child.apply(key, opt, wp, out, ctx);
                });
            },
            scalar: function (spec, s, wp, out, ctx) { Strategy.AVAILABLE_LITERALS.scalar(spec, s, wp, out, ctx); }
        },
        COMPUTED: {
            map: function (spec, m, wp, out, ctx) {
                // iterar sobre uma cópia evita laço infinito se a transformação mudar o mapa
                Array.from(m.entries()).forEach(function (e) {
                    applyToComputed(spec.computed, wp, out, e[0], e[1], ctx);
                });
            },
            list: function (spec, l, wp, out, ctx) {
                var orig = listOrig(wp);
                for (var i = 0; i < l.length; i++) {
                    var sub = l[i];
                    var opt = (sub === null && orig !== null && i >= orig) ? NONE : sub;
                    applyToComputed(spec.computed, wp, out, String(i), opt, ctx);
                }
            },
            scalar: function (spec, s, wp, out, ctx) { applyToComputed(spec.computed, wp, out, s, NONE, ctx); }
        },
        CONFLICT: {
            map: function (spec, m, wp, out, ctx) {
                Array.from(m.entries()).forEach(function (e) {
                    applyLiteralAndComputed(spec, e[0], e[1], wp, out, ctx);
                });
            },
            list: function (spec, l, wp, out, ctx) {
                var orig = listOrig(wp);
                for (var i = 0; i < l.length; i++) {
                    var sub = l[i];
                    var opt = (sub === null && orig !== null && i >= orig) ? NONE : sub;
                    applyLiteralAndComputed(spec, String(i), opt, wp, out, ctx);
                }
            },
            scalar: function (spec, s, wp, out, ctx) { applyLiteralAndComputed(spec, s, NONE, wp, out, ctx); }
        }
    };
    function both(a, b) {
        return {
            map: function () { a.map.apply(null, arguments); b.map.apply(null, arguments); },
            list: function () { a.list.apply(null, arguments); b.list.apply(null, arguments); },
            scalar: function () { a.scalar.apply(null, arguments); b.scalar.apply(null, arguments); }
        };
    }
    Strategy.AVAILABLE_LITERALS_WITH_COMPUTED = both(Strategy.AVAILABLE_LITERALS, Strategy.COMPUTED);
    Strategy.ALL_LITERALS_WITH_COMPUTED = both(Strategy.ALL_LITERALS, Strategy.COMPUTED);

    function process(strategy, spec, inOpt, wp, out, ctx) {
        var input = val(inOpt);
        if (isMap(input)) strategy.map(spec, input, wp, out, ctx);
        else if (isList(input)) strategy.list(spec, input, wp, out, ctx);
        else if (input !== null) strategy.scalar(spec, jstr(input), wp, out, ctx);
    }

    // SpecBuilder.createSpec: separa "a|b", e recusa chaves canônicas repetidas
    function buildChildren(rawSpec, create) {
        var result = [], vistos = {};
        rawSpec.forEach(function (rhs, lhs) {
            splitLiteral(lhs, '|').forEach(function (k) {
                var child = create(k, rhs);
                var canon = child.pe.canonicalForm;
                if (Object.prototype.hasOwnProperty.call(vistos, canon)) throw JoltError('IllegalArgumentException', 'Duplicate canonical key found : ' + canon);
                vistos[canon] = true;
                result.push(child);
            });
        });
        return result;
    }
    function computedComparator(order) {
        return function (a, b) {
            var aa = order[a.pe.type], bb = order[b.pe.type];
            if (aa === undefined || bb === undefined) throw JoltError('NullPointerException', 'chave computada sem ordem definida (' + (aa === undefined ? a.pe.rawKey : b.pe.rawKey) + ')');
            if (aa !== bb) return aa < bb ? -1 : 1;
            var ac = a.pe.canonicalForm, bc = b.pe.canonicalForm;
            if (ac.length !== bc.length) return ac.length > bc.length ? -1 : 1;
            return ac < bc ? -1 : ac > bc ? 1 : 0;
        };
    }
    function sortComputed(list, cmp) {
        if (list.length < 2) return list;
        return list.sort(cmp);
    }

    /* ================================================================ shift */

    var SHIFT_ORDER = { amp: 1, starRegex: 2, starDouble: 3, starSingle: 4, starAll: 5 };

    function shiftrCreate(key, rhs) {
        return isMap(rhs) ? new ShiftrComposite(key, rhs) : new ShiftrLeaf(key, rhs);
    }
    function ShiftrComposite(rawKey, spec) {
        this.pe = buildMatchable(rawKey);
        if (this.pe.type === 'at') throw specErr('@ Shiftr key, can not have children.');
        if (this.pe.type === 'dollar') throw specErr('$ Shiftr key, can not have children.');
        var children = buildChildren(spec, shiftrCreate);
        if (!children.length) throw specErr('Shift ShiftrSpec format error : ShiftrSpec line with empty {} as value is not valid.');
        var special = [], literals = new Map(), computed = [];
        children.forEach(function (c) {
            var t = c.pe.type;
            if (t === 'literal') literals.set(c.pe.rawKey, c);
            else if (t === 'at' || t === 'hash' || t === 'dollar' || t === 'transpose') special.push(c);
            else computed.push(c);
        });
        sortComputed(computed, computedComparator(SHIFT_ORDER));
        this.special = special;
        this.literals = literals;
        this.computed = computed;
        this.strategy = this.determineStrategy();
    }
    ShiftrComposite.prototype.determineStrategy = function () {
        if (!this.computed.length) return Strategy.AVAILABLE_LITERALS;
        if (!this.literals.size) return Strategy.COMPUTED;
        var lits = Array.from(this.literals.keys());
        for (var i = 0; i < this.computed.length; i++) {
            var pe = this.computed[i].pe;
            if (!pe.star) return Strategy.CONFLICT;
            for (var j = 0; j < lits.length; j++) if (pe.stringMatch(lits[j])) return Strategy.CONFLICT;
        }
        return Strategy.AVAILABLE_LITERALS_WITH_COMPUTED;
    };
    ShiftrComposite.prototype.apply = function (inputKey, inOpt, wp, output, ctx) {
        var thisLevel = this.pe.match(inputKey, wp);
        if (thisLevel === null) return false;
        if (this.pe.type === 'transpose') {
            var o = this.pe.objectEvaluate(wp);
            if (o === NONE) return false;
            inOpt = o;
        }
        wp.add(val(inOpt), thisLevel);
        for (var i = 0; i < this.special.length; i++) this.special[i].apply(inputKey, inOpt, wp, output, ctx);
        process(this.strategy, this, inOpt, wp, output, ctx);
        wp.removeLast();
        wp.last().me.hashCount++;
        return true;
    };

    function buildWriter(rhs) {
        if (typeof rhs !== 'string') throw specErr('Invalid spec, RHS should be a String or array of Strings. Value in question : ' + jstr(rhs));
        var path = isBlank(rhs) ? ROOT : ROOT + '.' + rhs;
        return new PathTraversal(path, 'shiftr');
    }
    function ShiftrLeaf(rawKey, rhs) {
        this.pe = buildMatchable(rawKey);
        if (typeof rhs === 'string') this.writers = [buildWriter(rhs)];
        else if (isList(rhs)) this.writers = rhs.map(buildWriter);
        else if (rhs === null) this.writers = [];
        else throw specErr('Invalid Shiftr spec RHS.  Should be map, string, or array of strings.  Spec in question : ' + jstr(rhs));
    }
    ShiftrLeaf.prototype.apply = function (inputKey, inOpt, wp, output) {
        var input = val(inOpt);
        var thisLevel = this.pe.match(inputKey, wp);
        if (thisLevel === null) return false;
        var data, real = false, t = this.pe.type;
        if (t === 'dollar' || t === 'hash') data = thisLevel.canonical();
        else if (t === 'at') data = input;
        else if (t === 'transpose') {
            var ev = this.pe.objectEvaluate(wp);
            if (ev === NONE) return false;
            data = ev;
        } else { data = input; real = true; }
        wp.add(input, thisLevel);
        for (var i = 0; i < this.writers.length; i++) this.writers[i].write(data, output, wp);
        wp.removeLast();
        if (real) wp.last().me.hashCount++;
        return real;
    };

    function Shiftr(spec) {
        if (spec === null || spec === undefined) throw specErr("Shiftr expected a spec of Map type, got 'null'.");
        if (!isMap(spec)) throw specErr('Shiftr expected a spec of Map type, got ' + javaClassName(spec));
        this.root = new ShiftrComposite(ROOT, spec);
    }
    Shiftr.prototype.transform = function (input) {
        var output = new Map();
        var wp = new WalkedPath();
        wp.add(input, new MatchedElement(ROOT));
        this.root.apply(ROOT, input, wp, output, null);
        return output.has(ROOT) ? output.get(ROOT) : null;
    };

    function javaClassName(x) {
        if (typeof x === 'string') return 'String';
        if (typeof x === 'boolean') return 'Boolean';
        if (typeof x === 'number') return 'Integer';
        if (x instanceof JLong) return 'Long';
        if (x instanceof JDouble) return 'Double';
        if (x instanceof JBigInteger) return 'BigInteger';
        if (isObjArr(x)) return 'Object[]';
        if (Array.isArray(x)) return 'ArrayList';
        if (isMap(x)) return 'LinkedHashMap';
        return 'Object';
    }

    /* ================================================================ default */

    function opsParse(key) {
        if (key.indexOf('*') >= 0) {
            if (key !== '*') throw specErr('Defaultr key ' + key + ' is invalid.  * keys can only contain *, and no other characters.');
            return 'STAR';
        }
        if (key.indexOf('|') >= 0) return 'OR';
        return 'LITERAL';
    }
    var OPS_RANK = { LITERAL: 0, OR: 1, STAR: 2 };

    function DKey(rawJsonKey, spec, isArrayKey) {
        this.isArrayKey = isArrayKey;
        this.rawKey = rawJsonKey;
        this.isArrayOutput = false;
        this.orCount = 0;
        this.outputArraySize = -1;
        this.children = null;
        this.literalValue = null;
        if (rawJsonKey.endsWith('[]')) {
            this.isArrayOutput = true;
            this.rawKey = this.rawKey.split('[]').join('');
        }
        this.op = opsParse(this.rawKey);
        if (this.op === 'OR') { this.keyStrings = splitLiteral(this.rawKey, '|'); this.orCount = this.keyStrings.length; }
        else if (this.op === 'LITERAL') this.keyStrings = [this.rawKey];
        else this.keyStrings = [];
        if (isMap(spec)) {
            this.children = dProcessSpec(this.isArrayOutput, spec);
            if (this.isArrayOutput) {
                var self = this;
                this.children.forEach(function (c) {
                    var v = c.getLiteralIntKey();
                    if (v > self.outputArraySize) self.outputArraySize = v;
                });
            }
        } else {
            this.literalValue = spec;
        }
        if (isArrayKey) {   // ArrayKey
            var me = this;
            this.keyInt = -1;
            var toInt = function (s) {
                var n = parseIntJava(s);
                if (n === null) throw JoltError('NumberFormatException', 'For input string: "' + s + '"');
                return n;
            };
            if (this.op === 'OR') this.keyInts = this.keyStrings.map(toInt);
            else if (this.op === 'LITERAL') { this.keyInt = toInt(this.rawKey); this.keyInts = [me.keyInt]; }
            else this.keyInts = [];
        }
    }
    function dProcessSpec(parentIsArray, spec) {
        var r = [];
        spec.forEach(function (sub, key) { r.push(new DKey(key, sub, parentIsArray)); });
        return r;
    }
    DKey.prototype.getLiteralIntKey = function () {
        if (!this.isArrayKey) throw JoltError('UnsupportedOperationException', "Shouldn't be be asking a MapKey for int getLiteralIntKey().");
        return this.keyInt;
    };
    DKey.prototype.createContainer = function () { return this.isArrayOutput ? [] : new Map(); };
    DKey.prototype.applyChildren = function (defaultee) {
        if (defaultee === null || defaultee === undefined) throw transformErr('Defaultee should never be null when passed to the applyChildren method.');
        if (this.children === null) throw JoltError('NullPointerException', 'spec sem filhos');
        if (this.isArrayOutput && isList(defaultee)) {
            for (var i = defaultee.length - 1; i < this.outputArraySize; i++) defaultee.push(null);
        }
        var ordenados = this.children.slice().sort(function (a, b) {
            var d = OPS_RANK[a.op] - OPS_RANK[b.op];
            if (d === 0 && a.op === 'OR') {
                if (a.orCount !== b.orCount) return a.orCount < b.orCount ? -1 : 1;
                return a.rawKey < b.rawKey ? -1 : a.rawKey > b.rawKey ? 1 : 0;
            }
            return d;
        });
        ordenados.forEach(function (c) { c.applyChild(defaultee); });
    };
    DKey.prototype.applyChild = function (container) {
        var self = this;
        if (this.isArrayKey) {
            if (!isList(container)) return;
            var idx;
            if (this.op === 'LITERAL') idx = this.keyInts;
            else if (this.op === 'STAR') { idx = []; for (var i = 0; i < container.length; i++) idx.push(i); }
            else idx = this.keyInts.filter(function (n) { return n < container.length; });
            idx.forEach(function (n) {
                if (n < 0 || n >= container.length) throw JoltError('IndexOutOfBoundsException', 'Index ' + n + ' out of bounds for length ' + container.length);
                var v = container[n];
                if (self.children === null) {
                    if (v === null) container[n] = deepCopy(self.literalValue);
                } else {
                    if (v === null) { v = self.createContainer(); container[n] = v; }
                    self.applyChildren(v);
                }
            });
        } else {
            if (!isMap(container)) return;
            var keys;
            if (this.op === 'LITERAL') keys = this.keyStrings;
            else if (this.op === 'STAR') keys = Array.from(container.keys());
            else {
                // HashSet: ordem de iteração do Java (só altera chaves existentes, então a ordem final não muda)
                var existentes = this.keyStrings.filter(function (k, i, arr) { return container.has(k) && arr.indexOf(k) === i; });
                keys = existentes;
            }
            keys.forEach(function (k) {
                var v = container.has(k) ? container.get(k) : null;
                if (self.children === null) {
                    if (v === null) container.set(k, deepCopy(self.literalValue));
                } else {
                    if (v === null) { v = self.createContainer(); container.set(k, v); }
                    self.applyChildren(v);
                }
            });
        }
    };

    function Defaultr(spec) {
        var m1 = new Map();
        m1.set(ROOT, spec);
        this.mapRoot = dProcessSpec(false, m1)[0];
        var m2 = new Map();
        m2.set(ROOT + '[]', spec);
        try {
            this.arrayRoot = dProcessSpec(false, m2)[0];
        } catch (e) {
            if (e.javaType !== 'NumberFormatException') throw e;
            this.arrayRoot = null;
        }
    }
    Defaultr.prototype.transform = function (input) {
        var hashMapRoot = false;
        if (input === null || input === undefined) { input = new Map(); hashMapRoot = true; }
        if (isList(input)) {
            if (this.arrayRoot === null) throw transformErr('The Spec provided can not handle input that is a top level Json Array.');
            this.arrayRoot.applyChildren(input);
        } else {
            this.mapRoot.applyChildren(input);
        }
        if (hashMapRoot) {
            // new HashMap(): a ordem das chaves é a da tabela de hash do Java
            var chaves = Array.from(input.keys());
            var ordem = hashOrder(chaves, chaves.map(strHash), hashMapCapacity(chaves.length));
            var m = new Map();
            ordem.forEach(function (k) { m.set(k, input.get(k)); });
            input = m;
        }
        return input;
    };

    /* ================================================================ remove */

    function removrParse(key) {
        if (key === '*') return new StarAllPE(key);
        var n = countMatches(key, '*');
        if (n === 1) return new StarSinglePE(key);
        if (n === 2) return new StarDoublePE(key);
        if (n > 2) return new StarRegexPE(key);
        return new LiteralPE(key);
    }
    function removrInt(pe) {
        var n = parseIntJava(pe.rawKey);
        return (n !== null && n >= 0) ? n : null;
    }
    function RemovrComposite(rawKey, spec) {
        this.pe = removrParse(rawKey);
        var all = [];
        spec.forEach(function (rhs, lhs) {
            splitLiteral(lhs, '|').forEach(function (k) {
                if (isMap(rhs)) all.push(new RemovrComposite(k, rhs));
                else if (typeof rhs === 'string' && javaTrim(rhs).length === 0) all.push(new RemovrLeaf(k));
                else throw specErr('Invalid Removr spec RHS. Should be an empty string or Map');
            });
        });
        this.children = all;
    }
    RemovrComposite.prototype.applyToMap = function (m) {
        var self = this;
        if (this.pe.type === 'literal') {
            removrProcess(this.children, m.has(this.pe.rawKey) ? m.get(this.pe.rawKey) : null);
        } else if (this.pe.star) {
            m.forEach(function (v, k) { if (self.pe.stringMatch(k)) removrProcess(self.children, v); });
        }
        return [];
    };
    RemovrComposite.prototype.applyToList = function (l) {
        if (this.pe.type === 'literal') {
            var n = removrInt(this.pe);
            if (n !== null && n < l.length) removrProcess(this.children, l[n]);
        } else if (this.pe.type === 'starAll') {
            var self = this;
            l.forEach(function (e) { removrProcess(self.children, e); });
        }
        return [];
    };
    function removrProcess(children, sub) {
        if (sub === null || sub === undefined) return;
        if (isList(sub)) {
            var set = {};
            children.forEach(function (c) { (c.applyToList(sub) || []).forEach(function (i) { set[i] = true; }); });
            Object.keys(set).map(Number).sort(function (a, b) { return b - a; }).forEach(function (i) { sub.splice(i, 1); });
        } else if (isMap(sub)) {
            var keys = [];
            children.forEach(function (c) { keys = keys.concat(c.applyToMap(sub) || []); });
            keys.forEach(function (k) { sub.delete(k); });
        }
    }
    function RemovrLeaf(rawKey) { this.pe = removrParse(rawKey); }
    RemovrLeaf.prototype.applyToMap = function (m) {
        var out = [], self = this;
        if (this.pe.type === 'literal') { if (m.has(this.pe.rawKey)) out.push(this.pe.rawKey); }
        else if (this.pe.star) m.forEach(function (v, k) { if (self.pe.stringMatch(k)) out.push(k); });
        return out;
    };
    RemovrLeaf.prototype.applyToList = function (l) {
        if (this.pe.type === 'literal') {
            var n = removrInt(this.pe);
            if (n !== null && n < l.length) return [n];
        } else if (this.pe.type === 'starAll') {
            return l.map(function (_, i) { return i; });
        }
        return [];
    };
    function Removr(spec) {
        if (spec === null || spec === undefined) throw specErr("Removr expected a spec of Map type, got 'null'.");
        if (!isMap(spec)) throw specErr('Removr expected a spec of Map type, got ' + javaClassName(spec));
        this.root = new RemovrComposite(ROOT, spec);
    }
    Removr.prototype.transform = function (input) {
        var w = new Map();
        w.set(ROOT, input);
        this.root.applyToMap(w);
        return input;
    };

    /* ================================================================ cardinality */

    function cardParse(key) {
        if (key.indexOf('@') >= 0) return new AtPE(key);
        if (key === '*') return new StarAllPE(key);
        if (key.indexOf('*') >= 0) return countMatches(key, '*') === 1 ? new StarSinglePE(key) : new StarRegexPE(key);
        return new LiteralPE(key);
    }
    function CardComposite(rawKey, spec) {
        this.pe = cardParse(rawKey);
        this.special = null;
        if (this.pe.type === 'at') throw specErr('@ CardinalityTransform key, can not have children.');
        var children = [], vistos = {}, self = this;
        spec.forEach(function (rhs, k) {
            var c = isMap(rhs) ? new CardComposite(k, rhs) : new CardLeaf(k, rhs);
            var canon = c.pe.canonicalForm;
            if (Object.prototype.hasOwnProperty.call(vistos, canon)) throw JoltError('IllegalArgumentException', 'Duplicate canonical CardinalityTransform key found : ' + canon);
            vistos[canon] = true;
            children.push(c);
        });
        if (!children.length) throw specErr('Shift CardinalitySpec format error : CardinalitySpec line with empty {} as value is not valid.');
        var literals = new Map(), computed = [];
        children.forEach(function (c) {
            literals.set(c.pe.rawKey, c);
            if (c.pe.type === 'literal') { /* já incluído */ }
            else if (c.pe.type === 'at') {
                if (c instanceof CardLeaf) self.special = c;
                else throw specErr('@ CardinalityTransform key, can not have children.');
            } else computed.push(c);
        });
        // no Java a ordem só conhece AmpPathElement e StarPathElement (interface): com 2+ chaves computadas dá NullPointerException
        sortComputed(computed, computedComparator({}));
        this.literals = literals;
        this.computed = computed;
    }
    CardComposite.prototype.applyCardinality = function (inputKey, input, wp, parent) {
        var thisLevel = this.pe.match(inputKey, wp);
        if (thisLevel === null) return false;
        wp.add(input, thisLevel);
        if (this.special !== null) input = this.special.applyToParent(inputKey, input, wp, parent);
        this.processInput(input, wp);
        wp.removeLast();
        return true;
    };
    CardComposite.prototype.processInput = function (input, wp) {
        var self = this;
        if (isMap(input)) {
            entrySetHashOrder(input).forEach(function (e) { cardApply(self, e[0], e[1], wp, input); });
        } else if (isList(input)) {
            for (var i = 0; i < input.length; i++) cardApply(this, String(i), input[i], wp, input);
        } else if (input !== null && input !== undefined) {
            var s = jstr(input);
            cardApply(this, s, null, wp, s);
        }
    };
    function cardApply(spec, key, sub, wp, input) {
        var lit = spec.literals.get(key);
        if (lit) lit.applyCardinality(key, sub, wp, input);
        else for (var i = 0; i < spec.computed.length; i++) if (spec.computed[i].applyCardinality(key, sub, wp, input)) break;
    }
    function CardLeaf(rawKey, rhs) {
        this.pe = cardParse(rawKey);
        var s = jstr(rhs);
        if (rhs === null || (s !== 'ONE' && s !== 'MANY')) throw specErr('Invalid Cardinality type :' + s);
        this.rel = s;
    }
    function asMapParent(parent) {
        if (parent === null || parent === undefined) return null;
        if (!isMap(parent)) throw JoltError('ClassCastException', 'class ' + javaClassName(parent) + ' cannot be cast to class java.util.Map');
        return parent;
    }
    CardLeaf.prototype.applyCardinality = function (inputKey, input, wp, parent) {
        var thisLevel = this.pe.match(inputKey, wp);
        if (thisLevel === null) return false;
        this.adjust(inputKey, input, wp, asMapParent(parent), thisLevel);
        return true;
    };
    CardLeaf.prototype.applyToParent = function (inputKey, input, wp, parent) {
        var thisLevel = this.pe.match(inputKey, wp);
        if (thisLevel === null) return null;
        return this.adjust(inputKey, input, wp, asMapParent(parent), thisLevel);
    };
    CardLeaf.prototype.adjust = function (inputKey, input, wp, parent, thisLevel) {
        wp.add(input, thisLevel);
        var ret = null;
        if (parent === null) {
            parent = {
                has: function () { return false; }, get: function () { return null; },
                delete: function () { throw JoltError('NullPointerException', 'parentContainer is null'); },
                set: function () { throw JoltError('NullPointerException', 'parentContainer is null'); }
            };
        }
        if (this.rel === 'MANY') {
            if (isList(input)) ret = input;
            else if (isObjArr(input)) ret = input.slice();
            else if (isMap(input) || typeof input === 'string' || isNumber(input) || typeof input === 'boolean') {
                var um = parent.has(inputKey) ? parent.get(inputKey) : null;
                parent.delete(inputKey);
                ret = [um];
            } else if (input === null || input === undefined) ret = [];
            parent.set(inputKey, ret);
        } else {
            if (isList(input)) {
                if (input.length) ret = input[0];
                parent.set(inputKey, ret);
            } else if (isObjArr(input)) {
                if (!input.length) throw JoltError('ArrayIndexOutOfBoundsException', 'Index 0 out of bounds for length 0');
                ret = input[0];
                parent.set(inputKey, ret);
            }
        }
        wp.removeLast();
        return ret;
    };
    function Cardinality(spec) {
        if (spec === null || spec === undefined) throw specErr("CardinalityTransform expected a spec of Map type, got 'null'.");
        if (!isMap(spec)) throw specErr('CardinalityTransform expected a spec of Map type, got ' + javaClassName(spec));
        this.root = new CardComposite(ROOT, spec);
    }
    Cardinality.prototype.transform = function (input) {
        this.root.applyCardinality(ROOT, input, new WalkedPath(), null);
        return input;
    };

    /* ================================================================ sort */

    function sortJson(x) {
        if (isMap(x)) {
            var keys = Array.from(x.keys()).sort(function (a, b) {
                var at = a.length > 0 && a[0] === '~', bt = b.length > 0 && b[0] === '~';
                if (at && !bt) return -1;
                if (!at && bt) return 1;
                return a < b ? -1 : a > b ? 1 : 0;
            });
            var m = new Map();
            keys.forEach(function (k) { m.set(k, sortJson(x.get(k))); });
            return m;
        }
        if (isList(x)) return x.map(sortJson);
        return x;
    }
    function Sortr() {}
    Sortr.prototype.transform = function (input) { return sortJson(input); };

    /* ================================================================ funções do modify */

    // cada função recebe os argumentos (Object... args) e devolve um valor ou NONE
    function asList(x) { return isObjArr(x) ? x.slice() : x; }

    function baseFunction(applyList, applySingle) {
        return function (args) {
            if (args.length === 0) return NONE;
            if (args.length === 1) {
                var a = args[0];
                if (isList(a)) return a.length ? applyList(a) : NONE;
                if (isObjArr(a)) return a.length ? applyList(asList(a)) : NONE;
                if (a === null || a === undefined) return NONE;
                return applySingle(a);
            }
            return applyList(args.slice());
        };
    }
    function singleFunction(applySingle) {
        return baseFunction(function (list) {
            return list.map(function (o) { var r = applySingle(o); return r === NONE ? o : r; });
        }, applySingle);
    }
    function listFunction(applyList) { return baseFunction(applyList, function () { return NONE; }); }

    var TYPE_CHECK = {
        Integer: function (x) { return typeof x === 'number'; },
        String: function (x) { return typeof x === 'string'; }
    };
    function argDrivenFunction(tipo, applyList, applySingle) {
        return function (args) {
            if (args.length === 1 && isList(args[0])) args = args[0].slice();
            if (args.length >= 2 && TYPE_CHECK[tipo](args[0])) {
                var special = args[0];
                if (args.length === 2) {
                    if (isList(args[1])) return applyList(special, args[1]);
                    return applySingle(special, args[1]);
                }
                return applyList(special, args.slice(1));
            }
            return NONE;
        };
    }
    function argDrivenSingle(tipo, applySingle) {
        return argDrivenFunction(tipo, function (special, input) {
            return input.map(function (o) { var r = applySingle(special, o); return r === NONE ? o : r; });
        }, applySingle);
    }
    function argDrivenList(tipo, applyList) {
        return argDrivenFunction(tipo, applyList, function () { return NONE; });
    }
    function squashFunction(applySingle) {
        return function (args) {
            if (args.length === 0) return NONE;
            if (args.length === 1) {
                var a = args[0];
                if (isList(a)) return a.length ? applySingle(a) : NONE;
                if (isObjArr(a)) return a.length ? applySingle(asList(a)) : NONE;
                if (a === null || a === undefined) return NONE;
                return applySingle(a);
            }
            return applySingle(args.slice());
        };
    }

    function toNumber(arg) {
        if (isNumber(arg)) return arg;
        if (typeof arg === 'string') {
            var i = parseIntJava(arg);
            if (i !== null) return i;
            var l = parseLongJava(arg);
            if (l !== null) return new JLong(l);
            var d = parseDoubleJava(arg);
            if (d !== null) return new JDouble(d);
        }
        return NONE;
    }
    function toInteger(arg) {
        if (isNumber(arg)) return intValue(arg);
        if (typeof arg === 'string') { var n = toNumber(arg); return n === NONE ? NONE : intValue(n); }
        return NONE;
    }
    function toLong(arg) {
        if (isNumber(arg)) return new JLong(longValue(arg));
        if (typeof arg === 'string') { var n = toNumber(arg); return n === NONE ? NONE : new JLong(longValue(n)); }
        return NONE;
    }
    function toDouble(arg) {
        if (isNumber(arg)) return new JDouble(doubleValue(arg));
        if (typeof arg === 'string') { var n = toNumber(arg); return n === NONE ? NONE : new JDouble(doubleValue(n)); }
        return NONE;
    }
    function toBoolean(arg) {
        if (typeof arg === 'boolean') return arg;
        if (typeof arg === 'string') {
            if (arg.toLowerCase() === 'true') return true;
            if (arg.toLowerCase() === 'false') return false;
        }
        return NONE;
    }
    function toStringFn(arg) {
        if (typeof arg === 'string') return arg;
        if (isObjArr(arg)) return '[' + arg.map(jstr).join(', ') + ']';
        return jstr(arg);
    }

    function minMax(args, isMax) {
        if (!args || !args.length) return NONE;
        var cmp = isMax ? function (a, b) { return a > b ? a : b; } : function (a, b) { return a < b ? a : b; };
        var mInt = isMax ? INT_MIN : INT_MAX;
        var mDouble = isMax ? -Number.MAX_VALUE : Number.MAX_VALUE;
        var mLong = isMax ? LONG_MIN : LONG_MAX;
        var achou = false;
        var dmax = function (a, b) {   // Math.max/min de double do Java (NaN contamina)
            if (a !== a || b !== b) return NaN;
            return cmp(a, b);
        };
        args.forEach(function (a) {
            if (typeof a === 'string') { var n = toNumber(a); if (n === NONE) return; a = n; }
            if (typeof a === 'number') { mInt = cmp(mInt, a); achou = true; }
            else if (a instanceof JDouble) { mDouble = dmax(mDouble, a.v); achou = true; }
            else if (a instanceof JLong) { mLong = cmp(mLong, a.v); achou = true; }
        });
        if (!achou) return NONE;
        var dl = longValue(new JDouble(mDouble)), il = BigInt(mInt);
        if (isMax) {
            if (il >= dl && il >= mLong) return mInt;
            if (mLong >= dl) return new JLong(mLong);
            return new JDouble(mDouble);
        }
        if (il <= dl && il <= mLong) return mInt;
        if (mLong <= dl) return new JLong(mLong);
        return new JDouble(mDouble);
    }
    function absFn(arg) {
        if (typeof arg === 'number') return arg === INT_MIN ? arg : Math.abs(arg);
        if (arg instanceof JDouble) return new JDouble(Math.abs(arg.v));
        if (arg instanceof JLong) return new JLong(arg.v < 0n ? -arg.v : arg.v);
        if (typeof arg === 'string') { var n = toNumber(arg); return n === NONE ? NONE : absFn(n); }
        return NONE;
    }
    function divide(args) {
        if (!args || args.length !== 2) return NONE;
        var a = toNumber(args[0]), b = toNumber(args[1]);
        if (a === NONE || b === NONE) return NONE;
        var d = doubleValue(b);
        if (d === 0) return NONE;
        return new JDouble(doubleValue(a) / d);
    }
    // new BigDecimal(double).setScale(scale, HALF_UP).doubleValue()
    function roundHalfUp(d, scale) {
        if (!isFinite(d)) throw JoltError('NumberFormatException', 'Infinite or NaN');
        if (d === 0) return 0;
        dv.setFloat64(0, d);
        var hi = dv.getUint32(0), lo = dv.getUint32(4);
        var neg = hi >>> 31, exp = (hi >>> 20) & 0x7ff;
        var mant = (BigInt(hi & 0xfffff) << 32n) | BigInt(lo);
        if (exp === 0) exp = 1; else mant |= (1n << 52n);
        var e2 = exp - 1075;                // valor = mant * 2^e2
        var N, k;                           // valor = N / 10^k
        if (e2 >= 0) { N = mant << BigInt(e2); k = 0; }
        else { N = mant * (5n ** BigInt(-e2)); k = -e2; }
        var q;
        if (scale >= k) q = N * (10n ** BigInt(scale - k));
        else {
            var div = 10n ** BigInt(k - scale);
            q = N / div;
            if ((N % div) * 2n >= div) q += 1n;
        }
        var s = q.toString();
        var r = Number(s + 'e' + (-scale));
        return neg ? -r : r;
    }
    function sumWith(conv, zero, add) {
        return function (args) {
            var s = zero;
            args.forEach(function (a) { var n = conv(a); if (n !== NONE) s = add(s, n); });
            return s;
        };
    }

    var compararMesmoTipo = function (a, b) {
        if (typeof a === 'string') return a < b ? -1 : a > b ? 1 : 0;
        if (typeof a === 'number') return a - b;
        if (typeof a === 'boolean') return (a === b) ? 0 : (a ? 1 : -1);
        if (a instanceof JLong || a instanceof JBigInteger) return a.v < b.v ? -1 : a.v > b.v ? 1 : 0;
        if (a instanceof JDouble) {     // Double.compare
            var x = a.v, y = b.v;
            if (x < y) return -1;
            if (x > y) return 1;
            dv.setFloat64(0, x !== x ? NaN : x);
            var bx = dv.getBigInt64(0);
            dv.setFloat64(0, y !== y ? NaN : y);
            var by = dv.getBigInt64(0);
            return bx === by ? 0 : (bx < by ? -1 : 1);
        }
        return 0;
    };
    function sortList(list) {
        if (list.length >= 2) {
            var tipo = javaClassName(list[0]);
            var comparavel = { String: 1, Integer: 1, Long: 1, Double: 1, Boolean: 1, BigInteger: 1 };
            for (var i = 0; i < list.length; i++) {
                if (list[i] === null || list[i] === undefined) return NONE;               // NullPointerException
                if (!comparavel[javaClassName(list[i])] || javaClassName(list[i]) !== tipo) return NONE;  // ClassCastException
            }
        }
        return makeObjArr(list.slice().sort(compararMesmoTipo));
    }

    var FUNCTIONS = {
        toLower: singleFunction(function (a) { return typeof a === 'string' ? a.toLowerCase() : NONE; }),
        toUpper: singleFunction(function (a) { return typeof a === 'string' ? a.toUpperCase() : NONE; }),
        concat: listFunction(function (list) {
            return list.map(function (a) { return a === null || a === undefined ? '' : jstr(a); }).join('');
        }),
        join: argDrivenList('String', function (sep, args) {
            var sb = '';
            for (var i = 0; i < args.length; i++) {
                var a = args[i];
                if (a !== null && a !== undefined) {
                    var s = jstr(a);
                    if (s !== '') {
                        sb += s;
                        if (i < args.length - 1) sb += sep;
                    }
                }
            }
            return sb;
        }),
        split: argDrivenSingle('String', function (sep, src) {
            if (src === null || src === undefined || sep === null) return NONE;
            if (typeof src === 'string') return javaSplit(src, sep);
            return NONE;
        }),
        substring: listFunction(function (args) {
            if (args.length !== 3) return NONE;
            if (!(typeof args[0] === 'string' && typeof args[1] === 'number' && typeof args[2] === 'number')) return NONE;
            var s = args[0], a = args[1], b = args[2];
            if (a >= b || a < 0 || b < 1 || b > s.length) return NONE;
            return s.substring(a, b);
        }),
        trim: singleFunction(function (a) { return typeof a === 'string' ? javaTrim(a) : NONE; }),
        leftPad: argDrivenList('String', function (src, args) { return pad(true, src, args); }),
        rightPad: argDrivenList('String', function (src, args) { return pad(false, src, args); }),
        min: baseFunction(function (l) { return minMax(l, false); }, function (a) { return isNumber(a) ? a : NONE; }),
        max: baseFunction(function (l) { return minMax(l, true); }, function (a) { return isNumber(a) ? a : NONE; }),
        abs: singleFunction(absFn),
        avg: listFunction(function (args) {
            var soma = 0, n = 0;
            args.forEach(function (a) { var x = toNumber(a); if (x !== NONE) { soma += doubleValue(x); n++; } });
            return n === 0 ? NONE : new JDouble(soma / n);
        }),
        intSum: listFunction(sumWith(toInteger, 0, function (s, n) { return (s + n) | 0; })),
        doubleSum: listFunction(sumWith(toDouble, new JDouble(0), function (s, n) { return new JDouble(s.v + n.v); })),
        longSum: listFunction(sumWith(toLong, new JLong(0n), function (s, n) { return new JLong(s.v + n.v); })),
        intSubtract: listFunction(function (a) {
            if (a.length !== 2 || typeof a[0] !== 'number' || typeof a[1] !== 'number') return NONE;
            return (a[0] - a[1]) | 0;
        }),
        doubleSubtract: listFunction(function (a) {
            if (a.length !== 2 || !(a[0] instanceof JDouble && a[1] instanceof JDouble)) return NONE;
            return new JDouble(a[0].v - a[1].v);
        }),
        longSubtract: listFunction(function (a) {
            if (a.length !== 2 || !(a[0] instanceof JLong && a[1] instanceof JLong)) return NONE;
            return new JLong(a[0].v - a[1].v);
        }),
        divide: listFunction(divide),
        divideAndRound: argDrivenList('Integer', function (digits, args) {
            var r = divide(args);
            if (r === NONE) return NONE;
            return new JDouble(roundHalfUp(r.v, digits));
        }),
        toInteger: singleFunction(toInteger),
        toDouble: singleFunction(toDouble),
        toLong: singleFunction(toLong),
        toBoolean: singleFunction(toBoolean),
        toString: singleFunction(toStringFn),
        size: function (args) {
            if (args.length === 0) return NONE;
            if (args.length === 1) {
                var a = args[0];
                if (a === null || a === undefined) return NONE;
                if (isList(a)) return a.length;
                if (typeof a === 'string') return a.length;
                if (isMap(a)) return a.size;
                return NONE;
            }
            return args.length;
        },
        squashNulls: squashFunction(function (a) { squashNulls(a); return a; }),
        recursivelySquashNulls: squashFunction(function (a) { recursivelySquashNulls(a); return a; }),
        squashDuplicates: squashFunction(function (a) {
            if (isList(a)) {
                var out = [];
                a.forEach(function (x) { if (!out.some(function (y) { return jequals(x, y); })) out.push(x); });
                return out;
            }
            return a;
        }),
        noop: function () { return NONE; },
        isPresent: function (args) { return args.length === 0 ? NONE : args[0]; },
        notNull: function (args) { return (args.length === 0 || args[0] === null) ? NONE : args[0]; },
        isNull: function (args) { return (args.length === 0 || args[0] !== null) ? NONE : args[0]; },
        firstElement: listFunction(function (l) { return l.length ? l[0] : NONE; }),
        lastElement: listFunction(function (l) { return l.length ? l[l.length - 1] : NONE; }),
        elementAt: argDrivenList('Integer', function (i, args) {
            if (args && args.length > i) {
                if (i < 0) throw JoltError('IndexOutOfBoundsException', 'Index ' + i + ' out of bounds for length ' + args.length);
                return args[i];
            }
            return NONE;
        }),
        toList: baseFunction(function (l) { return l; }, function (a) { return [a]; }),
        sort: baseFunction(sortList, function (a) { return a; })
    };
    function pad(left, src, args) {
        if (src === null || args === null) return NONE;
        if (args.length < 2) {
            if (args.length === 0 || typeof args[0] === 'number') throw JoltError('IndexOutOfBoundsException', 'Index ' + args.length + ' out of bounds for length ' + args.length);
            return NONE;
        }
        if (!(typeof args[0] === 'number' && typeof args[1] === 'string')) return NONE;
        var w = args[0];
        if (w <= 0 || w > 500) return NONE;
        var f = args[1];
        if (f.length !== 1) return NONE;
        if (w <= src.length) return src;
        var p = f.repeat(w - src.length);
        return left ? p + src : src + p;
    }
    function squashNulls(x) {
        if (isList(x)) {
            for (var i = x.length - 1; i >= 0; i--) if (x[i] === null) x.splice(i, 1);
        } else if (isMap(x)) {
            Array.from(x.keys()).forEach(function (k) { if (x.get(k) === null) x.delete(k); });
        }
    }
    function recursivelySquashNulls(x) {
        squashNulls(x);
        if (isList(x)) x.forEach(recursivelySquashNulls);
        else if (isMap(x)) x.forEach(function (v) { recursivelySquashNulls(v); });
    }

    /* ================================================================ modify */

    var OPMODES = {
        '+': { name: 'OVERWRITR' },
        '~': { name: 'DEFAULTR' },
        '_': { name: 'DEFINER' }
    };
    function applicableMap(mode, src, key) {
        if (src === null || key === null) return false;
        if (mode === OPMODES['~']) return !src.has(key) || src.get(key) === null;
        if (mode === OPMODES['_']) return !src.has(key);
        return true;
    }
    function listGet(l, i) {
        if (i < 0 || i >= l.length) throw JoltError('IndexOutOfBoundsException', 'Index ' + i + ' out of bounds for length ' + l.length);
        return l[i];
    }
    function applicableList(mode, src, idx, orig) {
        if (!(src !== null && idx >= 0 && orig >= 0)) return false;
        if (mode === OPMODES['~']) return listGet(src, idx) === null;
        if (mode === OPMODES['_']) return idx >= orig && listGet(src, idx) === null;
        return true;
    }

    // DataType
    function dataType(confArray, confMap, maxIdx) {
        if (confArray > -1) return { kind: 'LIST', max: maxIdx };
        if (confMap > -1) return { kind: 'MAP' };
        return { kind: 'RUNTIME' };
    }
    function dtCompatible(dt, input) {
        if (dt.kind === 'LIST') return input === null || isList(input);
        if (dt.kind === 'MAP') return input === null || isMap(input);
        return input !== null;
    }
    function dtCreate(dt, key, wp, mode) {
        var parent = wp.last().treeRef, orig = wp.last().origSize;
        var idx = parseIntJava(key);
        if (idx === null) idx = -1;
        var novo = function () {
            if (dt.kind === 'LIST') return [];
            if (dt.kind === 'MAP') return new Map();
            throw JoltError('RuntimeException', 'Cannot create for RUNTIME Type');
        };
        var v = null;
        if (isMap(parent) && applicableMap(mode, parent, key)) {
            v = novo();
            parent.set(key, v);
        } else if (isList(parent)) {
            if (orig === NONE) throw JoltError('NullPointerException', 'origSize is null');
            if (applicableList(mode, parent, idx, orig)) {
                v = novo();
                listGet(parent, idx);
                parent[idx] = v;
            }
        }
        return v;
    }
    function dtExpand(dt, list) {
        var orig = list.length;
        while (list.length <= dt.max) list.push(null);
        return orig;
    }

    var MODIFY_ORDER = { array: 1, starRegex: 2, starDouble: 3, starSingle: 4, starAll: 5 };

    function modifierCreate(mode, lhs, rhs) {
        if (isMap(rhs) && rhs.size > 0) return new ModifierComposite(lhs, rhs, mode, mode);
        return new ModifierLeaf(lhs, rhs, mode);
    }
    function modifierInit(self, rawKey, mode) {
        if (rawKey.length === 0) throw JoltError('StringIndexOutOfBoundsException', 'begin 0, end 1, length 0');
        var prefix = rawKey[0];
        var suffix = rawKey.length > 1 ? rawKey[rawKey.length - 1] : null;
        if (OPMODES[prefix]) { self.mode = OPMODES[prefix]; rawKey = rawKey.substring(1); }
        else self.mode = mode;
        if (suffix === '?' && !rawKey.endsWith('\\?')) {
            self.checkValue = true;
            rawKey = rawKey.substring(0, rawKey.length - 1);
        } else self.checkValue = false;
        self.pe = buildMatchable(rawKey);
        var t = self.pe.type;
        if (!self.pe.star && t !== 'literal' && t !== 'array') throw specErr(self.mode.name + ' cannot have ' + peClassName(t) + ' RHS');
    }
    function peClassName(t) {
        return {
            at: 'AtPathElement', amp: 'AmpPathElement', dollar: 'DollarPathElement', hash: 'HashPathElement',
            transpose: 'TransposePathElement'
        }[t] || t;
    }
    function modifierApply(self, inputKey, inOpt, wp, output, ctx) {
        if (output !== null && output !== undefined) throw transformErr('Expected a null output');
        var thisLevel = self.pe.match(inputKey, wp);
        if (thisLevel === null) return false;
        if (!self.checkValue || inOpt !== NONE) self.applyElement(inputKey, inOpt, thisLevel, wp, ctx);
        return true;
    }

    function ModifierComposite(key, spec, mode, builderMode) {
        modifierInit(this, key, mode);
        var self = this;
        var literals = new Map(), computed = [];
        // o TemplatrSpecBuilder usa sempre o modo da operação: um "+" no pai não passa para os filhos
        var children = buildChildren(spec, function (l, r) { return modifierCreate(builderMode, l, r); });
        var maxIdx = -1, confMap = -1, confArr = -1;
        for (var i = 0; i < children.length; i++) {
            var c = children[i], pe = c.pe;
            if (pe.type === 'literal') {
                confMap = i;
                literals.set(pe.rawKey, c);
            } else if (pe.type === 'array') {
                confArr = i;
                if (!pe.isExplicit()) throw specErr(self.mode.name + ' RHS only supports explicit Array path element');
                var ei = pe.explicitIndex();
                if (!c.checkValue) maxIdx = Math.max(maxIdx, ei);
                literals.set(String(ei), c);
            } else {
                if (pe.type !== 'starAll') confMap = i;
                computed.push(c);
            }
            if (confMap > -1 && confArr > -1) {
                throw specErr(self.mode.name + ' RHS cannot mix int array index and string map key, defined spec for ' + key + ' contains: ' + children[confMap].pe.canonicalForm + ' conflicting ' + children[confArr].pe.canonicalForm);
            }
        }
        this.dataType = dataType(confArr, confMap, maxIdx);
        sortComputed(computed, computedComparator(MODIFY_ORDER));
        this.literals = literals;
        this.computed = computed;
        if (!computed.length) this.strategy = Strategy.ALL_LITERALS;
        else if (!literals.size) this.strategy = Strategy.COMPUTED;
        else if (this.mode === OPMODES['_'] && this.dataType.kind === 'LIST') this.strategy = Strategy.CONFLICT;
        else this.strategy = Strategy.ALL_LITERALS_WITH_COMPUTED;
    }
    ModifierComposite.prototype.apply = function (k, o, wp, out, ctx) { return modifierApply(this, k, o, wp, out, ctx); };
    ModifierComposite.prototype.applyElement = function (inputKey, inOpt, thisLevel, wp, ctx) {
        var input = val(inOpt);
        if (!dtCompatible(this.dataType, input)) return;
        if (input === null) {
            input = dtCreate(this.dataType, inputKey, wp, this.mode);
            if (input !== null) inOpt = input;
        }
        if (isList(input)) {
            if (this.dataType.kind === 'LIST') thisLevel = new ArrayMatchedElement(thisLevel.rawKey, dtExpand(this.dataType, input));
            else thisLevel = new ArrayMatchedElement(thisLevel.rawKey, input.length);
        }
        wp.add(input, thisLevel);
        process(this.strategy, this, inOpt, wp, null, ctx);
        wp.removeLast();
    };

    // FunctionArg
    function literalArg(v) { return { eval: function () { return v; } }; }
    function forLiteral(obj, parseArg) {
        if (parseArg && typeof obj === 'string') {
            if (obj.length === 0) return literalArg(null);
            if (obj.length >= 2 && obj[0] === "'" && obj[obj.length - 1] === "'") return literalArg(obj.substring(1, obj.length - 1));
            if (obj === "'") throw JoltError('StringIndexOutOfBoundsException', 'begin 1, end 0, length 1');
            if (obj.toLowerCase() === 'true' || obj.toLowerCase() === 'false') return literalArg(obj.toLowerCase() === 'true');
            var n = toNumber(obj);
            if (n !== NONE) return literalArg(n);
            return literalArg(obj);
        }
        return literalArg(obj);
    }
    function buildReader(path) {
        if (typeof path !== 'string') throw specErr('Invalid spec, RHS should be a String or array of Strings. Value in question : ' + jstr(path));
        return new PathTraversal(isBlank(path) ? ROOT : ROOT + '.' + path, 'simple');
    }
    function constructSingleArg(arg, forFunction) {
        if (arg[0] === '^') {
            var t = buildReader(arg.substring(1));
            return { eval: function (wp, ctx) { return t.read(ctx, wp); } };
        }
        if (arg[0] === '@') {
            var tr = buildReader(arg);
            var pe = tr.elements[tr.elements.length - 1];
            if (!pe || pe.type !== 'transpose') throw specErr('Expected @ path element here');
            return { eval: function (wp) { return pe.objectEvaluate(wp); } };
        }
        return forLiteral(arg, forFunction);
    }
    function parseFunctionArgs(argString) {
        var out = [];
        var p = argString.indexOf('(');
        out.push(argString.substring(0, p));
        argString = argString.substring(p + 1, argString.length - 1);
        var sb = '', brackets = false, quotes = false;
        for (var i = 0; i < argString.length; i++) {
            var c = argString[i];
            if (c === '(') { if (!quotes) brackets = true; sb += c; }
            else if (c === ')') { if (!quotes) brackets = false; sb += c; }
            else if (c === "'") { quotes = !quotes; sb += c; }
            else if (c === ',' && !brackets && !quotes) { out.push(javaTrim(sb)); sb = ''; }
            else sb += c;
        }
        out.push(javaTrim(sb));
        return out;
    }
    function FunctionEvaluator(fn, args) { this.fn = fn; this.args = args; }
    FunctionEvaluator.prototype.evaluate = function (inOpt, wp, ctx) {
        try {
            var fn = this.fn, a = this.args;
            if (!fn) {
                if (!a.length) return NONE;     // ArrayIndexOutOfBoundsException engolida
                return a[0].eval(wp, ctx);
            }
            if (a.length === 1) {
                var v = a[0].eval(wp, ctx);
                return v !== NONE ? fn([v]) : fn([]);
            }
            if (a.length > 1) return fn(a.map(function (x) { return val(x.eval(wp, ctx)); }));
            return inOpt !== NONE ? fn([inOpt]) : fn([]);
        } catch (e) {
            if (e instanceof SyntaxError || e.javaType || e instanceof RangeError || e instanceof TypeError) return NONE;
            throw e;
        }
    };
    function buildFunctionEvaluator(rhs, functions) {
        if (rhs[0] !== '=') return new FunctionEvaluator(null, [constructSingleArg(rhs, false)]);
        var corpo = rhs.substring(1);
        if (rhs.indexOf('(') < 0 && !rhs.endsWith(')')) {
            return new FunctionEvaluator(Object.prototype.hasOwnProperty.call(functions, corpo) ? functions[corpo] : null, []);
        }
        var partes;
        if (corpo.indexOf('(') < 0) throw JoltError('StringIndexOutOfBoundsException', 'begin 0, end -1, length ' + corpo.length);
        partes = parseFunctionArgs(corpo);
        var nome = partes.shift();
        var fn = Object.prototype.hasOwnProperty.call(functions, nome) ? functions[nome] : null;
        return new FunctionEvaluator(fn, partes.map(function (a) { return constructSingleArg(a, true); }));
    }
    function ModifierLeaf(rawKey, rhs, mode) {
        modifierInit(this, rawKey, mode);
        var evs = [];
        if (typeof rhs === 'string') evs.push(buildFunctionEvaluator(rhs, FUNCTIONS));
        else if (isList(rhs) && rhs.length > 0) {
            rhs.forEach(function (r) {
                if (typeof r === 'string') evs.push(buildFunctionEvaluator(r, FUNCTIONS));
                else evs.push(new FunctionEvaluator(null, [literalArg(r)]));
            });
        } else evs.push(new FunctionEvaluator(null, [literalArg(rhs)]));
        this.evaluators = evs;
    }
    ModifierLeaf.prototype.apply = function (k, o, wp, out, ctx) { return modifierApply(this, k, o, wp, out, ctx); };
    ModifierLeaf.prototype.applyElement = function (inputKey, inOpt, thisLevel, wp, ctx) {
        var parent = wp.last().treeRef;
        wp.add(val(inOpt), thisLevel);
        var v = NONE;
        for (var i = 0; i < this.evaluators.length; i++) {
            try {
                v = this.evaluators[i].evaluate(inOpt, wp, ctx);
                if (v !== NONE) break;
            } catch (e) { if (!e.javaType) throw e; }
        }
        if (v !== NONE) setData(parent, thisLevel, v, this.mode);
        wp.removeLast();
    };
    function setData(parent, me, value, mode) {
        if (isMap(parent)) {
            if (applicableMap(mode, parent, me.rawKey)) parent.set(me.rawKey, value);
        } else if (isList(parent) && me instanceof ArrayMatchedElement) {
            var idx = me.getRawIndex();
            if (applicableList(mode, parent, idx, me.origSize)) {
                listGet(parent, idx);
                parent[idx] = value;
            }
        } else {
            throw JoltError('RuntimeException', 'Should not come here!');
        }
    }

    function Modifier(spec, modeChar) {
        var mode = OPMODES[modeChar];
        if (spec === null || spec === undefined) throw specErr(mode.name + " expected a spec of Map type, got 'null'.");
        if (!isMap(spec)) throw specErr(mode.name + ' expected a spec of Map type, got ' + javaClassName(spec));
        this.root = new ModifierComposite(ROOT, spec, mode, mode);
    }
    Modifier.prototype.transform = function (input, context) {
        var ctx = new Map();
        ctx.set(ROOT, context === undefined ? null : context);
        var wp = new WalkedPath();
        wp.add(input, new MatchedElement(ROOT));
        this.root.apply(ROOT, input, wp, null, ctx);
        return input;
    };

    /* ================================================================ Chainr */

    var OPERATIONS = {
        'shift': function (s) { return new Shiftr(s); },
        'default': function (s) { return new Defaultr(s); },
        'remove': function (s) { return new Removr(s); },
        'sort': function () { return new Sortr(); },
        'cardinality': function (s) { return new Cardinality(s); },
        'modify-overwrite-beta': function (s) { return new Modifier(s, '+'); },
        'modify-default-beta': function (s) { return new Modifier(s, '~'); },
        'modify-define-beta': function (s) { return new Modifier(s, '_'); }
    };
    var JAVA_CLASSES = {
        'com.bazaarvoice.jolt.Shiftr': 'shift',
        'com.bazaarvoice.jolt.Defaultr': 'default',
        'com.bazaarvoice.jolt.Removr': 'remove',
        'com.bazaarvoice.jolt.Sortr': 'sort',
        'com.bazaarvoice.jolt.CardinalityTransform': 'cardinality',
        'com.bazaarvoice.jolt.Modifier$Overwritr': 'modify-overwrite-beta',
        'com.bazaarvoice.jolt.Modifier$Defaultr': 'modify-default-beta',
        'com.bazaarvoice.jolt.Modifier$Definr': 'modify-define-beta'
    };

    function withIndex(e, index) {
        e.opIndex = index;
        return e;
    }
    function chainr(spec) {
        if (!isList(spec)) throw specErr('JOLT Chainr expects a JSON array of objects - Malformed spec.');
        if (!spec.length) throw specErr('JOLT Chainr passed an empty JSON array.');
        var passos = spec.map(function (entry, index) {
            var suf = ' at index:' + index + '.';
            if (!isMap(entry)) throw withIndex(specErr('JOLT ChainrEntry expects a JSON map - Malformed spec' + suf), index);
            var op = entry.has('operation') ? entry.get('operation') : null;
            if (op === null) throw withIndex(specErr("JOLT Chainr 'operation' must implement Transform or ContextualTransform" + suf), index);
            if (typeof op !== 'string') throw withIndex(specErr("JOLT Chainr needs a 'operation' of type String" + suf), index);
            if (isBlank(op)) throw withIndex(specErr("JOLT Chainr 'operation' should not be blank" + suf), index);
            var nome = OPERATIONS[op] ? op : JAVA_CLASSES[op];
            if (!nome) throw withIndex(specErr('JOLT Chainr could not find transform class:' + op + suf), index);
            if (nome !== 'sort' && !entry.has('spec')) {
                throw withIndex(specErr('JOLT Chainr - Transform className:' + nomeClasse(nome) + ' requires a spec' + suf), index);
            }
            try {
                return { operation: nome, transform: OPERATIONS[nome](entry.has('spec') ? entry.get('spec') : null) };
            } catch (e) {
                if (!e.javaType) throw e;
                // DefaultChainrInstantiator embrulha qualquer erro de construção
                var w = specErr('JOLT Chainr encountered an exception constructing Transform className:' + nomeClasse(nome).replace('$', '.') + suf);
                w.cause = e;
                throw withIndex(w, index);
            }
        });
        return {
            steps: passos,
            transform: function (input, context, onStep) {
                var atual = input;
                passos.forEach(function (p, i) {
                    try {
                        atual = p.transform.transform(atual, context);
                    } catch (e) {
                        throw withIndex(e, i);
                    }
                    if (onStep) onStep(i, p.operation, atual);
                });
                return atual;
            }
        };
    }
    function nomeClasse(op) {
        for (var k in JAVA_CLASSES) if (JAVA_CLASSES[k] === op) return k;
        return op;
    }

    // transforma textos JSON: devolve { output, text, steps? }
    function transform(specTexto, entradaTexto, opcoes) {
        opcoes = opcoes || {};
        var spec = typeof specTexto === 'string' ? parse(specTexto) : specTexto;
        var input = typeof entradaTexto === 'string' ? parse(entradaTexto) : entradaTexto;
        var c = chainr(spec);
        var passos = opcoes.steps ? [] : null;
        var out = c.transform(input, opcoes.context === undefined ? null : opcoes.context, passos ? function (i, op, atual) {
            passos.push({ index: i, operation: op, output: deepCopy(atual) });
        } : null);
        if (opcoes.sortOutput) out = sortJson(out);
        return { output: out, text: stringify(out, opcoes.indent), steps: passos };
    }

    return {
        version: '0.1.8',
        parse: parse,
        stringify: stringify,
        transform: transform,
        chainr: chainr,
        fromJS: fromJS,
        toJS: toJS,
        sortJson: sortJson,
        functions: Object.keys(FUNCTIONS),
        operations: Object.keys(OPERATIONS),
        JLong: JLong,
        JDouble: JDouble,
        JBigInteger: JBigInteger,
        _internal: { javaSplit: javaSplit, doubleToString: doubleToString, roundHalfUp: roundHalfUp, hashCode: hashCode }
    };
}));
