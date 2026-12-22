(function () {
  'use strict';

  var VER = 'v82';
  var STYLE_ID = 'm2028-coverflow-nav-css';
  var SHORT_LABELS = {
    dash: 'Home',
    pomo: 'Focus',
    pom: 'Focus',
    notes: 'Notes',
    draw: 'Draw',
    upsc: 'UPSC',
    money: 'Money',
    ai: 'AI',
    sched: 'Sched',
    road: 'Road',
    block: 'Block',
    wall: 'Wall',
    body: 'Body',
    period: 'Period'
  };

  var CSS = [
    /* Remove the horizontal indicator bar above bottom pill and below top pill */
    '.m2028-tab-ind,#bniNav .m2028-tab-ind,#tnbNav .m2028-tab-ind,',
    '#bniNav .bnbt.on::before,#bniNav .bnbt.on::after,',
    '#tnbNav .nb.on::before,#tnbNav .nb.on::after{display:none!important;opacity:0!important;content:none!important}',

    /* Shared concentric Cover Flow pill capsule */
    'html body #bniNav.cf-nav,html body #tnbNav.cf-nav{',
    'display:inline-flex!important;align-items:center!important;justify-content:center!important;',
    'gap:2px!important;padding:4px!important;border-radius:999px!important;',
    'overflow:hidden!important;box-sizing:border-box!important;',
    'perspective:560px!important;transform-style:preserve-3d!important;',
    'touch-action:pan-y!important;user-select:none!important;-webkit-user-select:none!important}',

    'html body #bniNav.cf-nav{height:46px!important;min-height:46px!important;max-width:calc(100vw - 16px)!important}',
    'html body #tnbNav.cf-nav{height:44px!important;min-height:44px!important;max-width:calc(100vw - 24px)!important}',

    /* Hide buttons outside current sliding window */
    'html body #bniNav.cf-nav .bnbt.cf-hidden,html body #tnbNav.cf-nav .nb.cf-hidden{display:none!important}',

    /* Base item reset inside capsule */
    'html body #bniNav.cf-nav .bnbt,html body #tnbNav.cf-nav .nb{',
    'flex:0 0 auto!important;width:auto!important;min-width:34px!important;',
    'height:36px!important;min-height:36px!important;margin:0!important;padding:0 7px!important;',
    'display:inline-flex!important;flex-direction:row!important;align-items:center!important;justify-content:center!important;',
    'gap:5px!important;border-radius:999px!important;border:1px solid transparent!important;',
    'background:transparent!important;box-shadow:none!important;box-sizing:border-box!important;',
    'transform-origin:center center!important;will-change:transform,opacity;',
    'transition:transform .24s cubic-bezier(.16,1,.3,1),opacity .18s ease,background-color .18s ease,border-color .18s ease!important}',

    'html body #tnbNav.cf-nav .nb{height:34px!important;min-height:34px!important;min-width:36px!important;padding:0 8px!important}',

    'html body #bniNav.cf-nav .bnbt .ic,html body #tnbNav.cf-nav .nb .ic{',
    'width:20px!important;height:20px!important;display:inline-flex!important;',
    'align-items:center!important;justify-content:center!important;background:transparent!important;',
    'font-size:16px!important;line-height:1!important}',
    'html body #bniNav.cf-nav .bnbt .ic svg,html body #tnbNav.cf-nav .nb .ic svg{width:17px!important;height:17px!important;display:block!important}',

    /* Only focused/center item expands to show its full label */
    'html body #bniNav.cf-nav .bnbt .lbl,html body #tnbNav.cf-nav .nb .lbl,html body #tnbNav.cf-nav .nb .lbl-s{',
    'display:none!important;white-space:nowrap!important;font-size:12.5px!important;font-weight:600!important;line-height:1!important}',
    'html body #bniNav.cf-nav .bnbt.cf-d0 .lbl,html body #tnbNav.cf-nav .nb.cf-d0 .lbl{display:inline-block!important}',

    /* Inactive item colors per theme (crisp contrast on every frosted capsule) */
    'html body #bniNav.cf-nav .bnbt:not(.cf-d0),html body #tnbNav.cf-nav .nb:not(.cf-d0){color:rgba(255,255,255,.78)!important}',
    'html body.light:not(.pink):not(.journal) #bniNav.cf-nav .bnbt:not(.cf-d0),html body.light:not(.pink):not(.journal) #tnbNav.cf-nav .nb:not(.cf-d0){color:#27272a!important}',
    'html body.pink #bniNav.cf-nav .bnbt:not(.cf-d0),html body.pink #tnbNav.cf-nav .nb:not(.cf-d0){color:#6b1d45!important}',
    'html body.journal:not(.light) #bniNav.cf-nav .bnbt:not(.cf-d0),html body.journal:not(.light) #tnbNav.cf-nav .nb:not(.cf-d0){color:rgba(246,234,214,.74)!important}',
    'html body.journal.light #bniNav.cf-nav .bnbt:not(.cf-d0),html body.journal.light #tnbNav.cf-nav .nb:not(.cf-d0){color:#4a3923!important}',

    /* Active / focused Cover Flow highlight (Dark default) */
    'html body #bniNav.cf-nav .bnbt.cf-d0,html body #tnbNav.cf-nav .nb.cf-d0{',
    'opacity:1!important;transform:translateZ(0) scale(1)!important;',
    'padding:0 13px 0 10px!important;height:38px!important;min-height:38px!important;',
    'background-image:none!important;background-color:rgba(255,255,255,.16)!important;border-color:rgba(255,255,255,.22)!important;',
    'color:#fff!important;box-shadow:inset 0 1px 0 rgba(255,255,255,.14),0 2px 8px rgba(0,0,0,.22)!important;z-index:4!important}',
    'html body #tnbNav.cf-nav .nb.cf-d0{height:36px!important;min-height:36px!important;padding:0 14px 0 11px!important}',

    /* Light theme */
    'html body.light:not(.pink):not(.journal) #bniNav.cf-nav .bnbt.cf-d0,',
    'html body.light:not(.pink):not(.journal) #tnbNav.cf-nav .nb.cf-d0{',
    'background-image:none!important;background-color:#141416!important;border-color:rgba(0,0,0,.14)!important;color:#fff!important;',
    'box-shadow:0 2px 8px rgba(0,0,0,.16)!important}',
    'html body.light:not(.pink):not(.journal) #bniNav.cf-nav .bnbt.cf-d0 .ic svg,',
    'html body.light:not(.pink):not(.journal) #tnbNav.cf-nav .nb.cf-d0 .ic svg{stroke:#fff!important}',

    /* Girl / Pink theme — deeper rose pill for crisp contrast */
    'html body.pink #bniNav.cf-nav .bnbt.cf-d0,',
    'html body.pink #tnbNav.cf-nav .nb.cf-d0{',
    'background-image:none!important;background-color:rgba(190,24,93,.96)!important;border-color:rgba(255,205,228,.55)!important;',
    'color:#fff!important;box-shadow:inset 0 1px 0 rgba(255,255,255,.22),0 2px 10px rgba(157,23,77,.3)!important}',
    'html body.pink #bniNav.cf-nav .bnbt.cf-d0 .ic svg,',
    'html body.pink #tnbNav.cf-nav .nb.cf-d0 .ic svg{stroke:#fff!important}',

    /* Journal dark theme */
    'html body.journal:not(.light) #bniNav.cf-nav .bnbt.cf-d0,',
    'html body.journal:not(.light) #tnbNav.cf-nav .nb.cf-d0{',
    'background-image:none!important;background-color:rgba(196,154,96,.24)!important;border-color:rgba(218,176,112,.48)!important;',
    'color:#f6ead6!important;box-shadow:0 2px 6px rgba(20,12,4,.22)!important}',
    'html body.journal:not(.light) #bniNav.cf-nav .bnbt.cf-d0 .ic svg,',
    'html body.journal:not(.light) #tnbNav.cf-nav .nb.cf-d0 .ic svg{stroke:#f6ead6!important}',

    /* Journal light theme */
    'html body.journal.light #bniNav.cf-nav .bnbt.cf-d0,',
    'html body.journal.light #tnbNav.cf-nav .nb.cf-d0{',
    'background-image:none!important;background-color:#2b2114!important;border-color:rgba(110,80,40,.35)!important;',
    'color:#f8f1e4!important;box-shadow:0 2px 6px rgba(40,28,14,.18)!important}',
    'html body.journal.light #bniNav.cf-nav .bnbt.cf-d0 .ic svg,',
    'html body.journal.light #tnbNav.cf-nav .nb.cf-d0 .ic svg{stroke:#f8f1e4!important}',

    /* Subtle ring if scrubbing preview differs from current active view */
    'html body #bniNav.cf-nav .bnbt.on:not(.cf-d0),html body #tnbNav.cf-nav .nb.on:not(.cf-d0){',
    'border-color:rgba(255,255,255,.26)!important;opacity:.92!important}',
    'html body.light:not(.pink):not(.journal) #bniNav.cf-nav .bnbt.on:not(.cf-d0),',
    'html body.light:not(.pink):not(.journal) #tnbNav.cf-nav .nb.on:not(.cf-d0){border-color:rgba(0,0,0,.28)!important}',
    'html body.pink #bniNav.cf-nav .bnbt.on:not(.cf-d0),html body.pink #tnbNav.cf-nav .nb.on:not(.cf-d0){border-color:rgba(219,39,119,.5)!important}',

    /* Cover Flow tilt & depth on nearest neighbors (windowed mode only) */
    'html body #bniNav.cf-nav .bnbt.cf-d-1,html body #tnbNav.cf-nav.cf-win .nb.cf-d-1{transform:rotateY(22deg) scale(.90)!important;opacity:.78!important}',
    'html body #bniNav.cf-nav .bnbt.cf-d1, html body #tnbNav.cf-nav.cf-win .nb.cf-d1 {transform:rotateY(-22deg) scale(.90)!important;opacity:.78!important}',
    'html body #bniNav.cf-nav .bnbt.cf-d-2,html body #tnbNav.cf-nav.cf-win .nb.cf-d-2{transform:rotateY(32deg) scale(.78)!important;opacity:.48!important}',
    'html body #bniNav.cf-nav .bnbt.cf-d2, html body #tnbNav.cf-nav.cf-win .nb.cf-d2 {transform:rotateY(-32deg) scale(.78)!important;opacity:.48!important}',
    'html body #bniNav.cf-nav .bnbt.cf-d-3,html body #tnbNav.cf-nav.cf-win .nb.cf-d-3{transform:rotateY(36deg) scale(.72)!important;opacity:.34!important}',
    'html body #bniNav.cf-nav .bnbt.cf-d3, html body #tnbNav.cf-nav.cf-win .nb.cf-d3 {transform:rotateY(-36deg) scale(.72)!important;opacity:.34!important}',

    /* Desktop full-bar mode: all tabs stay crisp and flat (zero tilt, zero line) */
    'html body #tnbNav.cf-nav:not(.cf-win) .nb:not(.cf-d0){opacity:.68!important;transform:none!important}',
    'html body #tnbNav.cf-nav:not(.cf-win) .nb:not(.cf-d0):hover{opacity:1!important;background:rgba(255,255,255,.08)!important}',
    'html body.light:not(.pink):not(.journal) #tnbNav.cf-nav:not(.cf-win) .nb:not(.cf-d0):hover{background:rgba(0,0,0,.06)!important}',

    /* Tiny compact phone breathing room */
    '@media (max-width:359px){',
    'html body #bniNav.cf-nav{padding:3px!important;gap:1px!important}',
    'html body #bniNav.cf-nav .bnbt{min-width:30px!important;padding:0 5px!important}',
    'html body #bniNav.cf-nav .bnbt.cf-d0{padding:0 10px 0 8px!important;gap:4px!important}',
    'html body #bniNav.cf-nav .bnbt.cf-d0 .lbl{font-size:12px!important}',
    '}'
  ].join('\n');

  var state = {
    peekIdx: null,
    lastActiveId: null,
    suppressClickUntil: 0,
    sigBottom: '',
    sigTop: ''
  };

  function injectStyle() {
    if (document.getElementById(STYLE_ID)) return;
    var el = document.createElement('style');
    el.id = STYLE_ID;
    el.textContent = CSS;
    document.head.appendChild(el);
  }

  function escAttr(s) {
    return String(s || '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  function visibleTabs() {
    var hidden = {};
    try { if (typeof window.getNavHidden === 'function') hidden = window.getNavHidden() || {}; } catch (e) {}
    var list = [];
    try { if (typeof window.orderedNavTabs === 'function') list = window.orderedNavTabs() || []; } catch (e) {}
    var out = list.filter(function (t) { return t && !hidden[t.id]; });
    if (!out.length && typeof window.NAV_TABS !== 'undefined' && window.NAV_TABS.length) out = [window.NAV_TABS[0]];
    return out;
  }

  function activeTabId() {
    var v = document.querySelector('.vw.on');
    return v && v.id ? v.id.replace(/^v-/, '') : 'dash';
  }

  function shortLabel(t) {
    if (SHORT_LABELS[t.id]) return SHORT_LABELS[t.id];
    try { if (typeof window.botLabel === 'function') return window.botLabel(t); } catch (e) {}
    return t.shortLabel || t.label || t.id;
  }

  function fullLabel(t) {
    try { if (typeof window.navLabel === 'function') return window.navLabel(t); } catch (e) {}
    return t.label || t.id;
  }

  function windowSizeFor(kind, total) {
    var vw = window.innerWidth || 1280;
    if (kind === 'bottom') {
      if (vw <= 540) return Math.min(5, total);
      if (vw <= 680) return Math.min(7, total);
      if (vw < 960) return Math.min(9, total);
      return total;
    }
    /* top pill */
    if (vw < 860) return Math.min(5, total);
    if (vw < 1080) return Math.min(7, total);
    return total;
  }

  function tabsSig(tabs) {
    var parts = [];
    var pink = document.body && document.body.classList.contains('pink') ? 1 : 0;
    parts.push(pink);
    for (var i = 0; i < tabs.length; i++) {
      parts.push(tabs[i].id + ':' + fullLabel(tabs[i]) + ':' + shortLabel(tabs[i]));
    }
    return parts.join('|');
  }

  function buildBottom(bar, tabs) {
    var sig = tabsSig(tabs);
    if (sig === state.sigBottom && bar.children.length === tabs.length && bar.classList.contains('cf-nav')) return;
    state.sigBottom = sig;
    var html = '';
    for (var i = 0; i < tabs.length; i++) {
      var t = tabs[i];
      var lbl = shortLabel(t);
      html += '<button type="button" class="bnbt" data-tab="' + escAttr(t.id) + '" title="' + escAttr(fullLabel(t)) + '" aria-label="' + escAttr(fullLabel(t)) + '">' +
        '<span class="ic">' + t.icon + '</span>' +
        '<span class="lbl">' + escAttr(lbl) + '</span>' +
        '</button>';
    }
    bar.innerHTML = html;
    bar.classList.add('cf-nav');
    bar.scrollLeft = 0;
  }

  function buildTop(bar, tabs) {
    var sig = tabsSig(tabs);
    if (sig === state.sigTop && bar.children.length === tabs.length && bar.classList.contains('cf-nav')) return;
    state.sigTop = sig;
    var html = '';
    for (var i = 0; i < tabs.length; i++) {
      var t = tabs[i];
      var fl = fullLabel(t);
      html += '<button type="button" class="nb" data-tab="' + escAttr(t.id) + '" title="' + escAttr(fl) + '" aria-label="' + escAttr(fl) + '">' +
        '<span class="ic">' + t.icon + '</span>' +
        '<span class="lbl">' + escAttr(fl) + '</span>' +
        '<span class="lbl-s">' + escAttr(shortLabel(t)) + '</span>' +
        '</button>';
    }
    bar.innerHTML = html;
    bar.classList.add('cf-nav');
    bar.scrollLeft = 0;
  }

  var CF_CLS = ['cf-hidden', 'cf-d0', 'cf-d-1', 'cf-d1', 'cf-d-2', 'cf-d2', 'cf-d-3', 'cf-d3'];

  function applyWindow(bar, kind, tabs, activeId) {
    if (!bar) return;
    var btns = bar.querySelectorAll('[data-tab]');
    var n = btns.length;
    if (!n) return;

    var activeIdx = 0;
    for (var i = 0; i < tabs.length; i++) {
      if (tabs[i].id === activeId) { activeIdx = i; break; }
    }

    var win = windowSizeFor(kind, n);
    var windowed = win < n;
    bar.classList.toggle('cf-win', windowed);

    var centerIdx = (state.peekIdx !== null && windowed) ? Math.max(0, Math.min(n - 1, state.peekIdx)) : activeIdx;
    var half = Math.floor(win / 2);
    var start = windowed ? Math.max(0, Math.min(n - win, centerIdx - half)) : 0;
    var end = windowed ? start + win - 1 : n - 1;

    for (var j = 0; j < n; j++) {
      var b = btns[j];
      var id = b.getAttribute('data-tab');
      var isOn = id === activeId;
      if (b.classList.contains('on') !== isOn) b.classList.toggle('on', isOn);
      for (var c = 0; c < CF_CLS.length; c++) b.classList.remove(CF_CLS[c]);

      if (windowed) {
        if (j === centerIdx) b.classList.add('cf-d0');
        else if (j < start || j > end) b.classList.add('cf-hidden');
        else {
          var d = j - centerIdx;
          b.classList.add(d < 0 ? 'cf-d-' + Math.min(3, -d) : 'cf-d' + Math.min(3, d));
        }
      } else {
        if (j === activeIdx) b.classList.add('cf-d0');
      }
    }
    bar.scrollLeft = 0;
  }

  function sync(forceRebuild) {
    injectStyle();
    var navPos = document.documentElement.getAttribute('data-navpos');
    var tabs = visibleTabs();
    var cur = activeTabId();

    /* Reset peek whenever the user actually changed tabs via page swipe / code / button */
    if (cur !== state.lastActiveId) {
      state.lastActiveId = cur;
      state.peekIdx = null;
    }

    if (forceRebuild) {
      state.sigBottom = '';
      state.sigTop = '';
    }

    var bni = document.getElementById('bniNav');
    var tnb = document.getElementById('tnbNav');
    if (bni) {
      buildBottom(bni, tabs);
      applyWindow(bni, 'bottom', tabs, cur);
    }
    if (tnb && navPos !== 'left' && navPos !== 'right') {
      buildTop(tnb, tabs);
      applyWindow(tnb, 'top', tabs, cur);
    } else if (tnb) {
      /* Even if navPos is side, keep top built cleanly in case user switches back */
      buildTop(tnb, tabs);
      applyWindow(tnb, 'top', tabs, cur);
    }
  }

  function activateTabById(id) {
    state.peekIdx = null;
    var tabs = visibleTabs();
    var tabObj = null;
    for (var i = 0; i < tabs.length; i++) {
      if (tabs[i].id === id) { tabObj = tabs[i]; break; }
    }
    if (tabObj && tabObj.pseudo && typeof window.gotoTab === 'function') window.gotoTab(id);
    else if (typeof window.showV === 'function') window.showV(id);
    sync(false);
  }

  function stepPeek(kind, dir) {
    var tabs = visibleTabs();
    var n = tabs.length;
    var win = windowSizeFor(kind, n);
    if (win >= n) return;
    var cur = activeTabId();
    var activeIdx = 0;
    for (var i = 0; i < n; i++) { if (tabs[i].id === cur) { activeIdx = i; break; } }
    var base = state.peekIdx !== null ? state.peekIdx : activeIdx;
    var next = Math.max(0, Math.min(n - 1, base + dir));
    if (next === base) return;
    state.peekIdx = next;
    var bar = document.getElementById(kind === 'bottom' ? 'bniNav' : 'tnbNav');
    if (bar) applyWindow(bar, kind, tabs, cur);
  }

  function bindPill(barId, kind) {
    var bar = document.getElementById(barId);
    if (!bar || bar.__cfBound) return;
    bar.__cfBound = true;

    /* Click handler: switch straight to tapped tab and recenter window */
    bar.addEventListener('click', function (e) {
      if (Date.now() < state.suppressClickUntil) {
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      var btn = e.target && e.target.closest ? e.target.closest('[data-tab]') : null;
      if (!btn || !bar.contains(btn)) return;
      e.preventDefault();
      e.stopPropagation();
      var id = btn.getAttribute('data-tab');
      if (id) activateTabById(id);
    }, true);

    /* Horizontal drag/swipe directly on the pill scrolls the nearest tabs window */
    var drag = null;
    var STEP_PX = 28;
    bar.addEventListener('touchstart', function (e) {
      if (!e.touches || e.touches.length !== 1) return;
      var t = e.touches[0];
      drag = { x: t.clientX, y: t.clientY, lastStepX: t.clientX, moved: false };
      e.stopPropagation();
    }, { passive: true });
    bar.addEventListener('touchmove', function (e) {
      if (!drag || !e.touches || !e.touches.length) return;
      var t = e.touches[0];
      var dx = t.clientX - drag.x;
      var dy = t.clientY - drag.y;
      if (!drag.moved && Math.abs(dy) > 16 && Math.abs(dy) > Math.abs(dx)) { drag = null; return; }
      if (Math.abs(dx) >= 8) { drag.moved = true; e.stopPropagation(); }
      var stepDelta = t.clientX - drag.lastStepX;
      if (Math.abs(stepDelta) >= STEP_PX) {
        var dir = stepDelta < 0 ? 1 : -1;
        drag.lastStepX = t.clientX;
        stepPeek(kind, dir);
      }
    }, { passive: true });
    bar.addEventListener('touchend', function (e) {
      if (drag && drag.moved) {
        state.suppressClickUntil = Date.now() + 260;
        e.stopPropagation();
      }
      drag = null;
    }, { passive: true });
    bar.addEventListener('touchcancel', function () { drag = null; }, { passive: true });

    /* Mouse drag on desktop/narrow laptop */
    var mdrag = null;
    bar.addEventListener('pointerdown', function (e) {
      if (e.pointerType !== 'mouse' || e.button !== 0) return;
      mdrag = { x: e.clientX, lastStepX: e.clientX, moved: false };
    });
    window.addEventListener('pointermove', function (e) {
      if (!mdrag) return;
      var dx = e.clientX - mdrag.x;
      if (Math.abs(dx) >= 8) mdrag.moved = true;
      var stepDelta = e.clientX - mdrag.lastStepX;
      if (Math.abs(stepDelta) >= STEP_PX) {
        mdrag.lastStepX = e.clientX;
        stepPeek(kind, stepDelta < 0 ? 1 : -1);
      }
    });
    window.addEventListener('pointerup', function () {
      if (mdrag && mdrag.moved) state.suppressClickUntil = Date.now() + 260;
      mdrag = null;
    });

    /* Wheel / trackpad scrolling directly over the pill steps the Cover Flow window */
    var wheelAcc = 0, wheelTimer = 0;
    bar.addEventListener('wheel', function (e) {
      var tabs = visibleTabs();
      if (windowSizeFor(kind, tabs.length) >= tabs.length) return;
      var d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      if (!d) return;
      e.preventDefault();
      e.stopPropagation();
      wheelAcc += d;
      if (Math.abs(wheelAcc) >= 34) {
        stepPeek(kind, wheelAcc > 0 ? 1 : -1);
        wheelAcc = 0;
      }
      clearTimeout(wheelTimer);
      wheelTimer = setTimeout(function () { wheelAcc = 0; }, 160);
    }, { passive: false });
  }

  function wrapNavFns() {
    ['renderTopNav', 'renderBottomNav', 'syncNavActive'].forEach(function (fnName) {
      var fn = window[fnName];
      if (typeof fn !== 'function' || fn.__cfWrapped) return;
      var w = function () {
        var r = fn.apply(this, arguments);
        try { sync(fnName !== 'syncNavActive'); } catch (e) {}
        return r;
      };
      w.__cfWrapped = true;
      window[fnName] = w;
    });
  }

  function boot() {
    injectStyle();
    wrapNavFns();
    bindPill('bniNav', 'bottom');
    bindPill('tnbNav', 'top');
    sync(true);
    try {
      var mo = new MutationObserver(function () {
        var cur = activeTabId();
        if (cur !== state.lastActiveId) sync(false);
      });
      var views = document.querySelectorAll('.vw');
      for (var i = 0; i < views.length; i++) {
        mo.observe(views[i], { attributes: true, attributeFilter: ['class'] });
      }
    } catch (e) {}
  }

  var resizeRaf = 0;
  window.addEventListener('resize', function () {
    if (resizeRaf) cancelAnimationFrame(resizeRaf);
    resizeRaf = requestAnimationFrame(function () { resizeRaf = 0; sync(false); });
  }, { passive: true });
  window.addEventListener('m2028-revealed', function () { wrapNavFns(); bindPill('bniNav', 'bottom'); bindPill('tnbNav', 'top'); sync(true); }, { passive: true });

  window.M2028CoverFlowNav = {
    version: VER,
    sync: sync,
    step: stepPeek,
    resetPeek: function () { state.peekIdx = null; sync(false); }
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
  window.addEventListener('load', function () {
    wrapNavFns();
    bindPill('bniNav', 'bottom');
    bindPill('tnbNav', 'top');
    sync(true);
  }, { once: true });
})();
