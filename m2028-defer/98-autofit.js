/* M2028 AutoFit Engine (98-autofit.js)
   Detects empty space inside widgets/cards on the active tab and automatically
   reduces unused widget space based on each widget's real functionality role
   (counter, calendar, list, media, timer, editor, tracker).
   - Preserves manual user resizes (.has-w, .fl-sized, .dash-w-sized).
   - Skips Draw canvas, Wallpaper view, bare floating link icons (.wc-lk), and modals.
   - Never touches backdrop-filter (keeps translucent glass blur intact).
   - Re-expands widgets automatically when content is added (live MutationObserver).
   - Exposes window.M2028AutoFit ({ scan, report, pause, reset }). */
(function () {
  'use strict';
  if (window.M2028AutoFit) return;

  var STYLE_ID = 'm2028-autofit-css';
  var CARD_SEL = '.card, .wc:not(.wc-lk), .ssr, .mbk-card, .nt-card, #upscSubs > div.fl-panel, #upscCustomBooks > div.fl-panel, #aiList > .ci, #roadEl > .card, .mn-card, .mn-stat';
  var SKIP_TABS = { draw: 1, wall: 1 };
  var EMPTY_RE = /^(no |nothing |saving for something|type one above|add a )/i;
  var EMPTY_MARK_SEL = '.rempty, .mn-empty, .nt-empty';

  var paused = false;
  var timer = 0;
  var rafId = 0;
  var ro = null;
  var mo = null;
  var selfMut = false;
  var lastReport = [];

  /* ---------- 1. Functionality-aware CSS rules ---------- */
  function injectCSS() {
    if (document.getElementById(STYLE_ID)) return;
    var st = document.createElement('style');
    st.id = STYLE_ID;
    st.textContent = [
      '/* M2028 AutoFit Engine — functionality-aware empty-space reduction */',
      '.af-tight { height: auto !important; min-height: 0 !important; align-self: start !important; }',
      '.af-compact > :last-child { margin-bottom: 0 !important; }',
      '',
      '/* Role: counter (single metric / status cards) */',
      '[data-af-role="counter"].af-compact { padding: 10px 13px !important; }',
      '[data-af-role="counter"][data-af-density="empty"] { padding: 8px 12px !important; }',
      '',
      '/* Role: list (habits, tasks, logs, transactions, categories, goals, history) */',
      '[data-af-role="list"][data-af-density="empty"] { padding: 10px 13px !important; }',
      '[data-af-role="list"][data-af-density="empty"] :is(.rempty, .mn-empty, .nt-empty) { padding: 6px 6px !important; margin: 0 !important; }',
      '[data-af-role="list"][data-af-density="empty"] :is(.rempty .big) { display: none !important; }',
      '[data-af-role="list"][data-af-density="empty"] :is(.ct, .mn-h) { margin-bottom: 4px !important; }',
      '[data-af-role="list"][data-af-density="compact"] { padding: 11px 14px !important; }',
      '[data-af-role="list"].af-compact { padding-bottom: 10px !important; }',
      '',
      '/* Role: media (Susurrus player, Study time by subject empty state) */',
      '[data-af-role="media"][data-af-density="empty"] { padding: 10px 14px !important; }',
      '[data-af-role="media"].af-compact { padding-bottom: 10px !important; }',
      '',
      '/* Role: tracker (Roadmap phases, AI courses, Body, Period, Block) */',
      '[data-af-role="tracker"].af-compact { padding: 11px 14px !important; }',
      '[data-af-role="tracker"][data-af-density="empty"] { padding: 10px 13px !important; }',
      '[data-af-role="tracker"].af-compact .ci { min-height: 0 !important; }',
      '',
      '/* Role: calendar (keep grid readable, strip dead outer air) */',
      '[data-af-role="calendar"].af-compact { padding: 10px 12px !important; }',
      '[data-af-role="calendar"].af-compact .ct { margin-bottom: 4px !important; }',
      '',
      '/* Role: editor (timetable, notes cards) */',
      '[data-af-role="editor"][data-af-density="empty"] { padding: 10px 13px !important; }',
      '[data-af-role="editor"].af-compact { padding-bottom: 10px !important; }',
      '',
      '/* Role: timer (align flush top, scale dial cleanly in short/tiny windows) */',
      '[data-af-role="timer"].af-tight { justify-content: flex-start !important; align-self: start !important; }',
      'html[data-af-vp~="short"] [data-af-role="timer"] { padding: 10px 12px !important; --pr: clamp(112px, min(34vw, calc(100dvh - 160px)), 185px) !important; }',
      'html[data-af-vp~="tiny"] [data-af-role="timer"] { padding: 12px 10px !important; --pr: clamp(144px, min(62vw, calc(100dvh - 280px)), 215px) !important; }',
      'html[data-af-vp~="short"] .vw.on :is(.card, .wc:not(.wc-lk)) { padding: 9px 11px !important; }',
      'html[data-af-vp~="short"] #v-dash > .hero { padding: 9px 12px !important; }',
      '',
      '/* Dynamic orphan elimination when container marks an empty row gap */',
      '[data-af-span="full"] { grid-column: 1 / -1 !important; }'
    ].join('\n');
    (document.head || document.documentElement).appendChild(st);
  }

  /* ---------- 2. Viewport classification ---------- */
  function updateViewportMode() {
    var w = window.innerWidth || 1280;
    var h = window.innerHeight || 720;
    var flags = [];
    if (w <= 420) flags.push('tiny');
    else if (w < 600) flags.push('narrow');
    else if (w < 960) flags.push('half');
    else flags.push('desktop');
    if (h <= 560) flags.push('short');
    var val = flags.join(' ');
    if (document.documentElement.getAttribute('data-af-vp') !== val) {
      selfMut = true;
      document.documentElement.setAttribute('data-af-vp', val);
      selfMut = false;
    }
    return flags;
  }

  /* ---------- 3. Functionality classifier ---------- */
  function classifyRole(el, viewId) {
    if (!el) return 'tracker';
    if (el.classList.contains('pomo-timer')) return 'timer';
    if (el.classList.contains('ssr') || el.id === 'pomSubCard' || el.querySelector('#pomSubChart')) return 'media';
    if (el.id === 'schedCard' || el.classList.contains('nt-card')) return 'editor';
    if (el.classList.contains('mn-stat') || el.classList.contains('bd-stat') || el.classList.contains('pom-study')) return 'counter';
    var dw = el.closest('.dash-w');
    if (dw) {
      if (dw.id === 'dw-cal') return 'calendar';
      if (dw.id === 'dw-progress' || dw.id === 'dw-goal') return 'counter';
      if (dw.id === 'dw-habits' || dw.id === 'dw-tasks' || dw.id === 'dw-check' || dw.id === 'dw-meds' || dw.id === 'dw-plan') return 'list';
      if (dw.id === 'dw-screentime') return 'media';
    }
    if (el.id === 'schedPanel-calendar' || el.querySelector('#calGrid, .pcal, .pc-grid')) return 'calendar';
    if (el.classList.contains('pom-logc') || el.querySelector('#pomLog, #mnTx, #mnGoals, #pHist, .pd-hist, .mn-list, .rempty, .mn-empty')) return 'list';
    if (el.parentElement && (el.parentElement.id === 'upscSubs' || el.parentElement.id === 'upscCustomBooks')) return 'list';
    if (viewId === 'road' || viewId === 'ai' || viewId === 'block' || viewId === 'body' || viewId === 'period') return 'tracker';
    return 'tracker';
  }

  /* ---------- 4. Content density detector ---------- */
  function detectDensity(el, role) {
    if (role === 'timer' || role === 'calendar') return 'normal';
    var hasEmptyMarker = !!el.querySelector(EMPTY_MARK_SEL);
    var txt = (el.textContent || '').replace(/\s+/g, ' ').trim();
    // Exclude heading text when testing empty messages
    var head = el.querySelector('.ct, .mn-h, .cna, .pom-k');
    var bodyTxt = head ? txt.slice(Math.min(txt.length, (head.textContent || '').trim().length)).trim() : txt;

    if (hasEmptyMarker) {
      // If card has actual list items alongside an empty toggle, it's not empty
      var realRows = el.querySelectorAll('.hr, .sr, .trow, .mn-row, .bi, .nt-item, [data-dc]').length;
      if (realRows === 0) return 'empty';
    }
    if (role === 'list' || role === 'media') {
      var rows = el.querySelectorAll('.hr, .sr, .trow, .mn-row, .mn-cr, .bi, .ci, .nt-item, .p-row, [data-dc], .rempty').length;
      if (rows === 0 && (EMPTY_RE.test(bodyTxt) || /no (study time|sessions|active tab|transactions|items|logs|history)|nothing (logged|to show)|not set/i.test(bodyTxt))) {
        return 'empty';
      }
      if (rows <= 2 && bodyTxt.length < 180) return 'compact';
      if (rows >= 6) return 'dense';
      return 'normal';
    }
    if (role === 'editor') {
      if (el.classList.contains('nt-card') && txt.length < 60) return 'compact';
      return 'normal';
    }
    if (role === 'counter') {
      return txt.length < 80 ? 'compact' : 'normal';
    }
    // Tracker
    var pills = el.querySelectorAll('li, .rm-i, .mbk-step, .bd-stat, .pc-btn, button').length;
    if (bodyTxt.length < 45 && pills <= 1) return 'empty';
    if (pills <= 3 && bodyTxt.length < 170) return 'compact';
    return 'normal';
  }

  /* ---------- 5. Empty-space measurement ---------- */
  function isSkipped(el) {
    if (!el || el.nodeType !== 1) return true;
    if (el.hasAttribute('data-af-skip')) return true;
    if (el.classList.contains('wc-lk')) return true;
    /* Canvas items carry exact user/chosen sizes (--cw/--ch); AutoFit must not shrink their padding or auto-height them */
    if (el.classList.contains('cv-item') || (el.closest && el.closest('.cv-canvas'))) return true;
    if (el.classList.contains('has-w') || el.classList.contains('fl-sized') || el.classList.contains('dash-w-sized')) return true;
    var dw = el.closest('.dash-w');
    if (dw && (dw.classList.contains('has-w') || dw.classList.contains('dash-w-sized'))) return true;
    if (el.closest('.ov, .mo, #v-draw, #v-wall')) return true;
    if (el.offsetParent === null) return true;
    return false;
  }

  function measureContentBottom(el, topFloor) {
    var maxB = topFloor;
    var kids = el.children;
    for (var i = 0; i < kids.length; i++) {
      var ch = kids[i];
      if (ch.classList.contains('flr-wrap') || ch.classList.contains('dragHandle') || ch.classList.contains('resizeHandle')) continue;
      var r = ch.getBoundingClientRect();
      if (r.height <= 0 || r.width <= 0) continue;
      var cs = getComputedStyle(ch);
      if (cs.position === 'absolute' || cs.position === 'fixed') continue;
      var mb = parseFloat(cs.marginBottom) || 0;
      var b = r.bottom + mb;
      if (b > maxB) maxB = b;
    }
    return maxB;
  }

  /* ---------- 6. Container packing for orphan slots ---------- */
  function packOrphans(view) {
    // Only adjust auto-span when NOT in manual edit/reorder mode
    var editing = document.body.classList.contains('fl-edit') || !!view.querySelector('.reorder-on');
    view.querySelectorAll('[data-af-span="full"]').forEach(function (el) {
      if (editing) { el.removeAttribute('data-af-span'); return; }
      el.removeAttribute('data-af-span');
    });
    if (editing) return;
    if (window.innerWidth < 640) return;

    // Auto-expand the last orphan card in 2-col or 3-col plain grids (only when it leaves an empty slot)
    var grids = view.querySelectorAll('.mn-grid, #dashWidgets');
    for (var g = 0; g < grids.length; g++) {
      var grid = grids[g];
      if (getComputedStyle(grid).display !== 'grid') continue;
      // Leave #dashWidgets alone if custom widths exist (managed by index.html breakpoints & user resize)
      if (grid.id === 'dashWidgets') continue;
      var visible = Array.prototype.slice.call(grid.children).filter(function (c) {
        return c.offsetParent !== null && getComputedStyle(c).display !== 'none';
      });
      // For Money's 2-col grid, ensure Goals card spans full width when Transactions + By category sit above
      if (grid.classList.contains('mn-grid') && window.innerWidth >= 820) {
        var wrap = grid.children[1];
        if (wrap && getComputedStyle(wrap).display === 'contents' && wrap.children.length === 2) {
          var goals = wrap.children[1];
          if (goals && !goals.classList.contains('has-w')) {
            goals.setAttribute('data-af-span', 'full');
          }
        }
      }
    }
  }

  /* ---------- 7. Main scan pass ---------- */
  function scan(targetTab) {
    if (paused) return [];
    if (!targetTab && document.documentElement.classList.contains('m2028-swiping')) {
      schedule(180);
      return lastReport;
    }
    var vpFlags = updateViewportMode();
    var view = targetTab ? document.getElementById('v-' + targetTab) : document.querySelector('.vw.on');
    if (!view || !view.id) return [];
    var viewId = view.id.replace(/^v-/, '');
    if (SKIP_TABS[viewId]) return [];
    // Never fight user drag/resize modes
    if (document.body.classList.contains('fl-edit') || view.querySelector('.reorder-on')) return [];

    var cards = view.querySelectorAll(CARD_SEL);
    var entries = [];
    var reads = [];

    // Phase 1: Batch ALL DOM reads (zero layout thrashing)
    for (var i = 0; i < cards.length; i++) {
      var el = cards[i];
      /* Strip stale AutoFit compaction left from before the card joined the canvas layout */
      if (el.classList.contains('cv-item') || (el.closest && el.closest('.cv-canvas'))) {
        if (el.classList.contains('af-compact') || el.classList.contains('af-tight') || el.hasAttribute('data-af-role') || el.hasAttribute('data-af-density')) {
          el.classList.remove('af-compact', 'af-tight');
          el.removeAttribute('data-af-role');
          el.removeAttribute('data-af-density');
          delete el.__afSig;
        }
        continue;
      }
      if (isSkipped(el)) continue;
      var rect = el.getBoundingClientRect();
      if (rect.height < 40 || rect.width < 60) continue;
      var cs = getComputedStyle(el);
      var pt = parseFloat(cs.paddingTop) || 0;
      var pb = parseFloat(cs.paddingBottom) || 0;
      var bt = parseFloat(cs.borderTopWidth) || 0;
      var bb = parseFloat(cs.borderBottomWidth) || 0;
      var role = classifyRole(el, viewId);
      var density = detectDensity(el, role);
      var contentB = measureContentBottom(el, rect.top + bt + pt);
      var innerB = rect.bottom - bb - pb;
      var emptyY = Math.max(0, Math.round(innerB - contentB));
      var emptyRatio = rect.height > 0 ? +(emptyY / rect.height).toFixed(2) : 0;
      var sig = role + '|' + density + '|' + el.children.length + '|' + (el.textContent || '').length + '|' + vpFlags.join(',') + '|' + Math.round(rect.width);
      reads.push({
        el: el, role: role, density: density, sig: sig,
        rect: rect, emptyY: emptyY, emptyRatio: emptyRatio,
        padTB: pt + pb
      });
    }

    // Phase 2: Batch ALL DOM writes
    selfMut = true;
    try {
      for (var j = 0; j < reads.length; j++) {
        var it = reads[j];
        var node = it.el;
        var shouldCompact = (it.density === 'empty') || (it.emptyY > 18) || (it.emptyRatio > 0.14);
        var shouldTight = (it.role !== 'calendar') && (shouldCompact || it.density === 'compact' || it.role === 'timer');

        if (node.__afSig !== it.sig || node.dataset.afDensity !== it.density) {
          node.__afSig = it.sig;
          node.dataset.afRole = it.role;
          node.dataset.afDensity = it.density;
          node.classList.toggle('af-tight', shouldTight);
          node.classList.toggle('af-compact', shouldCompact && it.role !== 'timer');
        }
        entries.push({
          id: node.id || (node.parentElement && node.parentElement.id) || '',
          role: it.role,
          density: it.density,
          w: Math.round(it.rect.width),
          h: Math.round(it.rect.height),
          emptyY: it.emptyY,
          emptyRatio: it.emptyRatio,
          compacted: node.classList.contains('af-compact'),
          tight: node.classList.contains('af-tight')
        });
      }
      packOrphans(view);
    } finally {
      selfMut = false;
    }

    lastReport = entries;
    return entries;
  }

  /* ---------- 8. Debounced scheduling ---------- */
  function schedule(delay) {
    if (paused) return;
    if (timer) clearTimeout(timer);
    timer = setTimeout(function () {
      timer = 0;
      if (rafId) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(function () {
        rafId = 0;
        scan();
      });
    }, typeof delay === 'number' ? delay : 100);
  }

  function reset() {
    selfMut = true;
    try {
      document.querySelectorAll('.af-compact, .af-tight, [data-af-role], [data-af-density], [data-af-span]').forEach(function (el) {
        el.classList.remove('af-compact', 'af-tight');
        el.removeAttribute('data-af-role');
        el.removeAttribute('data-af-density');
        el.removeAttribute('data-af-span');
        delete el.__afSig;
      });
      document.documentElement.removeAttribute('data-af-vp');
    } finally {
      selfMut = false;
    }
  }

  /* ---------- 9. Observers & startup ---------- */
  function start() {
    injectCSS();
    updateViewportMode();

    window.addEventListener('resize', function () { schedule(120); }, { passive: true });
    window.addEventListener('orientationchange', function () { schedule(180); }, { passive: true });

    if (window.ResizeObserver) {
      ro = new ResizeObserver(function () { schedule(150); });
      var app = document.getElementById('appShell') || document.body;
      ro.observe(app);
    }

    mo = new MutationObserver(function (muts) {
      if (selfMut || paused) return;
      if (document.documentElement.classList.contains('m2028-swiping')) { schedule(180); return; }
      var hit = false;
      for (var i = 0; i < muts.length; i++) {
        var m = muts[i];
        if (m.type === 'attributes') {
          if (m.attributeName && m.attributeName.indexOf('data-af-') === 0) continue;
          if (m.attributeName === 'class' && m.target && m.target.classList && m.target.classList.contains('vw')) {
            hit = true; break;
          }
          continue;
        }
        if (m.type === 'childList') {
          var t = m.target;
          if (t && t.closest && t.closest('.vw.on')) { hit = true; break; }
        }
      }
      if (hit) schedule(120);
    });
    mo.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });

    // Initial passes as deferred modules hydrate tabs
    schedule(250);
    setTimeout(function () { schedule(0); }, 1100);
    setTimeout(function () { schedule(0); }, 2600);
  }

  window.M2028AutoFit = {
    scan: scan,
    report: function () { return lastReport.slice(); },
    pause: function (v) { paused = !!v; if (!paused) schedule(50); },
    reset: reset,
    version: '1.0.0'
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start, { once: true });
  } else {
    start();
  }
})();
