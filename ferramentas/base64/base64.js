/*
 * Codificador e decodificador Base64 do 4DevsBR (texto e imagem).
 *
 * Aba Texto: os dois quadros são editáveis. Digitar no quadro de texto
 * codifica; digitar no quadro Base64 decodifica. O último quadro editado é a
 * "fonte" e é dele que o outro é refeito quando uma opção muda.
 *
 * Aba Imagem: imagem -> Base64 (Data URI, CSS, HTML, Markdown...) e
 * Base64 -> imagem (prévia, tipo detectado pelos primeiros bytes, download).
 *
 * Fica salvo no localStorage: "b64-estado" (opções, aba e o texto da aba Texto).
 */
(function () {
    "use strict";

    var ESTADO_KEY = "b64-estado";
    var $ = function (id) { return document.getElementById(id); };

    // ------------------------------------------------------------ Base64

    var ABC = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    var VAL = new Int16Array(128).fill(-1);
    for (var i = 0; i < 64; i++) VAL[ABC.charCodeAt(i)] = i;
    VAL[45] = 62; VAL[95] = 63; // "-" e "_" (URL-safe)

    function codificar(bytes, op) {
        op = op || {};
        var abc = op.url ? ABC.slice(0, 62) + "-_" : ABC;
        var partes = [], bloco = [], n = bytes.length, i = 0;
        for (; i + 2 < n; i += 3) {
            var v = (bytes[i] << 16) | (bytes[i + 1] << 8) | bytes[i + 2];
            bloco.push(abc[v >> 18 & 63], abc[v >> 12 & 63], abc[v >> 6 & 63], abc[v & 63]);
            if (bloco.length >= 8192) { partes.push(bloco.join("")); bloco = []; }
        }
        var resto = n - i;
        if (resto) {
            var w = (bytes[i] << 16) | (resto === 2 ? bytes[i + 1] << 8 : 0);
            bloco.push(abc[w >> 18 & 63], abc[w >> 12 & 63]);
            if (resto === 2) bloco.push(abc[w >> 6 & 63]);
            if (op.pad !== false) bloco.push(resto === 2 ? "=" : "==");
        }
        partes.push(bloco.join(""));
        var s = partes.join("");
        if (op.linha > 0 && s.length > op.linha) {
            var linhas = [];
            for (var p = 0; p < s.length; p += op.linha) linhas.push(s.slice(p, p + op.linha));
            s = linhas.join(op.crlf ? "\r\n" : "\n");
        }
        return s;
    }

    // Aceita espaços e quebras de linha, os dois alfabetos e "=" faltando.
    // Erros: { msg, pos } com a posição no texto original.
    function decodificar(texto) {
        var s = String(texto), ini = 0;
        var m = /^\s*data:([^,;]*)((?:;[^,;]*)*?);base64,/i.exec(s);
        var mime = null;
        if (m) { ini = m[0].length; mime = m[1] || null; }
        var vals = [], posPad = -1, nPad = 0, temPadrao = false, temUrl = false;
        for (var i = ini; i < s.length; i++) {
            var c = s.charCodeAt(i);
            if (c === 32 || c === 9 || c === 10 || c === 13 || c === 12) continue;
            if (c === 61) { // "="
                if (posPad < 0) posPad = i;
                nPad++;
                continue;
            }
            var v = c < 128 ? VAL[c] : -1;
            if (v < 0) throw { msg: "Caractere inválido para Base64: " + descreverChar(s, i), pos: i };
            if (posPad >= 0) throw { msg: "Há dados depois do \"=\" de preenchimento.", pos: posPad };
            if (c === 43 || c === 47) temPadrao = true;
            if (c === 45 || c === 95) temUrl = true;
            vals.push(v);
        }
        if (temPadrao && temUrl) throw { msg: "O texto mistura os alfabetos padrão (+ /) e URL-safe (- _).", pos: -1 };
        var n = vals.length;
        if (n % 4 === 1) throw { msg: "Comprimento inválido: sobra 1 caractere no fim (" + n + " caracteres de Base64). Pode ter faltado copiar um pedaço.", pos: -1 };
        if (nPad > 2 || (nPad && (n + nPad) % 4 !== 0)) throw { msg: "Quantidade errada de \"=\" no fim.", pos: posPad };
        var out = new Uint8Array(Math.floor(n * 3 / 4)), o = 0, k = 0;
        for (; k + 3 < n; k += 4) {
            var x = (vals[k] << 18) | (vals[k + 1] << 12) | (vals[k + 2] << 6) | vals[k + 3];
            out[o++] = x >> 16 & 255; out[o++] = x >> 8 & 255; out[o++] = x & 255;
        }
        if (n - k === 2) { out[o++] = ((vals[k] << 18) | (vals[k + 1] << 12)) >> 16 & 255; }
        else if (n - k === 3) {
            var y = (vals[k] << 18) | (vals[k + 1] << 12) | (vals[k + 2] << 6);
            out[o++] = y >> 16 & 255; out[o++] = y >> 8 & 255;
        }
        return { bytes: out, mime: mime, url: temUrl, semPad: n % 4 !== 0 && !nPad };
    }

    function descreverChar(s, i) {
        var ch = String.fromCodePoint(s.codePointAt(i));
        var cp = ch.codePointAt(0).toString(16).toUpperCase();
        while (cp.length < 4) cp = "0" + cp;
        var lin = s.slice(0, i).split("\n").length, col = i - s.lastIndexOf("\n", i - 1);
        var vis = /\s/.test(ch) || cp < "0020" ? "U+" + cp : "\"" + ch + "\" (U+" + cp + ")";
        return vis + " na linha " + lin + ", coluna " + col + ".";
    }

    // ------------------------------------------------------------ texto <-> bytes

    var CP1252 = { 0x20AC: 0x80, 0x201A: 0x82, 0x0192: 0x83, 0x201E: 0x84, 0x2026: 0x85, 0x2020: 0x86, 0x2021: 0x87,
        0x02C6: 0x88, 0x2030: 0x89, 0x0160: 0x8A, 0x2039: 0x8B, 0x0152: 0x8C, 0x017D: 0x8E, 0x2018: 0x91, 0x2019: 0x92,
        0x201C: 0x93, 0x201D: 0x94, 0x2022: 0x95, 0x2013: 0x96, 0x2014: 0x97, 0x02DC: 0x98, 0x2122: 0x99, 0x0161: 0x9A,
        0x203A: 0x9B, 0x0153: 0x9C, 0x017E: 0x9E, 0x0178: 0x9F, 0x81: 0x81, 0x8D: 0x8D, 0x8F: 0x8F, 0x90: 0x90, 0x9D: 0x9D };

    function textoParaBytes(texto, cod) {
        if (cod === "utf-16le") {
            var u = new Uint8Array(texto.length * 2);
            for (var i = 0; i < texto.length; i++) { var c = texto.charCodeAt(i); u[2 * i] = c & 255; u[2 * i + 1] = c >> 8; }
            return { bytes: u };
        }
        if (cod === "windows-1252") {
            var out = [], faltam = [];
            for (var ch of texto) {
                var cc = ch.codePointAt(0), b;
                if (cc < 0x80 || (cc >= 0xA0 && cc <= 0xFF)) b = cc;
                else if (CP1252[cc] !== undefined) b = CP1252[cc];
                else { b = 0x3F; if (faltam.length < 5 && faltam.indexOf(ch) < 0) faltam.push(ch); }
                out.push(b);
            }
            return { bytes: Uint8Array.from(out), faltam: faltam };
        }
        return { bytes: new TextEncoder().encode(texto) };
    }

    function bytesParaTexto(bytes, cod) {
        if (cod === "utf-8") {
            try { return { texto: new TextDecoder("utf-8", { fatal: true }).decode(bytes), ok: true }; }
            catch (e) { return { texto: new TextDecoder("utf-8").decode(bytes), ok: false }; }
        }
        return { texto: new TextDecoder(cod).decode(bytes), ok: true };
    }

    // Tipo do arquivo pelos primeiros bytes.
    function detectarTipo(b) {
        function em(pos, sig) { for (var i = 0; i < sig.length; i++) if (b[pos + i] !== sig[i]) return false; return b.length >= pos + sig.length; }
        function asc(pos, s) { return em(pos, s.split("").map(function (c) { return c.charCodeAt(0); })); }
        if (em(0, [0x89, 0x50, 0x4E, 0x47])) return { mime: "image/png", ext: "png", nome: "PNG", img: true };
        if (em(0, [0xFF, 0xD8, 0xFF])) return { mime: "image/jpeg", ext: "jpg", nome: "JPEG", img: true };
        if (asc(0, "GIF8")) return { mime: "image/gif", ext: "gif", nome: "GIF", img: true };
        if (asc(0, "RIFF") && asc(8, "WEBP")) return { mime: "image/webp", ext: "webp", nome: "WebP", img: true };
        if (asc(4, "ftyp") && (asc(8, "avif") || asc(8, "avis"))) return { mime: "image/avif", ext: "avif", nome: "AVIF", img: true };
        if (asc(4, "ftyp") && (asc(8, "heic") || asc(8, "heix") || asc(8, "mif1"))) return { mime: "image/heic", ext: "heic", nome: "HEIC", img: true };
        if (asc(0, "BM")) return { mime: "image/bmp", ext: "bmp", nome: "BMP", img: true };
        if (em(0, [0, 0, 1, 0])) return { mime: "image/x-icon", ext: "ico", nome: "ICO", img: true };
        if (em(0, [0x49, 0x49, 0x2A, 0]) || em(0, [0x4D, 0x4D, 0, 0x2A])) return { mime: "image/tiff", ext: "tif", nome: "TIFF", img: true };
        if (asc(0, "%PDF")) return { mime: "application/pdf", ext: "pdf", nome: "PDF" };
        if (em(0, [0x50, 0x4B, 3, 4])) return { mime: "application/zip", ext: "zip", nome: "ZIP (ou DOCX, XLSX, JAR...)" };
        if (em(0, [0x1F, 0x8B])) return { mime: "application/gzip", ext: "gz", nome: "GZIP" };
        if (asc(4, "ftyp")) return { mime: "video/mp4", ext: "mp4", nome: "MP4" };
        if (asc(0, "ID3") || em(0, [0xFF, 0xFB])) return { mime: "audio/mpeg", ext: "mp3", nome: "MP3" };
        if (asc(0, "OggS")) return { mime: "audio/ogg", ext: "ogg", nome: "OGG" };
        if (asc(0, "RIFF") && asc(8, "WAVE")) return { mime: "audio/wav", ext: "wav", nome: "WAV" };
        var ini = new TextDecoder("utf-8").decode(b.subarray(0, 1024)).replace(/^\ufeff/, "").trim();
        if (/^(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*)*(<!DOCTYPE svg[^>]*>\s*)?<svg[\s>]/i.test(ini)) return { mime: "image/svg+xml", ext: "svg", nome: "SVG", img: true };
        return null;
    }

    function tamanho(n) {
        if (n < 1024) return n + (n === 1 ? " byte" : " bytes");
        if (n < 1048576) return (n / 1024).toFixed(1).replace(".", ",") + " KB";
        return (n / 1048576).toFixed(2).replace(".", ",") + " MB";
    }

    function baixar(dados, nome, tipo) {
        var url = URL.createObjectURL(dados instanceof Blob ? dados : new Blob([dados], { type: tipo || "application/octet-stream" }));
        var a = document.createElement("a");
        a.href = url; a.download = nome;
        document.body.appendChild(a); a.click(); document.body.removeChild(a);
        setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
    }

    function copiar(texto, ok, erro) {
        function alt() {
            var t = document.createElement("textarea");
            t.value = texto; t.style.position = "fixed"; t.style.opacity = "0";
            document.body.appendChild(t); t.select();
            try { document.execCommand("copy"); ok(); } catch (e) { erro(); }
            document.body.removeChild(t);
        }
        if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(texto).then(ok, alt);
        else alt();
    }

    function storageGet(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }
    function storageSet(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* cheio */ } }

    // Só no Node (testes): exporta as funções e para aqui.
    if (typeof document === "undefined") {
        module.exports = { codificar: codificar, decodificar: decodificar, textoParaBytes: textoParaBytes, bytesParaTexto: bytesParaTexto, detectarTipo: detectarTipo };
        return;
    }

    // ------------------------------------------------------------ estado

    var salvo = storageGet(ESTADO_KEY) || {};
    var est = {
        aba: salvo.aba === "imagem" ? "imagem" : "texto",
        cod: salvo.cod || "utf-8",
        url: !!salvo.url,
        pad: salvo.pad !== false,
        linha: +salvo.linha || 0,
        formato: salvo.formato || "datauri",
        fonte: salvo.fonte === "b64" ? "b64" : "texto"
    };
    if (location.hash === "#imagem" || location.hash === "#arquivo") est.aba = "imagem";
    if (location.hash === "#texto") est.aba = "texto";

    var txt = $("txtTexto"), b64 = $("txtB64");
    var stTexto = $("stTexto"), stB64 = $("stB64"), avisoBin = $("avisoBin");
    var optCod = $("optCod"), optUrl = $("optUrl"), optPad = $("optPad"), optLinha = $("optLinha");
    var ultimoBin = null;   // bytes decodificados que não são texto (para baixar ou abrir como imagem)
    var PH_TEXTO = txt.placeholder;

    function salvar() {
        var d = { aba: est.aba, cod: est.cod, url: est.url, pad: est.pad, linha: est.linha, formato: est.formato, fonte: est.fonte };
        var fonteTxt = est.fonte === "b64" ? b64.value : txt.value;
        if (fonteTxt.length < 500000) d.valor = fonteTxt;
        storageSet(ESTADO_KEY, d);
    }
    var tSalvar = null;
    function salvarDepois() { clearTimeout(tSalvar); tSalvar = setTimeout(salvar, 400); }

    function setSt(el, msg, cls) { el.textContent = msg; el.className = "b64-st " + (cls || ""); }

    // ------------------------------------------------------------ aba Texto

    function contar(s) {
        var n = 0;
        for (var i = 0; i < s.length; i++) { var c = s.charCodeAt(i); if (c < 0xDC00 || c > 0xDFFF) n++; }
        return n;
    }

    function codificarTexto() {
        var t = txt.value;
        ultimoBin = null; avisoBin.hidden = true;
        txt.placeholder = PH_TEXTO;
        if (!t) { b64.value = ""; setSt(stTexto, ""); setSt(stB64, ""); return; }
        var r = textoParaBytes(t, est.cod);
        b64.value = codificar(r.bytes, { url: est.url, pad: est.pad, linha: est.linha });
        setSt(stTexto, contar(t) + " caracteres · " + tamanho(r.bytes.length) + " em " + nomeCod(est.cod));
        if (r.faltam && r.faltam.length) {
            setSt(stTexto, "Estes caracteres não existem em Windows-1252 e viraram \"?\": " + r.faltam.join(" ") + ". Use UTF-8.", "aviso");
        }
        var sem = b64.value.replace(/\s/g, "").length;
        setSt(stB64, sem + " caracteres de Base64 (" + Math.round(sem / Math.max(1, r.bytes.length) * 100) + "% do original)", "ok");
    }

    function nomeCod(c) { return c === "utf-8" ? "UTF-8" : c === "utf-16le" ? "UTF-16 LE" : "Windows-1252"; }

    function decodificarB64() {
        var s = b64.value;
        ultimoBin = null; avisoBin.hidden = true;
        b64.classList.remove("erro");
        if (!s.trim()) { txt.value = ""; txt.placeholder = PH_TEXTO; setSt(stTexto, ""); setSt(stB64, ""); return; }
        var r;
        try { r = decodificar(s); }
        catch (e) {
            b64.classList.add("erro");
            txt.value = ""; txt.placeholder = PH_TEXTO; setSt(stTexto, "");
            setSt(stB64, e.msg, "erro");
            if (e.pos >= 0 && document.activeElement !== b64) b64.setSelectionRange(e.pos, e.pos + 1);
            return;
        }
        var tipo = detectarTipo(r.bytes);
        var t = bytesParaTexto(r.bytes, est.cod);
        var notas = [];
        if (r.url) notas.push("alfabeto URL-safe");
        if (r.semPad) notas.push("sem \"=\" no fim");
        if (r.mime) notas.push("Data URI " + r.mime);
        setSt(stB64, "Base64 válido · " + tamanho(r.bytes.length) + " decodificados" + (notas.length ? " · " + notas.join(", ") : ""), "ok");
        var binario = (tipo && !/svg/.test(tipo.mime)) || !t.ok || /[\u0000-\u0008\u000e-\u001f]/.test(t.texto.slice(0, 4000));
        if (binario) {
            ultimoBin = { bytes: r.bytes, tipo: tipo };
            var ilegivel = (tipo && !/svg/.test(tipo.mime)) || /[\u0000-\u0008\u000e-\u001f]/.test(t.texto.slice(0, 4000));
            // arquivo binário: não mostra os bytes como texto (viraria lixo)
            txt.value = ilegivel ? "" : t.texto;
            txt.placeholder = ilegivel ? "O Base64 é de " + (tipo ? "um arquivo " + tipo.nome : "um arquivo binário") +
                " (" + tamanho(r.bytes.length) + "), não de um texto. Use os botões abaixo para ver ou baixar." : PH_TEXTO;
            avisoBin.hidden = false;
            var desc = tipo ? "um arquivo " + tipo.nome : "dados binários";
            var dica = "";
            if (!tipo && !t.ok && est.cod === "utf-8" && bytesParaTexto(r.bytes, "windows-1252").texto.indexOf("\ufffd") < 0 && !/[\u0000-\u0008\u000e-\u001f]/.test(bytesParaTexto(r.bytes, "windows-1252").texto)) {
                dica = " Se for um texto de sistema antigo, tente a codificação Windows-1252.";
            }
            $("avisoBinTxt").textContent = "O conteúdo decodificado parece ser " + desc + ", não texto em " + nomeCod(est.cod) + "." + dica;
            var temPrevia = !!(tipo && (tipo.img || tipo.mime === "application/pdf"));
            $("btnBinImagem").hidden = !temPrevia;
            if (temPrevia) $("btnBinImagem").textContent = tipo.img ? "Ver como imagem" : "Ver o PDF";
            setSt(stTexto, ilegivel ? "" : "Alguns bytes não formam texto em " + nomeCod(est.cod) + " e aparecem como \ufffd.", ilegivel ? "" : "aviso");
        } else {
            txt.placeholder = PH_TEXTO;
            txt.value = t.texto;
            setSt(stTexto, contar(t.texto) + " caracteres em " + nomeCod(est.cod));
        }
    }

    function refazer() {
        if (est.fonte === "texto") codificarTexto(); else decodificarB64();
        salvarDepois();
    }

    txt.addEventListener("input", function () { est.fonte = "texto"; codificarTexto(); salvarDepois(); });
    b64.addEventListener("input", function () { est.fonte = "b64"; decodificarB64(); salvarDepois(); });

    optCod.value = est.cod; optUrl.value = est.url ? "url" : "padrao"; optPad.checked = est.pad; optLinha.value = String(est.linha);
    optCod.addEventListener("change", function () { est.cod = optCod.value; refazer(); });
    [optUrl, optPad, optLinha].forEach(function (el) {
        el.addEventListener("change", function () {
            est.url = optUrl.value === "url"; est.pad = optPad.checked; est.linha = +optLinha.value;
            // estas opções só valem para codificar: refaz o Base64 a partir do texto
            if (est.fonte === "texto" || !ultimoBin) { if (txt.value) { est.fonte = "texto"; } refazer(); }
            else if (ultimoBin) {
                b64.value = codificar(ultimoBin.bytes, { url: est.url, pad: est.pad, linha: est.linha });
                salvarDepois();
            }
        });
    });

    $("btnCopiarTexto").addEventListener("click", function () {
        copiar(txt.value, function () { flash("btnCopiarTexto"); }, function () {});
    });
    $("btnCopiarB64").addEventListener("click", function () {
        copiar(b64.value, function () { flash("btnCopiarB64"); }, function () {});
    });
    $("btnLimparTexto").addEventListener("click", function () {
        txt.value = ""; b64.value = ""; est.fonte = "texto"; ultimoBin = null; avisoBin.hidden = true;
        b64.classList.remove("erro");
        setSt(stTexto, ""); setSt(stB64, ""); salvarDepois(); txt.focus();
    });
    $("btnTrocarTexto").addEventListener("click", function () {
        // usa o Base64 como texto a ser codificado (codificar duas vezes) ou o contrário
        var t = txt.value, b = b64.value;
        if (est.fonte === "texto") { b64.value = t; est.fonte = "b64"; decodificarB64(); }
        else { txt.value = b; est.fonte = "texto"; codificarTexto(); }
        salvarDepois();
    });
    $("btnBinBaixar").addEventListener("click", function () {
        if (!ultimoBin) return;
        var tp = ultimoBin.tipo;
        baixar(new Blob([ultimoBin.bytes], { type: tp ? tp.mime : "application/octet-stream" }), "arquivo." + (tp ? tp.ext : "bin"));
    });
    $("btnBinImagem").addEventListener("click", function () {
        $("txtDecImg").value = b64.value;
        mudarAba("imagem");
        mostrarDecodificada();
    });

    function flash(id) {
        var b = $(id), t = b.textContent;
        if (b.dataset.t) return;
        b.dataset.t = t; b.textContent = "Copiado!";
        setTimeout(function () { b.textContent = b.dataset.t; delete b.dataset.t; }, 1200);
    }

    // ------------------------------------------------------------ aba Imagem: imagem -> Base64

    var imgAtual = null; // { nome, tipo, b64, tamanho, w, h }
    var optFormato = $("optFormato"), saidaImg = $("txtImgSaida"), stImg = $("stImg");
    optFormato.value = est.formato;

    function lerImagem(arquivo) {
        if (!arquivo) return;
        if (arquivo.size > 25 * 1048576) { setSt(stImg, "Arquivo grande demais (" + tamanho(arquivo.size) + "). O limite é 25 MB.", "erro"); return; }
        var fr = new FileReader();
        fr.onload = function () {
            var bytes = new Uint8Array(fr.result);
            var tipo = detectarTipo(bytes);
            var mime = (tipo && tipo.mime) || arquivo.type || "application/octet-stream";
            imgAtual = { nome: arquivo.name || ("imagem." + (tipo ? tipo.ext : "png")), mime: mime, b64: codificar(bytes), tamanho: bytes.length, w: 0, h: 0 };
            var prev = $("prevImg"), cartao = $("cartaoArq");
            var ehImagem = /^image\//.test(mime) && mime !== "image/heic" && mime !== "image/tiff";
            imgAtual.img = /^image\//.test(mime);
            $("zonaImg").classList.add("tem");
            if (!ehImagem) {
                prev.removeAttribute("src");
                prev.hidden = true;
                cartao.hidden = false;
                $("cartaoTipo").textContent = (tipo ? tipo.nome : (mime !== "application/octet-stream" ? mime : "Arquivo"));
                $("cartaoNome").textContent = imgAtual.nome;
                infoImagem();
                gerarSaida();
                return;
            }
            prev.hidden = false;
            cartao.hidden = true;
            var url = URL.createObjectURL(new Blob([bytes], { type: mime }));
            prev.onload = function () {
                imgAtual.w = prev.naturalWidth; imgAtual.h = prev.naturalHeight;
                infoImagem();
                URL.revokeObjectURL(url);
            };
            prev.onerror = function () { infoImagem(true); URL.revokeObjectURL(url); };
            prev.src = url;
            infoImagem();
            gerarSaida();
        };
        fr.onerror = function () { setSt(stImg, "Não foi possível ler o arquivo.", "erro"); };
        fr.readAsArrayBuffer(arquivo);
    }

    function infoImagem(semPrevia) {
        if (!imgAtual) return;
        var partes = [imgAtual.nome, imgAtual.mime, tamanho(imgAtual.tamanho)];
        if (imgAtual.w && imgAtual.img) partes.push(imgAtual.w + " × " + imgAtual.h + " px");
        partes.push("Base64: " + tamanho(imgAtual.b64.length));
        $("metaImg").textContent = partes.join(" · ");
        if (semPrevia) setSt(stImg, "O navegador não consegue mostrar este arquivo, mas o Base64 foi gerado.", "aviso");
        else if (imgAtual.b64.length > 1048576) setSt(stImg, "Base64 com " + tamanho(imgAtual.b64.length) + ": Data URIs grandes deixam HTML e CSS pesados. Para imagens grandes, prefira um arquivo separado.", "aviso");
        else setSt(stImg, "Pronto. O Base64 tem cerca de 33% a mais que o arquivo original.", "ok");
        // formatos que só fazem sentido para imagens
        var so = optFormato.querySelectorAll("option[data-img]");
        for (var i = 0; i < so.length; i++) so[i].disabled = !imgAtual.img;
        if (optFormato.selectedOptions[0] && optFormato.selectedOptions[0].disabled) { optFormato.value = "datauri"; gerarSaida(); }
    }

    function gerarSaida() {
        if (!imgAtual) { saidaImg.value = ""; return; }
        var d = "data:" + imgAtual.mime + ";base64," + imgAtual.b64;
        var alt = imgAtual.nome.replace(/\.[^.]+$/, "").replace(/["<>]/g, "");
        var f = optFormato.value, s;
        if (f === "base64") s = imgAtual.b64;
        else if (f === "css") s = "background-image: url(\"" + d + "\");";
        else if (f === "html") {
            if (imgAtual.img) s = "<img src=\"" + d + "\" alt=\"" + alt + "\"" + (imgAtual.w ? " width=\"" + imgAtual.w + "\" height=\"" + imgAtual.h + "\"" : "") + ">";
            else if (imgAtual.mime === "application/pdf") s = "<embed src=\"" + d + "\" type=\"application/pdf\" width=\"100%\" height=\"600\">";
            else s = "<a href=\"" + d + "\" download=\"" + imgAtual.nome.replace(/"/g, "") + "\">" + imgAtual.nome.replace(/[<>&]/g, "") + "</a>";
        }
        else if (f === "markdown") s = (imgAtual.img ? "!" : "") + "[" + alt + "](" + d + ")";
        else if (f === "json") s = JSON.stringify({ nome: imgAtual.nome, tipo: imgAtual.mime, base64: imgAtual.b64 }, null, 2);
        else s = d;
        saidaImg.value = s;
    }

    optFormato.addEventListener("change", function () { est.formato = optFormato.value; gerarSaida(); salvarDepois(); });

    var zona = $("zonaImg"), fileImg = $("fileImg");
    zona.addEventListener("click", function () { fileImg.click(); });
    zona.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); fileImg.click(); } });
    fileImg.addEventListener("change", function () { lerImagem(fileImg.files[0]); fileImg.value = ""; });
    ["dragenter", "dragover"].forEach(function (ev) {
        zona.addEventListener(ev, function (e) { e.preventDefault(); zona.classList.add("soltar"); });
    });
    zona.addEventListener("dragleave", function () { zona.classList.remove("soltar"); });
    zona.addEventListener("drop", function (e) {
        e.preventDefault(); zona.classList.remove("soltar");
        if (e.dataTransfer.files && e.dataTransfer.files[0]) lerImagem(e.dataTransfer.files[0]);
    });

    // colar uma imagem (Ctrl+V) em qualquer lugar da página
    document.addEventListener("paste", function (e) {
        var itens = e.clipboardData && e.clipboardData.items;
        if (!itens) return;
        for (var i = 0; i < itens.length; i++) {
            if (itens[i].kind === "file") {
                e.preventDefault();
                mudarAba("imagem");
                lerImagem(itens[i].getAsFile());
                return;
            }
        }
    });

    $("btnCopiarImg").addEventListener("click", function () {
        if (!saidaImg.value) return;
        copiar(saidaImg.value, function () { flash("btnCopiarImg"); }, function () {});
    });
    $("btnBaixarImgTxt").addEventListener("click", function () {
        if (!imgAtual) return;
        baixar(new Blob([saidaImg.value], { type: "text/plain" }), imgAtual.nome.replace(/\.[^.]+$/, "") + ".base64.txt");
    });

    // ------------------------------------------------------------ aba Imagem: Base64 -> imagem

    var decAtual = null, decUrl = null, txtDec = $("txtDecImg"), stDec = $("stDec");

    function mostrarDecodificada() {
        var s = txtDec.value;
        decAtual = null;
        $("baixarDec").hidden = true;
        $("prevDec").hidden = true;
        $("pdfDec").hidden = true; $("pdfDec").removeAttribute("src");
        $("zonaDec").classList.remove("tem");
        $("metaDec").textContent = "";
        if (decUrl) { URL.revokeObjectURL(decUrl); decUrl = null; }
        if (!s.trim()) { setSt(stDec, ""); return; }
        var r;
        try { r = decodificar(s); }
        catch (e) { setSt(stDec, e.msg, "erro"); return; }
        if (!r.bytes.length) { setSt(stDec, "Nada para decodificar.", "aviso"); return; }
        var tipo = detectarTipo(r.bytes);
        var mime = (tipo && tipo.mime) || r.mime || "application/octet-stream";
        decAtual = { bytes: r.bytes, mime: mime, ext: tipo ? tipo.ext : (r.mime && r.mime.split("/")[1]) || "bin" };
        $("baixarDec").hidden = false;
        $("metaDec").textContent = (tipo ? tipo.nome : (r.mime || "tipo desconhecido")) + " · " + tamanho(r.bytes.length);
        if (mime === "application/pdf") {
            decUrl = URL.createObjectURL(new Blob([r.bytes], { type: mime }));
            var fr = $("pdfDec");
            fr.src = decUrl;
            fr.hidden = false;
            $("zonaDec").classList.add("tem");
            setSt(stDec, "PDF decodificado. Se a prévia não aparecer no seu navegador, use Baixar arquivo.", "ok");
            return;
        }
        if (!(tipo && tipo.img) && !(r.mime && /^image\//.test(r.mime))) {
            setSt(stDec, tipo || r.mime ? "Arquivo " + (tipo ? tipo.nome : r.mime) + " decodificado. Este tipo não tem prévia: use Baixar arquivo." :
                "Tipo de arquivo não reconhecido pelos primeiros bytes. Você ainda pode baixar o arquivo e abri-lo no programa certo.", tipo || r.mime ? "ok" : "aviso");
            return;
        }
        decUrl = URL.createObjectURL(new Blob([r.bytes], { type: mime }));
        var img = $("prevDec");
        img.onload = function () {
            img.hidden = false;
            $("zonaDec").classList.add("tem");
            $("metaDec").textContent = (tipo ? tipo.nome : mime) + " · " + img.naturalWidth + " × " + img.naturalHeight + " px · " + tamanho(r.bytes.length);
            setSt(stDec, "Imagem decodificada.", "ok");
        };
        img.onerror = function () {
            setSt(stDec, "Os dados parecem ser " + (tipo ? tipo.nome : "uma imagem") + ", mas o navegador não conseguiu mostrá-la (arquivo incompleto ou formato sem suporte). Você ainda pode baixar.", "aviso");
        };
        img.src = decUrl;
    }

    var tDec = null;
    txtDec.addEventListener("input", function () { clearTimeout(tDec); tDec = setTimeout(mostrarDecodificada, 150); });
    $("baixarDec").addEventListener("click", function () {
        if (decAtual) baixar(new Blob([decAtual.bytes], { type: decAtual.mime }), (/^image\//.test(decAtual.mime) ? "imagem." : "arquivo.") + decAtual.ext);
    });
    $("btnLimparDec").addEventListener("click", function () { txtDec.value = ""; mostrarDecodificada(); txtDec.focus(); });
    $("btnLimparImg").addEventListener("click", function () {
        imgAtual = null; saidaImg.value = ""; $("prevImg").removeAttribute("src"); $("cartaoArq").hidden = true;
        $("zonaImg").classList.remove("tem"); $("metaImg").textContent = ""; setSt(stImg, "");
    });

    // ------------------------------------------------------------ abas

    function mudarAba(a) {
        est.aba = a;
        var bs = document.querySelectorAll(".b64-abas button");
        for (var i = 0; i < bs.length; i++) bs[i].setAttribute("aria-selected", bs[i].getAttribute("data-aba") === a ? "true" : "false");
        $("abaTexto").hidden = a !== "texto";
        $("abaImagem").hidden = a !== "imagem";
        if (history.replaceState) history.replaceState(null, "", "#" + a);
        salvarDepois();
    }
    document.querySelector(".b64-abas").addEventListener("click", function (e) {
        var b = e.target.closest("button[data-aba]");
        if (b) mudarAba(b.getAttribute("data-aba"));
    });

    // ------------------------------------------------------------ início

    if (typeof salvo.valor === "string" && salvo.valor) {
        if (est.fonte === "b64") { b64.value = salvo.valor; decodificarB64(); }
        else { txt.value = salvo.valor; codificarTexto(); }
    }
    mudarAba(est.aba);
})();
