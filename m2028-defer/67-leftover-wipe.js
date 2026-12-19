
/* After a sign-out or leaving guest mode: remove what the vault does not cover, so the next person (guest or another account)
   finds nothing of the previous user: screen-time stats, reminder lists and push subscription, outbox, private-note keys. */
(function () {
  window.m2028Repaint = function () { try { applyTheme(); } catch (e) {} try { ccApplyAll(); } catch (e) {} };
  window.m2028LeftoverWipe = function () {
    try {
      var k = [];
      for (var i = 0; i < localStorage.length; i++) {
        var n = localStorage.key(i);
        if (!n) continue;
        if (n === 'm2028_time_stats' || n === 'm2028_push_salt' || n === 'm2028_blocklist' || n.indexOf('m2028_lo_') === 0) k.push(n);
      }
      k.forEach(function (n) { localStorage.removeItem(n); });
    } catch (e) {}
    try { sessionStorage.clear(); } catch (e) {}
    ['m2028-outbox', 'm2028-reminders', 'm2028-enc', 'm2028_share_inbox'].forEach(function (n) { try { indexedDB.deleteDatabase(n); } catch (e) {} });
    try {
      if ('serviceWorker' in navigator) navigator.serviceWorker.getRegistrations().then(function (regs) {
        regs.forEach(function (g) {
          try { g.active && g.active.postMessage({ type: 'm2028-reminders', list: [] }); g.active && g.active.postMessage({ type: 'm2028-push-map', map: {} }); } catch (e) {}
          try { g.pushManager && g.pushManager.getSubscription().then(function (sub) { sub && sub.unsubscribe(); }); } catch (e) {}
          try { g.getNotifications().then(function (l) { l.forEach(function (x) { x.close(); }); }); } catch (e) {}
        });
      });
    } catch (e) {}
    try { navigator.clearAppBadge && navigator.clearAppBadge(); } catch (e) {}
  };
})();
