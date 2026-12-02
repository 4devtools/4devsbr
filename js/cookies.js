/* Aviso de cookies (LGPD). Some depois que o visitante clica em "Entendi". */
(function () {
    var CHAVE = 'cookie_aviso_ok';
    try { if (localStorage.getItem(CHAVE)) return; } catch (e) { return; }

    function mostrar() {
        var d = document.createElement('div');
        d.setAttribute('role', 'dialog');
        d.setAttribute('aria-label', 'Aviso de cookies');
        d.style.cssText = 'position:fixed;left:0;right:0;bottom:0;z-index:99999;background:#2c3e50;color:#fff;' +
            'padding:14px 18px;font:14px/1.5 -apple-system,Segoe UI,Roboto,Arial,sans-serif;display:flex;' +
            'flex-wrap:wrap;gap:12px;align-items:center;justify-content:center;box-shadow:0 -2px 10px rgba(0,0,0,.25)';
        d.innerHTML = '<span style="max-width:760px">Usamos cookies, inclusive do Google, para exibir anúncios e melhorar sua experiência. ' +
            'Ao continuar navegando, você concorda com a nossa <a href="/cookies.html" style="color:#7ee2cd">Política de Cookies</a> ' +
            'e a <a href="/policy.html" style="color:#7ee2cd">Política de Privacidade</a>.</span>';
        var b = document.createElement('button');
        b.type = 'button';
        b.textContent = 'Entendi';
        b.style.cssText = 'background:#18bc9c;color:#fff;border:0;border-radius:5px;padding:8px 20px;font-weight:600;cursor:pointer';
        b.onclick = function () {
            try { localStorage.setItem(CHAVE, '1'); } catch (e) {}
            d.parentNode.removeChild(d);
        };
        d.appendChild(b);
        document.body.appendChild(d);
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mostrar);
    else mostrar();
})();
