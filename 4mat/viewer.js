/*
 * Visualizador de JSON em árvore – 4DevsBR
 * Tudo roda no navegador: nenhum dado é enviado para servidor.
 */
(function () {
    'use strict';

    var LIMITE_EXPANDIR = 5000; // nós abertos de uma vez em "Expandir tudo"
    var LIMITE_ACHADOS = 500;   // resultados destacados na busca

    var $ = function (id) { return document.getElementById(id); };
    var entrada = $('entrada');
    var arvore = $('arvore');
    var status = $('status');
    var caminhoEl = $('caminho');

    var dados;            // JSON interpretado
    var temDados = false;
    var abrirForcado = null; // conjunto de caminhos a abrir (busca)
    var achados = null;      // conjunto de caminhos encontrados (busca)
    var contadorAbertos = 0;

    var EXEMPLO = {
        pedido: 1042,
        data: '2026-11-28T14:32:00Z',
        pago: true,
        cupom: null,
        cliente: { nome: 'Ana Souza', email: 'ana@exemplo.com', vip: false },
        entrega: { cep: '01310-100', cidade: 'São Paulo', uf: 'SP', prazoDias: 3 },
        itens: [
            { sku: 'TEC-001', descricao: 'Teclado mecânico', qtd: 1, preco: 349.9 },
            { sku: 'MOU-017', descricao: 'Mouse sem fio', qtd: 2, preco: 89.5 }
        ],
        tags: ['promo', 'frete-gratis']
    };

    /* ---------- utilidades ---------- */

    function tipo(v) {
        if (v === null) return 'null';
        if (Array.isArray(v)) return 'array';
        return typeof v;
    }

    function segmento(chave) {
        if (typeof chave === 'number') return '[' + chave + ']';
        return /^[A-Za-z_$][\w$]*$/.test(chave) ? '.' + chave : '[' + JSON.stringify(chave) + ']';
    }

    function setStatus(msg, classe) {
        status.textContent = msg;
        status.className = 'status' + (classe ? ' ' + classe : '');
    }

    function el(tag, classe, texto) {
        var e = document.createElement(tag);
        if (classe) e.className = classe;
        if (texto !== undefined) e.textContent = texto;
        return e;
    }

    /*
     * Percorre o texto seguindo a gramática do JSON e devolve onde está o primeiro erro.
     * (Os navegadores nem sempre informam a posição na mensagem do JSON.parse.)
     */
    function localizarErro(t) {
        var i = 0;
        function falha(msg) { throw { pos: i, msg: msg }; }
        function espacos() { while (i < t.length && ' \t\n\r'.indexOf(t[i]) >= 0) i++; }
        function literal(p) { if (t.substr(i, p.length) !== p) falha('valor desconhecido'); i += p.length; }
        function texto() {
            i++;
            while (i < t.length) {
                var c = t[i];
                if (c === '"') { i++; return; }
                if (c === '\\') {
                    var e = t[i + 1];
                    if (e === 'u') { if (!/^[0-9a-fA-F]{4}$/.test(t.substr(i + 2, 4))) falha('escape \\u inválido'); i += 6; continue; }
                    if ('"\\/bfnrt'.indexOf(e) < 0) falha('escape inválido \\' + (e || ''));
                    i += 2; continue;
                }
                if (c < ' ') falha(c === '\n' ? 'quebra de linha dentro de texto (use \\n)' : 'caractere de controle dentro de texto');
                i++;
            }
            falha('texto sem aspas de fechamento');
        }
        function numero() {
            var m = /^-?(0|[1-9]\d*)(\.\d+)?([eE][+-]?\d+)?/.exec(t.slice(i));
            if (!m) falha('número inválido');
            i += m[0].length;
        }
        function valor() {
            espacos();
            var c = t[i];
            if (c === '{') return objeto();
            if (c === '[') return lista();
            if (c === '"') return texto();
            if (c === 't') return literal('true');
            if (c === 'f') return literal('false');
            if (c === 'n') return literal('null');
            if (c === '-' || (c >= '0' && c <= '9')) return numero();
            if (c === undefined) falha('o JSON terminou antes do esperado');
            if (c === "'") falha('use aspas duplas (") em vez de aspas simples');
            if (c === '}' || c === ']') falha('vírgula sobrando antes de "' + c + '"');
            falha('caractere inesperado "' + c + '"');
        }
        function objeto() {
            i++; espacos();
            if (t[i] === '}') { i++; return; }
            for (;;) {
                espacos();
                if (t[i] === '}') falha('vírgula sobrando antes de "}"');
                if (t[i] !== '"') falha(t[i] === "'" ? 'use aspas duplas (") nas chaves' : 'a chave precisa estar entre aspas duplas');
                texto(); espacos();
                if (t[i] !== ':') falha('faltou ":" depois da chave');
                i++; valor(); espacos();
                if (t[i] === ',') { i++; continue; }
                if (t[i] === '}') { i++; return; }
                falha(t[i] === undefined ? 'faltou fechar o objeto com "}"' : 'faltou "," ou "}"');
            }
        }
        function lista() {
            i++; espacos();
            if (t[i] === ']') { i++; return; }
            for (;;) {
                valor(); espacos();
                if (t[i] === ',') { i++; continue; }
                if (t[i] === ']') { i++; return; }
                falha(t[i] === undefined ? 'faltou fechar o array com "]"' : 'faltou "," ou "]"');
            }
        }
        try {
            valor(); espacos();
            if (i < t.length) falha('conteúdo extra depois do fim do JSON');
            return null;
        } catch (e) {
            if (e.pos === undefined) return null;
            var antes = t.slice(0, e.pos).split('\n');
            return { pos: e.pos, linha: antes.length, coluna: antes[antes.length - 1].length + 1, msg: e.msg };
        }
    }

    function interpretar() {
        var texto = entrada.value.trim();
        if (!texto) {
            temDados = false;
            arvore.innerHTML = '';
            arvore.appendChild(el('div', 'vazio', 'Cole um JSON à esquerda e clique em "Visualizar".'));
            setStatus('Nenhum JSON informado.');
            return false;
        }
        try {
            dados = JSON.parse(texto);
            temDados = true;
            return true;
        } catch (e) {
            temDados = false;
            arvore.innerHTML = '';
            arvore.appendChild(el('div', 'vazio', 'Corrija o erro indicado abaixo do editor para ver a árvore.'));
            var p = localizarErro(entrada.value);
            if (p) {
                setStatus('JSON inválido na linha ' + p.linha + ', coluna ' + p.coluna + ': ' + p.msg + '.', 'erro');
                entrada.focus();
                entrada.setSelectionRange(p.pos, Math.min(p.pos + 1, entrada.value.length));
            } else {
                setStatus('JSON inválido: ' + e.message, 'erro');
            }
            return false;
        }
    }

    function contar(v) {
        var t = tipo(v), n = 1;
        if (t === 'object') for (var k in v) n += contar(v[k]);
        else if (t === 'array') for (var i = 0; i < v.length; i++) n += contar(v[i]);
        return n;
    }

    /* ---------- árvore ---------- */

    function valorPrimitivo(v) {
        var t = tipo(v);
        if (t === 'string') return el('span', 's', JSON.stringify(v));
        if (t === 'number') return el('span', 'n', String(v));
        if (t === 'boolean') return el('span', 'b', String(v));
        return el('span', 'z', 'null');
    }

    function criarNo(valor, chave, caminho, nivel, expandirTudo) {
        var li = el('li');
        var linha = el('span', 'lin');
        var t = tipo(valor);
        var composto = t === 'object' || t === 'array';
        var seta = el('span', 'seta', composto ? '▸' : '');
        linha.appendChild(seta);

        if (chave !== null) {
            var k = el('span', 'k', typeof chave === 'number' ? String(chave) : JSON.stringify(chave));
            if (achados && achados.has(caminho) && achados.get(caminho) === 'chave') k.classList.add('achado');
            linha.appendChild(k);
            linha.appendChild(document.createTextNode(': '));
        }

        if (!composto) {
            var vp = valorPrimitivo(valor);
            if (achados && achados.get(caminho) === 'valor') vp.classList.add('achado');
            linha.appendChild(vp);
            li.appendChild(linha);
        } else {
            var qtd = t === 'array' ? valor.length : Object.keys(valor).length;
            linha.appendChild(document.createTextNode(t === 'array' ? '[' : '{'));
            linha.appendChild(el('span', 'meta', ' ' + qtd + (t === 'array' ? (qtd === 1 ? ' item ' : ' itens ') : (qtd === 1 ? ' campo ' : ' campos '))));
            linha.appendChild(document.createTextNode(t === 'array' ? ']' : '}'));
            li.appendChild(linha);
            if (qtd === 0) seta.textContent = '';

            var ul = null;
            var abrir = function () {
                if (!ul) {
                    ul = el('ul');
                    var chaves = t === 'array' ? valor.map(function (_, i) { return i; }) : Object.keys(valor);
                    for (var i = 0; i < chaves.length; i++) {
                        var c = chaves[i];
                        ul.appendChild(criarNo(valor[c], c, caminho + segmento(c), nivel + 1, expandirTudo));
                    }
                    li.appendChild(ul);
                }
                ul.hidden = false;
                seta.textContent = '▾';
            };
            var fechar = function () { if (ul) ul.hidden = true; seta.textContent = '▸'; };
            li._abrir = abrir;
            li._fechar = fechar;
            seta.addEventListener('click', function (ev) {
                ev.stopPropagation();
                (ul && !ul.hidden) ? fechar() : abrir();
            });
            linha.addEventListener('dblclick', function () { (ul && !ul.hidden) ? fechar() : abrir(); });

            var deveAbrir = abrirForcado ? abrirForcado.has(caminho)
                : expandirTudo ? contadorAbertos < LIMITE_EXPANDIR
                : nivel < 2 && qtd <= 200;
            if (deveAbrir && qtd > 0) { contadorAbertos += qtd; abrir(); }
        }

        linha.addEventListener('click', function () {
            var ant = arvore.querySelector('.lin.sel');
            if (ant) ant.classList.remove('sel');
            linha.classList.add('sel');
            caminhoEl.textContent = caminho;
        });
        return li;
    }

    function desenhar(expandirTudo) {
        arvore.innerHTML = '';
        contadorAbertos = 0;
        var ul = el('ul');
        ul.appendChild(criarNo(dados, null, '$', 0, !!expandirTudo));
        arvore.appendChild(ul);
        caminhoEl.textContent = '$';
    }

    function visualizar() {
        abrirForcado = achados = null;
        $('busca').value = '';
        if (!interpretar()) return;
        desenhar(false);
        var n = contar(dados);
        setStatus('JSON válido – ' + n.toLocaleString('pt-BR') + ' ' + (n === 1 ? 'valor' : 'valores') + ' (' + tamanho(entrada.value) + ').', 'ok');
    }

    function tamanho(texto) {
        var bytes = new Blob([texto]).size;
        return bytes < 1024 ? bytes + ' bytes' : bytes < 1048576 ? (bytes / 1024).toFixed(1) + ' KB' : (bytes / 1048576).toFixed(2) + ' MB';
    }

    /* ---------- busca ---------- */

    function buscar() {
        if (!temDados && !interpretar()) return;
        var termo = $('busca').value.trim().toLowerCase();
        if (!termo) { abrirForcado = achados = null; desenhar(false); setStatus('Busca limpa.'); return; }

        achados = new Map();
        abrirForcado = new Set();
        var total = 0;
        (function andar(v, cam, ancestrais) {
            if (total >= LIMITE_ACHADOS) return;
            var t = tipo(v);
            if (t === 'object' || t === 'array') {
                var chaves = t === 'array' ? v.map(function (_, i) { return i; }) : Object.keys(v);
                for (var i = 0; i < chaves.length && total < LIMITE_ACHADOS; i++) {
                    var c = chaves[i], cc = cam + segmento(c), novos = ancestrais.concat(cam);
                    if (typeof c === 'string' && c.toLowerCase().indexOf(termo) >= 0) {
                        achados.set(cc, 'chave'); total++;
                        novos.forEach(function (a) { abrirForcado.add(a); });
                    }
                    andar(v[c], cc, novos);
                }
            } else if (String(v).toLowerCase().indexOf(termo) >= 0) {
                if (!achados.has(cam)) total++;
                achados.set(cam, 'valor');
                ancestrais.forEach(function (a) { abrirForcado.add(a); });
            }
        })(dados, '$', []);

        desenhar(false);
        var primeiro = arvore.querySelector('.achado');
        if (primeiro) primeiro.scrollIntoView({ block: 'center' });
        setStatus(total === 0 ? 'Nada encontrado para "' + termo + '".'
            : total + (total >= LIMITE_ACHADOS ? '+' : '') + ' resultado(s) para "' + termo + '".', total ? 'ok' : '');
    }

    /* ---------- ações ---------- */

    function formatar(espacos) {
        if (!interpretar()) return;
        entrada.value = JSON.stringify(dados, null, espacos);
        visualizar();
    }

    $('btnVisualizar').addEventListener('click', visualizar);
    $('btnFormatar').addEventListener('click', function () { var v = $('indent').value; formatar(v === '\t' ? '\t' : +v); });
    $('btnMinificar').addEventListener('click', function () { formatar(0); });
    $('btnExemplo').addEventListener('click', function () {
        entrada.value = JSON.stringify(EXEMPLO, null, 2);
        visualizar();
    });
    $('btnLimpar').addEventListener('click', function () {
        entrada.value = '';
        visualizar();
        entrada.focus();
    });
    $('btnArquivo').addEventListener('click', function () { $('arquivo').click(); });
    $('arquivo').addEventListener('change', function () {
        var f = this.files[0];
        if (!f) return;
        var r = new FileReader();
        r.onload = function () { entrada.value = r.result; visualizar(); };
        r.readAsText(f);
        this.value = '';
    });
    $('btnExpandir').addEventListener('click', function () {
        if (!temDados && !interpretar()) return;
        abrirForcado = achados = null;
        desenhar(true);
        if (contadorAbertos >= LIMITE_EXPANDIR) setStatus('JSON grande: alguns nós ficaram fechados para não travar o navegador.');
    });
    $('btnRecolher').addEventListener('click', function () {
        if (!temDados) return;
        var raiz = arvore.querySelector('li');
        arvore.querySelectorAll('li').forEach(function (li) { if (li._fechar && li !== raiz) li._fechar(); });
    });
    $('btnBuscar').addEventListener('click', buscar);
    $('busca').addEventListener('keydown', function (e) { if (e.key === 'Enter') buscar(); });
    $('btnCopiarCaminho').addEventListener('click', function () {
        var t = caminhoEl.textContent, b = this;
        if (!t || !navigator.clipboard) return;
        navigator.clipboard.writeText(t).then(function () {
            b.textContent = 'Copiado!';
            setTimeout(function () { b.textContent = 'Copiar'; }, 1200);
        });
    });
    entrada.addEventListener('keydown', function (e) {
        if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); visualizar(); }
    });

    visualizar();
})();
