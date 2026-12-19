
/* "Install app" guide: step-by-step Add to Home Screen for iPhone/iPad, short guide for other devices.
   The Install app button in Account hides itself once M2028 is already installed. */
(function () {
  var ua = navigator.userAgent || '';
  var IOS = /iP(hone|ad|od)/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  var FIREFOX = /Firefox/.test(ua) && !/Seamonkey/.test(ua);
  var STAND = navigator.standalone === true || (window.matchMedia && matchMedia('(display-mode: standalone)').matches);
  var SHARE = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><path d="M12 3v12"/><path d="M8 7l4-4 4 4"/><path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"/></svg>';
  var INSTALLED = false; try { INSTALLED = localStorage.getItem('m2028_installed') === '1'; } catch (e) {}
  function hideBtn() { var b = document.getElementById('installHelpBtn'); if (b) b.style.display = (STAND || INSTALLED) ? 'none' : ''; }
  addEventListener('beforeinstallprompt', function () { INSTALLED = false; try { localStorage.removeItem('m2028_installed'); } catch (e) {} hideBtn(); });   // the browser only offers install when the app is NOT installed
  addEventListener('appinstalled', function () { INSTALLED = true; try { localStorage.setItem('m2028_installed', '1'); } catch (e) {} hideBtn(); });
  hideBtn(); document.addEventListener('DOMContentLoaded', hideBtn);
  window.m2028InstallHelp = function () {
    var bip = window.__m2028Bip;
    if (bip && bip.prompt) { try { bip.prompt(); bip.userChoice.then(function () { window.__m2028Bip = null; }).catch(function () {}); return; } catch (e) {} }   // Brave/Chrome/Edge: the real install dialog
    if (document.getElementById('instHelpOv')) return;
    var steps = IOS
      ? '<li>Open this page in <b>Safari</b> (Chrome on iPhone also works from iOS 16.4).</li>' +
        '<li>Tap the <b>Share</b> button ' + SHARE + ' (the square with an arrow, in the bottom bar; on iPad it is at the top right).</li>' +
        '<li>Scroll down and tap <b>Add to Home Screen</b>. If you cannot see it, tap <b>View More</b> first.</li>' +
        '<li>Leave <b>Open as Web App</b> switched on and tap <b>Add</b>.</li>' +
        '<li>Open <b>M2028</b> from the new icon on your Home Screen. Always open it from there, not from Safari.</li>' +
        '<li>To get reminders: <b>Account</b>, then <b>Alerts</b>, then <b>Allow</b>. iPhone only allows this from the Home Screen app (iOS 16.4 or newer).</li>'
      : FIREFOX
      ? '<li><b>Firefox</b> does not offer the one-click install icon that Chrome/Edge/Brave have. Two options:</li>' +
        '<li>Type <code>about:preferences#experimental</code> in the address bar and turn on <b>Add sites to your taskbar</b> \u2014 then reload this page and look for the taskbar icon in the address bar. This is an experimental Firefox feature and may not be available on every build yet.</li>' +
        '<li>For a guaranteed one-click install, open this page in <b>Chrome, Edge, or Brave</b> instead and use the install icon at the right end of the address bar.</li>'
      : '<li><b>Android (Chrome):</b> tap the <b>menu</b> (three dots), then <b>Install app</b> or <b>Add to Home screen</b>.</li>' +
        '<li><b>Windows or Mac (Chrome, Edge, Brave):</b> click the <b>install icon</b> at the right end of the address bar, or the browser menu, then <b>Install M2028</b>.</li>' +
        '<li><b>Mac (Safari):</b> <b>File</b>, then <b>Add to Dock</b>.</li>';
    var e = document.createElement('div'); e.className = 'ov op'; e.id = 'instHelpOv'; e.style.zIndex = '100000';
    e.innerHTML = '<div class="mo" style="max-width:380px"><div class="mot">Install M2028 on ' + (IOS ? 'your iPhone' : 'this device') + '</div>' +
      '<ol style="font-size:13px;color:var(--m2);line-height:1.65;margin:0 0 14px 18px;padding:0">' + steps + '</ol>' +
      '<button class="btn b-ai" id="instHelpOk" style="width:100%">Got it</button></div>';
    document.body.appendChild(e);
    var c = function () { if (e.parentNode) e.parentNode.removeChild(e); };
    e.querySelector('#instHelpOk').onclick = c;
    e.addEventListener('click', function (ev) { if (ev.target === e) c(); });
  };
  // On an iPhone that has not installed the app yet, show the guide once every 3 days, after sign-in / guest.
  if (IOS && !STAND) {
    setTimeout(function () {
      try {
        var shell = document.getElementById('appShell');
        if (!shell || shell.style.display === 'none') return;
        var last = +localStorage.getItem('m2028_ios_inst_seen') || 0;
        if (Date.now() - last < 3 * 864e5) return;
        localStorage.setItem('m2028_ios_inst_seen', String(Date.now()));
        window.m2028InstallHelp();
      } catch (e) {}
    }, 6000);
  }
  // Firefox desktop never fires beforeinstallprompt, so it would otherwise get no install nudge at all.
  // Show the same guide (now Firefox-aware) exactly once, ever, after sign-in / guest.
  if (FIREFOX && !IOS && !STAND) {
    setTimeout(function () {
      try {
        var shell = document.getElementById('appShell');
        if (!shell || shell.style.display === 'none') return;
        if (localStorage.getItem('m2028_ff_inst_seen')) return;
        localStorage.setItem('m2028_ff_inst_seen', '1');
        window.m2028InstallHelp();
      } catch (e) {}
    }, 6000);
  }
})();
