
/* Delete account. Tucked under "More" in the Account window on purpose. Steps: (1) optional download of everything as a readable page or JSON,
   (2) type DELETE, (3) a final "are you sure". Accounts: calls the delete_my_account() database function (see delete_account.sql); if that function is
   not installed it still deletes every saved row of the account, signs out and wipes this device. Nothing on this device is wiped unless the cloud step succeeded. */
(function () {
  var SKIP = { m_guestMode: 1, m_hadSession: 1, m_sync_dirty: 1, m_sync_ts: 1, m_wallpaper: 1, m_wpDim: 1 };
  function esc(t) { return String(t == null ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function signedIn() { try { return !!(typeof _user !== 'undefined' && _user); } catch (e) { return false; } }
  function pretty(k) { k = k.replace(/^m_/, '').replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' '); return k.charAt(0).toUpperCase() + k.slice(1); }
  function collect() {
    var d = {};
    for (var i = 0; i < localStorage.length; i++) {
      var k = localStorage.key(i);
      if (!k || k.indexOf('m_') !== 0 || SKIP[k]) continue;
      var raw = localStorage.getItem(k), v = raw;
      try { v = JSON.parse(raw); } catch (e) {}
      d[k.slice(2)] = v;
    }
    return d;
  }
  async function notesDump() {
    var out = {};
    try {
      if (!indexedDB.databases) return out;
      var l = await indexedDB.databases();
      if (!l.some(function (x) { return x.name === 'm2028_notes'; })) return out;
      var db = await new Promise(function (ok, no) { var r = indexedDB.open('m2028_notes'); r.onsuccess = function () { ok(r.result); }; r.onerror = function () { no(r.error); }; });
      var names = ['notes', 'folders', 'labels'].filter(function (n) { return db.objectStoreNames.contains(n); });
      for (var i = 0; i < names.length; i++) {
        out[names[i]] = await new Promise(function (ok) { var q = db.transaction(names[i]).objectStore(names[i]).getAll(); q.onsuccess = function () { ok(q.result || []); }; q.onerror = function () { ok([]); }; });
      }
      db.close();
    } catch (e) {}
    return out;
  }
  function cell(v) { if (v == null) return ''; if (typeof v === 'object') return '<code>' + esc(JSON.stringify(v)) + '</code>'; return esc(v); }
  function render(v, depth) {
    depth = depth || 0;
    if (Array.isArray(v)) {
      if (!v.length) return '<em>empty</em>';
      if (v.every(function (x) { return x && typeof x === 'object' && !Array.isArray(x); })) {
        var cols = []; v.forEach(function (x) { Object.keys(x).forEach(function (c) { if (cols.indexOf(c) < 0 && cols.length < 12) cols.push(c); }); });
        return '<div class="sc"><table><tr>' + cols.map(function (c) { return '<th>' + esc(pretty(c)) + '</th>'; }).join('') + '</tr>' +
          v.map(function (x) { return '<tr>' + cols.map(function (c) { return '<td>' + cell(x[c]) + '</td>'; }).join('') + '</tr>'; }).join('') + '</table></div>';
      }
      return '<ul>' + v.map(function (x) { return '<li>' + cell(x) + '</li>'; }).join('') + '</ul>';
    }
    if (v && typeof v === 'object') {
      var ks = Object.keys(v); if (!ks.length) return '<em>empty</em>';
      return '<div class="sc"><table>' + ks.map(function (k) {
        var x = v[k];
        return '<tr><th>' + esc(pretty(k)) + '</th><td>' + ((x && typeof x === 'object' && depth < 2) ? render(x, depth + 1) : cell(x)) + '</td></tr>';
      }).join('') + '</table></div>';
    }
    return esc(v);
  }
  function save(name, type, text) {
    var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: type })); a.download = name;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
  }
  function stampName(ext) { var t = new Date(); return 'M2028-my-data-' + t.getFullYear() + '-' + String(t.getMonth() + 1).padStart(2, '0') + '-' + String(t.getDate()).padStart(2, '0') + '.' + ext; }
  async function everything() { var d = collect(), n = await notesDump(); if (Object.keys(n).length) d['notes (notes tab)'] = n; return d; }
  window.m2028DownloadMyData = async function (kind) {
    try {
      var d = await everything(), email = '';
      try { email = signedIn() ? _user.email : 'guest'; } catch (e) {}
      if (kind === 'json') { save(stampName('json'), 'application/json', JSON.stringify({ app: 'M2028', exported: new Date().toISOString(), account: email, data: d }, null, 2)); return; }
      var body = Object.keys(d).sort().map(function (k) { return '<section><h2>' + esc(pretty(k)) + '</h2>' + render(d[k]) + '</section>'; }).join('');
      var html = '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>My M2028 data</title><style>' +
        'body{font:15px/1.5 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;margin:0;padding:24px;background:#fff;color:#111;max-width:1000px;margin:auto}h1{margin:0 0 4px}h2{margin:28px 0 8px;font-size:18px;border-bottom:1px solid #ddd;padding-bottom:4px}' +
        '.sc{overflow-x:auto}table{border-collapse:collapse;font-size:13px;margin:4px 0}th,td{border:1px solid #ddd;padding:4px 8px;text-align:left;vertical-align:top}th{background:#f4f4f4}code{font:12px ui-monospace,monospace;word-break:break-all}.m{color:#666;font-size:13px}' +
        '@media(prefers-color-scheme:dark){body{background:#111;color:#eee}h2,th,td{border-color:#333}th{background:#1c1c1c}.m{color:#999}}</style></head><body><h1>My M2028 data</h1><div class="m">Account: ' + esc(email) + ' &middot; Exported ' + esc(new Date().toLocaleString()) + '</div>' + body + '</body></html>';
      save(stampName('html'), 'text/html', html);
    } catch (e) { alert('Could not create the download. Please try again.'); }
  };
  async function wipeDevice() {
    try { if (typeof teardownRealtimeSync === 'function') teardownRealtimeSync(); } catch (e) {}
    try {
      var k = [];
      for (var i = 0; i < localStorage.length; i++) { var n = localStorage.key(i); if (n && (n.indexOf('m_') === 0 || n.indexOf('m2028_') === 0 || n.indexOf('sb-') === 0 || n === 'pom_state') && n.indexOf('m2028_ext_') !== 0) k.push(n); }
      k.forEach(function (n) { localStorage.removeItem(n); });
    } catch (e) {}
    try { sessionStorage.clear(); } catch (e) {}
    await Promise.all(['m2028_notes', 'm2028_share_inbox', 'm2028-enc', 'm2028-outbox', 'm2028-reminders', 'm2028-wp', 'm2028-notes-vault'].map(function (n) {
      return new Promise(function (ok) { try { var r = indexedDB.deleteDatabase(n); r.onsuccess = r.onerror = r.onblocked = function () { ok(); }; setTimeout(ok, 1500); } catch (e) { ok(); } });
    }));
    try {
      if ('serviceWorker' in navigator) {
        var regs = await navigator.serviceWorker.getRegistrations();
        for (var j = 0; j < regs.length; j++) {
          var g = regs[j];
          try { g.active && g.active.postMessage({ type: 'm2028-reminders', list: [] }); g.active && g.active.postMessage({ type: 'm2028-push-map', map: {} }); } catch (e) {}
          try { var sub = await g.pushManager.getSubscription(); if (sub) await sub.unsubscribe(); } catch (e) {}
          try { (await g.getNotifications()).forEach(function (x) { x.close(); }); } catch (e) {}
        }
      }
    } catch (e) {}
    try { if ('caches' in window) { var cn = await caches.keys(); await Promise.all(cn.map(function (n) { return caches.delete(n); })); } } catch (e) {}
    try { navigator.clearAppBadge && navigator.clearAppBadge(); } catch (e) {}
  }
  async function cloudDelete() {
    // returns '' when fully deleted, 'login' when the data is gone but the login itself could not be removed, or throws
    if (!signedIn() || typeof supa === 'undefined' || !supa) return '';
    var uid = _user.id, rpcOk = false;
    try { var r = await supa.rpc('delete_my_account'); rpcOk = !r.error; } catch (e) {}
    if (rpcOk) return '';
    var d = await supa.from('user_data').delete().eq('user_id', uid);
    if (d.error) throw new Error(d.error.message || 'Could not delete your saved data.');
    return 'login';
  }
  window.m2028DeleteOpen = function () {
    if (document.getElementById('delAcctOv')) return;
    var acct = signedIn();
    var e = document.createElement('div'); e.className = 'ov op'; e.id = 'delAcctOv'; e.style.zIndex = '100001';
    e.innerHTML = '<div class="mo" style="max-width:400px"><div class="mot" style="color:var(--rd)">' + (acct ? 'Delete account' : 'Delete everything on this device') + '</div>' +
      '<div style="font-size:13px;color:var(--m2);line-height:1.6;margin-bottom:12px">' +
      (acct ? 'This permanently deletes your account and everything in it, in the cloud and on this device: habits, tasks, notes, timers, medicines, settings and your login.' : 'This permanently deletes everything saved in guest mode on this device.') +
      ' <b>It cannot be undone.</b></div>' +
      '<div style="font-size:12px;color:var(--mt);margin-bottom:6px">Keep a copy first (you can open it any time):</div>' +
      '<div style="display:flex;gap:8px;margin-bottom:14px"><button type="button" class="btn b-ai" id="delDlHtml" style="flex:1">Download readable page</button><button type="button" class="btn b-gh" id="delDlJson" style="flex:1">Download JSON</button></div>' +
      '<div style="font-size:12px;color:var(--mt);margin-bottom:6px">Type <b>DELETE</b> to continue:</div>' +
      '<input type="text" id="delTyped" autocomplete="off" autocapitalize="characters" style="width:100%;box-sizing:border-box;margin-bottom:6px">' +
      '<div id="delMsg" style="font-size:12px;color:var(--rd);min-height:16px;margin-bottom:8px"></div>' +
      '<div style="display:flex;gap:8px"><button type="button" class="btn b-gh" id="delCancel" style="flex:1">Cancel</button><button type="button" class="btn b-rd" id="delGo" disabled style="flex:1;opacity:.5">Delete everything</button></div></div>';
    document.body.appendChild(e);
    var q = function (id) { return e.querySelector('#' + id); }, close = function () { if (e.parentNode) e.parentNode.removeChild(e); };
    q('delCancel').onclick = close;
    e.addEventListener('click', function (ev) { if (ev.target === e) close(); });
    q('delDlHtml').onclick = function () { window.m2028DownloadMyData('html'); };
    q('delDlJson').onclick = function () { window.m2028DownloadMyData('json'); };
    q('delTyped').oninput = function () { var ok = this.value.trim().toUpperCase() === 'DELETE'; q('delGo').disabled = !ok; q('delGo').style.opacity = ok ? '1' : '.5'; };
    q('delGo').onclick = async function () {
      if (!confirm('Are you sure?\n\nThis will delete everything from the app' + (acct ? ', including your account,' : '') + ' and cannot be undone.')) return;
      var go = q('delGo'); go.disabled = true; go.textContent = 'Deleting\u2026'; q('delMsg').textContent = '';
      try {
        var left = await cloudDelete();
        if (acct) {
          try { _dirty.clear(); _syncReady = false; } catch (x) {}
          try { window.__m2028SigningOut = true; } catch (x) {}
          try {
            try { if (typeof window.m2028ClearSessionBackup === 'function') window.m2028ClearSessionBackup(); } catch (x) {}
            try {
              localStorage.removeItem('m2028_session_backup');
              localStorage.removeItem('sb-lvzcctsqcpikisdzztot-auth-token');
              localStorage.removeItem('sb-lvzcctsqcpikisdzztot-auth-token-user');
              localStorage.removeItem('m_hadSession');
            } catch (x) {}
            try { if (typeof supa !== 'undefined' && supa && supa.auth) await supa.auth.signOut({ scope: 'local' }); } catch (x) {}
          } finally {
            try { window.__m2028SigningOut = false; } catch (x) {}
          }
        }
        await wipeDevice();
        try { if (window.M2028Widget && typeof window.M2028Widget.syncNativeAuth === 'function') window.M2028Widget.syncNativeAuth(); } catch (x) {}
        if (left === 'login') alert('Your data was deleted. Your login email could not be removed automatically yet, so it still exists but is empty. The app owner can remove it from the dashboard.');
        else alert('Everything was deleted.');
        location.reload();
      } catch (err) {
        go.disabled = false; go.textContent = 'Delete everything';
        q('delMsg').textContent = 'Nothing was deleted: ' + (err && err.message ? err.message : 'please check your connection and try again.');
      }
    };
  };
})();
