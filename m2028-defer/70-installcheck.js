
/* Open the app with ?installcheck=1 at the end of its address to see why the browser does or does not offer "Install app". */
(function () {
  if (!/[?&]installcheck/.test(location.search)) return;
  addEventListener('load', function () { setTimeout(async function () {
    var rows = [];
    function add(ok, t) { rows.push('<div style="margin:7px 0;font-size:13px"><b style="color:' + (ok ? '#35c98a' : '#ff6b6b') + '">' + (ok ? 'OK' : 'PROBLEM') + '</b> ' + t + '</div>'); }
    add(location.protocol === 'https:' || location.hostname === 'localhost', 'Secure address (' + location.protocol + ')');
    var link = document.querySelector('link[rel="manifest"]'), man = null;
    add(!!link, 'Page links a manifest' + (link ? ': ' + link.getAttribute('href') : ''));
    if (link) {
      try {
        var r = await fetch(link.href, { cache: 'no-store' });
        add(r.ok, 'Manifest downloads (status ' + r.status + ', ' + (r.headers.get('content-type') || 'no type') + ')');
        man = await r.json();
      } catch (e) { add(false, 'Manifest could not be read: ' + e.message); }
    }
    if (man) {
      add(!!(man.name || man.short_name), 'Manifest has a name');
      add(/standalone|minimal-ui|fullscreen/.test(man.display || ''), 'Display mode is ' + man.display);
      var sc = new URL(man.scope || './', link.href), su = new URL(man.start_url || './', link.href);
      add(su.href.indexOf(sc.href) === 0, 'Start page is inside the scope (' + su.pathname + ' in ' + sc.pathname + ')');
      var have = { 192: false, 512: false };
      for (var i = 0; i < (man.icons || []).length; i++) {
        var ic = man.icons[i], u = new URL(ic.src, link.href);
        try { var ir = await fetch(u.href, { cache: 'no-store' }); var okk = ir.ok; add(okk, 'Icon ' + ic.sizes + ' ' + (ic.purpose || 'any') + ' loads (' + ir.status + '): ' + u.pathname); if (okk && /(^| )192x192( |$)/.test(ic.sizes)) have[192] = true; if (okk && /(^| )512x512( |$)/.test(ic.sizes)) have[512] = true; } catch (e) { add(false, 'Icon ' + u.pathname + ' failed'); }
      }
      add(have[192] && have[512], 'A working 192 and 512 icon are both present');
      if (man.prefer_related_applications) add(false, 'prefer_related_applications is true: the browser will not offer install');
    }
    try { var reg = await navigator.serviceWorker.getRegistration(); add(!!(reg && reg.active), 'Service worker is active' + (reg ? ' (scope ' + reg.scope + ')' : '')); } catch (e) { add(false, 'Service worker unavailable'); }
    var sa = navigator.standalone === true || (matchMedia && matchMedia('(display-mode: standalone)').matches);
    add(!sa, sa ? 'You are inside the installed app already' : 'You are in a normal browser tab');
    var inst = null; try { inst = localStorage.getItem('m2028_installed') === '1'; } catch (e) {}
    add(!inst, inst ? 'This browser says the app was installed here before: Brave shows "Open in app" instead of Install' : 'Not marked as installed');
    add(!!window.__m2028Bip, window.__m2028Bip ? 'The browser offered the install prompt (the Install icon should be in the address bar)' : 'The browser has not offered the install prompt yet (wait a few seconds and reload once)');
    var o = document.createElement('div'); o.style.cssText = 'position:fixed;inset:0;z-index:2147483000;background:rgba(0,0,0,.6);display:flex;align-items:center;justify-content:center;padding:16px';
    o.innerHTML = '<div style="background:#161923;color:#f3f4f8;border:1px solid rgba(255,255,255,.15);border-radius:16px;max-width:480px;width:100%;max-height:85vh;overflow:auto;padding:18px"><div style="font-size:17px;font-weight:700;margin-bottom:6px">Install check</div>' + rows.join('') + '<button style="margin-top:10px;width:100%;padding:10px;border-radius:10px;border:0;background:#4fd8a0;color:#06241a;font-weight:700;cursor:pointer">Close</button></div>';
    o.querySelector('button').onclick = function () { o.remove(); };
    document.body.appendChild(o);
  }, 3500); });
})();
