importScripts('reminders-sw.js?v=55'); // background task + medicine reminders (message / periodicsync / push)

// M2028 service worker.
//
// 1) SPEED: the app shell (index.html, icons, manifest) is saved on the device
//    and served instantly on every visit, then quietly refreshed in the
//    background ("stale-while-revalidate"). The page opens without waiting for
//    the network; a new deploy shows up on the next open after it downloads.
// 2) OFFLINE: the app opens even with no connection (your data is in
//    localStorage already). Cloud sync simply resumes when you're back online.
// 3) NOTIFICATIONS: task, medicine, activity and break-start reminders; tap-to-open
//    behaviour from before is unchanged.
//
// 4) BACKGROUND SYNC: when the page can't (or may not be able to) finish
//    uploading your changes - offline, tab closed, app swiped away - it parks
//    them in an IndexedDB "outbox" and registers a Background Sync. The browser
//    wakes this worker as soon as there is a connection and it uploads them to
//    Supabase. Before overwriting anything it checks the cloud copy: if another
//    device saved a newer version in the meantime, that key is skipped and the
//    page merges it normally on next open, so nothing is ever clobbered.
//    (Background Sync is supported in Chrome/Edge/Android. Elsewhere the page
//    falls back to syncing on next open, exactly as before.)
//
// 5) REMINDERS: reminders-sw.js (imported on line 1) stores the upcoming task and
//    medicine reminders the page sends and shows them when the browser wakes
//    the worker (Periodic Background Sync or Web Push), even with the app closed.
//
// 6) SHARE TARGET: the manifest POSTs shared text/links/files to ./share-receive. handleShare()
//    (bottom of this file) saves them to the 'm2028_share_inbox' IndexedDB that notes.js already
//    drains, and answers with a tiny "Saved" page that closes itself.
//
// Never cached: Supabase / any API calls (always live data), audio and other
// range requests, non-GET requests.
//
// Background limits: a website, even installed as a PWA, doesn't get
// guaranteed background execution. This worker does NOT run its own countdown;
// it only shows what the page last told it to. If the browser suspends the
// page for a long time the notification stops updating until the app reopens.

const VERSION = 'v84';
const SHELL_CACHE = 'm2028-shell-' + VERSION;
const LIB_CACHE = 'm2028-lib-' + VERSION;
const SHELL_FILES = [
  "./",
  "index.html",
  "manifest.json",
  "app.webmanifest",
  "icon-192.png",
  "icon-512.png",
  "favicon-32.png",
  "favicon.ico",
  "icons/icon-dark-192.png",
  "icons/icon-dark-512.png",
  "icons/icon-light-192.png",
  "icons/icon-light-512.png",
  "icons/icon-pink-192.png",
  "icons/icon-pink-512.png",
  "icons/icon-journal-light-192.png",
  "icons/icon-journal-light-512.png",
  "icons/icon-journal-dark-192.png",
  "icons/icon-journal-dark-512.png",
  "apple-touch-icon.png",
  "push.js",
  "m2028-theme-icon.js",
  "leaf-icons.css",
  "pom-duo.webp",
  "ios-share.js",
  "notes.js",
  "thalaivar.js?v=83",
  "thalaivar.css",
  "solid-tabs.js?v=72",
  "stickers.js",
  "widget-bridge.js",
  "m2028-defer/11-launch.js?v=72",
  "m2028-defer/13-sw-register.js?v=76",
  "m2028-defer/16-streak.js?v=72",
  "m2028-defer/17-roadedit.js?v=72",
  "m2028-defer/18-period.js?v=72",
  "m2028-defer/20-pom-ring.js?v=72",
  "m2028-defer/22-meds.js?v=72",
  "m2028-defer/24-stickers-layer.js?v=75",
  "m2028-defer/25-bgremind.js?v=72",
  "m2028-defer/26-pomsync.js?v=72",
  "m2028-defer/27-pom-pink.js?v=72",
  "m2028-defer/28-pom-duo.js?v=72",
  "m2028-defer/29-wall-fit.js?v=72",
  "m2028-defer/31-encsync.js?v=72",
  "m2028-defer/34-view-resize.js?v=82",
  "m2028-defer/36-stickers.js?v=72",
  "m2028-defer/39-instant.js?v=76",
  "m2028-defer/42-pwa.js?v=83",
  "m2028-defer/43-profile.js?v=72",
  "m2028-defer/44-streak-watch.js?v=72",
  "m2028-defer/45-nav.js?v=72",
  "m2028-defer/46-list-fit.js?v=72",
  "m2028-defer/47-keepscroll.js?v=72",
  "m2028-defer/48-pomsmart.js?v=72",
  "m2028-defer/49-hub-widget.js?v=72",
  "m2028-defer/50-block-ui.js?v=72",
  "m2028-defer/51-ext-downloader.js?v=72",
  "m2028-defer/52-clean-look.js?v=72",
  "m2028-defer/55-notes.js?v=72",
  "m2028-defer/56-money.js?v=82",
  "m2028-defer/60-guest-tour.js?v=72",
  "m2028-defer/61-extras.js?v=72",
  "m2028-defer/62-st-sync.js?v=72",
  "m2028-defer/64-forget-device.js?v=72",
  "m2028-defer/65-install-help.js?v=72",
  "m2028-defer/66-reset-guest.js?v=72",
  "m2028-defer/67-leftover-wipe.js?v=72",
  "m2028-defer/68-delete-account.js?v=72",
  "m2028-defer/69-notes-owner.js?v=72",
  "m2028-defer/70-installcheck.js?v=72",
  "m2028-defer/71-journal.js?v=72",
  "m2028-defer/72-journal-bg.js?v=72",
  "m2028-defer/73-girl-effects.js?v=72",
  "m2028-defer/74-jn.js?v=72",
  "m2028-defer/75-ssr-guard.js?v=72",
  "m2028-defer/76-pomopen.js?v=72",
  "m2028-defer/77-ssr-release.js?v=72",
  "m2028-defer/78-v25.js?v=72",
  "m2028-defer/80-fix-menu-journal.js?v=72",
  "m2028-defer/81-draw.js?v=80",
  "m2028-defer/83-tabswipe.js?v=81",
  "m2028-defer/84-ext-theme.js?v=72",
  "m2028-defer/85-thalaivar-loader.js?v=83",
  "m2028-defer/87-thalaivar-cfg.js?v=72",
  "m2028-defer/88-merge-cloud.js?v=72",
  "m2028-defer/89-sidepill.js?v=72",
  "m2028-defer/91-force-sync.js?v=72",
  "m2028-defer/92-fitness.js?v=72",
  "m2028-defer/93-daily-check.js?v=72",
  "m2028-defer/94-activity-reminders.js?v=72",
  "m2028-defer/95-float-links.js?v=72",
  "m2028-defer/97-body-calm.js?v=72",
  "m2028-defer/98-autofit.js?v=80",
  "m2028-defer/99-coverflow-nav.js?v=82"
];
const LIB_HOSTS = ['cdn.jsdelivr.net'];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(SHELL_CACHE);
    // add one by one so a missing optional file can never break the install
    await Promise.all(SHELL_FILES.map((f) =>
      fetch(new Request(f, { cache: 'reload' }))
        .then((r) => (r && r.ok ? cache.put(f, r) : null))
        .catch(() => null)
    ));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    // remove caches from older versions (including the old 'm2028-v1')
    const keep = [SHELL_CACHE, LIB_CACHE];
    const names = await caches.keys();
    await Promise.all(names.filter((n) => n.startsWith('m2028') && !keep.includes(n)).map((n) => caches.delete(n)));
    if (self.registration.navigationPreload) {
      try { await self.registration.navigationPreload.disable(); } catch (e) {}
    }
    await self.clients.claim();
  })());
});

// Serve from cache immediately, refresh the cache from the network in the background.
async function staleWhileRevalidate(event, cacheName, cacheKey) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(cacheKey || event.request, { ignoreSearch: !!cacheKey });
  const age = cached ? Date.now() - new Date(cached.headers.get('date') || 0).getTime() : Infinity;
  const refresh = (async () => {
    try {
      if (cached) {
        if (event.request.mode === 'navigate' && age < 3e4) return null; // opened again within 30 s: nothing to refresh
        await new Promise((r) => setTimeout(r, 800)); // let the app start before downloading anything in the background
      }
      const preload = event.preloadResponse ? await event.preloadResponse : null;
      const same = new URL(event.request.url).origin === self.location.origin;
      const req = event.request.mode === 'navigate' ? new Request(cacheKey || 'index.html', { cache: 'no-cache' })
        : same ? new Request(event.request, { cache: 'no-cache' }) : event.request; // no-cache = always revalidate (cheap 304), never trust the 10-min HTTP cache
      const res = preload || (await fetch(req));
      if (res && res.ok && (res.type === 'basic' || res.type === 'cors')) {
        const sig = (r) => (r.headers.get('etag') || '') + '|' + (r.headers.get('last-modified') || '') + '|' + (r.headers.get('content-length') || '');
        const changed = cached && event.request.mode === 'navigate' && sig(res) !== sig(cached);
        await cache.put(cacheKey || event.request, res.clone());
        if (changed) (await self.clients.matchAll({ type: 'window' })).forEach((c) => c.postMessage({ type: 'M2028_UPDATED' }));
      }
      return res;
    } catch (e) {
      return null;
    }
  })();
  if (cached) {
    event.waitUntil(refresh);
    return cached;
  }
  const fresh = await refresh;
  if (fresh) return fresh;
  // nothing cached and offline: fall back to the app shell for page loads
  if (event.request.mode === 'navigate') {
    const shell = (await cache.match('index.html')) || (await cache.match('./'));
    if (shell) return shell;
  }
  return Response.error();
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method === 'POST') {
    const pu = new URL(req.url);
    if (pu.origin === self.location.origin && /\/share-receive$/.test(pu.pathname)) event.respondWith(handleShare(req));
    return;
  }
  if (req.method !== 'GET') return;
  if (req.headers.has('range')) return; // audio/video seeking must hit the network

  const url = new URL(req.url);

  // Pages: always answer with the cached shell (ignores ?query like utm tags)
  if (req.mode === 'navigate' && url.origin === self.location.origin) {
    event.respondWith(staleWhileRevalidate(event, SHELL_CACHE, 'index.html'));
    return;
  }

  // A request that asks for the latest copy (the extension updater does) must never get the saved one: after a long
  // time offline the saved manifest.json still says the old version and the saved files are the old files.
  if (url.origin === self.location.origin && (req.cache === 'no-cache' || req.cache === 'no-store')) return;

  // Same-origin static files that make up the app
  if (url.origin === self.location.origin) {
    if (/\.(png|jpg|jpeg|svg|webp|ico|json|webmanifest|css|js|woff2?)$/i.test(url.pathname) && !/\/sw\.js$/.test(url.pathname)) {
      event.respondWith(staleWhileRevalidate(event, SHELL_CACHE));
    }
    return; // everything else (e.g. mp3) goes straight to the network
  }

  // Supabase client library from the CDN: cache so cloud sync can start sooner
  if (LIB_HOSTS.includes(url.hostname)) {
    event.respondWith(staleWhileRevalidate(event, LIB_CACHE));
    return;
  }
  // anything else cross-origin (Supabase API, etc.) is never touched
});

// Tapping ANY notification opens the installed app (the WebAPK on the home
// screen), never a browser tab. We always ask for a window inside our own
// scope: Android hands scope URLs to the installed app, and manifest.json's
// launch_handler makes an already-open app window just come to the front.
// Only if that fails do we fall back to focusing an existing window.
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const scope = self.registration.scope; // e.g. https://aviatcode.github.io/M2028/
  event.waitUntil((async () => {
    try {
      const w = await self.clients.openWindow(scope);
      if (w) { try { await w.focus(); } catch (e) {} return; }
    } catch (e) {}
    const list = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of list) {
      if (c.url.startsWith(scope) && 'focus' in c) return c.focus();
    }
  })());
});

// Old versions posted live countdown notifications. They are gone now; only
// clear any notification left behind by those versions.
self.addEventListener('message', (event) => {
  const data = event.data || {};
  if (data.type === 'CLOSE_LIVE_NOTIF') {
    self.registration.getNotifications({ tag: 'm2028-live' }).then((list) => {
      list.forEach((n) => n.close());
    });
  } else if (data.type === 'FLUSH_OUTBOX') {
    event.waitUntil(flushOutbox().catch(() => {}));
  } else if (data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

// ---------------------------------------------------------------------------
// Background Sync: deliver the page's outbox to Supabase.
// ---------------------------------------------------------------------------
function obDB() {
  return new Promise((ok, no) => {
    const r = indexedDB.open('m2028-outbox', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv');
    r.onsuccess = () => ok(r.result);
    r.onerror = () => no(r.error);
  });
}
async function obGet() {
  const db = await obDB();
  return new Promise((ok, no) => {
    const q = db.transaction('kv').objectStore('kv').get('outbox');
    q.onsuccess = () => { db.close(); ok(q.result || null); };
    q.onerror = () => no(q.error);
  });
}
async function obClear() {
  const db = await obDB();
  return new Promise((ok, no) => {
    const t = db.transaction('kv', 'readwrite');
    t.objectStore('kv').delete('outbox');
    t.oncomplete = () => { db.close(); ok(); };
    t.onerror = () => no(t.error);
  });
}

async function flushOutbox() {
  const rec = await obGet();
  if (!rec || !rec.rows || !rec.rows.length) return;
  const H = { apikey: rec.key, Authorization: 'Bearer ' + rec.token, 'Content-Type': 'application/json' };
  const keys = rec.rows.map((x) => x.r.data_key);

  // 1) what does the cloud currently hold for these keys?
  const inList = keys.map((k) => '"' + k.replace(/"/g, '') + '"').join(',');
  const chk = await fetch(
    rec.url + '/rest/v1/user_data?select=data_key,updated_at&user_id=eq.' + encodeURIComponent(rec.uid) +
    '&data_key=in.(' + encodeURIComponent(inList) + ')',
    { headers: H }
  );
  // expired / invalid login: give up quietly - the page still has every change
  // marked unsent and will upload them after you open the app and sign in
  if (chk.status === 401 || chk.status === 403) { await obClear(); return; }
  if (!chk.ok) throw new Error('outbox check failed ' + chk.status); // browser retries later
  const cloud = {};
  (await chk.json()).forEach((c) => { cloud[c.data_key] = new Date(c.updated_at).getTime(); });

  // 2) only upload keys nobody else has changed since the page last saw them
  const send = rec.rows.filter((x) => !cloud[x.r.data_key] || cloud[x.r.data_key] <= x.base).map((x) => x.r);
  if (send.length) {
    const up = await fetch(rec.url + '/rest/v1/user_data?on_conflict=user_id,data_key', {
      method: 'POST',
      headers: { ...H, Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify(send),
    });
    if (up.status === 401 || up.status === 403) { await obClear(); return; }
    if (!up.ok) throw new Error('outbox upload failed ' + up.status);
  }
  await obClear();
}

self.addEventListener('sync', (event) => {
  if (event.tag === 'm2028-sync') event.waitUntil(flushOutbox());
});

// ---------------------------------------------------------------------------
// Share target: save what another app shared, then show a self-closing page.
// ---------------------------------------------------------------------------
const SHARE_MAX = 25000000; // same cap as notes.js (maxFile)

function shareDB() {
  return new Promise((ok, no) => {
    const r = indexedDB.open('m2028_share_inbox', 1); // same name + schema notes.js drainShares() uses
    r.onupgradeneeded = () => r.result.createObjectStore('items', { keyPath: 'id', autoIncrement: true });
    r.onsuccess = () => ok(r.result);
    r.onerror = () => no(r.error);
  });
}

function sharePage(msg, good) {
  const html = '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<title>Notes</title><style>html,body{height:100%;margin:0;background:#000;color:#fff;font:600 18px system-ui,sans-serif}' +
    'body{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px;text-align:center;padding:24px}' +
    'a{color:#8ab4f8;font-weight:500;font-size:15px;display:none}</style></head><body>' +
    '<div>' + (good ? '\u2713 ' : '') + msg + '</div><a id="o" href="./index.html">Open Notes</a>' +
    '<script>setTimeout(function(){try{window.close()}catch(e){}},' + (good ? 700 : 2200) + ');' +
    'setTimeout(function(){document.getElementById("o").style.display="block"},1300);</script></body></html>';
  return new Response(html, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });
}

async function handleShare(request) {
  try {
    const f = await request.formData();
    const str = (k) => { const v = f.get(k); return typeof v === 'string' ? v : ''; };
    const title = str('title'), text = str('text'), url = str('url');
    const all = f.getAll('media').filter((x) => x && typeof x !== 'string' && x.size > 0);
    const files = all.filter((x) => x.size <= SHARE_MAX);
    const rejected = all.length - files.length;
    const recs = [];
    if (files.length) {
      // title/text/url go on the first note only, so a multi-file share doesn't repeat them on every note
      files.forEach((x, i) => recs.push({ title: i ? '' : title, text: i ? '' : text, url: i ? '' : url, blob: x, name: x.name || 'shared', type: x.type || '' }));
    } else if (title || text || url) {
      recs.push({ title, text, url });
    }
    if (!recs.length) return sharePage(rejected ? 'File too large (25 MB max)' : 'Nothing to save', false);
    const db = await shareDB();
    await new Promise((ok, no) => {
      const tx = db.transaction('items', 'readwrite');
      recs.forEach((r) => tx.objectStore('items').add(r));
      tx.oncomplete = () => { db.close(); ok(); };
      tx.onerror = tx.onabort = () => no(tx.error);
    });
    return sharePage('Saved to Notes' + (rejected ? ' (' + rejected + ' too large)' : ''), true);
  } catch (e) {
    return sharePage('Could not save', false);
  }
}
