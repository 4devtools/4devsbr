/*
 * Tela do editor de PDF. O pdf.js desenha as páginas; os objetos ficam num SVG por cima (desenho.js).
 * Nada é gravado no navegador nem enviado: o arquivo vive só na memória da página.
 */
(function () {
    "use strict";
    var F = window.Fer, D = window.PdfDesenho, B = window.PdfBusca, O = window.PdfOcr, X = window.PdfExportar, $ = F.$;
    var pdfjs = null, docs = {}, pags = [], seq = 0, nomeArq = "documento", zoom = 1, ajustar = true;
    var fer = "sel", sel = null, desfaz = [], refaz = [], mudou = false, ocupado = false, atualP = 0;
    var est = { cor: "#d02020", corTexto: "#000000", corMarca: "#ffe600", tam: 14, esp: 2, fonte: "sans" };
    var indices = new Map(), prontos = new Map(); // "doc:página" -> índice de letras (promessa e resultado)
    var ocupadoImg = 0;

    function carregarPdfjs() {
        return pdfjs ? Promise.resolve(pdfjs) : import("./lib/pdf.min.mjs").then(function (m) { m.GlobalWorkerOptions.workerSrc = new URL("lib/pdf.worker.min.mjs", document.baseURI).href; return (pdfjs = m); });
    }
    function espera(t) { $("espera").hidden = !t; $("esperaTxt").textContent = t || ""; ocupado = !!t; }

    // ------------------------------------------------------------ abrir
    async function abrirArquivos(fs, noFim) {
        if (ocupado) return;
        espera("Abrindo…");
        try {
            await carregarPdfjs();
            var antes = pags.length;
            if (antes) marcar();
            for (var i = 0; i < fs.length; i++) {
                var f = fs[i];
                if (/^image\//.test(f.type)) await paginaDeImagem(f);
                else if (await abrirPdf(f) && !antes && !i) nomeArq = f.name.replace(/\.pdf$/i, "");
            }
            if (antes && pags.length === antes) desfaz.pop();
            if (pags.length) {
                var novo = !antes;
                $("inicio").hidden = true; $("editor").hidden = false; document.body.classList.add("editando");
                if (novo) { mudou = false; ajustar = true; medirZoom(); }
                montar();
                if (!novo && noFim !== false) irPara(antes);
                contarBusca();
            }
        } catch (e) { console.error(e); F.toast("Não foi possível abrir o arquivo: " + (e.message || e)); }
        espera("");
    }
    async function abrirPdf(f) {
        var bytes = new Uint8Array(await f.arrayBuffer()), senha = "", pdf = null, erradas = 0;
        while (!pdf) {
            try { pdf = await pdfjs.getDocument({ data: bytes.slice(), password: senha || undefined, isEvalSupported: false, standardFontDataUrl: new URL("lib/standard_fonts/", document.baseURI).href, verbosity: 0 }).promise; }
            catch (e) {
                if (e.name !== "PasswordException") { F.toast("“" + f.name + "” não é um PDF válido ou está danificado."); return false; }
                senha = prompt(erradas++ ? "Senha incorreta. Tente de novo:" : "O arquivo “" + f.name + "” pede senha para abrir:");
                if (senha === null) return false;
            }
        }
        var id = "d" + (++seq);
        docs[id] = { id: id, bytes: bytes, pdf: pdf, senha: senha, num: pdf.numPages, nome: f.name };
        for (var i = 0; i < pdf.numPages; i++) {
            var p = await pdf.getPage(i + 1), v = p.getViewport({ scale: 1 });
            pags.push({ id: ++seq, src: id, idx: i, rot: 0, w: v.width, h: v.height, vt: v.transform, objs: [] });
        }
        return true;
    }
    function novaBranca(w, h) { return { id: ++seq, src: null, idx: 0, rot: 0, w: w, h: h, vt: [1, 0, 0, -1, 0, h], objs: [] }; }
    async function lerImagem(f) { // passa pelo canvas: corrige a orientação da foto e tira os metadados (local, câmera)
        var u = URL.createObjectURL(f);
        try {
            var i = await new Promise(function (ok, erro) { var m = new Image(); m.onload = function () { ok(m); }; m.onerror = function () { erro(new Error("imagem inválida")); }; m.src = u; });
            var w = i.naturalWidth || 600, h = i.naturalHeight || 600, e = Math.min(1, 3000 / Math.max(w, h)), c = document.createElement("canvas");
            c.width = Math.round(w * e); c.height = Math.round(h * e); c.getContext("2d").drawImage(i, 0, 0, c.width, c.height);
            return { src: /jpe?g/.test(f.type) ? c.toDataURL("image/jpeg", 0.92) : c.toDataURL("image/png"), w: c.width, h: c.height };
        } finally { URL.revokeObjectURL(u); }
    }
    async function paginaDeImagem(f) {
        var i = await lerImagem(f), dt = i.w > i.h, W = dt ? 842 : 595, H = dt ? 595 : 842, e = Math.min(W / i.w, H / i.h), p = novaBranca(W, H);
        p.objs.push({ t: "img", fundo: 1, x: (W - i.w * e) / 2, y: (H - i.h * e) / 2, w: i.w * e, h: i.h * e, src: i.src });
        pags.push(p);
    }

    // ------------------------------------------------------------ desfazer
    function foto() { return pags.map(function (p) { return Object.assign({}, p, { objs: p.objs.map(function (o) { return Object.assign({}, o); }) }); }); }
    function marcar(f) { desfaz.push(f || foto()); if (desfaz.length > 80) desfaz.shift(); refaz = []; mudou = true; botoes(); }
    function troca(de, para) { if (!de.length) return; fecharTexto(); para.push(foto()); pags = de.pop(); sel = null; montar(); contarBusca(); }
    function botoes() { $("btnDesfazer").disabled = !desfaz.length; $("btnRefazer").disabled = !refaz.length; var t = temTarja(); $("qualidade").hidden = !(t && algumaImagem()); $("btnBaixar").textContent = t ? "Baixar anonimizado" : "Baixar PDF"; }
    function ixDe(p) { return p.src ? prontos.get(p.src + ":" + p.idx) : null; }
    // páginas com tarja que vão virar imagem (para mostrar a escolha de qualidade)
    function algumaImagem() { return pags.some(function (p) { return p.objs.some(function (o) { return o.t === "tarja"; }) && ($("tudoImg").checked || !p.src || (ixDe(p) && X.motivoImagem(p, ixDe(p)))); }); }
    function temTarja() { return pags.some(function (p) { return p.objs.some(function (o) { return o.t === "tarja"; }); }); }

    // ------------------------------------------------------------ montagem das páginas
    var olho = new IntersectionObserver(function (es) { es.forEach(function (e) { e.target.visivel = e.isIntersecting; if (e.isIntersecting) desenharFolha(e.target); else soltarFolha(e.target); }); }, { root: $("mesa"), rootMargin: "700px 0px" });
    var olhoMini = new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) { olhoMini.unobserve(e.target); desenharMini(e.target); } }); }, { root: $("minis"), rootMargin: "300px" });
    var folhas = new Map();

    function medirZoom() { if (!ajustar || !pags.length) return; var L = Math.max.apply(null, pags.map(function (p) { return p.rot % 180 ? p.h : p.w; })); zoom = Math.max(0.2, Math.min(1.6, ($("mesa").clientWidth - 36) / L)); }
    function montar() {
        var mesa = $("folhas"), usados = new Set();
        pags.forEach(function (p, i) {
            var el = folhas.get(p.id);
            if (!el) {
                el = document.createElement("div"); el.className = "pf";
                el.innerHTML = '<div class="pf-in"><canvas></canvas><svg xmlns="http://www.w3.org/2000/svg"></svg></div>';
                folhas.set(p.id, el); olho.observe(el);
            }
            el.pid = p.id; usados.add(p.id);
            medirFolha(el, p); el.setAttribute("aria-label", "Página " + (i + 1));
            if (mesa.children[i] !== el) mesa.insertBefore(el, mesa.children[i] || null);
            objetos(p);
        });
        folhas.forEach(function (el, id) { if (!usados.has(id)) { soltarFolha(el); olho.unobserve(el); el.remove(); folhas.delete(id); } });
        folhas.forEach(function (el) { if (el.visivel) desenharFolha(el); });
        $("zoomTxt").textContent = Math.round(zoom * 100) + "%";
        minis(); botoes(); painel(); verImagens();
    }
    function medirFolha(el, p) {
        var gira = p.rot % 180, W = p.w * zoom, H = p.h * zoom, inn = el.firstChild;
        el.style.width = (gira ? H : W) + "px"; el.style.height = (gira ? W : H) + "px";
        inn.style.width = W + "px"; inn.style.height = H + "px";
        inn.style.transform = { 0: "", 90: "translateX(" + H + "px) rotate(90deg)", 180: "translate(" + W + "px," + H + "px) rotate(180deg)", 270: "translateY(" + W + "px) rotate(270deg)" }[p.rot];
        inn.lastChild.setAttribute("viewBox", "0 0 " + p.w + " " + p.h);
    }
    function pag(id) { return pags.find(function (p) { return p.id === id; }); }

    // desenha só o conteúdo original numa escala
    async function conteudo(p, c, e, anot) {
        c.width = Math.max(1, Math.round(p.w * e)); c.height = Math.max(1, Math.round(p.h * e));
        var x = c.getContext("2d", { willReadFrequently: false });
        x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height);
        if (!p.src) return null;
        var pg = await docs[p.src].pdf.getPage(p.idx + 1);
        return pg.render({ canvasContext: x, viewport: pg.getViewport({ scale: e }), annotationMode: pdfjs.AnnotationMode.ENABLE, intent: anot || "display" });
    }
    async function desenharFolha(el) {
        var p = pag(el.pid); if (!p) return;
        var dpr = Math.min(window.devicePixelRatio || 1, 2), e = Math.min(zoom * dpr, Math.sqrt(16e6 / (p.w * p.h)));
        if (el.escala === e) return;
        el.escala = e;
        if (el.tarefa) { el.tarefa.cancel(); el.tarefa = null; }
        var c = document.createElement("canvas");
        try {
            var t = await conteudo(p, c, e);
            if (t) { if (el.escala !== e) { t.cancel(); await t.promise; return; } el.tarefa = t; await t.promise; el.tarefa = null; }
            if (el.escala === e) el.firstChild.replaceChild(c, el.firstChild.firstChild);
        } catch (x) { if (x.name !== "RenderingCancelledException") { console.warn(x); } }
    }
    function soltarFolha(el) { el.escala = 0; if (el.tarefa) { el.tarefa.cancel(); el.tarefa = null; } var c = el.firstChild.firstChild; c.width = c.height = 0; }

    function objetos(p) {
        var el = folhas.get(p.id); if (!el) return;
        var h = "", tar = "";
        p.objs.forEach(function (o, i) { var s = D.svg(o, i); if (o.t === "tarja") tar += s; else h += s; });
        h += tar;
        imagensDe(p).forEach(function (r) { var z = 1 / zoom; h += '<g class="aviso-img"><rect x="' + (r.x + z) + '" y="' + (r.y + z) + '" width="' + Math.max(1, r.w - 2 * z) + '" height="' + Math.max(1, r.h - 2 * z) + '" stroke-width="' + 2 * z + '" stroke-dasharray="' + 7 * z + " " + 4 * z + '"/>' + (r.w > 70 * z && r.h > 20 * z ? '<path d="M' + (r.x + z) + " " + (r.y + z) + "h" + 62 * z + "v" + 17 * z + "h" + -62 * z + 'z"/><text x="' + (r.x + 7 * z) + '" y="' + (r.y + 13.5 * z) + '" font-size="' + 11 * z + '">IMAGEM</text>' : "") + "</g>"; });
        if (sel && sel.p === p.id && p.objs[sel.i]) {
            var oo = p.objs[sel.i], b = D.local(oo), m = 2, k = 6 / zoom;
            h += '<g transform="rotate(' + (oo.g || 0) + " " + b.x + " " + b.y + ')"><rect class="sel" x="' + (b.x - m) + '" y="' + (b.y - m) + '" width="' + (b.w + 2 * m) + '" height="' + (b.h + 2 * m) + '" stroke-width="' + 1.5 / zoom + '" stroke-dasharray="' + 5 / zoom + '"/>';
            if (p.objs[sel.i].t !== "tinta") h += '<rect class="alca" data-h="1" x="' + (b.x + b.w + m - k) + '" y="' + (b.y + b.h + m - k) + '" width="' + 2 * k + '" height="' + 2 * k + '" rx="' + 2 / zoom + '"/>';
            h += "</g>";
        }
        el.firstChild.lastChild.innerHTML = h;
    }

    // ------------------------------------------------------------ miniaturas
    // Áreas de imagem da página, no arquivo ou inseridas como página: a busca não lê o que está escrito nelas.
    function imagensDe(p) { var ix = ixDe(p); return (ix ? ix.grandes : []).concat(p.objs.filter(function (o) { return o.fundo; })); }
    async function verImagens() {
        var vez = ++ocupadoImg;
        for (var i = 0; i < pags.length; i++) {
            if (!pags[i].src || ixDe(pags[i])) continue;
            await indiceDe(pags[i]).catch(function (e) { console.warn(e); });
            if (vez !== ocupadoImg) return;
            if (pags[i] && ixDe(pags[i]) && ixDe(pags[i]).grandes.length) objetos(pags[i]);
        }
        var com = [], ja = [], por = { curvas: [], imagem: [], codigo: [] };
        pags.forEach(function (p, i) {
            var ix = ixDe(p), t = !p.src ? (imagensDe(p).length ? "imagem" : "") : ix ? ix.tipo : "";
            if (lidaDe(p)) ja.push(i); else if (t) por[t].push(i); else if (imagensDe(p).length) com.push(i);
            var m = $("minis").children[i]; if (m) m.querySelector("span").textContent = i + 1 + (t ? " ⚠" : imagensDe(p).length ? " 🖼" : "");
        });
        function links(l) { return (l.length === 1 ? "Página " : "Páginas ") + l.slice(0, 20).map(function (i) { return '<button type="button" data-ir="' + i + '">' + (i + 1) + "</button>"; }).join(" ") + (l.length > 20 ? " …" : ""); }
        var a = [], mao = " Use o OCR ou cubra os dados à mão com a <b>Tarja preta</b>.";
        if (por.curvas.length) a.push("<b>⚠ As letras deste PDF são desenhos, não texto.</b> " + links(por.curvas) + ": o programa que gerou o arquivo converteu cada letra em contorno, por isso não dá para buscar nem copiar palavras." + mao);
        if (por.imagem.length) a.push("<b>⚠ Página digitalizada.</b> " + links(por.imagem) + ": é só imagem, e a busca não lê o que está escrito." + mao);
        if (por.codigo.length) a.push("<b>⚠ O texto deste PDF não informa quais são as letras.</b> " + links(por.codigo) + ": a fonte veio sem a tabela de caracteres, e a busca pode não reconhecer as palavras." + mao);
        if (com.length) a.push("<b>⚠ Este PDF tem imagens que não podem ser anonimizadas pela lista.</b> " + links(com) + ": o que está escrito dentro de uma imagem não é encontrado." + mao);
        if (a.length) a.push('<button type="button" class="tb" data-ocr>🔎 Ler com OCR</button> Lê as letras das imagens aqui mesmo, sem enviar o arquivo. Baixa cerca de 3 MB na primeira vez.');
        if (ja.length) a.push("<b>🔎 Lido por OCR.</b> " + links(ja) + ": a busca agora procura também nas imagens. A leitura pode errar ou pular palavras, então confira cada página.");
        $("avisoImg").innerHTML = a.map(function (x) { return "<div>" + x + "</div>"; }).join("");
        $("avisoImg").hidden = !a.length;
        botoes();
    }
    $("avisoImg").addEventListener("click", function (e) { var b = e.target.closest("[data-ir]"); if (b) irPara(+b.dataset.ir); });

    var tMini = {};
    function minis() {
        var cx = $("minis"), ant = {};
        Array.prototype.forEach.call(cx.children, function (e) { ant[e.dataset.id] = e; });
        pags.forEach(function (p, i) {
            var e = ant[p.id];
            if (!e) {
                e = document.createElement("div"); e.className = "mini"; e.dataset.id = p.id; e.draggable = true;
                e.innerHTML = '<button type="button" class="mini-v" data-a="ir"><canvas></canvas><span></span></button><div class="mini-b"><button type="button" data-a="sobe" title="Mover para antes" aria-label="Mover para antes">↑</button><button type="button" data-a="desce" title="Mover para depois" aria-label="Mover para depois">↓</button><button type="button" data-a="gira" title="Girar" aria-label="Girar a página">↻</button><button type="button" data-a="copia" title="Duplicar" aria-label="Duplicar a página">⧉</button><button type="button" data-a="tira" title="Excluir" aria-label="Excluir a página">✕</button></div>';
                olhoMini.observe(e);
            } else delete ant[p.id];
            e.querySelector("span").textContent = i + 1 + (ixDe(p) && ixDe(p).tipo ? " ⚠" : imagensDe(p).length ? " 🖼" : "");
            if (cx.children[i] !== e) cx.insertBefore(e, cx.children[i] || null);
            var ass = p.rot + "|" + JSON.stringify(p.objs.map(function (o) { return o.src ? Object.assign({}, o, { src: o.src.length }) : o; }));
            if (e.ass !== undefined && e.ass !== ass) { clearTimeout(tMini[p.id]); tMini[p.id] = setTimeout(desenharMini, 500, e); }
            e.ass = ass;
        });
        Object.keys(ant).forEach(function (k) { ant[k].remove(); });
        realce();
    }
    async function desenharMini(e) {
        var p = pag(+e.dataset.id); if (!p) return;
        try { var c = await completa(p, 110 / Math.max(p.w, p.h) * (window.devicePixelRatio > 1 ? 2 : 1.4)); c.style.transform = p.rot ? "rotate(" + p.rot + "deg)" : ""; var v = e.querySelector("canvas"); v.replaceWith(c); } catch (x) { console.warn(x); }
    }
    async function completa(p, e, intent) {
        var c = document.createElement("canvas"), t = await conteudo(p, c, e, intent);
        if (t) await t.promise;
        await D.pintar(c.getContext("2d"), p.objs, e);
        return c;
    }
    function realce() { Array.prototype.forEach.call($("minis").children, function (m, i) { m.classList.toggle("on", i === atualP); }); $("pagTxt").textContent = "Página " + (atualP + 1) + " de " + pags.length; }
    function irPara(i, y) { var el = pags[i] && folhas.get(pags[i].id); if (el) $("mesa").scrollTo({ top: el.offsetTop - 14 + (y ? Math.max(0, y * zoom - 120) : 0) }); }
    $("mesa").addEventListener("scroll", function () {
        var m = this.scrollTop + this.clientHeight / 3, i = 0;
        pags.forEach(function (p, k) { var e = folhas.get(p.id); if (e && e.offsetTop <= m) i = k; });
        if (i !== atualP) { atualP = i; realce(); var o = $("minis").children[i]; if (o) o.scrollIntoView({ block: "nearest", inline: "nearest" }); }
    });
    $("minis").addEventListener("click", function (e) {
        var b = e.target.closest("[data-a]"); if (!b) return;
        var i = pags.findIndex(function (p) { return p.id === +b.closest(".mini").dataset.id; }), p = pags[i], a = b.dataset.a;
        if (a === "ir") { irPara(i); return; }
        fecharTexto();
        if ((a === "sobe" && !i) || (a === "desce" && i === pags.length - 1)) return;
        if (a === "tira" && pags.length === 1) { F.toast("O PDF precisa ter pelo menos uma página."); return; }
        marcar(); sel = null;
        if (a === "sobe") pags.splice(i - 1, 0, pags.splice(i, 1)[0]);
        if (a === "desce") pags.splice(i + 1, 0, pags.splice(i, 1)[0]);
        if (a === "gira") p.rot = (p.rot + 90) % 360;
        if (a === "copia") pags.splice(i + 1, 0, Object.assign({}, p, { id: ++seq, objs: p.objs.map(function (o) { return Object.assign({}, o); }) }));
        if (a === "tira") pags.splice(i, 1);
        atualP = Math.min(atualP, pags.length - 1); medirZoom(); montar(); contarBusca();
    });
    var arrasto = null;
    $("minis").addEventListener("dragstart", function (e) { var m = e.target.closest(".mini"); arrasto = m ? +m.dataset.id : null; if (m) { e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", ""); } });
    $("minis").addEventListener("dragover", function (e) { if (arrasto) { e.preventDefault(); } });
    $("minis").addEventListener("drop", function (e) {
        if (!arrasto) return; e.preventDefault();
        var m = e.target.closest(".mini"), de = pags.findIndex(function (p) { return p.id === arrasto; }), pa = m ? pags.findIndex(function (p) { return p.id === +m.dataset.id; }) : pags.length - 1;
        arrasto = null; if (de < 0 || de === pa) return;
        marcar(); sel = null; pags.splice(pa, 0, pags.splice(de, 1)[0]); montar();
    });

    // ------------------------------------------------------------ ferramentas
    var DICAS = { sel: "Clique num objeto para mover, redimensionar ou mudar a cor.", editar: "Clique numa linha de texto do PDF para trocar o que está escrito.", texto: "Clique na página onde o texto começa.", caneta: "Desenhe com o mouse ou com o dedo.", marca: "Arraste sobre o trecho para destacar.", ret: "Arraste para desenhar o retângulo.", cobre: "Arraste para apagar com branco. O conteúdo fica embaixo: para esconder dados, use a tarja.", tarja: "Arraste sobre o que precisa ser escondido. O conteúdo é removido do arquivo baixado." };
    function usar(f) { fecharTexto(); fer = f; if (f !== "sel" && sel) { var p = pag(sel.p); sel = null; if (p) objetos(p); } document.querySelectorAll("[data-fer]").forEach(function (b) { b.setAttribute("aria-pressed", b.dataset.fer === f); }); $("folhas").dataset.f = f; $("dica").textContent = DICAS[f]; painel(); }
    document.querySelectorAll("[data-fer]").forEach(function (b) { b.addEventListener("click", function () { usar(b.dataset.fer); }); });

    function ponto(el, p, ev) {
        var r = el.getBoundingClientRect(), X = (ev.clientX - r.left) / zoom, Y = (ev.clientY - r.top) / zoom;
        return desvirar(p, X, Y);
    }
    function desvirar(p, X, Y) { return p.rot === 90 ? [Y, p.h - X] : p.rot === 180 ? [p.w - X, p.h - Y] : p.rot === 270 ? [p.w - Y, X] : [X, Y]; }
    function emPe(p) { return (360 - p.rot) % 360; } // giro que deixa o objeto em pé para quem olha a página girada
    function objSel() { var p = sel && pag(sel.p); return p ? p.objs[sel.i] : null; }
    function selecionar(p, i) { var a = sel && pag(sel.p); sel = p ? { p: p.id, i: i } : null; if (a) objetos(a); if (p) objetos(p); painel(); }

    $("folhas").addEventListener("pointerdown", function (ev) {
        var el = ev.target.closest(".pf"); if (!el || ev.button || ev.target.closest("textarea") || ocupado) return;
        var p = pag(el.pid), a = ponto(el, p, ev), antes, o;
        if (editando) { fecharTexto(); if (fer !== "sel") { ev.preventDefault(); return; } }
        if (fer === "texto") {
            ev.preventDefault(); marcar();
            var sb = D.giro({ g: emPe(p) }, 0, -est.tam * 0.6);
            p.objs.push({ t: "texto", g: emPe(p), x: a[0] + sb[0], y: a[1] + sb[1], txt: "", tam: est.tam, cor: est.corTexto, fonte: est.fonte, neg: false, ital: false });
            usar("sel"); selecionar(p, p.objs.length - 1); abrirTexto(true); return;
        }
        if (fer === "editar") { ev.preventDefault(); editarLinha(el, p, a); return; }
        if (fer === "sel") {
            var g = ev.target.closest("[data-o]"), h = ev.target.closest("[data-h]");
            if (!g && !h) { if (sel) selecionar(null); return; }
            ev.preventDefault();
            if (g) selecionar(p, +g.dataset.o);
            o = objSel(); antes = foto();
            var ini = JSON.stringify(o), b = D.local(o), moveu = false;
            arrastar(ev, function (e2) {
                var c = ponto(el, p, e2), dx = c[0] - a[0], dy = c[1] - a[1], z = JSON.parse(ini), v;
                if (!moveu && Math.hypot(dx, dy) * zoom < 3) return;
                moveu = true;
                if (h) {
                    v = D.giro({ g: (360 - (o.g || 0)) % 360 }, dx, dy); dx = v[0]; dy = v[1];
                    if (o.t === "texto") o.tam = Math.max(4, Math.min(300, Math.round(z.tam * Math.max(0.1, (b.w + dx) / b.w) * 10) / 10));
                    else if (o.t === "img" && !e2.shiftKey) { var k = Math.max(0.03, Math.max((z.w + dx) / z.w, (z.h + dy) / z.h)); o.w = z.w * k; o.h = z.h * k; }
                    else { o.w = Math.max(3, z.w + dx); o.h = Math.max(3, z.h + dy); }
                } else if (o.t === "tinta") o.pts = z.pts.map(function (q) { return [q[0] + dx, q[1] + dy]; });
                else { o.x = z.x + dx; o.y = z.y + dy; }
                if (o.auto) { delete o.auto; delete o.n; } // "ocr" fica: a página continua virando imagem
                objetos(p);
            }, function () { if (moveu) { marcar(antes); minis(); painel(); } });
            return;
        }
        // ferramentas de arrastar
        ev.preventDefault(); antes = foto();
        if (fer === "caneta") o = { t: "tinta", pts: [a], cor: est.cor, esp: est.esp };
        else o = { t: fer, x: a[0], y: a[1], w: 0, h: 0, cor: fer === "marca" ? est.corMarca : est.cor, esp: est.esp };
        p.objs.push(o);
        arrastar(ev, function (e2) {
            var c = ponto(el, p, e2);
            if (o.t === "tinta") { var u = o.pts[o.pts.length - 1]; if (Math.hypot(c[0] - u[0], c[1] - u[1]) > 0.7) o.pts.push(c); }
            else { o.x = Math.min(a[0], c[0]); o.y = Math.min(a[1], c[1]); o.w = Math.abs(c[0] - a[0]); o.h = Math.abs(c[1] - a[1]); }
            objetos(p);
        }, function (cancelou) {
            if (cancelou || (o.t !== "tinta" && (o.w < 2 || o.h < 2))) p.objs.pop(); else marcar(antes);
            objetos(p); minis(); painel();
        });
    });
    function arrastar(ev, mover, fim) {
        var id = ev.pointerId;
        function m(e) { if (e.pointerId === id) { e.preventDefault(); mover(e); } }
        function f(e) { if (e.pointerId !== id) return; removeEventListener("pointermove", m); removeEventListener("pointerup", f); removeEventListener("pointercancel", f); fim(e.type === "pointercancel"); }
        addEventListener("pointermove", m, { passive: false }); addEventListener("pointerup", f); addEventListener("pointercancel", f);
    }
    $("folhas").addEventListener("dblclick", function () { var o = objSel(); if (fer === "sel" && o && o.t === "texto") abrirTexto(); });

    // ------------------------------------------------------------ texto
    var editando = null;
    function abrirTexto(novo) {
        var p = pag(sel.p), i = sel.i, o = p.objs[i], el = folhas.get(p.id), t = document.createElement("textarea");
        fecharTexto(); marcarTexto = novo ? null : foto();
        editando = { p: p, o: o, t: t, ini: o.txt };
        t.className = "pf-txt"; t.value = o.txt; t.spellcheck = false; t.setAttribute("aria-label", "Texto");
        el.firstChild.appendChild(t);
        t.addEventListener("input", function () { o.txt = t.value; medirTxt(); });
        t.addEventListener("keydown", function (e) { if (e.key === "Escape") { e.preventDefault(); fecharTexto(); } e.stopPropagation(); });
        medirTxt(); objetos(p);
        t.focus({ preventScroll: true }); t.select();
    }
    var marcarTexto = null;
    function medirTxt() {
        if (!editando) return;
        var o = editando.o, t = editando.t, b = D.local(o), g = folhas.get(editando.p.id).querySelector('[data-o="' + editando.p.objs.indexOf(o) + '"]');
        if (g) g.querySelectorAll("text").forEach(function (x) { x.style.visibility = "hidden"; });
        Object.assign(t.style, { transformOrigin: "0 0", transform: o.g ? "rotate(" + o.g + "deg)" : "", left: o.x * zoom + "px", top: o.y * zoom + "px", font: D.cssFonte(o, o.tam * zoom), lineHeight: D.AL, color: o.cor, width: Math.max(b.w + o.tam, o.tam * 5) * zoom + "px", height: (b.h + 2) * zoom + "px" });
    }
    function fecharTexto() {
        if (!editando) return;
        var e = editando; editando = null; e.t.remove();
        if (!e.o.txt.trim() && !e.o.capa) { var i = e.p.objs.indexOf(e.o); if (i >= 0) e.p.objs.splice(i, 1); sel = null; if (!marcarTexto) desfaz.pop(); }
        else if (marcarTexto && e.o.txt !== e.ini) marcar(marcarTexto);
        objetos(e.p); minis(); painel(); botoes();
    }
    async function indiceDe(p) {
        if (!p.src) return null;
        var k = p.src + ":" + p.idx;
        if (!indices.has(k)) indices.set(k, (async function () { var pg = await docs[p.src].pdf.getPage(p.idx + 1), r = await B.letras(pg, pdfjs.OPS), ix = B.indice(r.letras), area = p.w * p.h;
            ix.imgs = r.imgs; ix.curvas = r.curvas; ix.oculto = r.todas.some(function (g) { return g.inv; });
            ix.grandes = r.imgs.filter(function (m) { return m.w * m.h > 0.003 * area; }); // ícones e fios não contam
            ix.semTexto = B.semTexto(r);
            ix.tipo = B.tipoTexto(r, area);
            prontos.set(k, ix); return ix;
        })());
        return indices.get(k);
    }
    function hex(r, g, b) { return "#" + [r, g, b].map(function (v) { return (v < 16 ? "0" : "") + v.toString(16); }).join(""); }
    async function editarLinha(el, p, a) {
        // texto já trocado antes: abre o mesmo objeto
        var ja = p.objs.findIndex(function (o) { if (o.t !== "texto") return false; var b = D.caixa(o); return a[0] >= b.x && a[0] <= b.x + b.w && a[1] >= b.y && a[1] <= b.y + b.h; });
        if (ja >= 0) { usar("sel"); selecionar(p, ja); abrirTexto(); return; }
        espera("Lendo o texto…");
        var ix = await indiceDe(p).catch(function (e) { console.warn(e); return null; }), t = ix && B.trecho(ix, a[0], a[1]);
        espera("");
        if (!t) { F.toast(ix && ix.gs.length ? "Não há texto neste ponto. Clique em cima de uma linha." : "Esta página é uma imagem: não há texto para editar. Use Apagar e Texto."); return; }
        // cores do fundo e da letra, tiradas da própria página
        var e = 3, c = document.createElement("canvas"), tarefa = await conteudo(p, c, e); if (tarefa) await tarefa.promise;
        var px = c.getContext("2d").getImageData(Math.max(0, Math.floor((t.x - 1) * e)), Math.max(0, Math.floor(t.y * e)), Math.max(1, Math.ceil((t.w + 2) * e)), Math.max(1, Math.ceil(t.h * e))).data, cont = new Map(), i;
        for (i = 0; i < px.length; i += 4) { var k = (px[i] << 16) | (px[i + 1] << 8) | px[i + 2]; cont.set(k, (cont.get(k) || 0) + 1); }
        var ord = Array.from(cont).sort(function (x, y) { return y[1] - x[1]; }), fd = ord[0][0], letra = 0, melhor = 0;
        ord.slice(0, 60).forEach(function (x) { var d = Math.abs((x[0] >> 16) - (fd >> 16)) + Math.abs((x[0] >> 8 & 255) - (fd >> 8 & 255)) + Math.abs((x[0] & 255) - (fd & 255)), n = d * Math.sqrt(x[1]); if (n > melhor) { melhor = n; letra = x[0]; } });
        var nf = ((t.f && t.f.name) || "").toLowerCase(), f = t.f || {};
        marcar();
        p.objs.push({ t: "texto", x: t.x, y: t.base - D.SOBE * t.tam, txt: t.txt, tam: Math.round(t.tam * 10) / 10, cor: hex(letra >> 16, letra >> 8 & 255, letra & 255),
            fonte: /courier|mono|consol/.test(nf) || f.isMonospace ? "mono" : /times|serif|georgia|garamond|cambria|roman|palatino|book|nimbusrom/.test(nf) && !/sans/.test(nf) ? "serif" : "sans",
            neg: !!(f.bold || f.black || /bold|black|semib|heavy|-bd/.test(nf)), ital: !!(f.italic || /ital|obliq/.test(nf)),
            capa: { x: t.x - 1, y: t.y, w: t.w + 2, h: t.h, cor: hex(fd >> 16, fd >> 8 & 255, fd & 255) } });
        usar("sel"); selecionar(p, p.objs.length - 1); marcarTexto = null; abrirTexto(true);
    }

    // ------------------------------------------------------------ imagem e assinatura
    function inserirImagem(im, larg) {
        var p = pags[atualP], el = folhas.get(p.id), gira = p.rot % 180, m = $("mesa"), PW = gira ? p.h : p.w, PH = gira ? p.w : p.h, W = Math.min(larg, PW * 0.7), H = W * im.h / im.w;
        if (H > PH * 0.7) { H = PH * 0.7; W = H * im.w / im.h; }
        var meio = Math.max(H / 2 + 10, Math.min(PH - H / 2 - 10, (m.scrollTop + m.clientHeight / 2 - el.offsetTop) / zoom)), c = desvirar(p, PW / 2, meio), g = emPe(p), d = D.giro({ g: g }, W / 2, H / 2);
        marcar(); p.objs.push({ t: "img", g: g, x: c[0] - d[0], y: c[1] - d[1], w: W, h: H, src: im.src });
        usar("sel"); selecionar(p, p.objs.length - 1); minis();
    }
    $("btnImagem").addEventListener("click", function () { $("arqImg").click(); });
    $("arqImg").addEventListener("change", function () { var f = this.files[0]; this.value = ""; if (f) lerImagem(f).then(function (i) { inserirImagem(i, i.w * 0.6); }, function () { F.toast("Não foi possível ler a imagem."); }); });
    var tracos = [];
    $("btnAssinar").addEventListener("click", function () { tracos = []; riscar(); $("dlgAss").showModal(); });
    function riscar() { var c = $("quadroAss"), x = c.getContext("2d"); x.clearRect(0, 0, c.width, c.height); x.lineWidth = 5; x.lineCap = x.lineJoin = "round"; x.strokeStyle = $("corAss").value; tracos.forEach(function (t) { x.beginPath(); t.forEach(function (q, i) { if (!i) x.moveTo(q[0], q[1]); else { var a = t[i - 1]; x.quadraticCurveTo(a[0], a[1], (a[0] + q[0]) / 2, (a[1] + q[1]) / 2); } }); x.lineTo(t[t.length - 1][0] + 0.01, t[t.length - 1][1]); x.stroke(); }); }
    $("quadroAss").addEventListener("pointerdown", function (ev) {
        ev.preventDefault(); var c = this;
        function q(e) { var r = c.getBoundingClientRect(); return [(e.clientX - r.left) * c.width / r.width, (e.clientY - r.top) * c.height / r.height]; }
        var t = [q(ev)]; tracos.push(t); riscar(); arrastar(ev, function (e) { t.push(q(e)); riscar(); }, function () {});
    });
    $("corAss").addEventListener("change", riscar);
    $("limparAss").addEventListener("click", function () { tracos = []; riscar(); });
    $("usarAss").addEventListener("click", function () {
        if (!tracos.length) { $("dlgAss").close(); return; }
        var ps = [].concat.apply([], tracos), x0 = Infinity, y0 = Infinity, x1 = 0, y1 = 0;
        ps.forEach(function (q) { x0 = Math.min(x0, q[0]); y0 = Math.min(y0, q[1]); x1 = Math.max(x1, q[0]); y1 = Math.max(y1, q[1]); });
        x0 = Math.max(0, x0 - 6); y0 = Math.max(0, y0 - 6); var w = Math.min(1000, x1 + 6) - x0, h = Math.min(400, y1 + 6) - y0, c = document.createElement("canvas"); c.width = w; c.height = h;
        c.getContext("2d").drawImage($("quadroAss"), -x0, -y0); $("dlgAss").close(); inserirImagem({ src: c.toDataURL("image/png"), w: w, h: h }, w * 0.22);
    });
    $("cancelarAss").addEventListener("click", function () { $("dlgAss").close(); });

    // ------------------------------------------------------------ propriedades
    function tipoAtual() { var o = objSel(); return o ? o.t : { texto: "texto", caneta: "tinta", ret: "ret", marca: "marca" }[fer] || ""; }
    function painel() {
        var o = objSel(), t = tipoAtual();
        document.querySelectorAll("[data-para]").forEach(function (e) { e.hidden = e.dataset.para.split(" ").indexOf(t) < 0; });
        $("propSel").hidden = !o; $("btnEditarTxt").hidden = !(o && o.t === "texto");
        $("pCor").value = o ? o.cor || "#000000" : t === "texto" ? est.corTexto : t === "marca" ? est.corMarca : est.cor;
        $("pTam").value = o && o.tam ? o.tam : est.tam; $("pEsp").value = o && o.esp ? o.esp : est.esp; $("pFonte").value = o && o.fonte ? o.fonte : est.fonte;
        $("pNeg").setAttribute("aria-pressed", !!(o && o.neg)); $("pIta").setAttribute("aria-pressed", !!(o && o.ital));
        $("pNeg").disabled = $("pIta").disabled = !(o && o.t === "texto");
    }
    var tProp = 0;
    function muda(ch, v, padrao) {
        var o = objSel();
        if (padrao) est[padrao] = v;
        if (!o) return;
        if (!tProp) marcar(); clearTimeout(tProp); tProp = setTimeout(function () { tProp = 0; minis(); }, 700); // arrastar a cor vira um passo só
        o[ch] = v; objetos(pag(sel.p)); medirTxt();
    }
    $("pCor").addEventListener("input", function () { var t = tipoAtual(); muda("cor", this.value, t === "texto" ? "corTexto" : t === "marca" ? "corMarca" : "cor"); });
    $("pTam").addEventListener("input", function () { var v = parseFloat(this.value); if (v >= 4 && v <= 300) muda("tam", v, "tam"); });
    $("pEsp").addEventListener("input", function () { muda("esp", +this.value, "esp"); });
    $("pFonte").addEventListener("change", function () { muda("fonte", this.value, "fonte"); });
    $("pNeg").addEventListener("click", function () { muda("neg", !objSel().neg); painel(); });
    $("pIta").addEventListener("click", function () { muda("ital", !objSel().ital); painel(); });
    $("btnEditarTxt").addEventListener("click", function () { abrirTexto(); });
    function apagar() { var p = sel && pag(sel.p); if (!p) return; fecharTexto(); if (!sel) return; marcar(); p.objs.splice(sel.i, 1); sel = null; objetos(p); minis(); painel(); botoes(); }
    $("btnApagar").addEventListener("click", apagar);
    $("btnDuplicar").addEventListener("click", function () { var p = pag(sel.p), o = JSON.parse(JSON.stringify(objSel())); fecharTexto(); marcar(); delete o.capa; delete o.auto; delete o.n; delete o.fundo; if (o.pts) o.pts = o.pts.map(function (q) { return [q[0] + 12, q[1] + 12]; }); else { o.x += 12; o.y += 12; } p.objs.push(o); selecionar(p, p.objs.length - 1); minis(); });

    // ------------------------------------------------------------ anonimizar
    function valores() { var v = new Set(); return $("valores").value.split(/\n/).map(function (s) { return s.trim(); }).filter(function (s) { var k = s.toLowerCase(); if (!s || v.has(k)) return false; v.add(k); return true; }); }
    // tipos menos comuns: ficam numa janela, e os marcados aparecem no painel como fichas
    function menosComuns() { return Array.prototype.slice.call($("dlgTipos").querySelectorAll("[data-pad]")); }
    function fichas() { $("fichas").innerHTML = menosComuns().filter(function (c) { return c.checked; }).map(function (c) { var n = B.PADROES[c.dataset.pad].nome; return '<button type="button" data-tira="' + c.dataset.pad + '" title="Tirar da busca" aria-label="Tirar ' + n + ' da busca">' + n + ' <span aria-hidden="true">✕</span></button>'; }).join(""); }
    var antesTipos = null; // marcados ao abrir a janela; volta a eles se a pessoa cancelar (botão ou Esc)
    $("btnTipos").addEventListener("click", function () { antesTipos = menosComuns().map(function (c) { return c.checked; }); $("dlgTipos").showModal(); });
    $("usarTipos").addEventListener("click", function () { antesTipos = null; $("dlgTipos").close(); });
    $("cancelarTipos").addEventListener("click", function () { $("dlgTipos").close(); });
    $("dlgTipos").addEventListener("close", function () { if (antesTipos) menosComuns().forEach(function (c, i) { c.checked = antesTipos[i]; }); antesTipos = null; fichas(); });
    $("todosTipos").addEventListener("click", function () { menosComuns().forEach(function (c) { c.checked = true; }); });
    $("nenhumTipo").addEventListener("click", function () { menosComuns().forEach(function (c) { c.checked = false; }); });
    $("fichas").addEventListener("click", function (e) { var b = e.target.closest("[data-tira]"); if (!b) return; menosComuns().forEach(function (c) { if (c.dataset.pad === b.dataset.tira) c.checked = false; }); fichas(); $("btnTipos").focus(); });
    fichas(); // o navegador pode devolver as marcas ao recarregar a página
    function tipos() { return Array.prototype.filter.call(document.querySelectorAll("[data-pad]"), function (c) { return c.checked; }).map(function (c) { return c.dataset.pad; }); }
    // ------------------------------------------------------------ OCR
    var lidas = new Map(); // página -> { ix, giro, area } do que foi lido nas imagens
    function chaveOcr(p) { return (p.src ? p.src + ":" + p.idx : "i" + p.id); }
    function lidaDe(p) { return lidas.get(chaveOcr(p)); }
    function precisaOcr(p) { var ix = ixDe(p); return !lidaDe(p) && (imagensDe(p).length > 0 || !!(ix && ix.tipo)); }
    async function lerPagina(w, p) {
        var ix = ixDe(p), ims = imagensDe(p), area = { x: 0, y: 0, w: p.w, h: p.h };
        if (ix && !ix.tipo) { // página de texto com imagens: lê só o pedaço em que elas estão
            var x0 = Math.min.apply(null, ims.map(function (r) { return r.x; })), y0 = Math.min.apply(null, ims.map(function (r) { return r.y; }));
            area = { x: Math.max(0, x0 - 4), y: Math.max(0, y0 - 4) };
            area.w = Math.min(p.w, Math.max.apply(null, ims.map(function (r) { return r.x + r.w; })) + 4) - area.x; area.h = Math.min(p.h, Math.max.apply(null, ims.map(function (r) { return r.y + r.h; })) + 4) - area.y;
        }
        var e = Math.min(220 / 72, 3600 / Math.max(p.w, p.h)), c = await completa(Object.assign({}, p, { objs: p.objs.filter(function (o) { return o.fundo; }) }), e), d = c;
        if (area.w < p.w || area.h < p.h) {
            d = document.createElement("canvas"); d.width = Math.ceil(area.w * e); d.height = Math.ceil(area.h * e);
            d.getContext("2d").drawImage(c, -area.x * e, -area.y * e); c.width = 0;
        }
        var r = await O.ler(w, d, e, p.rot); r.area = area; d.width = 0;
        lidas.set(chaveOcr(p), r);
    }
    // retângulo do que foi lido -> coordenadas da página, com folga
    function daLeitura(r, q) {
        var pg = { rot: r.giro, w: r.area.w, h: r.area.h }, a = desvirar(pg, q.x - 1, q.y - 1), b = desvirar(pg, q.x + q.w + 1, q.y + q.h + 1);
        return { x: Math.min(a[0], b[0]) + r.area.x, y: Math.min(a[1], b[1]) + r.area.y, w: Math.abs(a[0] - b[0]), h: Math.abs(a[1] - b[1]) };
    }
    // o que foi lido, palavra por palavra, em coordenadas da página (para a camada pesquisável)
    function palavrasDe(p) {
        var r = lidaDe(p); if (!r) return null;
        var pg = { rot: r.giro, w: r.area.w, h: r.area.h }, m = new Map();
        function vai(x, y) { var a = desvirar(pg, x, y); return [a[0] + r.area.x, a[1] + r.area.y]; }
        r.ix.gs.forEach(function (g) { var w = m.get(g.pal); if (!w) m.set(g.pal, w = { t: "", x0: g.x0, y0: g.y0, y1: g.y1, b: g.oy }); w.t += g.u; w.x1 = g.x1; });
        return { giro: r.giro, palavras: Array.from(m.values()).map(function (w) { var c = daLeitura(r, { x: w.x0 + 1, y: w.y0 + 1, w: w.x1 - w.x0 - 2, h: w.y1 - w.y0 - 2 }); return Object.assign(c, { t: w.t, p0: vai(w.x0, Math.min(w.b, w.y1)), p1: vai(w.x1, Math.min(w.b, w.y1)), alt: w.y1 - w.y0 }); }) };
    }
    async function lerImagens() {
        if (ocupado) return;
        fecharTexto();
        var fila = pags.filter(precisaOcr), tot = fila.length, feitas = 0, parou = false, falhas = 0, ws = [], solta, nuc = navigator.hardwareConcurrency || 2;
        if (!tot) { F.toast("Não há imagens para ler."); return; }
        espera("Preparando o leitor… Na primeira vez ele baixa cerca de 3 MB."); $("btnParar").hidden = false;
        var cancelado = new Promise(function (ok) { solta = ok; });
        $("btnParar").onclick = function () { parou = true; solta(); };
        async function trabalhar() {
            var w = await O.leitor(); ws.push(w);
            if (parou) { w.terminate(); return; }
            for (var p; !parou && (p = fila.shift());) {
                espera("Lendo as imagens… " + feitas + " de " + tot + (tot === 1 ? " página" : " páginas"));
                try { await lerPagina(w, p); } catch (e) { if (parou) return; console.warn(e); falhas++; }
                feitas++;
            }
        }
        try {
            var n = Math.min(tot, nuc >= 8 ? 3 : nuc >= 4 ? 2 : 1), t = []; while (n--) t.push(trabalhar());
            await Promise.race([Promise.all(t), cancelado]);
        } catch (e) { console.error(e); parou = true; F.toast("OCR: " + (e.message || e)); }
        ws.forEach(function (w) { w.terminate(); });
        $("btnParar").hidden = true; espera("");
        verImagens();
        if (falhas) F.toast(falhas + (falhas === 1 ? " página não pôde ser lida." : " páginas não puderam ser lidas."));
        if (valores().length || tipos().length) await aplicarTarjas();
        else if (!parou) { F.toast("Leitura pronta. Informe os valores e clique em Aplicar tarjas."); $("valores").focus({ preventScroll: true }); }
    }
    document.addEventListener("click", function (e) { if (e.target.closest("[data-ocr]")) lerImagens(); });

    async function aplicarTarjas() {
        var vs = valores(), tp = tipos(), inteira = $("inteira").checked;
        if (!vs.length && !tp.length) { $("resBusca").innerHTML = '<p class="aviso erro">Digite os valores, um por linha, ou marque um tipo de dado.</p>'; return; }
        if (ocupado) return;
        fecharTexto();
        var antes = foto(), linhas = vs.map(function (v) { return { r: v, f: function (ix) { return B.achar(ix, v, inteira); }, o: function (ix, l) { var a = O.achar(ix, v, inteira); l.ap += a.aprox; return a.l; } }; }).concat(tp.map(function (t) { return { r: "Tipo " + B.PADROES[t].nome, f: function (ix) { return B.acharPadrao(ix, t); }, o: function (ix) { return O.acharPadrao(ix, t); } }; }));
        linhas.forEach(function (l) { l.n = 0; l.ap = 0; l.pg = []; });
        var falhou = [];
        for (var i = 0; i < pags.length; i++) {
            var p = pags[i];
            espera("Procurando… página " + (i + 1) + " de " + pags.length);
            p.objs = p.objs.filter(function (o) { return !o.auto; });
            var ix = null;
            try { ix = await indiceDe(p); } catch (e) { console.warn(e); falhou.push(i + 1); continue; }
            var lido = lidaDe(p);
            if (ix && !ix.semTexto) linhas.forEach(function (l) {
                l.f(ix).forEach(function (hit) {
                    l.n++; if (l.pg.indexOf(i) < 0) l.pg.push(i);
                    B.caixas(ix, hit).forEach(function (r) { if (l.y === undefined) l.y = r.y; if (!p.objs.some(function (o) { return o.auto && r.x >= o.x && r.y >= o.y && r.x + r.w <= o.x + o.w && r.y + r.h <= o.y + o.h; })) p.objs.push({ t: "tarja", x: r.x, y: r.y, w: r.w, h: r.h, auto: 1, n: r.n, v: r.v }); });
                });
            });
            if (lido) linhas.forEach(function (l) {
                l.o(lido.ix, l).forEach(function (hit) {
                    var novas = B.caixas(lido.ix, hit).map(function (q) { var r = daLeitura(lido, q); r.c = q.n; return r; }).filter(function (r) {
                        return !p.objs.some(function (o) { var w = Math.min(r.x + r.w, o.x + o.w) - Math.max(r.x, o.x), h = Math.min(r.y + r.h, o.y + o.h) - Math.max(r.y, o.y); return o.auto && w > 0 && h > 0 && w * h > (o.ocr ? 0.98 : 0.6) * r.w * r.h; });
                    });
                    // já coberto por outro valor: aparece na lista, mas não soma no total
                    if (!novas.length) { if (!l.n) { l.n = l.rep = 1; l.pg.push(i); l.y = daLeitura(lido, B.caixas(lido.ix, hit)[0]).y; } return; }
                    l.n++; if (l.pg.indexOf(i) < 0) l.pg.push(i);
                    // sem "n": apaga também desenho e pontos da imagem. "c" é o número de letras, para os █
                    novas.forEach(function (r) { if (l.y === undefined) l.y = r.y; p.objs.push({ t: "tarja", x: r.x, y: r.y, w: r.w, h: r.h, auto: 1, ocr: 1, c: r.c }); });
                });
            });
        }
        espera("");
        marcar(antes); sel = null; montar();
        var tot = linhas.reduce(function (s, l) { return s + l.n - (l.rep || 0); }, 0);
        $("resBusca").innerHTML = '<p class="aviso ' + (tot ? "ok" : "alerta") + '">' + (tot ? tot + (tot === 1 ? " trecho coberto." : " trechos cobertos.") + " Confira as páginas antes de baixar." : "Nada foi encontrado.") + '</p><ul class="pd-res">' + linhas.map(function (l, k) {
            return '<li class="' + (l.n ? "" : "zero") + '"><span>' + F.esc(l.r) + "</span>" + (l.n ? '<button type="button" data-ir="' + l.pg[0] + '" data-y="' + (l.y || 0) + '">' + l.n + "×, pág. " + l.pg.slice(0, 4).map(function (x) { return x + 1; }).join(", ") + (l.pg.length > 4 ? "…" : "") + "</button>" : "<b>não encontrado</b>") + (l.ap ? "<small>" + l.ap + (l.ap === 1 ? " leitura aproximada" : " leituras aproximadas") + " do OCR</small>" : "") + "</li>";
        }).join("") + "</ul>" + avisoPag(pags.map(function (p, i) { return precisaOcr(p) ? i + 1 : 0; }).filter(Boolean), "com imagens ou letras que a busca não lê. Use o OCR ou cubra à mão.", "alerta") + (pags.some(precisaOcr) ? '<p><button type="button" class="tb" data-ocr>🔎 Ler com OCR e procurar de novo</button></p>' : "") + avisoPag(pags.map(function (p, i) { return lidaDe(p) ? i + 1 : 0; }).filter(Boolean), "com leitura por OCR, que pode errar ou pular palavras. Confira uma a uma.", "alerta") + avisoPag(falhou, "que não pôde ser lida. Confira à mão.", "erro");
    }
    function avisoPag(l, t, c) { return l.length ? '<p class="aviso ' + c + '">' + (l.length === 1 ? "Página " : "Páginas ") + l.slice(0, 15).join(", ") + (l.length > 15 ? "…" : "") + ": " + (l.length === 1 ? "página " : "páginas ") + t + "</p>" : ""; }
    function contarBusca() { $("resBusca").innerHTML = ""; }
    $("btnTarjar").addEventListener("click", aplicarTarjas);
    $("tudoImg").addEventListener("change", botoes);
    $("btnTirarTarjas").addEventListener("click", function () { if (!temTarja()) return; marcar(); sel = null; pags.forEach(function (p) { p.objs = p.objs.filter(function (o) { return o.t !== "tarja"; }); }); montar(); contarBusca(); });
    $("resBusca").addEventListener("click", function (e) { var b = e.target.closest("[data-ir]"); if (b) irPara(+b.dataset.ir, +b.dataset.y); });
    $("btnLista").addEventListener("click", function () { $("arqLista").click(); });
    $("arqLista").addEventListener("change", function () { var f = this.files[0]; this.value = ""; if (f) F.lerTexto(f).then(function (r) { $("valores").value = ($("valores").value.trim() + "\n" + r.texto.replace(/^\ufeff/, "").split(/[\r\n;\t]+/).map(function (s) { return s.trim().replace(/^"|"$/g, ""); }).filter(Boolean).join("\n")).trim(); }); });

    // ------------------------------------------------------------ baixar
    async function camposDe(p) {
        if (!p.src || !p.objs.length) return [];
        var pg = await docs[p.src].pdf.getPage(p.idx + 1), an = await pg.getAnnotations(), v = pg.getViewport({ scale: 1 });
        return an.filter(function (a) { return a.subtype === "Widget"; }).map(function (a) { var r = v.convertToViewportRectangle(a.rect); return { x: Math.min(r[0], r[2]), y: Math.min(r[1], r[3]), w: Math.abs(r[2] - r[0]), h: Math.abs(r[3] - r[1]) }; });
    }
    function abrirPj(b) { return pdfjs.getDocument({ data: b.slice(), isEvalSupported: false, standardFontDataUrl: new URL("lib/standard_fonts/", document.baseURI).href, verbosity: 0 }).promise; }
    // contorno do tamanho de uma letra quase todo debaixo de uma tarja pintada
    function sobrouDesenho(cs, zs) { return cs.some(function (c) { return c.w < 45 && c.h < 45 && zs.some(function (z) { var w = Math.min(c.x + c.w, z.x + z.w) - Math.max(c.x, z.x), h = Math.min(c.y + c.h, z.y + z.h) - Math.max(c.y, z.y); return !z.justa && w > 0 && h > 0 && w * h > 0.6 * c.w * c.h; }); }); }
    // Gera e confere: reabre o arquivo pronto e procura letra debaixo de cada tarja. Página reprovada vira imagem.
    async function anonimizado(copia, passo) {
        var forcar = new Set(), vs = valores(), tp = tipos(), inteira = $("inteira").checked;
        for (var vez = 0; vez < 3; vez++) {
            var r = await X.anonimizar(copia, docs, { pdfjs: pdfjs, abrir: abrirPj, dpi: +$("qualidade").value, desenhaPagina: function (p, e) { return completa(p, e, "print"); }, passo: passo, forcar: forcar, tudoImagem: $("tudoImg").checked, lido: palavrasDe });
            $("esperaTxt").textContent = "Conferindo o arquivo…";
            var d = await abrirPj(r.bytes), ruins = 0, faltam = [];
            if (d.numPages !== copia.length) throw new Error("a conferência encontrou um número errado de páginas");
            for (var i = 0; i < copia.length; i++) {
                var pg = await d.getPage(i + 1), t = await B.letras(pg, pdfjs.OPS), img = r.imagens.has(i);
                var gs = t.letras.filter(function (g) { return g.u.trim() && !/^\u2588+$/.test(g.u); });
                // letras postas no editor sobre a área apagada não contam: são da camada nova
                var zs = X.zonas({ objs: copia[i].objs.filter(function (o) { return o.t === "tarja"; }) });
                if ((await pg.getAnnotations()).length || (img && $("tudoImg").checked && t.todas.length) || (B.marcarZonas(gs, zs), gs.some(function (g) { return g.rem; })) || (!img && sobrouDesenho(t.curvas, zs))) { if (forcar.has(i)) throw new Error("a conferência encontrou texto numa página que virou imagem"); forcar.add(i); ruins++; continue; }
                if (!img && (vs.length || tp.length)) { var ix = B.indice(gs), ixT = B.indice(t.letras.filter(function (g) { return g.u.trim(); })); if (vs.some(function (v) { return B.achar(ix, v, inteira).length; }) || tp.some(function (x) { return B.acharPadrao(ixT, x).length; })) faltam.push(i + 1); }
                pg.cleanup();
            }
            await d.destroy();
            if (ruins) continue;
            if (faltam.length && !confirm("Ainda há valores da sua lista sem tarja " + (faltam.length === 1 ? "na página " : "nas páginas ") + faltam.slice(0, 15).join(", ") + ". Para cobrir, cancele e clique em “Aplicar tarjas”.\n\nBaixar assim mesmo?")) return null;
            return r;
        }
        throw new Error("a conferência encontrou texto debaixo de uma tarja; o arquivo não foi baixado");
    }
    function relatorio(r) {
        var por = {}, txt = { imagem: "a imagem coberta tem um formato que não pode ser alterado por dentro", desenho: "a tarja cobre só parte de um desenho que não dá para separar", pedido: "você pediu todas as páginas em imagem", objeto: "a tarja cobre algo colocado no editor", camada: "o PDF tem camadas ocultas", estrutura: "o conteúdo não pôde ser reescrito com segurança" };
        r.imagens.forEach(function (m, i) { (por[m] = por[m] || []).push(i + 1); });
        var n = pags.length - r.imagens.size;
        $("resBusca").innerHTML = '<p class="aviso ok"><b>Arquivo baixado e conferido.</b> ' + "O que estava coberto foi apagado e trocado por █." + (n === pags.length ? " As páginas continuam as originais." : n ? " " + (n === 1 ? "1 página continua a original." : n + " páginas continuam as originais.") : "") + (pags.some(lidaDe) && !$("tudoImg").checked ? " As páginas lidas por OCR agora podem ser pesquisadas; o texto copiado delas pode ter erros de leitura." : "") + "</p>" + Object.keys(por).map(function (m) { var l = por[m]; return '<p class="aviso">' + (l.length === 1 ? "Página " : "Páginas ") + l.slice(0, 15).join(", ") + (l.length > 15 ? "…" : "") + (l.length === 1 ? " virou imagem" : " viraram imagem") + ": " + txt[m] + ".</p>"; }).join("") +
            avisoPag(pags.map(function (p, i) { return imagensDe(p).length ? i + 1 : 0; }).filter(Boolean), "com imagens. Confira se não há dados dentro delas.", "alerta");
        F.toast("Pronto! O texto coberto foi removido do arquivo.");
    }
    async function baixar() {
        if (ocupado) return;
        fecharTexto();
        var tarja = temTarja(), copia = foto(), bytes, res, passo = function (f) { $("esperaTxt").textContent = (tarja ? "Removendo os dados… " : "Gerando o PDF… ") + Math.round(f * 100) + "%"; };
        espera(tarja ? "Removendo os dados…" : "Gerando o PDF…");
        await new Promise(function (r) { setTimeout(r, 30); });
        try {
            if (tarja) {
                res = await anonimizado(copia, passo);
                if (!res) { espera(""); return; }
                bytes = res.bytes;
            } else {
                for (var k = 0; k < copia.length; k++) copia[k].campos = await camposDe(copia[k]);
                try { bytes = await X.editar(copia, docs, passo); }
                catch (e) {
                    console.warn(e);
                    if (!confirm("Este PDF tem uma estrutura que não pode ser alterada diretamente. Gerar uma cópia com as páginas em imagem, com as suas mudanças?")) { espera(""); return; }
                    bytes = await X.emImagem(copia, 200, function (p, e) { return completa(p, e, "print"); }, passo);
                }
            }
            F.baixar(new Blob([bytes], { type: "application/pdf" }), nomeArq + (tarja ? "-anonimizado.pdf" : "-editado.pdf"));
            mudou = false;
            if (res) relatorio(res); else F.toast("PDF baixado");
        } catch (e) { console.error(e); F.toast("Não foi possível gerar o PDF: " + (e.message || e)); }
        espera("");
    }
    $("btnBaixar").addEventListener("click", baixar);

    // ------------------------------------------------------------ botões gerais
    document.querySelectorAll("[data-abrir]").forEach(function (b) { b.addEventListener("click", function () { $("arquivo").click(); }); b.addEventListener("keydown", function (e) { if (b.tagName !== "BUTTON" && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); $("arquivo").click(); } }); });
    $("arquivo").addEventListener("change", function () { var l = Array.prototype.slice.call(this.files); this.value = ""; if (l.length) abrirArquivos(l); });
    F.soltar(document.querySelector("main"), function (l) { abrirArquivos(l); });
    document.addEventListener("paste", function (e) {
        if (/^(INPUT|TEXTAREA)$/.test(e.target.tagName) || !e.clipboardData) return;
        var f = Array.prototype.find.call(e.clipboardData.files, function (x) { return /^image\/|pdf$/.test(x.type); }); if (!f) return;
        e.preventDefault(); if (pags.length && /^image/.test(f.type)) lerImagem(f).then(function (i) { inserirImagem(i, i.w * 0.6); }); else abrirArquivos([f]);
    });
    $("btnBranca").addEventListener("click", function () { var p = pags[atualP]; marcar(); pags.splice(atualP + 1, 0, novaBranca(p.w, p.h)); montar(); irPara(atualP + 1); });
    $("btnFecharPdf").addEventListener("click", function () {
        if (mudou && !confirm("Fechar o PDF sem baixar as mudanças?")) return;
        fecharTexto(); sel = null; pags = []; montar(); Object.keys(docs).forEach(function (k) { docs[k].pdf.destroy(); }); docs = {}; indices.clear(); prontos.clear(); lidas.clear(); desfaz = []; refaz = []; mudou = false; atualP = 0; $("resBusca").innerHTML = ""; $("valores").value = "";
        $("editor").hidden = true; $("inicio").hidden = false; document.body.classList.remove("editando"); usar("sel");
    });
    $("btnDesfazer").addEventListener("click", function () { troca(desfaz, refaz); }); $("btnRefazer").addEventListener("click", function () { troca(refaz, desfaz); });
    function darZoom(z) { var m = $("mesa"), f = m.scrollTop / Math.max(1, m.scrollHeight); fecharTexto(); zoom = Math.max(0.2, Math.min(4, z)); montar(); m.scrollTop = f * m.scrollHeight; }
    $("zMais").addEventListener("click", function () { ajustar = false; darZoom(zoom * 1.25); }); $("zMenos").addEventListener("click", function () { ajustar = false; darZoom(zoom / 1.25); });
    $("zoomTxt").addEventListener("click", function () { ajustar = true; medirZoom(); darZoom(zoom); });
    var tr = 0; window.addEventListener("resize", function () { clearTimeout(tr); tr = setTimeout(function () { if (pags.length && ajustar && !editando) { var z = zoom; medirZoom(); if (z !== zoom) darZoom(zoom); } }, 200); });
    document.addEventListener("keydown", function (e) {
        if (!pags.length || document.querySelector("dialog[open]") || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
        var k = e.key.toLowerCase(), c = e.ctrlKey || e.metaKey, o = objSel();
        if (c && k === "z") { e.preventDefault(); if (e.shiftKey) troca(refaz, desfaz); else troca(desfaz, refaz); }
        else if (c && k === "y") { e.preventDefault(); troca(refaz, desfaz); }
        else if (e.key === "Escape") { if (fer !== "sel") usar("sel"); else selecionar(null); }
        else if (o && (e.key === "Delete" || e.key === "Backspace")) { e.preventDefault(); apagar(); }
        else if (o && /^arrow/.test(k)) { e.preventDefault(); var d = e.shiftKey ? 10 : 1, dx = k === "arrowleft" ? -d : k === "arrowright" ? d : 0, dy = k === "arrowup" ? -d : k === "arrowdown" ? d : 0; marcar(); delete o.auto; delete o.n; if (o.pts) o.pts = o.pts.map(function (q) { return [q[0] + dx, q[1] + dy]; }); else { o.x += dx; o.y += dy; } objetos(pag(sel.p)); minis(); }
    });
    window.addEventListener("beforeunload", function (e) { if (mudou && pags.length) e.preventDefault(); });
    usar("sel"); botoes();
})();
