
(function () {
  'use strict';
  var KEY = 'm2028_tour_v1', APPK = 'm2028_app_offer', UA = navigator.userAgent;
  var phone = /Android|iPhone|iPad|iPod|Mobile/i.test(UA) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  var force = /[?&]tour=1/.test(location.search), ran = false, tourOn = false, idx = 0, ov = null, steps = [], offClick = null;
  function $(s) { return document.querySelector(s); }
  function ls(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lset(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  function guest() { try { return JSON.parse(ls('m_guestMode')) === true; } catch (e) { return false; } }
  function freshAcct() { try { return !!(_user && _user.created_at && Date.now() - Date.parse(_user.created_at) < 864e5); } catch (e) { return false; } }
  function appVisible() { var a = document.getElementById('appShell'); return !!a && a.style.display !== 'none'; }
  function tkey() { try { return _user && _user.id ? KEY + '_' + _user.id : KEY; } catch (e) { return KEY; } }
  var tk = KEY;
  function eligible() { return force || (ls(tkey()) !== '1' && (guest() || freshAcct() || ls('m2028_pending_tour') === '1')); }
  window.__m2028AutoOfferOK = function () { return appVisible() && !eligible() && !tourOn && !document.querySelector('.ov.op, .nt-ov, #m2028AppOv'); };

  // ---------- 1. guest look: black, white accent, line doodles ----------
  var T = 'fill="none" stroke="#fff" stroke-opacity=".1" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"';
  var DOODLE = '<svg xmlns="http://www.w3.org/2000/svg" width="340" height="340" ' + T + '>' +
    '<path d="M30 40h30v22q0 10-10 10H40q-10 0-10-10zM60 46h6q6 0 6 7t-6 7h-6M38 28q3-6 0-10M48 28q3-6 0-10"/>' +
    '<g transform="rotate(-8 135 58)"><path d="M120 40h30v36h-30zM126 40v36M132 50h12M132 58h12"/></g>' +
    '<circle cx="250" cy="52" r="20"/><path d="M250 52v-12M250 52l9 6"/>' +
    '<path d="M30 140h28v28H30zM36 154l7 7 12-14"/>' +
    '<path d="M150 132a16 16 0 0 0-9 29v8h18v-8a16 16 0 0 0-9-29zM145 176h10"/>' +
    '<path d="M240 190h22l-3 14h-16zM251 190v-24M251 178q-14 0-16-12 12 0 16 12M251 174q14 0 16-12-12 0-16 12"/>' +
    '<path d="M26 268a16 16 0 0 1 32 0M24 268h6v14h-6zM54 268h6v14h-6z"/>' +
    '<path d="M122 250h36v22h-36zM116 278h48"/>' +
    '<path d="M262 250l5 11 12 1-9 8 3 12-11-6-11 6 3-12-9-8 12-1z"/>' +
    '<path d="M196 130l22 22-8 2-14-14zM218 152l-1 8"/>' +
    '<path d="M96 120v-20l14-3v20M92 122a4 4 0 1 0 0-.1M106 119a4 4 0 1 0 0-.1"/>' +
    '<path d="M300 150c-8-10-22 0-12 12l12 10 12-10c10-12-4-22-12-12z"/>' +
    '<path d="M70 210q10-14 20 0t20 0M190 300q10-14 20 0t20 0"/></svg>';
  document.documentElement.style.setProperty('--m2028-doodle', 'url("data:image/svg+xml,' + encodeURIComponent(DOODLE) + '")');
  // the landing/login screen (before guest or sign-in) always gets the black-white-doodle look; it only toggles a class and never
  // writes any saved theme, so a signed-in user's own theme/wallpaper is untouched (the class is removed again once the app shows).
  function loginShowing() { var l = document.getElementById('loginScr'); return !!l && l.style.display !== 'none' && !appVisible(); }
  function look() {
    var landing = (loginShowing() || (!appVisible() && !guest() && ls('m_hadSession') !== 'true')) && ls('m2028_gl') !== '0';
    var cc = ls('m_customColors'); var noCc = !cc || cc === 'null' || cc === '{}';
    var untouched = landing || (ls('m2028_gl') !== '0' && noCc && !document.documentElement.classList.contains('haswp') &&
      (document.documentElement.getAttribute('data-theme') || 'dark') === 'dark' && !document.body.classList.contains('onwall'));
    document.documentElement.classList.toggle('m2028-gl', !!untouched);
  }
  // ---------- 2. minimal tabs for brand-new guests / accounts (others are opt-in under Customize → Navigation Tabs) ----------
  function minimalTabs() {
    if (!freshAcct() || S.g('navHidden') !== null || S.g('navInit') !== null) return;
    try { var h = {}; NAV_TABS.forEach(function (t) { if (['dash', 'pomo', 'notes', 'draw', 'block'].indexOf(t.id) < 0) h[t.id] = true; }); S.s('navHidden', h); S.s('navInit', true); renderNavAll(); } catch (e) {}
  }

  // ---------- 3. tour ----------
  function vis(t) { if (!t || !t.getBoundingClientRect) return false; var r = t.getBoundingClientRect(); return r.width > 0 && r.height > 0; }
  function navBtn(id) { return function () { var b = $((phone ? '.bnbt' : '.nb') + '[onclick*="\'' + id + '\'"]'); return vis(b) ? b : null; }; }
  function byText(re) { return function () { var b = document.querySelectorAll('#v-dash button, #v-dash .btn'); for (var i = 0; i < b.length; i++) if (re.test(b[i].textContent) && b[i].offsetWidth) return b[i]; return null; }; }
  function go(id) { return function () { try { showV(id); } catch (e) {} }; }
  function buildSteps() {
    var s = [{ h: 'Welcome to M2028', x: 'A 30-second tour. Everything else on the page is locked until you finish or skip.', b: 'Start' },
      { t: navBtn('pomo'), act: go('pomo'), click: 1, x: 'Open <b style="display:inline">Pomodoro</b>: your focus timer.' },
      { t: function () { return $('#v-pomo .card') || $('#v-pomo'); }, x: 'Start a focus session here.', next: 1 },
      { t: navBtn('notes'), act: go('notes'), click: 1, x: 'Now <b style="display:inline">Notes</b>.' },
      { t: function () { return $('#nt-new'); }, x: 'Type a note and press Enter. That is all.', next: 1 }];
    if (!phone) s.push({ t: navBtn('block'), act: go('block'), click: 1, x: '<b style="display:inline">Block Sites</b> keeps you off distracting sites.' },
      { t: function () { return $('#v-block'); }, x: 'This works through the browser extension. We set it up next.', next: 1 });
    s.push({ pre: go('dash'), t: function () { var b = byText(/customi[sz]e/i)(); if (vis(b)) return b; b = $('#acctBtn'); return vis(b) ? b : null; }, x: 'Calendar, UPSC, Body and other tabs are switched off to keep things clean. Open your <b style="display:inline">profile</b> and choose <b style="display:inline">Customize → Navigation Tabs</b> to turn them on.', next: 1 });
    s.push(phone ? { pre: go('dash'), h: 'Save notes without opening the site', x: 'Install the app and share links, text or photos straight into Notes.', b: 'Show me', last: 1, open: 'app' }
                 : { pre: go('dash'), t: function () { return $('#extOpenBtn'); }, act: function () {}, click: 1, last: 1, x: 'Last step: get the extension here. It blocks sites and saves notes in one click.' });
    return s;
  }
  function el(st) { return st.t ? st.t() : null; }
  function set(p, x, y, w, h) { p.style.cssText = 'left:' + x + 'px;top:' + y + 'px;width:' + Math.max(0, w) + 'px;height:' + Math.max(0, h) + 'px'; }
  function place() {
    if (!ov) return; var st = steps[idx], t = el(st), W = innerWidth, H = innerHeight, P = ov.querySelectorAll('.p'), c = ov.querySelector('.tc'), sv = ov.querySelector('.tsv');
    var r = t && t.getBoundingClientRect(); sv.innerHTML = '';
    if (st.t && !vis(t)) { return; } // a step with a target but nothing to highlight is skipped by show(); never draw a blank dark screen
    if (!r || !r.width) { set(P[0], 0, 0, W, H); set(P[1], 0, 0, 0, 0); set(P[2], 0, 0, 0, 0); set(P[3], 0, 0, 0, 0); c.style.left = Math.max(12, (W - c.offsetWidth) / 2) + 'px'; c.style.top = Math.max(12, (H - c.offsetHeight) / 2) + 'px'; return; }
    var pad = 8, x = Math.max(0, r.left - pad), y = Math.max(0, r.top - pad), w = Math.min(W, r.right + pad) - x, h = Math.min(H, r.bottom + pad) - y;
    set(P[0], 0, 0, W, y); set(P[1], 0, y + h, W, H - y - h); set(P[2], 0, y, x, h); set(P[3], x + w, y, W - x - w, h);
    var below = y + h + c.offsetHeight + 60 < H, cx = Math.min(Math.max(12, x), W - c.offsetWidth - 12), cy = below ? y + h + 46 : Math.max(12, y - c.offsetHeight - 46);
    c.style.left = cx + 'px'; c.style.top = cy + 'px';
    var sx = cx + c.offsetWidth / 2, sy = below ? cy : cy + c.offsetHeight, ex = x + w / 2, ey = below ? y + h + 3 : y - 3, mx = (sx + ex) / 2 + (ex < sx ? -34 : 34), my = (sy + ey) / 2, a = Math.atan2(ey - my, ex - mx);
    function hd(d) { return 'M' + ex + ' ' + ey + 'l' + (-13 * Math.cos(a + d)) + ' ' + (-13 * Math.sin(a + d)); }
    sv.innerHTML = '<defs><filter id="m2028p"><feTurbulence baseFrequency=".035" numOctaves="2" seed="4"/><feDisplacementMap in="SourceGraphic" scale="3.5"/></filter></defs><g filter="url(#m2028p)">' +
      '<path class="dr" pathLength="1000" d="M' + (x + 4) + ' ' + y + 'L' + (x + w - 3) + ' ' + (y + 2) + 'L' + (x + w + 1) + ' ' + (y + h - 3) + 'L' + (x + 3) + ' ' + (y + h + 1) + 'Z"/>' +
      '<path class="dr" pathLength="1000" d="M' + sx + ' ' + sy + 'Q' + mx + ' ' + my + ' ' + ex + ' ' + ey + '"/><path class="dr" pathLength="1000" d="' + hd(.5) + '"/><path class="dr" pathLength="1000" d="' + hd(-.5) + '"/></g>';
  }
  function show() {
    var st = steps[idx]; if (offClick) { offClick(); offClick = null; }
    var c = ov.querySelector('.tc'), n = steps.length;
    c.innerHTML = (st.h ? '<b>' + st.h + '</b>' : '') + st.x + '<div class="rw"><button class="sk" data-sk>Skip tour</button><span class="st">' + (idx + 1) + '/' + n + '</span><button class="nx" data-nx>' + (st.b || (idx === n - 1 ? 'Done' : 'Next')) + '</button></div>';
    c.querySelector('[data-sk]').onclick = function () { finish(false); };
    c.querySelector('[data-nx]').onclick = function () { if (st.act) st.act(); if (st.open) { finish(true); return; } setTimeout(next, st.act ? 300 : 0); };
    var tries = 0; c.style.visibility = 'hidden';
    (function wait() {
      if (!ov || steps[idx] !== st) return; // tour ended or moved on while waiting
      var t = el(st);
      if (st.t && !vis(t) && tries++ < 14) { setTimeout(wait, 100); return; }
      if (st.t && !vis(t)) { // target never appeared: skip this step safely, but still run its navigation so later steps have their page
        if (st.act) { try { st.act(); } catch (e) {} }
        setTimeout(function () { if (ov && steps[idx] === st) next(); }, st.act ? 300 : 0); return;
      }
      if (t) { try { t.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' }); } catch (e) {} }
      c.style.visibility = 'visible'; place();
      if (t && st.click) { var h = function () { if (st.last) { setTimeout(function () { finish(true); }, 150); } else setTimeout(next, 350); }; t.addEventListener('click', h, { once: true }); offClick = function () { t.removeEventListener('click', h); }; } })();
  }
  function next() { idx++; if (idx >= steps.length) { finish(true); return; } var st = steps[idx]; if (st.pre) st.pre(); setTimeout(show, st.pre ? 250 : 0); }
  function finish(ok) {
    if (offClick) { offClick(); offClick = null; }
    if (ov) { ov.remove(); ov = null; } tourOn = false; window.__m2028TourOn = false; lset(tk, '1'); try { localStorage.removeItem('m2028_pending_tour'); } catch (e) {}
    try { window.m2028ExtDlRender && window.m2028ExtDlRender(); } catch (e) {}
    removeEventListener('resize', place); removeEventListener('scroll', place, true);
    if (phone && ok && !ls(APPK)) setTimeout(appOpen, 400);
  }
  function start() {
    if (tourOn) return; tourOn = ran = true; window.__m2028TourOn = true; tk = tkey(); idx = 0; steps = buildSteps();
    try { var cn = document.getElementById('xdlCorner'); if (cn) cn.remove(); } catch (e) {}
    ov = document.createElement('div'); ov.id = 'm2028Tour'; ov.innerHTML = '<i class="p"></i><i class="p"></i><i class="p"></i><i class="p"></i><svg class="tsv"></svg><div class="tc"></div>'; document.body.appendChild(ov);
    try { if (!document.querySelector('#v-dash.on')) showV('dash'); } catch (e) {} addEventListener('resize', place); addEventListener('scroll', place, true); show();
  }
  window.m2028Tour = function () { force = true; ran = false; start(); };

  // ---------- 4. phone: install-the-app popup ----------
  function appOpen() {
    if (document.getElementById('m2028AppOv')) return; lset(APPK, '1');
    var ios = /iPhone|iPad|iPod/i.test(UA) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1), can = false;
    try { can = !!_bip; } catch (e) {}
    var o = document.createElement('div'); o.id = 'm2028AppOv';
    o.innerHTML = '<div id="m2028AppBox"><h3>Save notes without opening the site</h3><div>Install the M2028 app. Then use <b>Share</b> on any link, text or photo, pick M2028, and it lands in your Notes.</div>' +
      '<div style="margin-top:10px;color:var(--m2,#8a8f98)">' + (ios ? 'On iPhone: tap <b>Share → Add to Home Screen</b>. Then add the Shortcut so Notes appears in the Share sheet.' : can ? '' : 'Open your browser menu \u22ee and choose <b>Install app</b>.') + '</div>' +
      '<div class="row">' + (can ? '<button class="big" data-in>Install app</button>' : '') + (ios ? '<a class="big" href="save-to-notes.shortcut">Get the Shortcut</a>' : '') + '<button class="big alt" data-x>Not now</button></div></div>';
    o.addEventListener('click', function (e) { if (e.target === o) o.remove(); });
    document.body.appendChild(o); o.querySelector('[data-x]').onclick = function () { o.remove(); };
    var i = o.querySelector('[data-in]'); if (i) i.onclick = function () { try { _bip.prompt(); } catch (e) {} o.remove(); };
  }
  window.m2028AppOpen = appOpen;

  // ---------- poll: look, minimal tabs, start the tour once the app is on screen ----------
  var lastTk = tkey(), n = 0, iv = setInterval(function () {
    look(); minimalTabs(); n++;
    var ck = tkey(); if (ck !== lastTk) { lastTk = ck; if (!tourOn && !force) ran = false; } // a different identity (guest -> new account) may get its own tour
    if (!ran && !tourOn && appVisible() && eligible() && !document.querySelector('.ov.on, .ov.op, #xdlOv, #m2028AppOv')) setTimeout(function () { if (!tourOn && !ran && eligible()) start(); }, 700);
  }, 1000);
  look(); setTimeout(look, 300);
})();
