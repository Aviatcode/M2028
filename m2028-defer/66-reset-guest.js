
/* Reset guest data: permanently clears everything stored by guest mode on THIS device, then returns to the login screen
   so the next "Continue as Guest" starts completely empty. Only offered in guest mode; accounts and their cloud data are never touched. */
(function () {
  function isGuest() { try { return !(typeof _user !== 'undefined' && _user); } catch (e) { return true; } }
  var _open = window.openMo;
  if (typeof _open === 'function') {
    window.openMo = function (id) {
      var r = _open.apply(this, arguments);
      if (id === 'acctMo') { var b = document.getElementById('resetGuestBtn'); if (b) b.style.display = isGuest() ? '' : 'none'; }
      return r;
    };
  }
  window.resetGuestData = async function () {
    if (!isGuest()) { alert('Reset is only for guest mode. You are signed in, and your account data is not touched.'); return; }
    if (!confirm('Reset guest data?\n\nThis permanently deletes everything saved in guest mode on this device: tasks, habits, notes, timers, settings and colours. It cannot be undone.\n\nYour accounts and their cloud data are not affected.')) return;
    try { if (typeof teardownRealtimeSync === 'function') teardownRealtimeSync(); } catch (e) {}
    try {
      var k = [];
      for (var i = 0; i < localStorage.length; i++) {
        var n = localStorage.key(i);
        if (n && (n.indexOf('m_') === 0 || n.indexOf('m2028_') === 0 || n.indexOf('sb-') === 0 || n === 'pom_state') && n.indexOf('m2028_ext_') !== 0 && n.indexOf('m2028_ios_inst_seen') !== 0) k.push(n);
      }
      k.forEach(function (n) { localStorage.removeItem(n); });
    } catch (e) {}
    try { sessionStorage.clear(); } catch (e) {}
    var dbs = ['m2028_notes', 'm2028_share_inbox', 'm2028-enc', 'm2028-outbox', 'm2028-reminders', 'm2028-wp', 'm2028-notes-vault'];
    await Promise.all(dbs.map(function (n) {
      return new Promise(function (ok) {
        try { var r = indexedDB.deleteDatabase(n); r.onsuccess = r.onerror = r.onblocked = function () { ok(); }; setTimeout(ok, 1500); } catch (e) { ok(); }
      });
    }));
    try { if ('serviceWorker' in navigator) { var regs = await navigator.serviceWorker.getRegistrations(); regs.forEach(function (g) { try { g.active && g.active.postMessage({ type: 'm2028-reminders', list: [] }); } catch (e) {} }); } } catch (e) {}
    location.reload();
  };
})();
