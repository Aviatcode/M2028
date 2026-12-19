
/* Forget me on this device: back everything up first, free this device's slot, sign out and clear this device.
   The account keeps all data, and every other device receives it through the normal sync into its own local copy. */
(function () {
  window.doForgetDevice = async function () {
    var btn = document.getElementById('forgetDeviceBtn');
    var signedIn = false; try { signedIn = !!(typeof _user !== 'undefined' && _user); } catch (e) {}
    if (!signedIn) {
      try { if (window.m2028Backup) m2028Backup.export(); } catch (e) {}
      alert('You are in guest mode, so your data lives only on this device. A backup file was downloaded. Sign in to keep it in an account and use it on other devices.');
      return;
    }
    if (!confirm('Forget me on this device?\n\n1. Everything is saved to your account first, and a backup file is downloaded.\n2. Your other devices keep all of it.\n3. This device is signed out and its local copy is removed.\n\nContinue?')) return;
    var label = btn ? btn.innerHTML : '';
    if (btn) { btn.disabled = true; btn.textContent = 'Backing up\u2026'; }
    try {
      // free this computer's slot in the Devices list (the other devices keep their own timers)
      try {
        var id = window.__stMyId, map = Object.assign({}, S.g('screenTimeDevices') || {});
        if (id && map[id]) {
          var d = map[id], t = { rm: 1, at: Date.now(), first: d.first || 0 };
          if (d.nm !== undefined) { t.nm = d.nm; t.nmAt = d.nmAt; }
          map[id] = t; S.s('screenTimeDevices', map);
        }
      } catch (e) {}
      // upload everything, then sign out and clear this device (the existing sign-out stops syncing before it clears, so nothing is deleted in the account)
      await window.doSignOut(true);
      var stillIn = false; try { stillIn = !!(typeof _user !== 'undefined' && _user); } catch (e) {}
      if (stillIn) return;                                   // cancelled (for example offline): nothing was removed
      try { localStorage.removeItem('m2028_time_stats'); } catch (e) {}
      try { sessionStorage.clear(); } catch (e) {}
      try { if ('caches' in window) caches.keys().then(function (a) { a.forEach(function (n) { caches.delete(n); }); }); } catch (e) {}
    } finally { if (btn) { btn.disabled = false; btn.innerHTML = label; } }
  };
})();
