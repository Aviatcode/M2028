
/* Notes belong to one account. They live in one browser database, so a second account on the same browser used to see the first one's notes
   and not its own. Now each account's notes are moved to a hidden per-account copy (IndexedDB "m2028-notes-vault", kept 30 days) when
   that account signs out or another account takes over, and come back when the same account signs in again. A guest never keeps or inherits notes. */
(function () {
  var TAG = 'm2028_notes_owner', SETK = 'm2028_notes_settings', VDB = 'm2028-notes-vault', NDB = 'm2028_notes', TTL = 30 * 864e5;
  var STORES = ['notes', 'folders', 'labels', 'blobs', 'meta'];
  function g(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function sv(k, v) { try { if (v === null || v === undefined) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) {} }
  function uidNow() { return g('m2028_uid') || ''; }
  function rq(r) { return new Promise(function (ok, no) { r.onsuccess = function () { ok(r.result); }; r.onerror = function () { no(r.error); }; }); }
  function openV() { return new Promise(function (ok, no) { var r = indexedDB.open(VDB, 1); r.onupgradeneeded = function () { r.result.createObjectStore('kv'); }; r.onsuccess = function () { ok(r.result); }; r.onerror = function () { no(r.error); }; }); }
  function openN() { return new Promise(function (ok, no) { var r = indexedDB.open(NDB, 1); r.onupgradeneeded = function () { var d = r.result; ['notes', 'folders', 'labels', 'blobs'].forEach(function (n) { d.createObjectStore(n, { keyPath: 'id' }); }); d.createObjectStore('meta', { keyPath: 'k' }); }; r.onsuccess = function () { ok(r.result); }; r.onerror = function () { no(r.error); }; }); }
  async function exists() { try { if (!indexedDB.databases) return true; var l = await indexedDB.databases(); return l.some(function (x) { return x.name === NDB; }); } catch (e) { return true; } }
  async function dump() {
    var d = await openN(), out = {}, n = 0;
    for (var i = 0; i < STORES.length; i++) { var st = STORES[i]; if (!d.objectStoreNames.contains(st)) continue; out[st] = await rq(d.transaction(st).objectStore(st).getAll()); if (st !== 'meta') n += out[st].length; }
    d.close(); return { stores: out, settings: g(SETK), count: n };
  }
  async function clearN() {
    var d = await openN(), names = STORES.filter(function (n) { return d.objectStoreNames.contains(n); });
    await new Promise(function (ok, no) { var t = d.transaction(names, 'readwrite'); names.forEach(function (n) { t.objectStore(n).clear(); }); t.oncomplete = ok; t.onerror = function () { no(t.error); }; t.onabort = function () { no(t.error); }; });
    d.close(); sv(SETK, null);
  }
  async function vput(o, v) {
    var d = await openV();
    await new Promise(function (ok, no) { var t = d.transaction('kv', 'readwrite'); t.objectStore('kv').put({ at: Date.now(), data: v }, o); t.oncomplete = ok; t.onerror = function () { no(t.error); }; });
    var chk = await rq(d.transaction('kv').objectStore('kv').get(o)); d.close();
    return !!(chk && chk.data && chk.data.count === v.count);
  }
  async function vget(o) { var d = await openV(), r = await rq(d.transaction('kv').objectStore('kv').get(o)); d.close(); return r; }
  async function vdel(o) { var d = await openV(); await new Promise(function (ok) { var t = d.transaction('kv', 'readwrite'); t.objectStore('kv').delete(o); t.oncomplete = ok; t.onerror = ok; }); d.close(); }
  async function vpurge() {
    var d = await openV(), keys = await rq(d.transaction('kv').objectStore('kv').getAllKeys()), now = Date.now();
    for (var i = 0; i < keys.length; i++) { var r = await rq(d.transaction('kv').objectStore('kv').get(keys[i])); if (!r || now - (r.at || 0) > TTL || keys[i] === 'guest') { await new Promise(function (ok) { var t = d.transaction('kv', 'readwrite'); t.objectStore('kv').delete(keys[i]); t.oncomplete = ok; t.onerror = ok; }); } }
    d.close();
  }
  function resetState() {
    try { var st = window.M2028Notes && window.M2028Notes.state; if (st) { st.notes.length = 0; st.folders.length = 0; st.labels.length = 0; if (st.sel && st.sel.clear) st.sel.clear(); } } catch (e) {}
    try { document.querySelectorAll('.nt-ov').forEach(function (o) { if (o.close) o.close(); else o.remove(); }); } catch (e) {}
    window.__ntStale = true;
  }
  // move this owner's notes into their hidden copy and empty the shared database (nothing is emptied unless the copy verified)
  async function stash(owner) {
    if (!(await exists())) return true;
    var data = await dump();
    if (owner && owner !== 'guest' && data.count > 0) { if (!(await vput(owner, data))) return false; }
    await clearN(); resetState(); return true;
  }
  async function restoreFor(o) {
    var rec = await vget(o); if (!rec || !rec.data) return false;
    var data = rec.data, d = await openN(), names = Object.keys(data.stores || {}).filter(function (n) { return d.objectStoreNames.contains(n); });
    await new Promise(function (ok, no) { var t = d.transaction(names, 'readwrite'); names.forEach(function (n) { var os = t.objectStore(n); data.stores[n].forEach(function (row) { os.put(row); }); }); t.oncomplete = ok; t.onerror = function () { no(t.error); }; t.onabort = function () { no(t.error); }; });
    d.close(); if (data.settings) sv(SETK, data.settings);
    await vdel(o); return data.count > 0;
  }
  var chain = Promise.resolve();
  function adopt(newOwner) {
    chain = chain.then(async function () {
      try {
        await vpurge();
        var tag = g(TAG);
        if (tag && tag !== newOwner) { if (!(await stash(tag))) return; }
        var restored = false;
        if (newOwner !== 'guest' && tag !== newOwner) restored = await restoreFor(newOwner);
        sv(TAG, newOwner);
        if (restored || window.__ntStale) { window.__ntStale = false; location.reload(); }
      } catch (e) {}
    });
    return chain;
  }
  function wrap(name, fn) { var o = window[name]; if (typeof o === 'function') window[name] = fn(o); }
  wrap('guardAccountSwitch', function (o) { return function (u) { var r = o.apply(this, arguments); try { if (u && u.id) adopt(String(u.id)); } catch (e) {} return r; }; });
  wrap('guestMode', function (o) { return function () { var r = o.apply(this, arguments); try { adopt('guest'); } catch (e) {} return r; }; });
  wrap('doSignOut', function (o) { return async function () {
    var guest = false; try { guest = !!S.go('guestMode', false); } catch (e) {}
    var ow = uidNow() || (guest ? 'guest' : (g(TAG) || ''));
    var r = await o.apply(this, arguments);
    try { if (!uidNow() && !(S.g('guestMode')) && !(S.g('hadSession'))) { chain = chain.then(async function () { try { if (ow) await stash(ow); sv(TAG, null); } catch (e) {} }); await chain; } } catch (e) {}
    return r; }; });
})();
