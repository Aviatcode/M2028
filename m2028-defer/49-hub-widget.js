
(function(){
  // Screen Time & Productivity Hub Controller
  function fmtSec(sec) {
    if (!sec || sec < 1) return '0m';
    var h = Math.floor(sec / 3600);
    var m = Math.floor((sec % 3600) / 60);
    return h > 0 ? (h + 'h ' + m + 'm') : (m + 'm');
  }

  function getTodayKey() {
    var d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  // Screen time follows the account, but is kept PER DEVICE: each laptop that runs the extension writes
  // into its own bucket (screenTimeDevices[deviceId]) instead of one shared number, so signing into the
  // same account on a second computer adds its time instead of overwriting the first computer's.
  var _stPushAt = 0, _stPushTot = -1;
  var MAX_DEVICES = 5;
  var STALE_DEVICE_MS = 30 * 24 * 60 * 60 * 1000;
  var SVG_EDIT = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>';
  function esc(t) { return String(t == null ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function stDeviceTag(st) {
    var d = st && st.device;
    return (d && d.id) ? { id: d.id, name: d.name || 'Device' } : { id: 'legacy', name: 'This device' };
  }
  // Same wording the extension uses, so a name looks the same wherever it is created.
  function defaultDeviceName() {
    try {
      var ua = navigator.userAgent || '', plat = String((navigator.userAgentData && navigator.userAgentData.platform) || navigator.platform || '');
      var os = /Mac/i.test(plat) ? 'Mac' : /Win/i.test(plat) ? 'Windows PC' : /CrOS/i.test(ua) ? 'Chromebook' : /Linux|X11/i.test(plat) ? 'Linux PC' : 'Computer';
      var br = /Edg\//.test(ua) ? 'Edge' : (navigator.brave ? 'Brave' : /Chrome/.test(ua) ? 'Chrome' : 'Browser');
      return os + ' (' + br + ')';
    } catch (e) { return 'Computer'; }
  }
  // GitHub and GitHub Pages (this app lives on aviatcode.github.io) count as work, even for sites saved earlier as "other".
  function effCat(dom, cat) {
    return /(^|\.)(github\.com|github\.io|github\.dev|githubusercontent\.com|gitlab\.com)$/.test(String(dom || '')) ? 'productive' : (cat || 'other');
  }
  // Devices that haven't pushed in 30+ days are dropped the next time ANY device pushes.
  function pruneStaleDevices(map) {
    var now = Date.now(), out = {};
    Object.keys(map || {}).forEach(function(id) {
      var d = map[id];
      if (d && (now - (d.at || 0)) <= STALE_DEVICE_MS) out[id] = d;
    });
    return out;
  }
  function stMyUid() { try { return (typeof _user !== 'undefined' && _user && _user.id) || ''; } catch (e) { return ''; } }
  // The extension in this browser belongs to ONE account: the first one that signs in here. Another account or a guest on this
  // browser does not get its screen time.
  function stLinked() {
    var u = stMyUid(), o = '';
    try { o = localStorage.getItem('m2028_st_owner') || ''; } catch (e) {}
    if (!o) { if (u) { try { localStorage.setItem('m2028_st_owner', u); } catch (e) {} } return true; }
    return o === u;
  }
  window.m2028LinkScreenTime = function () {
    var u = stMyUid(); if (!u) return;
    if (!confirm('Add this browser\u2019s screen time to this account from now on?\n\nIt will stop going to the account it is linked to now.')) return;
    try { localStorage.setItem('m2028_st_owner', u); } catch (e) {}
    try { window.renderScreenTimeWidget(); } catch (e) {}
  };
  function liveDeviceIds(map) { return Object.keys(map || {}).filter(function(id) { var d = map[id]; return d && !d.rm; }); }
  function pushScreenTime(today, st) {
    try {
      if (typeof S === 'undefined' || !S.s || !localStorage.getItem('sb-lvzcctsqcpikisdzztot-auth-token')) return;
      if (!stLinked()) return;
      var tot = Math.round(st.totalSeconds || 0), now = Date.now();
      if (!tot) return;
      if ((tot === _stPushTot && now - _stPushAt < 300000) || (now - _stPushAt < 30000 && tot - _stPushTot < 300)) return;
      var dev = stDeviceTag(st);
      var map = pruneStaleDevices(S.g('screenTimeDevices') || {});
      var cl = map[dev.id], known = !!(cl && !cl.rm);
      // 5 devices per account. A 6th laptop is not added until one is removed from the widget.
      if (!known && liveDeviceIds(map).length >= MAX_DEVICES) { window.__stDevFull = true; return; }
      window.__stDevFull = false;
      // Same number as before: only re-send every 5 minutes, so a bucket lost to a race heals itself.
      if (known && cl.date === today && (cl.totalSeconds || 0) >= tot && now - (cl.at || 0) < 300000 && cl.days) { _stPushTot = tot; return; }
      var doms = {}, ent = Object.entries(st.domains || {}).sort(function(a, b) { return (b[1].seconds || 0) - (a[1].seconds || 0); }).slice(0, 15);
      ent.forEach(function(x) { doms[x[0]] = { seconds: Math.round(x[1].seconds || 0), category: effCat(x[0], x[1].category), title: x[1].title || '' }; if (x[1].sp) doms[x[0]].sp = { p: Math.round(x[1].sp.p || 0), w: Math.round(x[1].sp.w || 0) }; });
      _stPushAt = now; _stPushTot = tot;
      map = Object.assign({}, map);
      var e = { name: dev.name, date: today, totalSeconds: tot, domains: doms, at: now, first: (cl && cl.first) || now, days: st.days || (cl && cl.days) || {} };
      if (cl && cl.nm !== undefined) { e.nm = cl.nm; e.nmAt = cl.nmAt; }
      map[dev.id] = e;
      // Older versions put every computer into one shared bucket called 'legacy'. Now that this one has its own id, retire it.
      if (dev.id !== 'legacy' && map.legacy && !map.legacy.rm) map.legacy = { rm: 1, at: now, first: map.legacy.first || 0 };
      S.s('screenTimeDevices', map);
    } catch (e) {}
  }
  // Every registered device (up to 5) with today's own time, plus the combined total / top sites.
  function combinedScreenTimeToday(today, liveStats) {
    var map = {}, myId = null;
    try { map = (typeof S !== 'undefined' && S.g) ? (S.g('screenTimeDevices') || {}) : {}; } catch (e) {}
    var linked = stLinked();
    // Requiring totalSeconds > 0 meant the "belongs to another account" hint (and its "Add it to this
    // account instead" link) stayed completely hidden until this browser had accumulated real tracked
    // time today — so a device that was only just set up, or hasn't been actively used yet today, showed
    // no sign anything needed fixing. liveStats existing at all already means the extension is reporting
    // for today, which is enough to surface the mismatch and the fix for it.
    window.__stOther = !linked && !!stMyUid() && !!liveStats;
    if (!linked) liveStats = null;
    if (liveStats && liveStats.totalSeconds) {
      var dev = stDeviceTag(liveStats), ex = map[dev.id], known = !!(ex && !ex.rm);
      if (known || liveDeviceIds(map).length < MAX_DEVICES) {
        myId = dev.id;
        if (!known || ex.date !== today || (ex.totalSeconds || 0) < liveStats.totalSeconds) {
          map = Object.assign({}, map);
          var o = { name: dev.name, date: today, totalSeconds: liveStats.totalSeconds, domains: liveStats.domains || {}, first: (ex && ex.first) || window.__stFirst || (window.__stFirst = Date.now()) };
          if (ex && ex.nm !== undefined) { o.nm = ex.nm; o.nmAt = ex.nmAt; }
          map[dev.id] = o;
        }
      }
    }
    var now = Date.now();
    var _ids = liveDeviceIds(map);
    if (_ids.some(function(i) { return i !== 'legacy'; })) _ids = _ids.filter(function(i) { return i !== 'legacy'; });
    var all = _ids.map(function(id) { return Object.assign({ id: id }, map[id]); })
      .filter(function(d) { return (now - (d.at || now)) <= STALE_DEVICE_MS; })
      .sort(function(a, b) { return ((a.first || 0) - (b.first || 0)) || (a.id < b.id ? -1 : 1); })
      .slice(0, MAX_DEVICES);
    all.forEach(function(d, i) { d.n = i + 1; d.todaySeconds = d.date === today ? (d.totalSeconds || 0) : 0; });
    if (liveStats && liveStats.days && myId) all.forEach(function(d) { if (d.id === myId) d.days = Object.assign({}, d.days || {}, liveStats.days); });
    var totalSeconds = 0, domains = {};
    all.forEach(function(d) {
      if (d.date !== today) return;
      totalSeconds += d.totalSeconds || 0;
      Object.entries(d.domains || {}).forEach(function(x) {
        var k = x[0], v = x[1] || {};
        var cur = domains[k] || { seconds: 0, title: v.title || k, category: effCat(k, v.category) };
        cur.seconds += v.seconds || 0;
        if (v.sp) { cur.sp = cur.sp || { p: 0, w: 0 }; cur.sp.p += v.sp.p || 0; cur.sp.w += v.sp.w || 0; }
        if (v.title) cur.title = v.title;
        cur.category = effCat(k, v.category || cur.category);
        domains[k] = cur;
      });
    });
    return { totalSeconds: totalSeconds, domains: domains, all: all, myId: myId };
  }
  function deviceLabel(d) { return (d.nm && String(d.nm).trim()) || ('Device ' + d.n); }
  // ---- Yesterday / Today / 7 days ----
  function keyAgo(n) { var d = new Date(); d.setDate(d.getDate() - n); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function rangeKeys(r) { return r === 'yesterday' ? [keyAgo(1)] : r === 'week' ? [0, 1, 2, 3, 4, 5, 6].map(keyAgo) : [keyAgo(0)]; }
  function compactDays(all, today) {
    var out = {};
    Object.keys(all || {}).filter(function(k) { return /^\d{4}-\d{2}-\d{2}$/.test(k) && k <= today && k >= keyAgo(8); }).sort().forEach(function(k) {
      var day = all[k]; if (!day || !day.totalSeconds) return;
      var doms = {};
      Object.entries(day.domains || {}).sort(function(a, b) { return (b[1].seconds || 0) - (a[1].seconds || 0); }).slice(0, 15).forEach(function(x) {
        doms[x[0]] = { seconds: Math.round(x[1].seconds || 0), category: effCat(x[0], x[1].category), title: x[1].title || '' };
        if (x[1].sp) doms[x[0]].sp = { p: Math.round(x[1].sp.p || 0), w: Math.round(x[1].sp.w || 0) };
      });
      out[k] = { t: Math.round(day.totalSeconds), d: doms };
    });
    return out;
  }
  function dayOf(d, key) {
    if (d.date === key) return { t: d.totalSeconds || 0, d: d.domains || {} };
    var x = d.days && d.days[key];
    return x ? { t: x.t || 0, d: x.d || {} } : null;
  }
  function rangeStats(all, keys) {
    var total = 0, domains = {}, per = {};
    (all || []).forEach(function(d) {
      var sum = 0;
      keys.forEach(function(k) {
        var x = dayOf(d, k); if (!x) return;
        sum += x.t;
        Object.entries(x.d).forEach(function(e) {
          var cur = domains[e[0]] || { seconds: 0, title: (e[1] && e[1].title) || e[0], category: effCat(e[0], e[1] && e[1].category) };
          cur.seconds += (e[1] && e[1].seconds) || 0;
          if (e[1] && e[1].sp) { cur.sp = cur.sp || { p: 0, w: 0 }; cur.sp.p += e[1].sp.p || 0; cur.sp.w += e[1].sp.w || 0; }
          domains[e[0]] = cur;
        });
      });
      per[d.id] = sum; total += sum;
    });
    return { total: total, domains: domains, per: per };
  }
  window.__stRange = window.__stRange || 'today';
  function wireStWidget() {
    var box = document.getElementById('dw-screentime');
    if (!box || box.__stWired) return;
    box.__stWired = true;
    box.addEventListener('click', function(ev) {
      var t = ev.target.closest ? ev.target.closest('[data-r]') : null;
      if (t) window.__stRange = t.getAttribute('data-r');
      else if (ev.target.closest && ev.target.closest('button,a,input,select')) return;
      // any tap on the widget asks the extension for fresh numbers and redraws
      try { window.postMessage({ from: 'M2028_PAGE', type: 'TIME_REQUEST' }, '*'); } catch (e) {}
      window.renderScreenTimeWidget();
    });
  }
  function renderDeviceBreakdown(all, myId) {
    var el = document.getElementById('wDeviceBreakdown');
    if (!el) return;
    window.__stMyId = myId;
    var full = !myId && all && all.length >= MAX_DEVICES && window.__stDevFull;
    if ((!all || !all.length) && !window.__stOther) { el.style.display = 'none'; el.innerHTML = ''; return; }
    all = all || [];
    var key = JSON.stringify([all.map(function(d) { return [d.id, deviceLabel(d), fmtSec(d.todaySeconds), d.name]; }), myId, !!full, !!window.__stOther]);
    if (el.__dk === key) return;     // nothing changed: do not rebuild the rows
    el.__dk = key;
    el.style.display = 'block';
    var btn = 'class="btn b-gh sm" style="padding:2px 6px;min-width:0;line-height:1;display:inline-flex;align-items:center"';
    el.innerHTML = '<div style="font-size:10px;font-weight:600;color:var(--mt);margin-bottom:5px;text-transform:uppercase;letter-spacing:0.5px">Devices (' + all.length + '/' + MAX_DEVICES + ')</div>' +
      '<div style="display:flex;align-items:center;justify-content:space-between;padding:4px 0 5px;margin-bottom:3px;font-size:12px;border-bottom:1px solid var(--b)"><b style="color:var(--tx)">Total' + (all.length > 1 ? ' (all devices)' : '') + '</b><b style="color:var(--ai);font-variant-numeric:tabular-nums">' + fmtSec(all.reduce(function(t, d) { return t + (d.todaySeconds || 0); }, 0)) + '</b></div>' +
      all.map(function(d) {
        var me = d.id === myId;
        return '<div style="display:flex;align-items:center;gap:6px;padding:3px 0;font-size:11px">' +
          '<span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--tx)">' +
            (me ? '<span title="This device" style="display:inline-block;width:6px;height:6px;border-radius:50%;background:var(--ai);margin-right:5px;vertical-align:middle"></span>' : '') +
            '<b>' + esc(deviceLabel(d)) + '</b>' + (d.name ? ' <span style="color:var(--mt)">' + esc(d.name) + '</span>' : '') +
          '</span>' +
          '<span style="color:var(--m2);font-weight:600;flex-shrink:0;font-variant-numeric:tabular-nums">' + fmtSec(d.todaySeconds) + '</span>' +
          '<button ' + btn + ' data-act="ren" data-id="' + esc(d.id) + '" title="Rename">' + SVG_EDIT + '</button>' +
          (me ? '' : '<button ' + btn + ' data-act="rm" data-id="' + esc(d.id) + '" title="Remove this device">&times;</button>') +
        '</div>';
      }).join('') +
      (full ? '<div style="font-size:10.5px;color:var(--mt);margin-top:4px">This computer is not listed: the account already has 5 devices. Remove one to add it.</div>' : '') +
      (window.__stOther ? '<div style="font-size:10.5px;color:var(--mt);margin-top:6px;line-height:1.5">This browser\u2019s screen time belongs to another account, so it is not added here. <a href="#" data-act="link" style="color:var(--ai)">Add it to this account instead</a></div>' : '');
    el.onclick = function(ev) {
      var b = ev.target.closest ? ev.target.closest('[data-act]') : null;
      if (!b) return;
      var act = b.getAttribute('data-act');
      if (act === 'link') { ev.preventDefault(); window.m2028LinkScreenTime(); }
      else if (act === 'ren') window.renameDevice(b.getAttribute('data-id'));
      else window.removeDevice(b.getAttribute('data-id'));
    };
  }
  window.renameDeviceTo = function(id, name) {
    try {
      var map = Object.assign({}, S.g('screenTimeDevices') || {}), d = map[id];
      if (!d) return;
      name = String(name || '').trim().slice(0, 24);
      map[id] = Object.assign({}, d, { nm: name, nmAt: Date.now() });
      S.s('screenTimeDevices', map);
      if (id === window.__stMyId && name) {
        window.postMessage({ from: 'M2028_PAGE', type: 'SET_DEVICE_NAME', name: name }, '*');
        // on the extension's own page there is no content script to receive that message, so save it directly
        try {
          if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
            chrome.storage.local.get(['m2028_device'], function(r) { var dv = r && r.m2028_device; if (dv && dv.id === id) chrome.storage.local.set({ m2028_device: Object.assign({}, dv, { named: true }) }); });
          }
          localStorage.setItem('m2028_dev_asked_' + id, '1');
        } catch (e) {}
      }
      window.renderScreenTimeWidget();
    } catch (e) {}
  };
  window.renameDevice = function(id) {
    try {
      var map = S.g('screenTimeDevices') || {}, d = map[id];
      if (!d) return;
      var cur = (d.nm && String(d.nm).trim()) || '';
      var name = prompt('Name for this device (leave empty to go back to "Device 1", "Device 2"…):', cur);
      if (name === null) return;
      window.renameDeviceTo(id, name);
    } catch (e) {}
  };
  window.removeDevice = function(id) {
    try {
      if (id === window.__stMyId) return;
      var map = Object.assign({}, S.g('screenTimeDevices') || {}), d = map[id];
      if (!d) return;
      if (!confirm('Remove this device from the list? Its time for today disappears. If that computer is still using M2028 it is added back automatically, as long as there is room.')) return;
      map[id] = { rm: 1, at: Date.now(), first: d.first || 0, nm: d.nm, nmAt: d.nmAt };
      if (map[id].nm === undefined) { delete map[id].nm; delete map[id].nmAt; }
      S.s('screenTimeDevices', map);
      window.renderScreenTimeWidget();
    } catch (e) {}
  };
  window.renderScreenTimeWidget = async function() {
    var today = getTodayKey();
    var liveStats = null;

    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
      try {
        var res = await new Promise(function(r) { chrome.storage.local.get(['m2028_time_stats', 'm2028_device'], r); });
        liveStats = (res && res.m2028_time_stats) ? res.m2028_time_stats[today] : null;
        window.__stExtDays = (res && res.m2028_time_stats) || null;
        // This branch only runs when the page itself has direct chrome.storage access (loaded as the
        // extension's own page). m2028_time_stats has no device identity of its own — only content.js's
        // postMessage bridge (the normal hosted-website path) attaches one. Without this, every session
        // that hits this branch falls back to the same 'legacy' id in stDeviceTag() below, so two
        // different machines would land in the SAME screenTimeDevices bucket instead of separate ones.
        // Mirror content.js's ensureDevice() here so this path gets its own real per-device identity too.
        if (liveStats && liveStats.totalSeconds) {
          var dev = res && res.m2028_device;
          if (!dev || !dev.id) {
            dev = { id: 'dev_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8), name: defaultDeviceName() };
            try { chrome.storage.local.set({ m2028_device: dev }); } catch (e) {}
          } else if (!dev.name || dev.name === 'This device') {
            dev = Object.assign({}, dev, { name: defaultDeviceName() });
            try { chrome.storage.local.set({ m2028_device: dev }); } catch (e) {}
          }
          liveStats = Object.assign({}, liveStats, { device: dev });
        }
      } catch(e) {}
    }

    if (!liveStats) {
      try {
        var local = JSON.parse(localStorage.getItem('m2028_time_stats') || '{}');
        liveStats = local[today] || null;
      } catch(e) {}
    }

    if (liveStats && liveStats.totalSeconds && !(liveStats.device && liveStats.device.id)) {
      var ld = null;
      try { ld = JSON.parse(localStorage.getItem('m2028_device_local') || 'null'); } catch (e) {}
      if (!ld || !ld.id) {
        ld = { id: 'dev_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8), name: defaultDeviceName() };
        try { localStorage.setItem('m2028_device_local', JSON.stringify(ld)); } catch (e) {}
      }
      liveStats = Object.assign({}, liveStats, { device: ld });
    }
    var _allDays = null;
    try { _allDays = JSON.parse(localStorage.getItem('m2028_time_stats') || '{}'); } catch (e) { _allDays = {}; }
    if (window.__stExtDays) { _allDays = Object.assign({}, _allDays, window.__stExtDays); }
    if (liveStats) liveStats = Object.assign({}, liveStats, { days: compactDays(_allDays, today) });
    wireStWidget();
    if (liveStats && liveStats.totalSeconds) {
      pushScreenTime(today, liveStats);      // this device tracks time (laptop + extension): share its bucket with the account
    }
    // Combine every device's bucket for today (this one included) instead of showing just one device's number.
    var stats = combinedScreenTimeToday(today, liveStats);
    if (!stats) stats = { totalSeconds: 0, domains: {}, all: [], myId: null };
    var range = window.__stRange || 'today';
    if (range !== 'today') {
      var ri = rangeStats(stats.all, rangeKeys(range));
      stats = { totalSeconds: ri.total, domains: ri.domains, myId: stats.myId, all: (stats.all || []).map(function(d) { return Object.assign({}, d, { todaySeconds: ri.per[d.id] || 0 }); }) };
    }
    var lblEl = document.getElementById('wStLabel');
    var lblTxt = range === 'yesterday' ? "Yesterday's Active Time" : range === 'week' ? 'Last 7 Days · avg ' + fmtSec(Math.round(stats.totalSeconds / 7)) + '/day' : "Today's Active Time";
    if (lblEl && lblEl.textContent !== lblTxt) lblEl.textContent = lblTxt;
    document.querySelectorAll('#wStTabs [data-r]').forEach(function(b) { b.className = 'btn sm ' + (b.getAttribute('data-r') === range ? 'b-ai' : 'b-gh'); });

    var totalEl = document.getElementById('wScreenTimeVal');
    var scoreEl = document.getElementById('wProdScoreVal');
    var listEl = document.getElementById('wTopSitesList');

    if (totalEl && totalEl.textContent !== fmtSec(stats.totalSeconds)) totalEl.textContent = fmtSec(stats.totalSeconds);

    var entries = Object.entries(stats.domains || {});
    var prodSec = 0, wasteSec = 0;
    entries.forEach(function(item) {
      var r = item[1], s = r.seconds || 0, sp = r.sp || { p: 0, w: 0 };
      var spP = Math.min(s, sp.p || 0), spW = Math.min(s - spP, sp.w || 0), rest = s - spP - spW;
      // video time is judged by its title (extension); everything else by the site's category
      prodSec += spP + (r.category === 'productive' ? rest : 0);
      wasteSec += spW + ((r.category === 'entertainment' || r.category === 'social') ? rest : 0);
    });
    var splitEl = document.getElementById('wVidSplit');
    if (splitEl) {
      var splitTxt = stats.totalSeconds > 0 ? '\u2705 Productive ' + fmtSec(prodSec) + '  \u00b7  \ud83d\uddd1\ufe0f Time wasted ' + fmtSec(wasteSec) : '';
      if (splitEl.textContent !== splitTxt) splitEl.textContent = splitTxt;
      splitEl.style.display = splitTxt ? 'block' : 'none';
    }

    var score = Math.round((prodSec / Math.max(stats.totalSeconds, 1)) * 100);
    if (scoreEl && scoreEl.textContent !== score + '%') scoreEl.textContent = score + '%';

    if (listEl) {
      if (entries.length === 0) {
        if (listEl.__dk !== '#empty' + range) {
          listEl.__dk = '#empty' + range;
          listEl.innerHTML = '<div style="font-size:11px;color:var(--mt);padding:6px 0;text-align:center">No active tab history recorded ' + (range === 'today' ? 'today' : range === 'yesterday' ? 'yesterday' : 'in the last 7 days') + '.</div>';
        }
      } else {
        entries.sort(function(a, b) { return b[1].seconds - a[1].seconds; });
        var top = entries.slice(0, 5);
        var max = top[0][1].seconds || 1;
        var dk = top.map(function(x) { return x[0] + ':' + x[1].category; }).join('|');
        var rows = listEl.children;
        if (listEl.__dk === dk && rows.length === top.length) {
          // Same sites in the same order: update the numbers and bars in place. Rebuilding the list on every
          // redraw recreated every favicon <img>, and fresh images paint blank until they load (visible flash).
          top.forEach(function(item, i) {
            var t = rows[i].querySelector('[data-t]'), b = rows[i].querySelector('[data-b]');
            var txt = fmtSec(item[1].seconds), w = Math.round((item[1].seconds / max) * 100) + '%';
            if (t && t.textContent !== txt) t.textContent = txt;
            if (b && b.style.width !== w) b.style.width = w;
          });
        } else {
          listEl.__dk = dk;
          listEl.innerHTML = top.map(function(item) {
            var dom = item[0];
            var data = item[1];
            var pct = Math.round((data.seconds / max) * 100);
            var fav = 'https://www.google.com/s2/favicons?domain=' + dom + '&sz=32';
            var catColor = data.category === 'productive' ? 'var(--ai)' : data.category === 'entertainment' ? 'var(--bd)' : 'var(--up)';
            return '<div style="display:flex;align-items:center;gap:8px;padding:4px 0">' +
              '<img src="' + fav + '" style="width:16px;height:16px;border-radius:3px" onerror="this.style.display=\'none\'">' +
              '<div style="flex:1;min-width:0">' +
                '<div style="display:flex;justify-content:space-between;font-size:11px;margin-bottom:2px">' +
                  '<span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--tx)">' + dom + '</span>' +
                  '<span data-t style="font-weight:600;color:var(--tx)">' + fmtSec(data.seconds) + '</span>' +
                '</div>' +
                '<div style="height:3px;background:var(--s2);border-radius:2px;overflow:hidden"><div data-b style="height:100%;width:' + pct + '%;background:' + catColor + ';border-radius:2px"></div></div>' +
              '</div>' +
            '</div>';
          }).join('');
        }
      }
    }
    renderDeviceBreakdown(stats.all, stats.myId);
    askDeviceNameOnce(stats.all, stats.myId, liveStats && liveStats.device);
  };
  // A computer that has never been named asks once, so two computers can't end up looking the same.
  function askDeviceNameOnce(all, myId, dev) {
    try {
      if (!myId || myId === 'legacy' || window.__stAsking || document.hidden) return;
      var map = S.g('screenTimeDevices') || {}, saved = map[myId];
      if (!saved || saved.rm) return;                              // not shared to the account yet: ask on a later refresh
      if (saved.nm && String(saved.nm).trim()) return;             // already named
      if (dev && (dev.named || dev.asked)) return;
      var k = 'm2028_dev_asked_' + myId;
      if (localStorage.getItem(k)) return;
      window.__stAsking = true;
      setTimeout(function() {
        try {
          localStorage.setItem(k, '1');
          if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
            chrome.storage.local.get(['m2028_device'], function(r) { var d = r && r.m2028_device; if (d && d.id === myId) chrome.storage.local.set({ m2028_device: Object.assign({}, d, { asked: true }) }); });
          }
          var name = prompt('New device detected.\n\nWhat should this computer be called in your Screen Time list? For example "My Mac" or "College laptop".\n(You can change it later with the pencil icon.)', (saved.name && saved.name !== 'This device') ? saved.name : defaultDeviceName());
          if (name !== null) {
            name = name.trim().slice(0, 24);
            if (name) window.renameDeviceTo(myId, name);
          }
        } catch (e) {}
        window.__stAsking = false;
      }, 800);
    } catch (e) {}
  }

  // Hub Modal Handlers
  window.openExtensionHubModal = function(tab) {
    var t = tab || 'tracker';
    // With the browser extension installed, send these widgets to the extension hub instead of the in-page modal.
    // (The extension has no Stopwatch/Clock, so those still open the in-page modal.)
    var extTab = { tracker: 'time', search: 'search', timer: 'pomo' }[t];
    if (extTab && document.documentElement.hasAttribute('data-m2028-ext')) {
      window.postMessage({ from: 'M2028_PAGE', type: 'OPEN_EXT_HUB', tab: extTab }, '*');
      return;
    }
    openMo('extHubMo');
    switchHubModalTab(t);
  };


  window.switchHubModalTab = function(tab) {
    document.querySelectorAll('.hub-m-tab').forEach(function(b) {
      var isT = b.id === 'hmt-' + tab;
      b.className = 'btn sm ' + (isT ? 'b-ai' : 'b-gh') + ' hub-m-tab';
    });
    document.querySelectorAll('.hub-m-panel').forEach(function(p) {
      p.style.display = p.id === 'hmp-' + tab ? 'block' : 'none';
    });
    if (tab === 'tracker') {
      window.renderScreenTimeWidget();
      // Populate modal tracker
      var tot = document.getElementById('wScreenTimeVal');
      var scr = document.getElementById('wProdScoreVal');
      var lst = document.getElementById('wTopSitesList');
      if (tot && document.getElementById('hubMoTotalTime')) document.getElementById('hubMoTotalTime').textContent = tot.textContent;
      if (scr && document.getElementById('hubMoScore')) document.getElementById('hubMoScore').textContent = scr.textContent;
      if (lst && document.getElementById('hubMoSitesList')) document.getElementById('hubMoSitesList').innerHTML = lst.innerHTML;
    } else if (tab === 'notes') {
      var a = document.getElementById('hubMoNotesArea');
      if (a) {
        // Synced notes first (shared with the extension); the old device-only copy is only a fallback
        a.value = S.go('hubNotes', '') || localStorage.getItem('ext_m2028_scratchpad') || '';
        updateNotesWords(a.value);
        a.oninput = function() {
          S.s('hubNotes', a.value);
          updateNotesWords(a.value);
        };
      }
    }
  };

  function updateNotesWords(txt) {
    var el = document.getElementById('hubMoNotesCount');
    if (!el) return;
    var words = txt.trim() ? txt.trim().split(/\s+/).length : 0;
    el.textContent = words + ' words · ' + txt.length + ' chars';
  }

  /* pick up notes changed by the extension or another device while this page is open (never while typing) */
  setInterval(function() {
    var a = document.getElementById('hubMoNotesArea');
    if (!a || document.activeElement === a) return;
    var v = S.go('hubNotes', '');
    if (typeof v === 'string' && a.value !== v) { a.value = v; updateNotesWords(v); }
  }, 1500);

  window.hubCopyNotes = function() {
    var a = document.getElementById('hubMoNotesArea');
    if (a) {
      navigator.clipboard.writeText(a.value);
      banner('Notes copied to clipboard!');
    }
  };

  // Modal Stopwatch State
  var swRun = false, swStart = 0, swAcc = 0, swTimer = null, swLaps = [];
  window.hubSwToggle = function() {
    var btn = document.getElementById('hubMoSwStart');
    var lap = document.getElementById('hubMoSwLap');
    var res = document.getElementById('hubMoSwReset');
    if (!swRun) {
      swRun = true;
      swStart = Date.now();
      swTimer = setInterval(renderSw, 40);
      if (btn) btn.textContent = 'Pause';
      if (lap) lap.disabled = false;
      if (res) res.disabled = false;
    } else {
      swRun = false;
      swAcc += (Date.now() - swStart);
      clearInterval(swTimer);
      if (btn) btn.textContent = 'Resume';
      if (lap) lap.disabled = true;
    }
  };
  function renderSw() {
    var el = document.getElementById('hubMoSwTime');
    if (!el) return;
    var ms = swAcc + (swRun ? (Date.now() - swStart) : 0);
    var cs = Math.floor((ms % 1000) / 10);
    var s = Math.floor(ms / 1000) % 60;
    var m = Math.floor(ms / 60000) % 60;
    var h = Math.floor(ms / 3600000);
    el.textContent = String(h).padStart(2,'0') + ':' + String(m).padStart(2,'0') + ':' + String(s).padStart(2,'0') + '.' + String(cs).padStart(2,'0');
  }
  window.hubSwLap = function() {
    var cur = swAcc + (Date.now() - swStart);
    swLaps.unshift({ num: swLaps.length + 1, time: cur });
    var container = document.getElementById('hubMoSwLaps');
    if (container) {
      container.innerHTML = swLaps.map(function(l) {
        return '<div style="display:flex;justify-content:space-between;padding:5px 10px;background:var(--s2);border-radius:6px;font-size:12px"><span>Lap ' + l.num + '</span><span style="font-weight:600">' + (l.time/1000).toFixed(2) + 's</span></div>';
      }).join('');
    }
  };
  window.hubSwReset = function() {
    swRun = false; clearInterval(swTimer); swAcc = 0; swStart = 0; swLaps = [];
    var el = document.getElementById('hubMoSwTime');
    if (el) el.textContent = '00:00:00.00';
    var btn = document.getElementById('hubMoSwStart');
    if (btn) btn.textContent = 'Start';
    var lap = document.getElementById('hubMoSwLap');
    var res = document.getElementById('hubMoSwReset');
    if (lap) lap.disabled = true;
    if (res) res.disabled = true;
    var container = document.getElementById('hubMoSwLaps');
    if (container) container.innerHTML = '';
  };

  // Modal Clock State
  function tickClock() {
    var now = new Date();
    var el = document.getElementById('hubMoClockTime');
    var dt = document.getElementById('hubMoClockDate');
    if (el) el.textContent = now.toLocaleTimeString('en-US');
    if (dt) dt.textContent = now.toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'short', day: 'numeric' });
    var tzs = [['hubMoUtc','UTC'],['hubMoNy','America/New_York'],['hubMoLon','Europe/London'],['hubMoTko','Asia/Tokyo']];
    tzs.forEach(function(item) {
      var e = document.getElementById(item[0]);
      if (e) {
        try { e.textContent = now.toLocaleTimeString('en-US', { timeZone: item[1], hour: '2-digit', minute: '2-digit' }); } catch(x){}
      }
    });
  }
  setInterval(function(){var mo=document.getElementById("extHubMo");if(mo&&mo.classList.contains("op"))tickClock()}, 1000);
  document.addEventListener("click",function(e){try{if(e.target&&e.target.closest&&e.target.closest("#hmt-clock"))setTimeout(tickClock,0)}catch(_){}},true);

  // Modal Timer State
  var tRem = 25 * 60, tTot = 25 * 60, tRun = false, tInt = null;
  window.hubSetTimer = function(min) {
    tTot = min * 60; tRem = tTot; tRun = false; clearInterval(tInt);
    var b = document.getElementById('hubMoTimerStart');
    if (b) b.textContent = 'Start Focus';
    var l = document.getElementById('hubMoTimerLabel');
    if (l) l.textContent = 'Ready to Focus';
    renderTimer();
  };
  window.hubTimerToggle = function() {
    var b = document.getElementById('hubMoTimerStart');
    var l = document.getElementById('hubMoTimerLabel');
    if (!tRun) {
      tRun = true;
      if (b) b.textContent = 'Pause';
      if (l) l.textContent = 'Focusing...';
      tInt = setInterval(function() {
        if (tRem > 0) {
          tRem--; renderTimer();
          if (tRem === 0) {
            tRun = false; clearInterval(tInt);
            if (b) b.textContent = 'Start Focus';
            if (l) l.textContent = 'Completed! 🎉';
            playChime();
          }
        }
      }, 1000);
    } else {
      tRun = false; clearInterval(tInt);
      if (b) b.textContent = 'Resume';
      if (l) l.textContent = 'Paused';
    }
  };
  window.hubTimerReset = function() {
    tRun = false; clearInterval(tInt); tRem = tTot; renderTimer();
    var b = document.getElementById('hubMoTimerStart');
    if (b) b.textContent = 'Start Focus';
    var l = document.getElementById('hubMoTimerLabel');
    if (l) l.textContent = 'Ready to Focus';
  };
  function renderTimer() {
    var el = document.getElementById('hubMoTimerTime');
    if (!el) return;
    var m = Math.floor(tRem / 60);
    var s = tRem % 60;
    el.textContent = String(m).padStart(2,'0') + ':' + String(s).padStart(2,'0');
  }
  window.M2028Hub = {
    getState: function() {
      return {
        timerRun: tRun,
        timerRemainingSec: tRem,
        timerTotalSec: tTot,
        swRun: swRun,
        swElapsedMs: swAcc + (swRun ? (Date.now() - swStart) : 0),
        swLapsCount: swLaps.length
      };
    },
    open: function(tab) {
      if (typeof window.openExtHubMo === 'function') window.openExtHubMo(tab || 'tracker');
      return true;
    },
    timerStart: function(opts) {
      opts = opts || {};
      var secs = null;
      if (typeof opts.seconds === 'number' && isFinite(opts.seconds) && opts.seconds > 0) {
        secs = Math.max(5, Math.min(43200, Math.round(opts.seconds)));
      } else if (typeof opts.minutes === 'number' && isFinite(opts.minutes) && opts.minutes > 0) {
        secs = Math.max(5, Math.min(43200, Math.round(opts.minutes * 60)));
      }
      if (secs !== null) { tTot = secs; tRem = secs; }
      else if (tRem <= 0) { tRem = tTot; }
      tRun = false; clearInterval(tInt);
      renderTimer();
      window.hubTimerToggle();
      if (opts.open !== false && typeof window.openExtHubMo === 'function') window.openExtHubMo('timer');
      return window.M2028Hub.getState();
    },
    timerPause: function() {
      if (tRun) window.hubTimerToggle();
      return window.M2028Hub.getState();
    },
    timerResume: function(opts) {
      opts = opts || {};
      if (!tRun) {
        if (tRem <= 0) tRem = tTot;
        window.hubTimerToggle();
      }
      if (opts.open && typeof window.openExtHubMo === 'function') window.openExtHubMo('timer');
      return window.M2028Hub.getState();
    },
    timerReset: function() {
      window.hubTimerReset();
      return window.M2028Hub.getState();
    },
    swStart: function(opts) {
      opts = opts || {};
      if (!swRun) window.hubSwToggle();
      if (opts.open !== false && typeof window.openExtHubMo === 'function') window.openExtHubMo('stopwatch');
      return window.M2028Hub.getState();
    },
    swPause: function() {
      if (swRun) window.hubSwToggle();
      return window.M2028Hub.getState();
    },
    swLap: function() {
      if (swRun || swAcc > 0) window.hubSwLap();
      return window.M2028Hub.getState();
    },
    swReset: function() {
      window.hubSwReset();
      return window.M2028Hub.getState();
    },
    setNotes: function(opts) {
      opts = opts || {};
      var cur = S.go('hubNotes', '') || '';
      var txt = String(opts.text || '');
      var next = opts.append ? (cur ? cur + '\n' + txt : txt) : txt;
      S.s('hubNotes', next);
      var a = document.getElementById('hubMoNotesArea');
      if (a) { a.value = next; updateNotesWords(next); }
      return { length: next.length };
    }
  };
  function playChime() {
    return; /* M2028: only the main Pomodoro timer and medicine/task reminders make sound */
    try {
      var ctx = new (window.AudioContext || window.webkitAudioContext)();
      [523.25, 659.25, 783.99, 1046.50].forEach(function(freq, i) {
        var osc = ctx.createOscillator();
        var g = ctx.createGain();
        osc.frequency.value = freq;
        g.gain.setValueAtTime(0, ctx.currentTime + i * 0.12);
        g.gain.linearRampToValueAtTime(0.25, ctx.currentTime + i * 0.12 + 0.02);
        g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + i * 0.12 + 1.1);
        osc.connect(g); g.connect(ctx.destination);
        osc.start(ctx.currentTime + i * 0.12);
        osc.stop(ctx.currentTime + i * 0.12 + 1.2);
      });
    } catch(e){}
  }

  // Modal Quick Search
  window.hubPresetSearch = function(p) {
    var inp = document.getElementById('hubMoSearchInp');
    if (inp) { inp.value = p + ' '; inp.focus(); }
  };
  window.hubExecuteSearch = function(raw) {
    var q = raw.trim();
    if (!q) return;
    var m = q.match(/^(g|yt|gh|w|r|ddg)\s+(.*)/i);
    var url = '';
    if (m) {
      var eng = m[1].toLowerCase();
      var term = encodeURIComponent(m[2].trim());
      if (eng === 'yt') url = 'https://www.youtube.com/results?search_query=' + term;
      else if (eng === 'gh') url = 'https://github.com/search?q=' + term;
      else if (eng === 'w') url = 'https://en.wikipedia.org/wiki/Special:Search?search=' + term;
      else if (eng === 'r') url = 'https://www.reddit.com/search/?q=' + term;
      else if (eng === 'ddg') url = 'https://duckduckgo.com/?q=' + term;
      else url = 'https://www.google.com/search?q=' + term;
    } else {
      url = 'https://www.google.com/search?q=' + encodeURIComponent(q);
    }
    window.open(url, '_blank');
  };

  // Initial render of screen time widget
  try { window.renderScreenTimeWidget(); } catch (e) {}
})();
