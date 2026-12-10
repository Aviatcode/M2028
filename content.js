/**
 * M2028 Chrome Extension Content Script
 * Bridges M2028 Web App (localhost, 127.0.0.1, GitHub Pages) and Extension Storage
 * Enables real-time bi-directional Pomodoro & Data Synchronization for Guest and Logged-in users.
 */

(function () {
  'use strict';

  // Lets the website know the extension is installed (used by the "Open Hub" widget)
  try { document.documentElement.setAttribute('data-m2028-ext', '1'); } catch (e) {}

  // Tell the website which version is actually installed, so its "Update available" check is accurate
  // instead of always assuming an update is pending. Sent once on load, and again any time the website
  // asks (EXT_PING) — e.g. if its own script finishes initializing after this content script already ran.
  function sendExtReady() {
    let version = '', versionName = '';
    try {
      const m = (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.getManifest) ? chrome.runtime.getManifest() : null;
      if (m) { version = m.version || ''; versionName = m.version_name || ''; }
    } catch (e) {}
    // versionName is the build stamp of the files this copy of the extension is really running. The website compares
    // it with the build on the site, so the "update ready" banner goes away on its own once the two match.
    try { window.postMessage({ from: 'M2028_EXT', type: 'EXT_READY', version: version, versionName: versionName }, '*'); } catch (e) {}
  }

  // ---- Device identity -------------------------------------------------------------------
  // So the same account signed in on two+ computers doesn't have one laptop's screen time
  // silently overwrite the other's. A random id + a human-editable name are generated once per
  // Chrome profile/install and cached locally (chrome.storage.local, so it never leaves this
  // machine on its own). Both are attached to every TIME_STATS push (see pushTimeToPage below) so
  // the website can keep each device's numbers in their own bucket instead of one shared number.
  const DEVICE_KEY = 'm2028_device';
  let deviceInfo = null;
  function defaultDeviceName() {
    const ua = navigator.userAgent || '';
    const plat = ((navigator.userAgentData && navigator.userAgentData.platform) || navigator.platform || '') + '';
    const os = /Mac/i.test(plat) ? 'Mac' : /Win/i.test(plat) ? 'Windows PC' : /CrOS/i.test(ua) ? 'Chromebook' : /Linux|X11/i.test(plat) ? 'Linux PC' : 'Computer';
    const br = /Edg\//.test(ua) ? 'Edge' : (navigator.brave ? 'Brave' : /Chrome/.test(ua) ? 'Chrome' : 'Browser');
    return os + ' (' + br + ')';
  }
  function ensureDevice(cb) {
    if (deviceInfo) { cb(deviceInfo); return; }
    if (typeof chrome === 'undefined' || !chrome.storage || !chrome.storage.local) { cb({ id: '', name: defaultDeviceName() }); return; }
    chrome.storage.local.get([DEVICE_KEY], function (res) {
      let d = res && res[DEVICE_KEY];
      if (d && d.id && (!d.name || d.name === 'This device')) { d = Object.assign({}, d, { name: defaultDeviceName() }); chrome.storage.local.set({ [DEVICE_KEY]: d }); }
      if (!d || !d.id || !d.name) {
        d = { id: 'dev_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8), name: defaultDeviceName() };
        chrome.storage.local.set({ [DEVICE_KEY]: d });
      }
      deviceInfo = d;
      cb(d);
    });
  }
  function setDeviceName(name) {
    name = String(name || '').trim().slice(0, 40);
    if (!name || typeof chrome === 'undefined' || !chrome.storage || !chrome.storage.local) return;
    ensureDevice(function (d) {
      const next = Object.assign({}, d, { id: d.id, name: name, named: true });
      chrome.storage.local.set({ [DEVICE_KEY]: next }, function () { deviceInfo = next; pushTimeToPage(true); });
    });
  }
  ensureDevice(function () {});
  window.addEventListener('message', function (event) {
    if (event.data && event.data.from === 'M2028_PAGE' && event.data.type === 'SET_DEVICE_NAME') setDeviceName(event.data.name);
  });
  sendExtReady();
  window.addEventListener('message', function (event) {
    if (event.data && event.data.from === 'M2028_PAGE' && event.data.type === 'EXT_PING') sendExtReady();
  });

  // Detect an extension update/reload that happens WITHOUT this page's own one-click updater (e.g. you
  // click the reload arrow on chrome://extensions by hand, or the Chrome Web Store auto-updates it in the
  // background). The moment that happens, this already-injected content script is orphaned — Chrome gives
  // no event for that, but chrome.runtime.id reliably flips to undefined in the orphaned script, so we poll
  // for it. The first time we see it, reload the page once: that re-injects a fresh content script, which
  // reports the new version via EXT_READY (sendExtReady above), so the website's "Update available" chip
  // clears itself automatically — no manual refresh needed.
  (function watchForOrphanedContext() {
    var FLAG = 'm2028_ext_ctx_reload';
    try { if (chrome && chrome.runtime && chrome.runtime.id) sessionStorage.removeItem(FLAG); } catch (e) {}
    setInterval(function () {
      var alive = false;
      try { alive = !!(typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.id); } catch (e) { alive = false; }
      if (alive) return;
      var already = false;
      try { already = sessionStorage.getItem(FLAG) === '1'; } catch (e) {}
      if (already) return;
      try { sessionStorage.setItem(FLAG, '1'); } catch (e) {}
      location.reload();
    }, 3000);
  })();

  const mirrorSigs = {};
  let lastNotes = null; // last notes text passed between page and extension (stops echo loops)

  // The extension only needs the access token. The website's refresh token stays in the website, so nothing
  // else can ever use it up and sign the website out.
  function safeSession(s) {
    const c = Object.assign({}, s);
    delete c.refresh_token;
    return c;
  }
  let lastAppliedExtTs = 0;
  let lastSentPageTs = 0;

  // 1. Listen for Pomodoro & Data updates dispatched by M2028 web page
  window.addEventListener('message', function (event) {
    if (!event.data || event.data.from !== 'M2028_PAGE') return;

    if (event.data.type === 'POMO_UPDATE' && event.data.state) {
      const st = event.data.state;
      const ts = st.u || Date.now();
      if (ts <= lastAppliedExtTs) return;
      lastSentPageTs = ts;

      if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
        chrome.storage.local.set({
          pom_state: st,
          m_pomLive: st
        });
        chrome.runtime.sendMessage({
          type: 'POMO_STATE_CHANGED',
          state: st,
          origin: 'web_page'
        }).catch(() => {});
      }
    } else if (event.data.type === 'DATA_UPDATE' && event.data.key && event.data.value !== undefined) {
      // The website has its own, separate "hide a nav tab" / tab-order / tab-label system, with a
      // different set of tab IDs than the extension's own tabs. Relaying these would silently
      // overwrite the extension's own tab visibility/order with incompatible website data.
      const WEBSITE_ONLY_KEYS = ['navHidden', 'navOrder', 'navLabels', 'dashCfg'];
      if (WEBSITE_ONLY_KEYS.indexOf(event.data.key) >= 0) return;
      // Sync other M2028 keys (habits, tasks, pd, pomSessions)
      if (event.data.key === 'hubNotes') {
        if (event.data.value === lastNotes) return;
        lastNotes = event.data.value;
      }
      if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
        const key = event.data.key;
        const value = event.data.value;
        const write = function () {
          const obj = {};
          obj[key] = value;
          obj['m_' + key] = value;
          if (key === 'hubNotes') obj['m_hubNotesTs'] = Date.now();
          chrome.storage.local.set(obj);
        };
        // Habits / ticks / countdowns: if the extension has a change it has not sent to the cloud yet, do not
        // overwrite it with this page copy. The popup merges both sides and sends the result (see popup.js).
        if (key === 'habs' || key === 'hd' || key === 'cd' || key === 'customWidgets' || key === 'pomSubjects') {
          chrome.storage.local.get(['m2028_sync_meta'], function (r) {
            const m = r && r.m2028_sync_meta;
            if (m && m.dirty && m.dirty[key]) return;
            write();
          });
        } else {
          write();
        }
      }
    } else if (event.data.type === 'OPEN_EXT_HUB') {
      // Website widget -> open the extension hub (popup.html) in a tab on the requested section
      const allowed = ['time', 'habits', 'tasks', 'pomo', 'countdown', 'notes', 'search', 'block'];
      const tab = allowed.indexOf(event.data.tab) >= 0 ? event.data.tab : 'time';
      try {
        window.open(chrome.runtime.getURL('popup.html?tab=' + tab), '_blank');
      } catch (e) {}
    }
  });

  // 2. Listen for Extension storage changes and push them into the Web Page
  if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.onChanged) {
    chrome.storage.onChanged.addListener(function (changes, areaName) {
      if (areaName !== 'local') return;

      // Pomodoro state change
      if (changes.pom_state || changes.m_pomLive) {
        const newSt = (changes.pom_state && changes.pom_state.newValue) ||
                      (changes.m_pomLive && changes.m_pomLive.newValue);

        if (newSt) {
          const ts = newSt.u || 0;
          if (ts <= lastSentPageTs) return;
          lastAppliedExtTs = ts;

          try {
            window.localStorage.setItem('pom_state', JSON.stringify(newSt));
            window.localStorage.setItem('m_pomLive', JSON.stringify(newSt));
          } catch (e) {}

          window.postMessage({
            from: 'M2028_EXT',
            type: 'POMO_UPDATE',
            state: newSt
          }, '*');
        }
      }

      // NOTE: lists (habits, habit ticks, tasks, session log, daily counts) are deliberately NOT written into the
      // website from here. The website merges them itself from the cloud, by timestamp. Writing the extension's
      // copy straight into the page's storage is what brought old items back.

      // Notes written in the extension popup -> show them on the open website right away
      if (changes.m_hubNotes || changes.hubNotes) {
        const nv = (changes.m_hubNotes && changes.m_hubNotes.newValue !== undefined) ? changes.m_hubNotes.newValue : (changes.hubNotes && changes.hubNotes.newValue);
        if (typeof nv === 'string' && nv !== lastNotes) {
          lastNotes = nv;
          window.postMessage({ from: 'M2028_EXT', type: 'NOTES_UPDATE', value: nv }, '*');
        }
      }

      if (changes.m_profilePic || changes.profilePic) {
        const pic = (changes.m_profilePic && changes.m_profilePic.newValue) || (changes.profilePic && changes.profilePic.newValue);
        if (pic) {
          try {
            window.localStorage.setItem('m_profilePic', JSON.stringify(pic));
            window.localStorage.setItem('profilePic', JSON.stringify(pic));
          } catch (e) {}
          window.postMessage({ from: 'M2028_EXT', type: 'REFRESH_PROFILE' }, '*');
        }
      }
      if (changes.m_stickers || changes.stickers) {
        const stk = (changes.m_stickers && changes.m_stickers.newValue !== undefined) ? changes.m_stickers.newValue : (changes.stickers && changes.stickers.newValue);
        if (stk !== undefined) {
          try {
            window.localStorage.setItem('m_stickers', JSON.stringify(stk));
            window.localStorage.setItem('stickers', JSON.stringify(stk));
            document.body.classList.toggle('no-stickers', stk === false);
          } catch (e) {}
        }
      }
    });
  }

  // 3. Initial Boot Sync between Extension and Web App
  function initialSync() {
    if (typeof chrome === 'undefined' || !chrome.storage || !chrome.storage.local) return;

    chrome.storage.local.get(['pom_state', 'm_pomLive', 'm_pomSessions', 'm_pd', 'm_hubNotes', 'm_hubNotesTs'], function (res) {
      let pageSt = null;
      try {
        const raw = window.localStorage.getItem('pom_state') || window.localStorage.getItem('m_pomLive');
        if (raw) pageSt = JSON.parse(raw);
      } catch (e) {}

      const extSt = res.pom_state || res.m_pomLive;

      if (extSt && (!pageSt || (extSt.u || 0) > (pageSt.u || 0))) {
        // Extension state is newer or running
        try {
          window.localStorage.setItem('pom_state', JSON.stringify(extSt));
          window.localStorage.setItem('m_pomLive', JSON.stringify(extSt));
        } catch (e) {}
        window.postMessage({
          from: 'M2028_EXT',
          type: 'POMO_UPDATE',
          state: extSt
        }, '*');
      } else if (pageSt && (!extSt || (pageSt.u || 0) > (extSt.u || 0))) {
        // Page state is newer
        chrome.storage.local.set({
          pom_state: pageSt,
          m_pomLive: pageSt
        });
        chrome.runtime.sendMessage({
          type: 'POMO_STATE_CHANGED',
          state: pageSt,
          origin: 'web_page_boot'
        }).catch(() => {});
      }

      // Sync sessions & pd if present
      if (res.m_pomSessions && !window.localStorage.getItem('m_pomSessions')) {
        try { window.localStorage.setItem('m_pomSessions', JSON.stringify(res.m_pomSessions)); } catch (e) {}
      }
      if (res.m_pd && !window.localStorage.getItem('m_pd')) {
        try { window.localStorage.setItem('m_pd', JSON.stringify(res.m_pd)); } catch (e) {}
      }

      // Notes: whichever side was edited last wins when the website opens
      try {
        const rawN = window.localStorage.getItem('m_hubNotes');
        let pageNotes = null;
        try { pageNotes = rawN === null ? null : JSON.parse(rawN); } catch (e) {}
        let pageTs = 0;
        try { pageTs = (JSON.parse(window.localStorage.getItem('m_sync_ts') || '{}') || {}).hubNotes || 0; } catch (e) {}
        const extNotes = res.m_hubNotes;
        const extTs = res.m_hubNotesTs || 0;
        if (typeof extNotes === 'string' && extNotes !== pageNotes && (typeof pageNotes !== 'string' || pageNotes === '' || extTs > pageTs)) {
          lastNotes = extNotes;
          window.postMessage({ from: 'M2028_EXT', type: 'NOTES_UPDATE', value: extNotes }, '*');
        } else if (typeof pageNotes === 'string' && pageNotes !== '' && pageNotes !== extNotes) {
          lastNotes = pageNotes;
          chrome.storage.local.set({ m_hubNotes: pageNotes, hubNotes: pageNotes, m_hubNotesTs: pageTs || Date.now() });
        }
      } catch (e) {}

      // Sync theme & customColors from page to extension storage
      try {
        const themeRaw = window.localStorage.getItem('m_theme') || window.localStorage.getItem('theme');
        const customRaw = window.localStorage.getItem('m_customColors') || window.localStorage.getItem('customColors');
        const syncObj = {};
        if (themeRaw) {
          const t = JSON.parse(themeRaw);
          syncObj.theme = t;
          syncObj.m_theme = t;
        }
        if (customRaw) {
          const cc = JSON.parse(customRaw);
          syncObj.customColors = cc;
          syncObj.m_customColors = cc;
        }
        // Wallpaper is NOT synced here: it is per account and is mirrored by wallpaper-bridge.js under the account id
        // (a global wallpaper key would show one account's wallpaper to another).

        // Sync pomSubjects from page
        const pSubs = window.localStorage.getItem('m_pomSubjects') || window.localStorage.getItem('pomSubjects');
        if (pSubs) {
          try {
            const parsedSubs = JSON.parse(pSubs);
            if (Array.isArray(parsedSubs)) {
              syncObj.pomSubjects = parsedSubs;
              syncObj.m_pomSubjects = parsedSubs;
            }
          } catch (e) {}
        }

        // Also check profile photo / app logo
        const picRaw = window.localStorage.getItem('m_profilePic') || window.localStorage.getItem('profilePic');
        if (picRaw) {
          try {
            const p = JSON.parse(picRaw);
            syncObj.profilePic = p;
            syncObj.m_profilePic = p;
          } catch (e) {}
        }
        // Also check if user is logged into Supabase on web app
        const supaTok = window.localStorage.getItem('sb-lvzcctsqcpikisdzztot-auth-token');
        if (supaTok) {
          try {
            const sess = JSON.parse(supaTok);
            if (sess && sess.access_token && sess.user) {
              syncObj.m_authSession = safeSession(sess);
              syncObj.m_authUid = sess.user.id;
            }
          } catch (e) {}
        }
        // Also check stickers setting
        const stkRaw = window.localStorage.getItem('m_stickers') || window.localStorage.getItem('stickers');
        if (stkRaw !== null) {
          try {
            const stk = JSON.parse(stkRaw);
            syncObj.stickers = stk;
            syncObj.m_stickers = stk;
          } catch (e) {}
        }
        if (Object.keys(syncObj).length > 0) {
          chrome.storage.local.set(syncObj);
        }
      } catch (e) {}
    });
  }


  // 6. Block websites & usage limits  <->  website "Block" tab
  //    Page -> extension : { from:'M2028_PAGE', type:'BLOCK_UPDATE', limits, blocklist, redirects }
  //    Page -> extension : { from:'M2028_PAGE', type:'BLOCK_REQUEST' }  (ask for the current state)
  //    Extension -> page : { from:'M2028_EXT',  type:'BLOCK_UPDATE', limits, blocklist, redirects, usage }
  const BLOCK_KEYS = ['m2028_limits', 'm2028_blocklist', 'm2028_redirect_settings', 'm2028_lock'];
  const TIMES_KEY = 'm2028_limit_times';
  const BLOCK_MAX = 10;
  const DEF_LIMIT_REDIRECT = 'https://www.insightsonindia.com/upsc-syllabus-and-exam-pattern-prelims-and-mains-ias/';
  const DEF_BLOCK_REDIRECT = 'https://upsc.gov.in/';
  let lastBlockSig = '';
  let lastUsagePush = 0;

  function cleanTarget(t) {
    t = String(t || '').trim().toLowerCase();
    if (t.indexOf('category:') === 0) return /^category:[a-z]+$/.test(t) ? t : '';
    if (t.indexOf('://') > -1) { try { t = new URL(t).hostname; } catch (e) { return ''; } }
    if (t.indexOf('www.') === 0) t = t.slice(4);
    return /^[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/.test(t) ? t : '';
  }
  function isLegacyRedirectUrl(u) {
    try {
      const x = new URL(String(u || '').trim());
      const h = x.hostname.toLowerCase().replace(/^www\./, '');
      if (h === 'theuselessweb.com') return true;
      if (h === 'en.wikipedia.org' && /^\/wiki\/Special:Random(\/|$)/i.test(x.pathname)) return true;
    } catch (e) {}
    return false;
  }
  function cleanUrl(u, fallback) {
    try {
      const x = new URL(String(u || '').trim());
      if (isLegacyRedirectUrl(x.href)) return fallback;
      if (x.protocol === 'http:' || x.protocol === 'https:') return x.href;
    } catch (e) {}
    return fallback;
  }
  function cleanBlockPayload(p) {
    const seen = {};
    const limits = [];
    (Array.isArray(p.limits) ? p.limits : []).forEach(function (l) {
      const t = cleanTarget(l && l.target);
      const m = Math.round(Number(l && l.minutes));
      if (t && m > 0 && m <= 1440 && !seen[t] && limits.length < BLOCK_MAX) { seen[t] = 1; limits.push({ target: t, minutes: m }); }
    });
    const seenB = {};
    const blocklist = [];
    (Array.isArray(p.blocklist) ? p.blocklist : []).forEach(function (b) {
      const t = cleanTarget(b && b.target);
      if (t && !seenB[t] && blocklist.length < BLOCK_MAX) { seenB[t] = 1; blocklist.push({ target: t }); }
    });
    const r = p.redirects || {};
    function hostOf(u) { try { return new URL(String(u || '').trim()).hostname.toLowerCase().replace(/^www\./, ''); } catch (e) { return ''; } }
    function matches(a, b) { return !!a && !!b && (a === b || a.slice(-(b.length + 1)) === '.' + b); }
    function dropLooping(urls) {
      return urls.filter(function (u) {
        const h = hostOf(u);
        if (!h) return false;
        return !blocklist.some(function (b) { return b.target.indexOf('category:') !== 0 && (matches(h, b.target) || matches(b.target, h)); });
      });
    }
    const rawLimitUrls = Array.isArray(r.limitRedirectUrls) ? r.limitRedirectUrls : (r.limitRedirectUrl ? [r.limitRedirectUrl] : []);
    const rawBlockUrls = Array.isArray(r.blockRedirectUrls) ? r.blockRedirectUrls : (r.blockRedirectUrl ? [r.blockRedirectUrl] : []);
    const limitUrls = dropLooping(rawLimitUrls.map((u) => cleanUrl(u, '')).filter(Boolean)).slice(0, 2);
    const blockUrls = dropLooping(rawBlockUrls.map((u) => cleanUrl(u, '')).filter(Boolean)).slice(0, 2);
    return {
      limits: limits,
      blocklist: blocklist,
      redirects: {
        limitRedirectUrls: limitUrls.length ? limitUrls : [DEF_LIMIT_REDIRECT],
        blockRedirectUrls: blockUrls.length ? blockUrls : [DEF_BLOCK_REDIRECT],
        limitRedirectUrl: limitUrls[0] || DEF_LIMIT_REDIRECT,
        blockRedirectUrl: blockUrls[0] || DEF_BLOCK_REDIRECT
      }
    };
  }
  function localDayKey() {
    const d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function readBlockState(cb) {
    chrome.storage.local.get(BLOCK_KEYS.concat(['m2028_limit_usage', TIMES_KEY, 'm2028_block_attempts']), function (res) {
      cb({
        limits: res.m2028_limits || [],
        blocklist: res.m2028_blocklist || [],
        redirects: res.m2028_redirect_settings || {},
        lock: res.m2028_lock || null,
        usage: res.m2028_limit_usage || {},
        times: res[TIMES_KEY] || {},
        attempts: res.m2028_block_attempts || null
      });
    });
  }
  function pushBlockToPage(skipIfSame) {
    if (typeof chrome === 'undefined' || !chrome.storage || !chrome.storage.local) return;
    readBlockState(function (s) {
      const sig = JSON.stringify([s.limits, s.blocklist, s.redirects, s.lock, s.attempts && s.attempts.all && s.attempts.all.total]);
      if (skipIfSame && sig === lastBlockSig) return;
      lastBlockSig = sig;
      window.postMessage({ from: 'M2028_EXT', type: 'BLOCK_UPDATE', limits: s.limits, blocklist: s.blocklist, redirects: s.redirects, lock: s.lock, usage: s.usage, times: s.times, attempts: s.attempts }, '*');
    });
  }

  window.addEventListener('message', function (event) {
    if (!event.data || event.data.from !== 'M2028_PAGE') return;
    if (typeof chrome === 'undefined' || !chrome.storage || !chrome.storage.local) return;
    if (event.data.type === 'BLOCK_REQUEST') {
      pushBlockToPage(false);
    } else if (event.data.type === 'BLOCK_UPDATE') {
      // Adds and tightenings are accepted; the background script puts back anything loosened or removed.
      const clean = cleanBlockPayload(event.data);
      chrome.storage.local.set({
        m2028_limits: clean.limits,
        m2028_blocklist: clean.blocklist,
        m2028_redirect_settings: clean.redirects
      }, function () {
        // Ask the background worker to install the DNR rule right away.
        try {
          chrome.runtime.sendMessage({ type: 'SYNC_BLOCKING' }, function () { void chrome.runtime.lastError; });
        } catch (e) {}
        setTimeout(function () { pushBlockToPage(false); }, 400);
      });
    } else if (event.data.type === 'BLOCK_LOCK') {
      // Removal / raise / cancel requests are handled (and delayed) by the background script
      try {
        chrome.runtime.sendMessage({
          type: 'LOCK_REQUEST',
          op: String(event.data.op || ''),
          kind: event.data.kind === 'limit' ? 'limit' : 'block',
          target: String(event.data.target || ''),
          minutes: Number(event.data.minutes) || 0
        }, function () { void chrome.runtime.lastError; setTimeout(function () { pushBlockToPage(false); }, 300); });
      } catch (e) {}
    }
  });

  if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.onChanged) {
    chrome.storage.onChanged.addListener(function (changes, areaName) {
      if (areaName !== 'local') return;
      if (BLOCK_KEYS.some(function (k) { return changes[k]; })) {
        pushBlockToPage(true); // changed from the popup / options page / lock engine
      } else if (changes.m2028_block_attempts) {
        pushBlockToPage(true); // someone just tried a blocked site: refresh the counters
      } else if ((changes.m2028_limit_usage || changes[TIMES_KEY]) && Date.now() - lastUsagePush > 15000) {
        lastUsagePush = Date.now();
        pushBlockToPage(false); // refresh today's usage numbers
      }
    });
  }

  // 4. Listen for tab auth queries from extension popup
  if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.onMessage) {
    chrome.runtime.onMessage.addListener(function (request, sender, sendResponse) {
      if (request.type === 'GET_M2028_PAGE_DATA') {
        const out = {};
        ['hd', 'habs', 'bestSt'].forEach(function (k) {
          try {
            const raw = window.localStorage.getItem('m_' + k);
            if (raw !== null) out[k] = JSON.parse(raw);
          } catch (e) {}
        });
        let wpLen = 0;
        try { wpLen = (window.localStorage.getItem('m_wallpaper') || '').length; } catch (e) {}
        sendResponse({ success: true, data: out, wallpaperLen: wpLen });
        return true;
      }
      if (request.type === 'GET_M2028_TAB_AUTH') {
        try {
          const supaTok = window.localStorage.getItem('sb-lvzcctsqcpikisdzztot-auth-token');
          if (supaTok) {
            const sess = JSON.parse(supaTok);
            if (sess && sess.access_token && sess.user) {
              sendResponse({ success: true, session: safeSession(sess) });
              return true;
            }
          }
        } catch (e) {}
        sendResponse({ success: false, error: 'No active session found in web tab' });
        return true;
      }
      if (request.type === 'M2028_FORCE_SYNC') {
        try { window.postMessage({ from: 'M2028_EXT', type: 'FORCE_SYNC' }, '*'); } catch (e) {}
        sendResponse({ success: true });
        return true;
      }
    });
  }

  // 5. Mirror website-side changes into extension storage while a website tab is open.
  //    (The website writes wallpaper / theme straight to localStorage and never announces it, so poll for changes.)
  const MIRROR_JSON = ['hd', 'habs', 'bestSt', 'theme', 'customColors'];
  const MIRROR_RAW = []; // wallpaper / wpDim are per account now (wallpaper-bridge.js), never global
  const SUPA_TOKEN_KEY = 'sb-lvzcctsqcpikisdzztot-auth-token';
  let mirrorFirstRun = true;
  let noTokPolls = 0;

  function readPage(key) {
    try { return window.localStorage.getItem('m_' + key); } catch (e) { return null; }
  }

  function mirrorFromPage() {
    if (typeof chrome === 'undefined' || !chrome.storage || !chrome.storage.local) return;
    const first = mirrorFirstRun;
    const run = function (existing) {
      const setObj = {};
      const rmKeys = [];

      MIRROR_JSON.forEach(function (k) {
        const raw = readPage(k);
        if (raw === null) return;
        const missingInExt = first && existing && existing['m_' + k] === undefined && existing[k] === undefined;
        const changed = !first && raw !== mirrorSigs[k];
        mirrorSigs[k] = raw;
        if (!changed && !missingInExt) return;
        try {
          const v = JSON.parse(raw);
          setObj[k] = v;
          setObj['m_' + k] = v;
        } catch (e) {}
      });

      MIRROR_RAW.forEach(function (k) {
        const raw = readPage(k);
        const prev = mirrorSigs[k];
        mirrorSigs[k] = raw;
        if (first || raw === prev) return;
        if (raw === null) {
          rmKeys.push(k, 'm_' + k);
        } else {
          setObj[k] = raw;
          setObj['m_' + k] = raw;
        }
      });

      // Keep the extension's login token as fresh as the website's (the website refreshes it hourly)
      let tokRaw = null;
      try { tokRaw = window.localStorage.getItem(SUPA_TOKEN_KEY); } catch (e) {}
      if (tokRaw) {
        noTokPolls = 0;
        const prevTok = mirrorSigs.__tok;
        mirrorSigs.__tok = tokRaw;
        if (!first && tokRaw !== prevTok) {
          try {
            const sess = JSON.parse(tokRaw);
            if (sess && sess.access_token && sess.user) {
              setObj.m_authSession = safeSession(sess);   // signed in, token refreshed, or switched to another account
              setObj.m_authUid = sess.user.id;
            }
          } catch (e) {}
        }
      } else if (location.hostname === 'aviatcode.github.io') {
        // The website has no login any more (signed out). Mirror that, otherwise the extension keeps acting as the old account.
        // Wait a few polls so a page that is still starting up does not sign the extension out by mistake.
        noTokPolls++;
        if (noTokPolls === 3) {
          mirrorSigs.__tok = null;
          // Only drop a login that was copied from the website. A login made inside the extension popup is its own account.
          try {
            chrome.storage.local.get(['m_authSession'], function (r) {
              const cur = r && r.m_authSession;
              if (cur && cur._src !== 'popup') chrome.storage.local.remove(['m_authSession', 'm_authUid']);
            });
          } catch (e) {}
        }
      }

      if (Object.keys(setObj).length) chrome.storage.local.set(setObj);
      if (rmKeys.length) chrome.storage.local.remove(rmKeys);
    };

    mirrorFirstRun = false;
    if (first) {
      chrome.storage.local.get(['m_hd', 'hd', 'm_habs', 'habs', 'm_bestSt', 'bestSt', 'm_theme', 'theme', 'm_customColors', 'customColors'], run);
    } else {
      run(null);
    }
  }

  // Wallpaper + Journal paper background: the website keeps them in localStorage and never announces changes, so mirror them here.
  // Stored under the account id (the key names the popup reads), and only when the page tags the wallpaper as that account's.
  const wpSig = { wp: null, jbg: null };
  let wpEmptyPolls = 0;
  function mirrorWallpaper() {
    if (typeof chrome === 'undefined' || !chrome.storage || !chrome.storage.local) return;
    try {
      let uid = '';
      try {
        const t = JSON.parse(window.localStorage.getItem(SUPA_TOKEN_KEY) || 'null');
        if (t && t.user && t.user.id) uid = String(t.user.id);
      } catch (e) {}
      if (!uid) uid = window.localStorage.getItem('m2028_uid') || '';

      const jbg = window.localStorage.getItem('m_journalBg') || 'plain';
      if (jbg !== wpSig.jbg) { wpSig.jbg = jbg; chrome.storage.local.set({ m_journalBg: jbg, journalBg: jbg }); }

      if (!uid) return;
      const wp = window.localStorage.getItem('m_wallpaper') || '';
      const dimRaw = window.localStorage.getItem('m_wpDim');
      const owner = window.localStorage.getItem('m2028_wp_owner') || '';
      const okWp = /^data:image\//.test(wp) && owner === uid;
      const sig = okWp ? (wp.length + ':' + wp.slice(-48) + '|' + dimRaw) : '';
      if (sig === wpSig.wp) { wpEmptyPolls = 0; return; }
      const d = parseFloat(dimRaw);
      const dim = isNaN(d) ? 0.3 : d;
      if (okWp) {
        wpEmptyPolls = 0;
        wpSig.wp = sig;
        const o = {}; o['m2028_wallpaper_' + uid] = wp; o['m2028_wpDim_' + uid] = dim;
        chrome.storage.local.set(o);
      } else if (wpSig.wp && !wp && (owner === uid || owner === '')) {
        // the wallpaper was removed on the website (wait two polls so an account switch in progress does not erase it)
        if (++wpEmptyPolls >= 2) {
          wpEmptyPolls = 0; wpSig.wp = '';
          chrome.storage.local.remove(['m2028_wallpaper_' + uid, 'm2028_wpDim_' + uid]);
        }
      } else {
        wpSig.wp = sig === '' ? (wpSig.wp || '') : wpSig.wp;
      }
    } catch (e) {}
  }

  setInterval(mirrorFromPage, 2000);
  mirrorFromPage();
  setInterval(mirrorWallpaper, 2000);
  mirrorWallpaper();

  // 7. Local backup so uninstalling/reinstalling the extension does not lose tracker history
  // or "Tasks of Today". The copy lives in the website's localStorage, which Chrome keeps.
  const BACKUP_KEY = 'm2028_extBackup';
  const BACKUP_MARK = 'm2028_extBackupMark';
  const BACKUP_KEYS = ['m2028_time_stats', 'm2028_active_session', 'm2028_stopwatch_state', 'm2028_timer_state', 'm_extTasks'];
  let backupTimer = null;
  let lastBackupJson = '';

  function readExtBackup() {
    try { return JSON.parse(window.localStorage.getItem(BACKUP_KEY) || 'null'); } catch (e) { return null; }
  }
  function mergeStats(cur, bak) {
    const out = Object.assign({}, bak || {}, cur || {});
    Object.keys(bak || {}).forEach(function (day) {
      const b = bak[day] || {};
      const c = (cur && cur[day]) || null;
      if (!c) { out[day] = b; return; }
      const domains = Object.assign({}, b.domains || {});
      Object.keys(c.domains || {}).forEach(function (d) {
        const cd = c.domains[d] || {};
        const bd = domains[d] || {};
        domains[d] = Object.assign({}, bd, cd, {
          seconds: Math.max(cd.seconds || 0, bd.seconds || 0),
          title: cd.title || bd.title || '',
          favicon: cd.favicon || bd.favicon || '',
          category: cd.category || bd.category || 'other'
        });
      });
      let total = 0;
      Object.keys(domains).forEach(function (d) { total += domains[d].seconds || 0; });
      out[day] = { totalSeconds: Math.max(c.totalSeconds || 0, b.totalSeconds || 0, total), domains: domains };
    });
    return out;
  }
  function mergeTasks(cur, bak) {
    if (!Array.isArray(bak)) return cur;
    if (!Array.isArray(cur)) return bak;
    const seen = {};
    const out = [];
    cur.concat(bak).forEach(function (t) {
      if (!t || !t.id) return;
      if (!seen[t.id]) { seen[t.id] = 1; out.push(t); }
    });
    return out;
  }
  function writeExtBackup(res) {
    try {
      const prev = readExtBackup() || {};
      const data = Object.assign({}, (prev && prev.data) || {});
      BACKUP_KEYS.forEach(function (k) { if (res[k] !== undefined) data[k] = res[k]; });
      if (!Object.keys(data).length) return;
      const dataJson = JSON.stringify(data);
      if (dataJson === lastBackupJson) return;
      window.localStorage.setItem(BACKUP_KEY, JSON.stringify({ v: 1, ts: Date.now(), data: data }));
      lastBackupJson = dataJson;
    } catch (e) {}
  }
  function backupTick() {
    if (typeof chrome === 'undefined' || !chrome.storage || !chrome.storage.local) return;
    chrome.storage.local.get(BACKUP_KEYS.concat([BACKUP_MARK]), function (res) {
      const backup = readExtBackup();
      if (!res[BACKUP_MARK] && backup && backup.data) {
        // Only stats and Tasks of Today are restored. Timer/stopwatch state is
        // intentionally left out: a stale running timer after a reinstall would
        // show nonsense elapsed time.
        const restore = {};
        if (backup.data.m2028_time_stats !== undefined) {
          restore.m2028_time_stats = mergeStats(res.m2028_time_stats, backup.data.m2028_time_stats);
        }
        if (backup.data.m_extTasks !== undefined) {
          restore.m_extTasks = mergeTasks(res.m_extTasks, backup.data.m_extTasks);
        }
        if (Object.keys(restore).length) {
          chrome.storage.local.set(restore, function () {
            chrome.storage.local.set({ [BACKUP_MARK]: Date.now() });
            chrome.storage.local.get(BACKUP_KEYS, function (r2) {
              lastBackupJson = '';
              writeExtBackup(r2);
            });
          });
          return;
        }
      }
      if (!res[BACKUP_MARK]) chrome.storage.local.set({ [BACKUP_MARK]: Date.now() });
      writeExtBackup(res);
    });
  }
  if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.onChanged) {
    chrome.storage.onChanged.addListener(function (changes, area) {
      if (area !== 'local') return;
      if (BACKUP_KEYS.some(function (k) { return changes[k]; })) {
        clearTimeout(backupTimer);
        backupTimer = setTimeout(backupTick, 1200);
      }
    });
  }
  backupTick();

  // 7. Screen time -> website
  //    Extension -> page : { from:'M2028_EXT', type:'TIME_STATS', stats:{ 'YYYY-MM-DD': { totalSeconds, domains } }, device:{id,name} }
  //    Page -> extension : { from:'M2028_PAGE', type:'TIME_REQUEST' }  (ask for today's numbers)
  //    Page -> extension : { from:'M2028_PAGE', type:'SET_DEVICE_NAME', name:'...' }  (rename this device)
  //    The website saves today's numbers in the signed-in account, tagged with this device's id/name, so a
  //    second laptop on the same account adds its own bucket instead of overwriting the first one's time.
  const TIME_KEY = 'm2028_time_stats';
  let lastTimePush = 0;
  let lastTimeTotal = -1;

  function timeDayKey() {
    const d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function pushTimeToPage(force) {
    if (typeof chrome === 'undefined' || !chrome.storage || !chrome.storage.local) return;
    try {
      chrome.storage.local.get([TIME_KEY], function (res) {
        if (chrome.runtime && chrome.runtime.lastError) return;
        const key = timeDayKey();
        const all = (res && res[TIME_KEY]) || {};
        const today = all[key];
        const total = (today && today.totalSeconds) || 0;
        if (!force && total && total === lastTimeTotal) return;
        lastTimeTotal = total;
        lastTimePush = Date.now();
        // today + the 7 days before it: the website shows Yesterday / Today / 7 days
        const stats = {};
        Object.keys(all).filter(function (k) { return /^\d{4}-\d{2}-\d{2}$/.test(k) && k <= key; }).sort().slice(-8).forEach(function (k) {
          const day = all[k];
          if (!day || !day.totalSeconds) return;
          const doms = {};
          Object.keys(day.domains || {})
            .sort(function (a, b) { return (day.domains[b].seconds || 0) - (day.domains[a].seconds || 0); })
            .slice(0, 15)
            .forEach(function (d) {
              const x = day.domains[d] || {};
              doms[d] = { seconds: x.seconds || 0, title: x.title || d, category: x.category || 'other' };
              if (x.sp) doms[d].sp = x.sp;
            });
          stats[k] = { totalSeconds: day.totalSeconds, domains: doms };
        });
        if (!Object.keys(stats).length) return;
        ensureDevice(function (dev) {
          window.postMessage({ from: 'M2028_EXT', type: 'TIME_STATS', stats: stats, device: dev }, '*');
        });
      });
    } catch (e) {}
  }
  window.addEventListener('message', function (event) {
    if (!event.data || event.data.from !== 'M2028_PAGE') return;
    if (event.data.type === 'TIME_REQUEST') pushTimeToPage(true);
  });
  if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.onChanged) {
    chrome.storage.onChanged.addListener(function (changes, area) {
      if (area !== 'local' || !changes[TIME_KEY]) return;
      if (Date.now() - lastTimePush > 15000) pushTimeToPage(false);
    });
  }
  setTimeout(function () { pushTimeToPage(true); }, 1500);

  // 8. One-click update from the website: the page has written the new files into the extension folder, so reload.
  window.addEventListener('message', function (event) {
    if (!event.data || event.data.from !== 'M2028_PAGE' || event.data.type !== 'EXT_RELOAD') return;
    try { chrome.runtime.sendMessage({ type: 'RELOAD_EXT' }, function () { void chrome.runtime.lastError; }); } catch (e) {}
  });

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initialSync);
  } else {
    initialSync();
  }
})();

