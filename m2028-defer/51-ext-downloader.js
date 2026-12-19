
/* M2028 extension downloader: packs the extension's files (served next to this page) into a .zip in the browser. */
(function () {
  'use strict';
  // Folder (relative to this page) that holds the extension files. '' = same folder as index.html.
  var EXT_BASE = '';
  var ZIP_NAME = 'M2028-extension.zip';
  var ZIP_FOLDER = 'M2028-extension';
  // Chrome refuses to load the extension without these
  var REQUIRED = ['manifest.json', 'background.js', 'content.js', 'detect.js', 'wallpaper-bridge.js', 'popup.html', 'popup.js', 'block-ui.js',
    'blocked.html', 'blocked.js', 'options.html', 'options.js', 'favicon-32.png', 'icon-192.png'];
  // Nice to have; skipped quietly if they are not on the site
  var OPTIONAL = ['video-watch.js', 'popup.css', 'options.css', 'leaf-icons.css', 'stickers.js', 'offscreen.html', 'offscreen.js', 'index.html',
    'pom-duo.webp', 'sussurus1.mp3', 'icon-512.png', 'apple-touch-icon.png', 'favicon.ico'];

  var busy = false;
  var IS_NATIVE = !!(window.Capacitor && typeof window.Capacitor.isNativePlatform === 'function' && window.Capacitor.isNativePlatform());

  // ---------- minimal ZIP writer (no compression, so no library is needed) ----------
  var CRC_TABLE = (function () {
    var t = [], c, n, k;
    for (n = 0; n < 256; n++) { c = n; for (k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1); t[n] = c >>> 0; }
    return t;
  })();
  function crc32(buf) {
    var crc = 0xFFFFFFFF;
    for (var i = 0; i < buf.length; i++) crc = (crc >>> 8) ^ CRC_TABLE[(crc ^ buf[i]) & 0xFF];
    return (crc ^ 0xFFFFFFFF) >>> 0;
  }
  function makeZip(files) {
    var enc = new TextEncoder(), now = new Date();
    var dosTime = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
    var dosDate = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
    var parts = [], central = [], offset = 0;
    files.forEach(function (f) {
      var name = enc.encode(f.name), crc = crc32(f.data), size = f.data.length;
      var lh = new DataView(new ArrayBuffer(30));
      lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true); lh.setUint16(8, 0, true);
      lh.setUint16(10, dosTime, true); lh.setUint16(12, dosDate, true); lh.setUint32(14, crc, true);
      lh.setUint32(18, size, true); lh.setUint32(22, size, true); lh.setUint16(26, name.length, true); lh.setUint16(28, 0, true);
      parts.push(lh.buffer, name, f.data);
      var ch = new DataView(new ArrayBuffer(46));
      ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true);
      ch.setUint16(10, 0, true); ch.setUint16(12, dosTime, true); ch.setUint16(14, dosDate, true); ch.setUint32(16, crc, true);
      ch.setUint32(20, size, true); ch.setUint32(24, size, true); ch.setUint16(28, name.length, true);
      ch.setUint16(30, 0, true); ch.setUint16(32, 0, true); ch.setUint16(34, 0, true); ch.setUint16(36, 0, true);
      ch.setUint32(38, 0, true); ch.setUint32(42, offset, true);
      central.push(ch.buffer, name);
      offset += 30 + name.length + size;
    });
    var cdSize = 0;
    central.forEach(function (p) { cdSize += p.byteLength !== undefined ? p.byteLength : p.length; });
    var end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
    end.setUint32(12, cdSize, true); end.setUint32(16, offset, true);
    return new Blob(parts.concat(central, [end.buffer]), { type: 'application/zip' });
  }

  // ---------- fetching ----------
  // Every updater request carries a fresh query string. GitHub Pages and other hosts keep files in a
  // 10-minute CDN cache; a plain no-cache fetch can still be answered with the old copy, so the site
  // would keep seeing the old manifest and never offer the update. A unique URL always reaches the
  // current deploy, which is what makes "the website updated" reach the extension immediately.
  function bustUrl(url) {
    try { var u = new URL(url); if (/^https?:$/.test(u.protocol)) u.searchParams.set('m2028t', String(Date.now())); return u.href; } catch (e) { return url; }
  }
  function fetchFile(name) {
    var url = bustUrl(new URL(EXT_BASE + name, location.href).href);
    return fetch(url, { cache: 'no-store' }).then(function (res) {
      if (!res.ok) return null;
      var type = (res.headers.get('content-type') || '').toLowerCase();
      // some hosts answer a missing file with their HTML page; don't pack that by mistake
      if (type.indexOf('text/html') > -1 && !/\.html$/.test(name)) return null;
      return res.arrayBuffer().then(function (b) { return new Uint8Array(b); });
    }).catch(function () { return null; });
  }

  var toastEl = null, toastT = null;
  function toast(msg, bad, ms, copy) {
    if (!toastEl) {
      toastEl = document.createElement('div'); toastEl.id = 'xdlToast';
      toastEl.style.cssText = 'position:fixed;left:50%;bottom:84px;transform:translateX(-50%);z-index:99999;max-width:min(92vw,460px);padding:11px 16px;border-radius:12px;background:var(--s1,#17181c);color:var(--tx,#eee);border:1px solid var(--b2,rgba(128,128,128,.3));box-shadow:0 12px 40px rgba(0,0,0,.45);font-size:13px;line-height:1.45;text-align:center';
      document.body.appendChild(toastEl);
    }
    toastEl.textContent = msg; toastEl.style.color = bad ? 'var(--rd,#e86060)' : 'var(--tx,#eee)'; toastEl.style.display = 'block';
    if (copy) {
      var b = document.createElement('button'); b.textContent = 'Copy ' + copy;
      b.style.cssText = 'display:block;margin:8px auto 0;padding:5px 12px;border-radius:8px;border:1px solid var(--b2,rgba(128,128,128,.3));background:transparent;color:inherit;font:inherit;font-size:12px;cursor:pointer';
      b.onclick = function () { try { navigator.clipboard.writeText(copy); } catch (e) {} b.textContent = 'Copied'; };
      toastEl.appendChild(b);
    }
    clearTimeout(toastT); toastT = setTimeout(function () { toastEl.style.display = 'none'; }, ms || 8000);
  }
  function setStatus(msg, bad) {
    var el = document.getElementById('xdlStatus');
    if (!el) { if (msg) toast(msg, bad); return; }
    el.textContent = msg || '';
    el.style.color = bad ? 'var(--rd,#e86060)' : 'var(--m2,#8a8f98)';
  }

  function build() {
    if (busy) return;
    planFiles().then(buildNow);
  }
  function buildNow() {
    if (busy) return;
    busy = true;
    var btn = document.getElementById('xdlBtn');
    if (btn) btn.disabled = true;
    var all = REQUIRED.concat(OPTIONAL), done = 0, got = [], missingReq = [], missingOpt = [];
    setStatus('Packing 0 / ' + all.length + ' files…');
    // fetch a few at a time
    var i = 0;
    function worker() {
      if (i >= all.length) return Promise.resolve();
      var name = all[i++];
      return fetchFile(name).then(function (data) {
        done++;
        setStatus('Packing ' + done + ' / ' + all.length + ' files…');
        if (data) got.push({ name: ZIP_FOLDER + '/' + name, data: data });
        else (REQUIRED.indexOf(name) > -1 ? missingReq : missingOpt).push(name);
        return worker();
      });
    }
    Promise.all([worker(), worker(), worker(), worker()]).then(function () {
      if (missingReq.length) {
        setStatus('Could not find these required files on the site: ' + missingReq.join(', ') + '. Upload them next to index.html and try again.', true);
        return;
      }
      got.sort(function (a, b) { return a.name < b.name ? -1 : 1; });
      var blob = makeZip(got);
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = ZIP_NAME;
      document.body.appendChild(a); a.click(); document.body.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
      setStatus('Downloaded ' + ZIP_NAME + ' (' + got.length + ' files).' +
        (missingOpt.length ? ' Not on the site, so left out: ' + missingOpt.join(', ') + '.' : ''));
    }).catch(function () {
      setStatus('Something went wrong while packing the extension. Please try again.', true);
    }).then(function () {
      busy = false;
      if (btn) btn.disabled = false;
    });
  }

  // ---------- card ----------
  var CSS = '.xdl-mini{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:0 0 10px;font-size:12px;line-height:1.4;color:var(--m2,#8a8f98)}' +
    '.xdl-mini .go{display:inline-flex;align-items:center;gap:6px;padding:6px 11px;border-radius:8px;border:none;background:var(--ai,#4fd8a0);color:var(--on-ai-solid,#04281c);font:inherit;font-weight:700;font-size:12px;cursor:pointer}' +
    '.xdl-mini .go:disabled{opacity:.6;cursor:wait}' +
    '.xdl-mini .st{font-size:11px;min-height:14px;width:100%}' +
    '.xdl-mini .chip{font-size:10.5px;padding:2px 8px;border-radius:10px;font-weight:600;background:var(--a2,rgba(79,216,160,.14));color:var(--ai-text,var(--ai,#4fd8a0))}' +
    '.xdl-mini details{width:100%;margin-top:2px}' +
    '.xdl-mini details summary{cursor:pointer;color:var(--m2,#8a8f98);font-size:11.5px}' +
    '.xdl-mini ol{margin:8px 0 0;padding-left:20px}.xdl-mini li{margin:4px 0}' +
    '.xdl-mini code{padding:1px 6px;border-radius:6px;background:rgba(128,128,128,.18);font-size:12px}' +
    '.xdl-mini .cp{margin-left:6px;padding:2px 8px;border-radius:8px;border:1px solid var(--b,rgba(128,128,128,.28));background:transparent;color:inherit;font:inherit;font-size:11px;cursor:pointer}';
  function injectCss() {
    if (document.getElementById('xdl-style')) return;
    var s = document.createElement('style'); s.id = 'xdl-style'; s.textContent = CSS; document.head.appendChild(s);
  }
  var STEPS =
    '<ol>' +
    '<li>Download the zip and unzip it. You get a folder called <b>' + ZIP_FOLDER + '</b>.</li>' +
    '<li>Open <code>chrome://extensions</code> in Chrome, Edge or Brave <button class="cp" id="xdlCopy">Copy</button> and switch on <b>Developer mode</b>.</li>' +
    '<li>Click <b>Load unpacked</b> and choose the unzipped folder.</li>' +
    '<li>Open the extension\u2019s <b>Details</b> and switch on <b>Allow in Incognito</b>, so blocks apply there too.</li>' +
    '<li>Come back and refresh this page. This tab then unlocks the controls.</li>' +
    '</ol>';

  // ---------- file list straight from manifest.json (so a file the manifest names can never be forgotten) ----------
  function planFiles() {
    return fetchFile('manifest.json').then(function (d) {
      if (!d) return;
      var m; try { m = JSON.parse(new TextDecoder().decode(d)); } catch (e) { return; }
      var req = [], opt = [];
      function clean(p) { if (typeof p !== 'string') return ''; p = p.replace(/^\.?\//, ''); return (!p || /[*:]/.test(p) || p.indexOf('..') > -1) ? '' : p; }
      function add(list, p) { p = clean(p); if (p && list.indexOf(p) < 0) list.push(p); }
      function icons(x) { if (typeof x === 'string') add(req, x); else if (x) Object.keys(x).forEach(function (k) { add(req, x[k]); }); }
      if (m.background) { add(req, m.background.service_worker); (m.background.scripts || []).forEach(function (p) { add(req, p); }); add(req, m.background.page); }
      (m.content_scripts || []).forEach(function (c) { (c.js || []).forEach(function (p) { add(req, p); }); (c.css || []).forEach(function (p) { add(req, p); }); });
      var act = m.action || m.browser_action || m.page_action;
      if (act) { add(req, act.default_popup); icons(act.default_icon); }
      icons(m.icons);
      add(req, m.options_page); if (m.options_ui) add(req, m.options_ui.page);
      if (m.side_panel) add(req, m.side_panel.default_path);
      if (m.chrome_url_overrides) Object.keys(m.chrome_url_overrides).forEach(function (k) { add(req, m.chrome_url_overrides[k]); });
      if (m.declarative_net_request && m.declarative_net_request.rule_resources) m.declarative_net_request.rule_resources.forEach(function (r) { add(req, r.path); });
      (m.web_accessible_resources || []).forEach(function (w) { (typeof w === 'string' ? [w] : (w.resources || [])).forEach(function (p) { add(opt, p); }); });
      req.forEach(function (n) { if (REQUIRED.indexOf(n) < 0) REQUIRED.push(n); var k = OPTIONAL.indexOf(n); if (k > -1) OPTIONAL.splice(k, 1); });
      opt.forEach(function (n) { if (REQUIRED.indexOf(n) < 0 && OPTIONAL.indexOf(n) < 0) OPTIONAL.push(n); });
    });
  }

  function toastOnce(k, m) {
    try { var f = 'm2028_toast_' + k + '_' + latest; if (sessionStorage.getItem(f)) return; sessionStorage.setItem(f, '1'); } catch (e) {}
    toast(m, true, 20000);
  }
  // ---------- one-click install / update: the page writes the files into a folder you pick once ----------
  var linkedName = null, nextSteps = null;
  function oneClickOK() { return typeof window.showDirectoryPicker === 'function' && !STORE; }
  function idbOpen() {
    return new Promise(function (res, rej) {
      var r = indexedDB.open('m2028-ext-updater', 1);
      r.onupgradeneeded = function () { r.result.createObjectStore('h'); };
      r.onsuccess = function () { res(r.result); }; r.onerror = function () { rej(r.error); };
    });
  }
  function getDirHandle() {
    return idbOpen().then(function (db) { return new Promise(function (res) { var q = db.transaction('h').objectStore('h').get('dir'); q.onsuccess = function () { res(q.result || null); }; q.onerror = function () { res(null); }; }); }).catch(function () { return null; });
  }
  function putDirHandle(h) {
    return idbOpen().then(function (db) { return new Promise(function (res) { var t = db.transaction('h', 'readwrite'); t.objectStore('h').put(h, 'dir'); t.oncomplete = function () { res(); }; t.onerror = function () { res(); }; }); }).catch(function () {});
  }
  function refreshLinked() { return getDirHandle().then(function (h) { linkedName = h ? h.name : null; }); }
  function scanRefs(data) {
    var t = new TextDecoder().decode(data), out = [], m, re = /(?:src|href)\s*=\s*["']([^"':?#]+\.(?:js|css|png|webp|svg|mp3|woff2?|ico))["']/gi;
    while ((m = re.exec(t))) { var p = m[1].replace(/^\.\//, ''); if (p.indexOf('..') < 0 && p.charAt(0) !== '/') out.push(p); }
    return out;
  }
  async function fetchPlan(setMsg) {
    await planFiles();
    var queue = REQUIRED.concat(OPTIONAL), seen = {}, files = [], missing = [], done = 0;
    queue.forEach(function (n) { seen[n] = 1; });
    while (queue.length) {
      var batch = queue.splice(0, 4);
      var res = await Promise.all(batch.map(function (n) { return fetchFile(n); }));
      res.forEach(function (data, i) {
        var n = batch[i]; done++; setMsg('Downloading ' + done + ' / ' + (done + queue.length) + '…');
        if (data) {
          files.push({ name: n, data: data });
          if (/\.html$/.test(n) && n !== 'index.html') scanRefs(data).forEach(function (r) {
            if (seen[r]) return; seen[r] = 1; queue.push(r);
            if (/\.js$/.test(r) && REQUIRED.indexOf(r) < 0) REQUIRED.push(r);   // a script a page loads must exist
          });
        } else if (REQUIRED.indexOf(n) > -1) missing.push(n);
      });
    }
    return { files: files, missing: missing };
  }
  async function writeFile(dir, name, data) {
    var parts = name.split('/'), d = dir;
    for (var i = 0; i < parts.length - 1; i++) d = await d.getDirectoryHandle(parts[i], { create: true });
    var fh = await d.getFileHandle(parts[parts.length - 1], { create: true });
    var w = await fh.createWritable(); await w.write(data); await w.close();
  }
  async function ensurePerm(h) {
    var o = { mode: 'readwrite' };
    if ((await h.queryPermission(o)) === 'granted') return true;
    return (await h.requestPermission(o)) === 'granted';
  }
  async function hasPerm(h) { try { return (await h.queryPermission({ mode: 'readwrite' })) === 'granted'; } catch (e) { return false; } }
  async function folderVersion(h) {
    try { var f = await (await h.getFileHandle('manifest.json')).getFile(); var m = JSON.parse(await f.text()); return m.version || ''; } catch (e) { return null; }
  }
  async function oneClick(forcePick, silent) {
    if (busy) return;
    busy = true; nextSteps = null;
    var say = silent ? function () {} : setStatus;
    var btn = document.getElementById('xdlOne'); if (btn) btn.disabled = true;
    try {
      var h = forcePick ? null : await getDirHandle();
      if (h) {
        if (silent) { if (!(await hasPerm(h))) return; }
        else if (!(await ensurePerm(h))) { setStatus('Permission was not given. Click again and choose Allow.', true); return; }
      } else {
        if (silent) return;
        try { h = await window.showDirectoryPicker({ id: 'm2028ext', mode: 'readwrite' }); }
        catch (e) {
          if (e && e.name === 'AbortError') return;
          setStatus('Your browser would not open that folder. Chrome does not let websites write inside AppData, Program Files or other system folders. Choose a normal folder such as C:\\Users\\you\\M2028-Extension (a new folder in your user folder or in Documents).', true); return;
        }
        await putDirHandle(h);
      }
      linkedName = h.name;
      // Chrome runs the extension from ONE folder. Writing files anywhere else changes nothing, so check before writing.
      var cur = (window.m2028ExtState || {}).version || '';
      if (isInstalled() && cur) {
        var fv = await folderVersion(h);
        if (fv === null || (fv !== cur && fv !== latest)) {
          if (silent) toastOnce('wrongfolder', 'The automatic update could not run: the linked folder is not the one Chrome loaded the extension from. Click Update available, then Use a different folder.'); else setStatus('This is not the folder Chrome loaded the extension from' + (fv ? ' (it holds v' + fv + ', Chrome runs v' + cur + ')' : ' (no M2028 files in it)') + '. Click \u201cUse a different folder\u201d and choose the folder shown as \u201cLoaded from\u201d on the extension\u2019s Details page at ' + EXT_URL + '.', true);
          return;
        }
      }
      say('Downloading the files\u2026');
      var plan = await fetchPlan(say);
      if (plan.missing.length) {
        setStatus('These files are not on the site yet: ' + plan.missing.join(', ') + '. Upload them next to index.html, then try again. Nothing in your folder was changed.', true);
        return;
      }
      var wsig = sigOf(plan.files);
      // Stamp the build into version_name. Even when a deploy changes only popup.js / detect.js and the
      // version number stays the same, the running extension now sees a different manifest token, which
      // its self-updater already treats as a new build and reloads for. Without the stamp a same-version
      // file change would be written to disk but the old code would keep running until a manual reload.
      var stamp = wsig ? crc32(new TextEncoder().encode(wsig)).toString(36) : '';
      var main = plan.files.filter(function (f) { return f.name !== 'manifest.json'; });
      var man = plan.files.filter(function (f) { return f.name === 'manifest.json'; });
      if (stamp && man.length) {
        try {
          var mm = JSON.parse(new TextDecoder().decode(man[0].data));
          mm.version_name = (mm.version_name || mm.version || '') + ' rev ' + stamp;
          man[0] = { name: 'manifest.json', data: new TextEncoder().encode(JSON.stringify(mm)) };
        } catch (e) {}
      }
      var all = main.concat(man);   // manifest last: a half-finished update never shows the new version
      for (var i = 0; i < all.length; i++) { say('Writing ' + (i + 1) + ' / ' + all.length + '\u2026'); await writeFile(h, all[i].name, all[i].data); }
      try { if (wsig) localStorage.setItem(SIG_KEY, wsig); } catch (e) {}
      if (isInstalled()) {
        try { localStorage.setItem('m2028_ext_updchk', JSON.stringify({ v: latest, at: Date.now(), f: h.name })); } catch (e) {}
        try { window.postMessage({ from: 'M2028_PAGE', type: 'EXT_RELOAD' }, '*'); } catch (e) {}
        if (silent) {
          // Quiet update: never reload the page while you are typing; refresh it as soon as you switch away from this tab.
          var rl = function () { if (document.hidden) location.reload(); };
          if (document.hidden) setTimeout(function () { location.reload(); }, 1500);
          else document.addEventListener('visibilitychange', rl);
        } else {
          setStatus('Updated \u2713 The extension reloads itself and this page refreshes.');
          setTimeout(function () { location.reload(); }, 3000);
        }
      } else {
        nextSteps = h.name;
        if (!popOpen) toast('Files are ready in the folder \u201c' + h.name + '\u201d. Open ' + EXT_URL + ', switch on Developer mode, click Load unpacked and choose that folder (remove an old M2028 card that says Failed to load first). Then refresh this page.', false, 30000, EXT_URL);
      }
    } catch (e) {
      setStatus('Something went wrong: ' + ((e && e.message) || e), true);
    } finally {
      busy = false;
      if (nextSteps && popOpen) paint(); else if (!nextSteps) { var b2 = document.getElementById('xdlOne'); if (b2) b2.disabled = false; }
    }
  }
  function oneClickHtml(installed, hasNew) {
    var linked = !!linkedName;
    var lbl = !linked ? 'Set up one-click updates' : (hasNew ? 'Update now \u2192 v' + latest : (installed ? 'Update now' : 'Install the files'));
    var h = '<div class="row"><button class="big" id="xdlOne">' + lbl + '</button></div>';
    h += '<div class="note">' + (linked
      ? 'Writes the new files straight into your folder <b>' + ea(linkedName) + '</b> and reloads the extension. No terminal.'
      : 'Choose a folder you can keep, for example a new one inside Documents. The page puts the extension there; after that every update is this one click.') + '</div>';
    h += '<div class="st" id="xdlStatus"></div>';
    if (!isMobile) h += '<details style="margin-top:10px"><summary class="note" style="cursor:pointer">Keep updating even when this site is closed</summary>' +
      '<div class="note" style="margin-top:6px">Run this once in ' + (isWin ? '<b>PowerShell</b>' : '<b>Terminal</b>') + '. The computer then checks the site for a new extension build in the background and the extension reloads itself, even if M2028 is not open.<br><code>' + ea(installCmd()) + '</code> <button class="cp" data-copy="' + ea(installCmd()) + '">Copy</button></div></details>';
    if (nextSteps) {
      h += '<div style="font-weight:600;margin-top:8px">Files are ready. One last step, only once:</div><ol>' +
        '<li>Open <code>' + EXT_URL + '</code>' + cpBtn(EXT_URL) + ' and switch on <b>Developer mode</b>. If an old M2028 card says <i>Failed to load</i>, click <b>Remove</b> on it first.</li>' +
        '<li>Click <b>Load unpacked</b> and choose the folder <b>' + ea(nextSteps) + '</b>.</li>' +
        '<li>Refresh this page.</li></ol>';
    }
    if (linked) h += '<div class="note" style="margin-top:6px"><a href="#" id="xdlChange" style="color:inherit;text-decoration:underline">Use a different folder</a></div>';
    h += '<details style="margin-top:10px"><summary class="note" style="cursor:pointer">Use the terminal instead</summary>' + stepsHtml(installed) + '</details>';
    return h;
  }

  // ---------- popup (opened from the Extension button on the main page) ----------
  var latest = null, popOpen = false;
  // The updater used to look ONLY at the version number in manifest.json, so changing popup.js / content.js / popup.css without bumping
  // the version never counted as an update. latestSig is a fingerprint of the extension's own files; when it differs from the one
  // saved after the last update, the extension counts as out of date even if the version number is unchanged.
  var SIG_FILES = ['manifest.json', 'background.js', 'content.js', 'detect.js', 'wallpaper-bridge.js', 'popup.html', 'popup.js', 'popup.css', 'block-ui.js'];
  var SIG_KEY = 'm2028_ext_sig', latestSig = null, latestName = '';
  function sigOf(list) {
    return list.filter(function (f) { return f && SIG_FILES.indexOf(f.name) > -1; })
      .sort(function (a, b) { return a.name < b.name ? -1 : 1; })
      .map(function (f) { return f.name + ':' + crc32(f.data).toString(36); }).join('|');
  }
  function fetchSig() {
    return Promise.all(SIG_FILES.map(function (n) { return fetchFile(n).then(function (d) { return d ? { name: n, data: d } : null; }); }))
      .then(function (l) { return sigOf(l) || null; }).catch(function () { return null; });
  }
  function sigStale() {
    if (!latestSig) return false;
    var st = null; try { st = localStorage.getItem(SIG_KEY); } catch (e) {}
    return st !== latestSig;
  }
  function autoKey() { return String(latest) + '|' + (latestName || ''); }
  // Paste your store links here once the extension is published; the popup then offers a one-click store install with automatic updates.
  var STORE_URLS = { edge: '', chrome: '' };   // e.g. edge: 'https://microsoftedge.microsoft.com/addons/detail/...'
  var UA = navigator.userAgent;
  var isMobile = /Mobile|Android|iPhone|iPad/i.test(UA);
  var isMac = /Mac/i.test(navigator.platform || UA) && !isMobile;
  var BR = /Edg\//.test(UA) ? 'edge' : (navigator.brave ? 'brave' : (/Firefox/i.test(UA) ? 'firefox' : 'chrome'));
  var BR_NAME = { edge: 'Edge', brave: 'Brave', firefox: 'Firefox', chrome: 'Chrome' }[BR];
  var EXT_URL = { edge: 'edge://extensions', brave: 'brave://extensions', chrome: 'chrome://extensions', firefox: 'about:debugging#/runtime/this-firefox' }[BR];
  var STORE = STORE_URLS[BR === 'brave' ? 'chrome' : BR] || '';
  var UNSUPPORTED = isMobile ? 'Browser extensions install on a desktop browser. Open this page on your computer in Chrome, Edge or Brave.'
    : (BR === 'firefox' ? 'Firefox isn\u2019t supported yet: the extension relies on Chrome-only features. Please use Chrome, Edge or Brave for now.' : '');
  var isWin = /Windows/i.test(navigator.userAgent);
  var MAC_CMD = 'curl -fsSL ' + new URL('install.sh', location.href).href + ' | bash -s -- ' + (BR === 'firefox' ? 'chrome' : BR);
  var WIN_CMD = "& ([scriptblock]::Create((irm '" + new URL('install.ps1', location.href).href + "'))) " + (BR === 'firefox' ? 'chrome' : BR);
  // Free, no-account way to cut the install flow down to "click reload": the installer can schedule
  // itself to silently re-download the extension files in the background (Task Scheduler / launchd /
  // cron). It still can't click the reload arrow for you \u2014 Chromium reserves that for a real person,
  // for unpacked extensions \u2014 but it removes the "copy a command" step from every future update.
  // On by default, since fewer steps is the whole point; a checkbox in the popup lets you turn it off.
  var SCHED_KEY = 'm2028_ext_schedule';
  function schedOn() { try { return localStorage.getItem(SCHED_KEY) !== '0'; } catch (e) { return true; } }
  function installCmd() {
    var base = isWin ? WIN_CMD : MAC_CMD;
    return schedOn() ? base + (isWin ? ' -Schedule' : ' --schedule') : base;
  }
  window.m2028ToggleSched = function (checked) {
    try { localStorage.setItem(SCHED_KEY, checked ? '1' : '0'); } catch (e) {}
    if (popOpen && !busy) paint();
  };
  var PEND = 'm2028_ext_pending', MINK = 'm2028_ext_corner_min';
  function getPend() { try { return JSON.parse(localStorage.getItem(PEND)) || null; } catch (e) { return null; } }
  function setPend(v) { try { if (v) localStorage.setItem(PEND, JSON.stringify(v)); else localStorage.removeItem(PEND); } catch (e) {} }
  function ea(t) { return String(t).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;'); }
  function vnum(v) { return String(v || '0').split('.').map(function (n) { return parseInt(n, 10) || 0; }); }
  function newer(a, b) { var x = vnum(a), y = vnum(b); for (var i = 0; i < 4; i++) { if ((x[i] || 0) > (y[i] || 0)) return true; if ((x[i] || 0) < (y[i] || 0)) return false; } return false; }
  var pageT0 = Date.now();
  // The extension reports the version AND build stamp (manifest version_name) it is actually running. The one-click
  // updater appends ' rev <hash>' to that stamp, so 'same build' means equal, or equal plus that suffix.
  function sameBuild(es) {
    if (!latestName || !es.versionName) return true;       // nothing to compare: the version number decides
    return es.versionName === latestName || es.versionName.indexOf(latestName + ' rev ') === 0;
  }
  // True only when the extension really runs an older build than the site. Based on what the extension itself
  // reports, never on a note this page saved earlier, so an update made by the installer, the extension's own
  // self-reload or another browser profile clears the banner too.
  function extHasNew() {
    if (!isInstalled() || !latest) return false;
    var es = window.m2028ExtState || {};
    if (es.version) {
      if (newer(latest, es.version)) return true;
      if (newer(es.version, latest)) return false;
      return !sameBuild(es);
    }
    if (es.ready) return false;
    return Date.now() - pageT0 > 30000;     // installed but never answered: a very old build
  }
  function fetchLatest() {
    if (IS_NATIVE) { latest = null; return Promise.resolve(); }
    return fetchFile('manifest.json').then(function (d) {
      if (!d) { latest = null; return; }
      var m = JSON.parse(new TextDecoder().decode(d));
      latest = m && m.version || null;
      latestName = m && m.version_name || '';
    })
      .catch(function () { latest = null; });
  }
  var POP_CSS = '#xdlOv{position:fixed;inset:0;z-index:99999;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center;padding:16px}' +
    '#xdlBox{width:min(460px,100%);max-height:90vh;overflow:auto;background:var(--s1,#17181c);color:var(--tx,#eee);border:1px solid var(--b2,rgba(128,128,128,.3));border-radius:16px;padding:20px;box-shadow:0 20px 60px rgba(0,0,0,.5);font-size:13px;line-height:1.5}' +
    '#xdlBox h3{margin:0 0 4px;font-size:17px}#xdlBox .sub{color:var(--m2,#8a8f98);margin-bottom:14px}' +
    '#xdlBox .row{display:flex;gap:8px;flex-wrap:wrap;margin:12px 0}' +
    '#xdlBox .big{flex:1;min-width:150px;padding:10px 14px;border-radius:10px;border:0;background:var(--ai,#4fd8a0);color:var(--on-ai-solid,#04281c);font:inherit;font-weight:700;cursor:pointer;text-align:center;text-decoration:none;display:inline-block}' +
    '#xdlBox .big.alt{background:var(--s2,#22242a);color:var(--tx,#eee);border:1px solid var(--b2,rgba(128,128,128,.3))}#xdlBox .big:disabled{opacity:.55;cursor:default}' +
    '#xdlBox .x{float:right;background:none;border:0;color:var(--m2,#8a8f98);font-size:20px;cursor:pointer;line-height:1}' +
    '#xdlBox .chip{display:inline-block;font-size:11px;padding:2px 9px;border-radius:10px;font-weight:600;background:var(--a2,rgba(79,216,160,.14));color:var(--ai-text,var(--ai,#4fd8a0));margin:0 6px 4px 0}#xdlBox .chip.w{background:rgba(232,160,60,.16);color:#e8a03c}' +
    '#xdlBox ol{margin:6px 0 0;padding-left:20px}#xdlBox li{margin:5px 0}#xdlBox code{padding:1px 6px;border-radius:6px;background:rgba(128,128,128,.18)}' +
    '#xdlBox .cp{margin-left:6px;padding:2px 8px;border-radius:8px;border:1px solid var(--b2,rgba(128,128,128,.3));background:transparent;color:inherit;font:inherit;font-size:11px;cursor:pointer}' +
    '#xdlBox .st{min-height:16px;font-size:11.5px;color:var(--m2,#8a8f98)}#xdlBox .note{font-size:11.5px;color:var(--m2,#8a8f98)}';
  function injectCss() {
    if (document.getElementById('xdl-style')) return;
    var st = document.createElement('style'); st.id = 'xdl-style'; st.textContent = POP_CSS; document.head.appendChild(st);
  }
  function cpBtn(txt) { return ' <button class="cp" data-copy="' + ea(txt) + '">Copy</button>'; }
  function stepsHtml(update) {
    var path = !isWin ? '~/M2028-Extension' : '%UserProfile%\\M2028-Extension';
    var h = '<ol>';
    if (STORE) {
      return update ? '<ol><li>Nothing to do: the store updates the extension automatically.</li></ol>'
                    : '<ol><li>Click <b>Install</b> on the store page and accept.</li><li>Refresh this page.</li></ol>';
    }
    h += '<li>' + (update ? 'Run the installer again: open ' : 'Open ') + (isWin ? '<b>PowerShell</b> (press <b>Win+X</b>, then choose <b>Terminal</b> or <b>Windows PowerShell</b>)' : '<b>Terminal</b>') + ', paste this and press Enter:<br><code>' + ea(installCmd()) + '</code>' + cpBtn(installCmd()) + '</li>';
    if (update) {
      h += '<li>Open <code>' + EXT_URL + '</code>' + cpBtn(EXT_URL) + ' and click the <b>reload \u27f3</b> arrow on the M2028 card.</li>';
      h += '<li>Refresh this page and close this popup. Once the new version is detected, the \uD83E\uDDE9 button in the Screen Time &amp; Hub widget switches to <b>\u26A1 Open Hub</b>.</li>';
    } else {
      h += '<li>Open <code>' + EXT_URL + '</code>' + cpBtn(EXT_URL) + ' and switch on <b>Developer mode</b> (' + (BR === 'edge' ? 'left sidebar' : 'top right') + ').</li>';
      h += '<li>Click <b>Load unpacked</b>, ' + (isMac ? 'press <b>Cmd+Shift+G</b>, then <b>Cmd+V</b>' : !isWin ? 'press <b>Ctrl+L</b>, then <b>Ctrl+V</b>' : 'press <b>Ctrl+V</b>') + ' (the installer already copied the folder path for you), press Enter, then click <b>Select Folder</b>. Only needed once.<br><span class="note">Clipboard changed? Paste this instead: <code>' + path + '</code>' + cpBtn(path) + '</span></li>';
      h += '<li>Optional: in the extension\u2019s <b>Details</b>, switch on <b>Allow ' + (BR === 'edge' ? 'in InPrivate' : 'in Incognito') + '</b>.</li>';
      h += '<li>Refresh this page. Once the extension is detected, the \uD83E\uDDE9 button in the Screen Time &amp; Hub widget switches to <b>\u26A1 Open Hub</b>.</li>';
    }
    return h + '</ol>';
  }
  function bindCopy(root) {
    Array.prototype.forEach.call(root.querySelectorAll('[data-copy]'), function (c) {
      c.onclick = function () {
        var o = c.textContent, d = function () { c.textContent = 'Copied'; setTimeout(function () { c.textContent = o; }, 1500); };
        try { navigator.clipboard.writeText(c.getAttribute('data-copy')).then(d, function () { c.textContent = 'Select it'; }); } catch (e) { c.textContent = 'Select it'; }
      };
    });
  }
  function isInstalled() { return document.documentElement.hasAttribute('data-m2028-ext'); }
  function body() {
    var installed = isInstalled();
    var es = window.m2028ExtState || {}, cur = es.version || null;
    var hasNew = extHasNew();
    var h = '<button class="x" data-x aria-label="Close">\u00d7</button><h3>M2028 Extension</h3>';
    h += '<div class="sub">Blocking, synced notes and the hub work in your browser.</div>';
    if (UNSUPPORTED) return h + '<div class="note" style="font-size:13px">' + UNSUPPORTED + '</div>';
    h += '<div>';
    if (installed) h += '<span class="chip">\u2713 Installed' + (cur ? ' v' + cur : '') + '</span>';
    if (hasNew) h += '<span class="chip w">Update available: v' + latest + '</span>';
    h += '</div>';
    if (oneClickOK()) return h + oneClickHtml(installed, hasNew);
    h += '<div class="row">';
    var cmdLabel = installed ? (hasNew ? 'Copy update command \u2192 v' + latest : 'Copy update command') : 'Copy install command';
    if (STORE) h += '<a class="big" href="' + ea(STORE) + '" target="_blank" rel="noopener">' + (BR === 'edge' ? 'Get it on Edge Add-ons' : 'Get it on the Chrome Web Store') + '</a>';
    else h += '<button class="big" id="xdlMac" data-copy="' + ea(installCmd()) + '">' + cmdLabel + '</button>';
    h += '</div>';
    if (!STORE) h += '<label style="display:flex;align-items:center;gap:7px;font-size:12px;color:var(--m2);margin-top:9px;cursor:pointer"><input type="checkbox" id="xdlSched" ' + (schedOn() ? 'checked' : '') + ' onchange="window.m2028ToggleSched(this.checked)" style="margin:0"> Also update automatically in the background whenever you\u2019re online (free, no account)</label>';
    h += '<div class="st" id="xdlStatus"></div>';
    h += '<div style="font-weight:600;margin-top:6px">' + (installed ? 'To update' : 'To install') + '</div>' + stepsHtml(installed);
    return h;
  }
  function markPend() { if (!isInstalled() && !STORE && !UNSUPPORTED) setPend({ t: 'install' }); }
  // After the person clicks Download / Copy command: close the popup. Update status now lives in the
  // widget button itself (syncExtBtn), so there's no separate floating notice to leave behind.
  function afterGo() {
    var installed = isInstalled(), es = window.m2028ExtState || {};
    var hasNew = extHasNew();
    if (installed && !hasNew) return;   // plain reinstall with nothing new: keep the popup and its steps open
    markPend();
    try { localStorage.setItem(MINK, '0'); } catch (e) {}
    syncExtBtn();
    setTimeout(close, 500);
  }
  function paint() {
    var box = document.getElementById('xdlBox'); if (!box) return;
    box.innerHTML = body();
    var b = document.getElementById('xdlBtn'); if (b) b.onclick = function () { markPend(); build(); };
    var m = document.getElementById('xdlMac'); if (m) m.addEventListener('click', afterGo);
    var one = document.getElementById('xdlOne'); if (one) one.onclick = function () { oneClick(false); };
    var chg = document.getElementById('xdlChange'); if (chg) chg.onclick = function (e) { e.preventDefault(); oneClick(true); };
    bindCopy(box);
    box.querySelector('[data-x]').onclick = close;
  }
  function esc2(s) { return String(s).replace(/[^0-9A-Za-z.\-]/g, ''); }
  function close() { var o = document.getElementById('xdlOv'); if (o) o.remove(); popOpen = false; }
  window.m2028ExtOpen = function () {
    injectCss(); if (popOpen) return; popOpen = true;
    var o = document.createElement('div'); o.id = 'xdlOv'; o.innerHTML = '<div id="xdlBox"></div>';
    o.addEventListener('click', function (e) { if (e.target === o) close(); });
    document.body.appendChild(o); paint();
    refreshLinked().then(function () { if (popOpen && !busy) paint(); });
    fetchLatest().then(function () { if (popOpen && !busy) paint(); syncExtBtn(); });
  };
  // A pending extension update is shown as a fixed banner, not just a quieter chip, and the banner
  // button actually performs the update. This is the closest a page can get to forcing a sideloaded
  // extension forward: it writes the new files on its own and the extension reloads into them.
  var updBannerEl = null, BANNER_X = 'm2028_ext_banner_x';
  function showUpdateBanner(msg, label, kind) {
    if (UNSUPPORTED) return;
    if (!updBannerEl) {
      updBannerEl = document.createElement('div');
      updBannerEl.id = 'm2028xUpd';
      updBannerEl.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);bottom:calc(84px + env(safe-area-inset-bottom,0px));z-index:99998;display:flex;align-items:center;gap:10px;max-width:min(94vw,560px);padding:10px 12px 10px 14px;border-radius:14px;background:var(--s1,#17181c);color:var(--tx,#eee);border:1px solid var(--wn,#e8a03c);box-shadow:0 12px 40px rgba(0,0,0,.45);font:600 12.5px system-ui,sans-serif;line-height:1.35';
      var t = document.createElement('span'); t.className = 'm2028xUpdMsg'; t.style.flex = '1';
      var b = document.createElement('button'); b.className = 'm2028xUpdGo';
      b.style.cssText = 'flex:none;padding:7px 12px;border-radius:9px;border:0;background:var(--wn,#e8a03c);color:#1a1200;font:inherit;font-weight:800;cursor:pointer';
      b.onclick = function () {
        if (updBannerEl && updBannerEl.getAttribute('data-kind') === 'fix') window.m2028ExtOpen();
        else window.m2028ExtAction();
      };
      var x = document.createElement('button'); x.textContent = '\u00d7'; x.setAttribute('aria-label', 'Hide');
      x.style.cssText = 'flex:none;background:none;border:0;color:inherit;font-size:18px;line-height:1;cursor:pointer;opacity:.7';
      x.onclick = function () { try { localStorage.setItem(BANNER_X, autoKey()); } catch (e) {} hideUpdateBanner(); };
      updBannerEl.appendChild(t); updBannerEl.appendChild(b); updBannerEl.appendChild(x);
      document.body.appendChild(updBannerEl);
    }
    updBannerEl.setAttribute('data-kind', kind || 'update');
    updBannerEl.querySelector('.m2028xUpdMsg').textContent = msg;
    updBannerEl.querySelector('.m2028xUpdGo').textContent = label || 'Update now';
    updBannerEl.style.display = 'flex';
  }
  function hideUpdateBanner() { if (updBannerEl) updBannerEl.style.display = 'none'; }
  function syncUpdateBanner() {
    if (!extHasNew()) {
      hideUpdateBanner();
      var es0 = window.m2028ExtState || {};
      if (es0.version) { try { localStorage.removeItem(BANNER_X); localStorage.removeItem('m2028_ext_auto'); } catch (e) {} }   // up to date: forget old notes
      return;
    }
    try { if (localStorage.getItem(BANNER_X) === autoKey()) return; } catch (e) {}      // closed for this build: stay closed
    var auto = '';
    try { var g = JSON.parse(localStorage.getItem('m2028_ext_auto')); if (g && g.v === autoKey() && Date.now() - g.at < 120000) auto = ' \u2014 updating\u2026'; } catch (e) {}
    showUpdateBanner('M2028 extension v' + latest + ' is ready' + auto, oneClickOK() ? 'Update now' : 'How to update', 'update');
  }
  // Single header control: shows install/update state right in the widget (no separate floating notice),
  // and either opens the install/update flow or the Hub, depending on what's current.
  function syncExtBtn() {
    var installed = document.documentElement.hasAttribute('data-m2028-ext');
    var hasNew = extHasNew();
    syncUpdateBanner();
    var lbl = document.getElementById('extOpenBtnLbl'); if (!lbl) return;
    lbl.textContent = hasNew ? '\u2B06 Update v' + latest : (installed ? '\u26A1 Open Hub' : '\uD83E\uDDE9 Extension');
    var btn = document.getElementById('extOpenBtn');
    if (btn) btn.style.color = hasNew ? 'var(--wn,#e8a03c)' : '';
  }
  window.m2028ExtAction = function () {
    var installed = isInstalled(), hasNew = extHasNew();
    if (installed && hasNew) {                                        // update first, always
      if (oneClickOK() && !UNSUPPORTED) { oneClick(false); return; }
      window.m2028ExtOpen(); return;
    }
    if (installed) { if (typeof openExtensionHubModal === 'function') openExtensionHubModal(); return; }
    if (oneClickOK() && !UNSUPPORTED) { oneClick(false); return; }   // install straight away, no steps popup
    window.m2028ExtOpen();                                            // first-time install only
  };
  window.m2028ExtDlRender = function () { syncExtBtn(); if (popOpen && !busy) paint(); };
  // Each page load and every two minutes: re-read the live deploy (fresh URLs), show the update
  // banner, and write the new files with no click when the extension folder is already allowed.
  function refreshExt() { return fetchLatest().then(function () { syncExtBtn(); autoUpdate(); }); }
  window.m2028ExtRefresh = refreshExt;
  if (!IS_NATIVE) {
    setInterval(refreshExt, 120000);
    refreshExt();
    setTimeout(refreshExt, 4500);
  }
  // Auto-update: when the extension is older than the site AND the folder is already allowed, update with no click and no popup.
  var _permHandle = null, _gestureArmed = false;
  function markAuto() { try { localStorage.setItem('m2028_ext_auto', JSON.stringify({ v: autoKey(), at: Date.now() })); } catch (e) {} }
  // Chrome forgets folder permission when the browser restarts. The first click you make after that asks once
  // ("Allow on every visit" makes it permanent), then the update runs by itself.
  function armPermissionGesture(h) {
    _permHandle = h;
    if (_gestureArmed) return;
    _gestureArmed = true;
    try {
      var f = 'm2028_hint_perm_' + latest;
      if (!sessionStorage.getItem(f)) {
        sessionStorage.setItem(f, '1');
        toast('M2028 extension update is ready. Click anywhere on this page, then in the Chrome box that appears choose \u201cAllow on every visit\u201d (or \u201cEdit files\u201d). It updates by itself after that.', false, 25000);
      }
    } catch (e) {}
    var go = function () {
      document.removeEventListener('click', go, true); document.removeEventListener('keydown', go, true);
      _gestureArmed = false;
      var hh = _permHandle;
      if (!hh || busy || !extHasNew()) return;
      hh.requestPermission({ mode: 'readwrite' }).then(function (r) {
        if (r === 'granted') { toast('Updating the extension\u2026 this page will refresh in a moment.', false, 6000); markAuto(); oneClick(false, true); }
        else toast('Update skipped. Click anywhere on the page again and choose Allow when you want it.', true, 8000);
      }).catch(function () {});
    };
    document.addEventListener('click', go, true);
    document.addEventListener('keydown', go, true);
  }
  function autoUpdate() {
    if (!oneClickOK() || UNSUPPORTED || busy || popOpen || !extHasNew()) return;
    var g = null; try { g = JSON.parse(localStorage.getItem('m2028_ext_auto')); } catch (e) {}
    if (g && g.v === autoKey() && Date.now() - g.at < 120000) return;     // tried this version a moment ago: do not loop
    getDirHandle().then(function (h) {
      if (!h) return;
      return hasPerm(h).then(function (ok) {
        if (busy || !extHasNew()) return;
        if (!ok) { armPermissionGesture(h); return; }
        markAuto();
        oneClick(false, true);
      });
    });
  }
  // After an update the page reloads: confirm Chrome really runs the new version, otherwise say what to do.
  function verifyAfterUpdate() {
    var c = null; try { c = JSON.parse(localStorage.getItem('m2028_ext_updchk')); } catch (e) {}
    if (!c) return;
    var es = window.m2028ExtState || {};
    if (!es.version && Date.now() - c.at < 120000) return setTimeout(verifyAfterUpdate, 3000);
    try { localStorage.removeItem('m2028_ext_updchk'); } catch (e) {}
    if (!es.version || newer(c.v, es.version)) {
      var msg = es.version
        ? 'The files were saved, but Chrome still runs v' + es.version + '. Open ' + EXT_URL + ' and click \u27f3 on the M2028 card once. If it stays old, Chrome loaded a different folder than \u201c' + (c.f || 'the linked one') + '\u201d.'
        : 'The extension files were updated but the extension did not check in. Open ' + EXT_URL + ' and reload the M2028 card once.';
      showUpdateBanner(msg, 'Fix update', 'fix');
      toast(msg, true, 30000, EXT_URL);
    }
  }
  if (!IS_NATIVE) {
    setTimeout(verifyAfterUpdate, 6000);
    setTimeout(function () { fetchLatest().then(function () { syncExtBtn(); autoUpdate(); }); }, 7000);
    document.addEventListener('visibilitychange', function () { if (!document.hidden) fetchLatest().then(function () { syncExtBtn(); autoUpdate(); }); });
    window.addEventListener('online', function () { setTimeout(function () { fetchLatest().then(function () { syncExtBtn(); autoUpdate(); }); }, 3000); });
  }
  window.m2028ExtDlBuild = build; // exposed for testing
})();
