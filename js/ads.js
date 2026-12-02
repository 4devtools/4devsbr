/*
 * Blocos de anúncio do Google AdSense (4DevsBR).
 *
 * O script principal do AdSense (adsbygoogle.js) já fica no <head> de cada página
 * e, com os "Anúncios automáticos" ativados no painel, o Google posiciona anúncios sozinho.
 *
 * Para usar blocos manuais (posições fixas), crie um "Bloco de anúncios" > "Display"
 * no painel do AdSense e cole o número do data-ad-slot abaixo.
 * Enquanto o valor estiver vazio, o espaço correspondente fica oculto.
 */
(function () {
    var SLOTS = {
        topo: '',     // página inicial, abaixo das ferramentas      ex.: '1234567890'
        rodape: '',   // página inicial, fim da página
        meio: '',     // faixa horizontal abaixo dos editores (formatador e 4mat)
        coluna: '',   // formatador: abaixo do botão Download (retângulo)
        lateral: ''   // formatador: lateral direita, telas largas (160x600)
    };

    function iniciar() {
        var blocos = document.querySelectorAll('ins.adsbygoogle[data-slot-name]');
        for (var i = 0; i < blocos.length; i++) {
            var ins = blocos[i];
            var slot = SLOTS[ins.getAttribute('data-slot-name')];
            var caixa = ins.closest('.ad-box') || ins;
            if (!slot) {
                caixa.style.display = 'none';
                continue;
            }
            ins.setAttribute('data-ad-slot', slot);
            caixa.style.display = '';
            // espaço escondido pelo tamanho da tela: não carrega anúncio
            if (caixa.offsetParent === null) continue;
            try {
                (window.adsbygoogle = window.adsbygoogle || []).push({});
            } catch (e) {
                /* ignora: bloqueador de anúncios ou site ainda não aprovado */
            }
        }
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', iniciar);
    } else {
        iniciar();
    }
})();
