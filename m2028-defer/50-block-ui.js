
/**
 * M2028 Block tab UI (shared by the extension popup and the website).
 * Both pages mount it with a small "transport" that moves data to/from the extension.
 * Everything that is added becomes locked by background.js: removing or loosening needs a
 * request that only takes effect after the cooling-off period.
 */
(function (global) {
  'use strict';

  var MAX = 10;
  var COOLOFF_H = 72;
  var PHRASE = 'I want to remove this';
  var CATS = [
    { key: 'adult', icon: 'adult', name: 'Adult content', desc: 'Every known adult site, plus new ones found automatically from the address, searches and what the page contains' },
    { key: 'gambling', icon: 'gambling', name: 'Gambling', desc: 'Betting, casino, poker and fantasy-cash sites, including new ones found automatically' },
    { key: 'social', icon: 'social', name: 'Social media', desc: 'Instagram, X, Reddit, TikTok, Snapchat and more, plus new social sites found automatically' },
    { key: 'entertainment', icon: 'entertainment', name: 'Entertainment & video', desc: 'YouTube, Netflix, Twitch and other streaming, plus new movie and video sites found automatically' },
    { key: 'communication', icon: 'communication', name: 'Chat & messaging', desc: 'WhatsApp, Telegram, Discord and more, plus new chat sites found automatically' }
  ];
  var PRESETS = [15, 30, 60, 120];

  var ICONS = {
    adult: '<path d="M12 3.2l7 2.9v5.1c0 4.3-2.9 8.1-7 9.6-4.1-1.5-7-5.3-7-9.6V6.1z"/><path d="M12 8v4.2M12 15.6v.2"/>',
    gambling: '<rect x="3.5" y="3.5" width="17" height="17" rx="4"/><circle cx="8.5" cy="8.5" r=".7"/><circle cx="15.5" cy="8.5" r=".7"/><circle cx="12" cy="12" r=".7"/><circle cx="8.5" cy="15.5" r=".7"/><circle cx="15.5" cy="15.5" r=".7"/>',
    social: '<circle cx="9" cy="8" r="3"/><path d="M3.5 19.5c.6-3.1 2.8-5 5.5-5s4.9 1.9 5.5 5"/><circle cx="17" cy="9" r="2.4"/><path d="M15.8 14.6c2.5.1 4.2 1.8 4.7 4.4"/>',
    entertainment: '<rect x="3.5" y="5" width="17" height="14" rx="3"/><path d="M10 9.2l5 2.8-5 2.8z"/>',
    communication: '<path d="M20 11.6a8 8 0 0 1-11.7 7.1L4 20l1.2-4.2A8 8 0 1 1 20 11.6z"/><path d="M8.5 12h.1M12 12h.1M15.5 12h.1"/>',
    shield: '<path d="M12 3.2l7 2.9v5.1c0 4.3-2.9 8.1-7 9.6-4.1-1.5-7-5.3-7-9.6V6.1z"/><path d="M8.6 12.2l2.3 2.3 4.5-4.6"/>',
    lock: '<rect x="5" y="10.5" width="14" height="10" rx="2.5"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5"/>',
    clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 1.8"/>',
    globe: '<circle cx="12" cy="12" r="8.5"/><path d="M3.8 12h16.4M12 3.5c2.2 2.3 3.4 5.3 3.4 8.5s-1.2 6.2-3.4 8.5c-2.2-2.3-3.4-5.3-3.4-8.5S9.8 5.8 12 3.5z"/>',
    layers: '<rect x="4" y="4" width="7" height="7" rx="2"/><rect x="13" y="4" width="7" height="7" rx="2"/><rect x="4" y="13" width="7" height="7" rx="2"/><rect x="13" y="13" width="7" height="7" rx="2"/>',
    link: '<path d="M10 13.5a4 4 0 0 0 5.7 0l2.8-2.8a4 4 0 0 0-5.7-5.7L11.4 6"/><path d="M14 10.5a4 4 0 0 0-5.7 0l-2.8 2.8a4 4 0 0 0 5.7 5.7l1.4-1.4"/>',
    compass: '<circle cx="12" cy="12" r="8.5"/><path d="M14.8 9.2l-1.6 4-4 1.6 1.6-4z"/>',
    check: '<path d="M5.5 12.5l4.2 4.2L18.5 7.5"/>',
    chev: '<path d="M9 5.5l6.5 6.5L9 18.5"/>',
    alert: '<path d="M12 4l8.5 15h-17z"/><path d="M12 9v4.2M12 16.4v.2"/>',
    plus: '<path d="M12 5v14M5 12h14"/>'
  };

  var CSS = '' +
    '.mbk{font-size:13px;line-height:1.45;color:inherit}.mbk *{box-sizing:border-box}' +
    '.mbk svg{width:16px;height:16px;display:block;flex:0 0 auto}' +
    '.mbk-hero{display:flex;gap:11px;align-items:flex-start;padding:14px;border-radius:16px;border:1px solid var(--ai,#4fd8a0);background:linear-gradient(135deg,var(--a2,rgba(79,216,160,.14)),transparent 72%);margin-bottom:12px}' +
    '.mbk-hero .ico{width:38px;height:38px;border-radius:12px;display:grid;place-items:center;background:var(--a2,rgba(79,216,160,.16));color:var(--ai-text,var(--ai,#4fd8a0));flex:0 0 auto}' +
    '.mbk-hero .ico svg{width:19px;height:19px}' +
    '.mbk-hero-b{flex:1;min-width:0}.mbk-hero b{display:block;font-size:13.5px;margin-bottom:2px}' +
    '.mbk-hero p{margin:0;font-size:11.5px;color:var(--m2,#8a8f98)}' +
    '.mbk-stats{display:flex;gap:6px;flex-wrap:wrap;margin-top:8px}' +
    '.mbk-stat{display:inline-flex;align-items:center;gap:4px;font-size:10.5px;padding:3px 8px;border-radius:999px;background:var(--s2,rgba(128,128,128,.1));border:1px solid var(--b,rgba(128,128,128,.24));color:var(--m2,#8a8f98)}' +
    '.mbk-stat svg{width:11px;height:11px}' +
    '.mbk-tries{font-size:11px;color:var(--m2,#8a8f98);margin:6px 0 2px}' +
    '.mbk-tries-big{display:flex;gap:10px;margin:2px 0 10px}.mbk-tries-big>div{flex:1;display:flex;flex-direction:column;padding:10px 12px;border-radius:12px;background:var(--s2,rgba(128,128,128,.1));border:1px solid var(--b,rgba(128,128,128,.2))}' +
    '.mbk-tries-big b{font-size:24px;line-height:1.1}.mbk-tries-big span{font-size:11px;color:var(--m2,#8a8f98)}' +
    '.mbk-stat.ok{color:var(--ai-text,var(--ai,#4fd8a0));border-color:var(--ai,#4fd8a0);background:var(--a2,rgba(79,216,160,.12))}' +
    '.mbk-card{border:1px solid var(--b,rgba(128,128,128,.28));border-radius:16px;padding:14px;margin-bottom:12px;background:var(--s1,transparent)}' +
    '.mbk-card-h{display:flex;align-items:flex-start;gap:9px;margin-bottom:10px}' +
    '.mbk-card-h .mbk-ico{width:30px;height:30px;border-radius:9px;display:grid;place-items:center;background:var(--s2,rgba(128,128,128,.1));color:var(--ai-text,var(--ai,#4fd8a0));flex:0 0 auto}' +
    '.mbk-card-h h3{font-size:13.5px;font-weight:700;margin:0;line-height:1.2}' +
    '.mbk-card-h p{font-size:11px;color:var(--m2,#8a8f98);margin:2px 0 0}' +
    '.mbk-cnt{font-size:10.5px;color:var(--m2,#8a8f98);background:var(--s2,rgba(128,128,128,.1));border:1px solid var(--b,rgba(128,128,128,.24));border-radius:999px;padding:2px 7px;white-space:nowrap;margin-left:auto}' +
    '.mbk-sub{font-size:11.5px;color:var(--m2,#8a8f98);margin:0 0 10px}' +
    '.mbk-cats{display:grid;grid-template-columns:repeat(auto-fill,minmax(145px,1fr));gap:8px}' +
    '.mbk-cat{position:relative;border:1px solid var(--b,rgba(128,128,128,.28));border-radius:14px;padding:11px;display:flex;flex-direction:column;gap:7px;background:var(--s2,rgba(128,128,128,.07));transition:border-color .15s,background .15s}' +
    '.mbk-cat:hover{border-color:var(--ai,#4fd8a0)}' +
    '.mbk-cat.on{border-color:var(--ai,#4fd8a0);background:var(--a2,rgba(79,216,160,.1))}' +
    '.mbk-cat .ci{width:30px;height:30px;border-radius:9px;display:grid;place-items:center;background:var(--s1,rgba(128,128,128,.12));color:var(--ai-text,var(--ai,#4fd8a0))}' +
    '.mbk-cat .t{font-weight:700;font-size:12.5px;line-height:1.2}' +
    '.mbk-cat .d{font-size:10.5px;color:var(--m2,#8a8f98);flex:1;line-height:1.35}' +
    '.mbk-cat .mbk-cat-dot{position:absolute;top:9px;right:9px;width:18px;height:18px;border-radius:50%;display:grid;place-items:center;background:var(--ai,#4fd8a0);color:var(--on-ai-solid,#04281c)}' +
    '.mbk-cat .mbk-cat-dot svg{width:11px;height:11px;stroke-width:2.4}' +
    '.mbk-cat .mbk-cat-foot{display:flex;gap:6px;flex-wrap:wrap;align-items:center}' +
    '.mbk-cat > .mbk-btn{justify-content:center}' +
    '.mbk-row{display:flex;align-items:center;gap:9px;padding:10px 0;border-top:1px solid var(--b,rgba(128,128,128,.28))}' +
    '.mbk-row .mbk-ico{width:30px;height:30px;border-radius:9px;display:grid;place-items:center;background:var(--s2,rgba(128,128,128,.1));color:var(--m2,#8a8f98);flex:0 0 auto}' +
    '.mbk-row .mbk-ico.accent{color:var(--ai-text,var(--ai,#4fd8a0))}' +
    '.mbk-row .m{flex:1;min-width:0}.mbk-row .n{font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}' +
    '.mbk-row .s{font-size:11px;color:var(--m2,#8a8f98);margin-top:2px}' +
    '.mbk-row .a{display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end;align-items:center}' +
    '.mbk-bar{height:5px;border-radius:3px;background:rgba(128,128,128,.22);margin-top:6px;overflow:hidden}' +
    '.mbk-bar i{display:block;height:100%;border-radius:3px;background:var(--ai,#4fd8a0)}' +
    '.mbk-bar i.hot{background:var(--bd,#e8965a)}.mbk-bar i.full{background:var(--rd,#e86060)}' +
    '.mbk-form{display:flex;gap:7px;flex-wrap:wrap;margin-bottom:8px;align-items:center}' +
    '.mbk-input-wrap{flex:1;min-width:130px;display:flex;align-items:center;gap:6px;padding:0 9px;border:1px solid var(--b,rgba(128,128,128,.28));border-radius:10px;background:var(--s2,rgba(128,128,128,.08))}' +
    '.mbk-input-wrap svg{width:14px;height:14px;color:var(--m2,#8a8f98)}' +
    '.mbk-input-wrap .mbk-in{border:0;background:transparent;padding:8px 0;border-radius:0;flex:1;min-width:0;outline:none}' +
    '.mbk-in{flex:1;min-width:110px;padding:8px 10px;border-radius:10px;border:1px solid var(--b,rgba(128,128,128,.28));background:var(--s2,rgba(128,128,128,.08));color:inherit;font:inherit}' +
    '.mbk-in.sm{flex:0 0 108px;min-width:0}' +
    '.mbk-btn{display:inline-flex;align-items:center;justify-content:center;gap:5px;padding:8px 12px;border-radius:9px;border:1px solid var(--b,rgba(128,128,128,.28));background:transparent;color:inherit;font:inherit;font-size:12px;font-weight:600;line-height:1.1;cursor:pointer}' +
    '.mbk-btn.p{background:var(--ai,#4fd8a0);border-color:var(--ai,#4fd8a0);color:var(--on-ai-solid,#04281c)}' +
    '.mbk-btn.p:hover{filter:brightness(1.05)}' +
    '.mbk-btn.s{font-size:11px;padding:5px 8px;font-weight:500;color:var(--m2,#8a8f98)}' +
    '.mbk-btn.s:hover{color:inherit;border-color:var(--ai,#4fd8a0)}' +
    '.mbk-btn:disabled{opacity:.55;cursor:not-allowed}' +
    '.mbk-seg{display:inline-flex;padding:2px;gap:2px;border:1px solid var(--b,rgba(128,128,128,.28));border-radius:9px;background:var(--s2,rgba(128,128,128,.08))}' +
    '.mbk-seg button{border:0;background:transparent;color:var(--m2,#8a8f98);font:inherit;font-size:11.5px;font-weight:600;padding:5px 10px;border-radius:7px;cursor:pointer}' +
    '.mbk-seg button.on{background:var(--ai,#4fd8a0);color:var(--on-ai-solid,#04281c)}' +
    '.mbk-chip{display:inline-flex;align-items:center;gap:4px;font-size:10.5px;padding:3px 8px;border-radius:999px;font-weight:600;background:var(--a2,rgba(79,216,160,.14));color:var(--ai-text,var(--ai,#4fd8a0))}' +
    '.mbk-chip svg{width:11px;height:11px}' +
    '.mbk-chip.w{background:rgba(232,150,90,.14);color:var(--bd,#e8965a)}' +
    '.mbk-pre{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px}' +
    '.mbk-pre button{padding:4px 10px;border-radius:999px;border:1px solid var(--b,rgba(128,128,128,.28));background:transparent;color:inherit;font:inherit;font-size:11px;cursor:pointer}' +
    '.mbk-pre button:hover{border-color:var(--ai,#4fd8a0);color:var(--ai-text,var(--ai,#4fd8a0))}' +
    '.mbk-empty{display:flex;align-items:center;gap:7px;font-size:11.5px;color:var(--mt,#8a8f98);padding:10px 0 2px}' +
    '.mbk-empty svg{width:14px;height:14px}' +
    '.mbk-msg{padding:16px;border-radius:14px;border:1px solid var(--b,rgba(128,128,128,.28));color:var(--m2,#8a8f98)}' +
    '.mbk-confirm{padding:12px 14px;border-radius:14px;border:1px solid var(--bd,#e8965a);background:rgba(232,150,90,.1);margin-bottom:12px}' +
    '.mbk-confirm-h{display:flex;align-items:center;gap:6px;font-weight:700;font-size:12.5px;margin-bottom:5px;color:var(--bd,#e8965a)}' +
    '.mbk-confirm-h svg{width:14px;height:14px}' +
    '.mbk-confirm p{margin:0 0 8px;font-size:11.5px}' +
    '.mbk-confirm .f{display:flex;gap:6px;flex-wrap:wrap;align-items:center}' +
    '.mbk-adv{padding:0;overflow:hidden}' +
    '.mbk-adv summary{list-style:none;display:flex;align-items:center;gap:9px;padding:13px 14px;cursor:pointer;font-size:12.5px;font-weight:700}' +
    '.mbk-adv summary::-webkit-details-marker{display:none}' +
    '.mbk-adv summary .mbk-ico{width:30px;height:30px;border-radius:9px;display:grid;place-items:center;background:var(--s2,rgba(128,128,128,.1));color:var(--ai-text,var(--ai,#4fd8a0));flex:0 0 auto}' +
    '.mbk-adv summary .sum{flex:1;min-width:0}' +
    '.mbk-adv summary .sum-sub{display:block;font-size:10.5px;font-weight:500;color:var(--m2,#8a8f98);margin-top:1px}' +
    '.mbk-adv summary .chev{color:var(--m2,#8a8f98);transition:transform .2s}' +
    '.mbk-adv[open] summary .chev{transform:rotate(90deg)}' +
    '.mbk-adv summary{border:0!important;box-shadow:none!important;outline:0!important;margin:0}' +
    '.mbk-adv summary:focus-visible .mbk-ico{box-shadow:0 0 0 2px var(--ai,#4fd8a0)}' +
    '.mbk-adv-b{padding:12px 14px 14px;margin:0;border-top:1px solid var(--b,rgba(128,128,128,.28))!important}' +
    '.mbk-note{display:flex;align-items:flex-start;gap:9px;padding:10px 12px;border-radius:12px;background:var(--s2,rgba(128,128,128,.08));border:1px solid var(--b,rgba(128,128,128,.24));font-size:11.5px;line-height:1.45;color:var(--m2,#8a8f98)}' +
    '.mbk-note svg{width:15px;height:15px;margin-top:1px;color:var(--ai-text,var(--ai,#4fd8a0))}' +
    '.mbk-hero{background:linear-gradient(135deg,color-mix(in srgb,var(--ai,#4fd8a0) 15%,var(--s1,#17181c)),color-mix(in srgb,var(--s1,#17181c) 94%,var(--ai,#4fd8a0)) 78%);border-color:color-mix(in srgb,var(--ai,#4fd8a0) 50%,var(--b,rgba(128,128,128,.28)));box-shadow:inset 0 1px 0 rgba(255,255,255,.04)}' +
    '.mbk-hero p{max-width:62ch}.mbk-hero b{font-size:14px}' +
    '.mbk-card{background:color-mix(in srgb,var(--s1,#17181c) 90%,transparent);border-color:var(--b2,rgba(128,128,128,.34))}' +
    '.mbk-msg{display:flex;flex-direction:column;gap:12px;max-width:760px;padding:20px 22px;border-radius:18px;border:1px solid var(--b2,rgba(128,128,128,.34));background:color-mix(in srgb,var(--s1,#17181c) 92%,transparent);color:var(--m2,#8a8f98);font-size:12.5px;line-height:1.6}' +
    '.mbk-msg b{color:var(--tx,#f6f7fb);font-size:14px}' +
    '.mbk-install{display:flex;flex-wrap:wrap;align-items:center;gap:9px}' +
    '.mbk-msg .mbk-btn.p{padding:9px 15px}' +
    '.mbk-msg .tiny{font-size:11px;color:var(--mt,#9ba2b6);line-height:1.5}' +
    '.mbk-steps{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin-top:2px;width:100%}' +
    '.mbk-steps>div{display:flex;flex-direction:column;gap:3px;padding:10px 12px;border-radius:12px;border:1px solid var(--b,rgba(128,128,128,.24));background:var(--s2,rgba(128,128,128,.08))}' +
    '.mbk-steps b{font-size:12px;color:var(--tx,#f6f7fb)}' +
    '.mbk-steps span{font-size:11px;color:var(--mt,#9ba2b6);line-height:1.45}' +
    '@media(max-width:600px){.mbk-msg{padding:16px 15px}.mbk-hero{padding:12px}.mbk-card{padding:12px}.mbk-steps{grid-template-columns:1fr}}';

  function injectStyle() {
    if (document.getElementById('mbk-style')) return;
    var s = document.createElement('style');
    s.id = 'mbk-style';
    s.textContent = CSS;
    document.head.appendChild(s);
  }
  function svg(name) {
    var body = ICONS[name] || ICONS.globe;
    return '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' + body + '</svg>';
  }
  function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function catForTarget(t) {
    var key = String(t).replace('category:', '');
    for (var i = 0; i < CATS.length; i++) if (CATS[i].key === key) return CATS[i];
    return null;
  }
  function label(t) {
    var c = catForTarget(t);
    return c ? c.name : t;
  }
  function fmtLeft(ms) {
    if (ms <= 0) return 'any moment';
    var m = Math.ceil(ms / 60000), d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60);
    if (d > 0) return d + 'd ' + h + 'h';
    if (h > 0) return h + 'h ' + (m % 60) + 'm';
    return (m % 60) + 'm';
  }
  function normDomain(raw) {
    var d = String(raw || '').trim().toLowerCase();
    try { if (d.indexOf('://') > -1) d = new URL(d).hostname; } catch (e) {}
    if (d.indexOf('www.') === 0) d = d.slice(4);
    return /^[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/.test(d) ? d : '';
  }
  function hostnameOf(raw) {
    try { return new URL(String(raw || '').trim()).hostname.toLowerCase().replace(/^www\./, ''); } catch (e) { return ''; }
  }
  function domainMatches(host, domain) {
    if (!host || !domain) return false;
    return host === domain || host.slice(-(domain.length + 1)) === '.' + domain;
  }
  function redirectConflictsWithBlocklist(url, blocklist) {
    var h = hostnameOf(url);
    if (!h) return false;
    return (blocklist || []).some(function (b) {
      var t = b && b.target;
      if (!t || t.indexOf('category:') === 0) return false;
      return domainMatches(h, t) || domainMatches(t, h);
    });
  }
  function redirectTargetsHost(r, domain) {
    var urls = [].concat(r.limitRedirectUrls || [], r.blockRedirectUrls || [], r.limitRedirectUrl ? [r.limitRedirectUrl] : [], r.blockRedirectUrl ? [r.blockRedirectUrl] : []);
    return urls.some(function (u) { var h = hostnameOf(u); return domainMatches(h, domain) || domainMatches(domain, h); });
  }

  function mount(root, transport, opts) {
    opts = opts || {};
    injectStyle();
    var state = { limits: [], blocklist: [], redirects: {}, lock: null, usage: {}, times: {}, attempts: null };
    var ready = false;
    var ui = { confirm: null };
    var lastSig = '';          // what the screen currently shows (usage rounded to minutes)
    var pendingRender = false; // a refresh arrived while the user was mid-click / typing
    var pressAt = 0;           // when the pointer last went down inside this tab

    function entry(kind, target) {
      var E = state.lock && state.lock.entries;
      return E ? E[kind + ':' + target] || null : null;
    }
    function reqInfo(e) {
      if (!e || !e.req) return null;
      var at = (e.req.requestedAt || 0) + COOLOFF_H * 3600000;
      return { op: e.req.op, minutes: e.req.minutes, left: at - Date.now() };
    }
    function hasLockedItems() {
      var E = state.lock && state.lock.entries;
      return !!E && Object.keys(E).length > 0;
    }
    function isBlocked(t) { return state.blocklist.some(function (b) { return b.target === t; }); }
    function saveLists() { transport.saveLists({ limits: state.limits, blocklist: state.blocklist, redirects: state.redirects }); }
    function typing() {
      var a = document.activeElement;
      return !!(a && root.contains(a) && /INPUT|SELECT|TEXTAREA/.test(a.tagName));
    }

    function pressing() { return pressAt && Date.now() - pressAt < 1500; }
    // Background refreshes must never rebuild the screen under the user's finger: a rebuild between
    // mouse-down and mouse-up swallows the click, and a rebuild while typing/selecting loses focus.
    function softRender() {
      if (typing() || pressing()) { pendingRender = true; return; }
      pendingRender = false;
      render();
    }
    function viewSig(s) {
      var u = {};
      Object.keys(s.usage || {}).forEach(function (k) { u[k] = Math.floor((Number(s.usage[k]) || 0) / 60); });
      return JSON.stringify([s.limits, s.blocklist, s.redirects, s.lock, u, attSig(s), Object.keys(s.times || {}).map(function (k) { var t = s.times[k] || {}; return [k, t.start || 0, t.end || 0]; })]);
    }

    function statusChip(e, r) {
      if (!e) return '<span class="mbk-chip w">' + svg('clock') + ' Locking in…</span>';
      if (r) {
        var txt = r.op === 'raise' ? 'Limit rises in ' : 'Removed in ';
        return '<span class="mbk-chip w">' + svg('clock') + ' ' + txt + fmtLeft(r.left) + '</span>';
      }
      return '<span class="mbk-chip">' + svg('lock') + ' Locked</span>';
    }
    function removeBtn(kind, target, e, r) {
      if (!e) return '';
      if (r) return '<button class="mbk-btn s" data-act="cancel" data-kind="' + kind + '" data-target="' + esc(target) + '">Keep it (cancel request)</button>';
      return '<button class="mbk-btn s" data-act="ask-remove" data-kind="' + kind + '" data-target="' + esc(target) + '">Request removal</button>';
    }

    function renderConfirm() {
      var c = ui.confirm;
      if (!c) return '';
      var needPhrase = c.op === 'remove' || c.op === 'raise';
      var html = '<div class="mbk-confirm" id="mbkConfirm"><div class="mbk-confirm-h">' + svg('alert') + '<span>Confirm change</span></div><p>' + c.msg + '</p><div class="f">';
      if (c.op === 'raise') html += '<input id="mbkRaiseMin" class="mbk-in sm" type="number" min="1" max="1440" placeholder="New min/day">';
      if (needPhrase) html += '<input id="mbkPhrase" class="mbk-in" placeholder="Type: ' + PHRASE + '" autocomplete="off">';
      html += '<button class="mbk-btn p" data-act="confirm-yes">' + esc(c.yes) + '</button><button class="mbk-btn" data-act="confirm-no">Cancel</button></div></div>';
      return html;
    }

    function syncLimTypeUi() {
      var lt = document.getElementById('mbkLimType');
      if (!lt) return;
      var cat = lt.value === 'c';
      var wrap = document.getElementById('mbkLimDomWrap');
      var dom = document.getElementById('mbkLimDom');
      var catSel = document.getElementById('mbkLimCat');
      if (wrap) wrap.style.display = cat ? 'none' : '';
      else if (dom) dom.style.display = cat ? 'none' : '';
      if (catSel) catSel.style.display = cat ? '' : 'none';
      var seg = root.querySelectorAll('[data-act="lim-type"]');
      for (var i = 0; i < seg.length; i++) {
        seg[i].classList.toggle('on', seg[i].getAttribute('data-type') === lt.value);
      }
    }

    // ---- blocked-attempt counters (filled in by the extension every time a blocked page is shown) ----
    function dayKey() { var d = new Date(); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
    function attSig(s) { var a = (s && s.attempts) || {}, al = a.all || {}, td = (a.days || {})[dayKey()] || {}; return [al.total || 0, td.total || 0]; }
    function tries(target) {
      var a = state.attempts || {}, al = a.all || {}, td = (a.days || {})[dayKey()] || {};
      return { today: (td.targets || {})[target] || 0, all: (al.targets || {})[target] || 0 };
    }
    function triesTotals() { var s = attSig(state); return { all: s[0], today: s[1] }; }
    function triesText(t) { return t.all ? 'Tried ' + t.today + '\u00d7 today \u00b7 ' + t.all + ' in total' : 'Not tried yet'; }
    function attemptsCard() {
      var tt = triesTotals(), a = state.attempts || {};
      var allD = (a.all && a.all.domains) || {}, todayD = ((a.days || {})[dayKey()] || {}).domains || {};
      var top = Object.keys(allD).map(function (d) { return [d, allD[d]]; }).sort(function (x, y) { return y[1] - x[1]; }).slice(0, 5);
      var rows = top.map(function (p) {
        return '<div class="mbk-row"><span class="mbk-ico">' + svg('globe') + '</span><div class="m"><div class="n">' + esc(p[0]) + '</div><div class="s">' + (todayD[p[0]] || 0) + '\u00d7 today</div></div><div class="a"><span class="mbk-chip">' + p[1] + '\u00d7 in total</span></div></div>';
      }).join('');
      return '<div class="mbk-card"><div class="mbk-card-h"><span class="mbk-ico">' + svg('alert') + '</span><div><h3>Blocked attempts</h3><p>Every time you tried to open something you blocked.</p></div></div>' +
        '<div class="mbk-tries-big"><div><b>' + tt.today + '</b><span>today</span></div><div><b>' + tt.all + '</b><span>in total</span></div></div>' +
        (rows ? '<div class="mbk-sub" style="margin:4px 0 6px">Most tried</div>' + rows : '<div class="mbk-empty">' + svg('shield') + ' No blocked tries yet.</div>') + '</div>';
    }

    function render() {
      if (!root) return;
      if (opts.available && !opts.available()) {
        var um = esc(opts.unavailableMsg || 'Install and enable the M2028 extension to block websites and set daily limits.');
        root.innerHTML = '<div class="mbk"><div class="mbk-msg">' +
          '<div><b>Blocking runs through the free M2028 extension.</b><br>' + um + '</div>' +
          '<div class="mbk-install"><button type="button" class="mbk-btn p" onclick="window.m2028ExtAction&&window.m2028ExtAction()">Install extension</button><span class="tiny">Chrome or Edge on desktop · about a minute</span></div>' +
          '<div class="tiny">Why an extension: a website cannot stop you from opening other websites. The extension watches the tabs you open and enforces every block and daily limit after you install it.</div>' +
          '<div class="mbk-steps"><div><b>1 · Install</b><span>Add the free extension to Chrome or Edge.</span></div><div><b>2 · Add a block</b><span>Pick a site or category; it locks for the day.</span></div><div><b>3 · Stay honest</b><span>Daily limits count real tab time, not guesses.</span></div></div>' +
          '</div></div>';
        return;
      }
      if (!ready) {
        root.innerHTML = '<div class="mbk"><div class="mbk-msg">Connecting to the extension…</div></div>';
        return;
      }
      var advWasOpen = !!root.querySelector('.mbk-adv[open]');
      var keep = {};
      ['mbkBlockDom', 'mbkLimType', 'mbkLimDom', 'mbkLimCat', 'mbkLimMin'].forEach(function (id) {
        var el = document.getElementById(id);
        if (el && root.contains(el)) keep[id] = el.value;
      });

      var limType = (document.getElementById('mbkLimType') || {}).value || 'd';
      var catOpts = CATS.map(function (c) { return '<option value="category:' + c.key + '">' + esc(c.name) + '</option>'; }).join('');
      var cats = CATS.map(function (c) {
        var t = 'category:' + c.key, on = isBlocked(t), e = entry('block', t), r = reqInfo(e);
        return '<div class="mbk-cat' + (on ? ' on' : '') + '">' +
          (on ? '<span class="mbk-cat-dot">' + svg('check') + '</span>' : '') +
          '<div class="ci">' + svg(c.icon) + '</div>' +
          '<div class="t">' + esc(c.name) + '</div>' +
          '<div class="d">' + esc(c.desc) + '</div>' +
          (on ? '<div class="mbk-tries">' + triesText(tries(t)) + '</div><div class="mbk-cat-foot">' + statusChip(e, r) + removeBtn('block', t, e, r) + '</div>'
              : '<button class="mbk-btn p" data-act="ask-add-cat" data-target="' + t + '">Block category</button>') + '</div>';
      }).join('');

      var sites = state.blocklist.filter(function (b) { return String(b.target).indexOf('category:') !== 0; });
      var siteRows = sites.length ? sites.map(function (b) {
        var e = entry('block', b.target), r = reqInfo(e);
        return '<div class="mbk-row"><span class="mbk-ico">' + svg('globe') + '</span><div class="m"><div class="n">' + esc(b.target) + '</div><div class="s">Website \u00b7 ' + triesText(tries(b.target)) + '</div></div><div class="a">' + statusChip(e, r) + removeBtn('block', b.target, e, r) + '</div></div>';
      }).join('') : '<div class="mbk-empty">' + svg('globe') + ' No individual websites blocked yet.</div>';

      var limRows = state.limits.length ? state.limits.map(function (l) {
        var e = entry('limit', l.target), r = reqInfo(e);
        var mins = e && e.minutes ? e.minutes : l.minutes;
        var used = Math.floor((state.usage[l.target] || 0) / 60);
        var pct = Math.min(100, Math.round(used / mins * 100));
        var cls = pct >= 100 ? 'full' : pct >= 75 ? 'hot' : '';
        var raiseBtn = (e && !r) ? '<button class="mbk-btn s" data-act="ask-raise" data-target="' + esc(l.target) + '">Raise limit</button>' : '';
        var usedSec = Number(state.usage[l.target]) || 0, leftSec = Math.max(0, mins * 60 - usedSec), tm = (state.times || {})[l.target];
        function clk(ts) { try { return new Date(ts).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); } catch (x) { return ''; } }
        var when = !(tm && tm.start) ? ' · not started today'
          : ' · started ' + clk(tm.start) + (pct >= 100 ? ' · ended ' + clk(tm.end || tm.last || Date.now()) : ' · ' + Math.ceil(leftSec / 60) + ' min left');
        var sub = used + ' of ' + mins + ' min used today' + when + (r && r.op === 'raise' ? ' · rises to ' + r.minutes + ' min in ' + fmtLeft(r.left) : '');
        var cat = catForTarget(l.target);
        return '<div class="mbk-row"><span class="mbk-ico accent">' + svg(cat ? cat.icon : 'clock') + '</span><div class="m"><div class="n">' + esc(label(l.target)) + '</div><div class="s">' + sub + '</div>' +
          '<div class="mbk-bar"><i class="' + cls + '" style="width:' + pct + '%"></i></div></div>' +
          '<div class="a">' + statusChip(e, r) + raiseBtn + removeBtn('limit', l.target, e, r) + '</div></div>';
      }).join('') : '<div class="mbk-empty">' + svg('clock') + ' No daily limits set yet.</div>';

      var presets = PRESETS.map(function (m) { return '<button data-act="preset" data-min="' + m + '">' + m + ' min</button>'; }).join('');

      var redirect;
      if (hasLockedItems()) {
        redirect = '<div class="mbk-note">' + svg('lock') + '<span>Redirect pages are locked together with your blocks, so they cannot be pointed somewhere else.</span></div>';
      } else {
        var r0 = state.redirects || {};
        var rl = (r0.limitRedirectUrls && r0.limitRedirectUrls.length) ? r0.limitRedirectUrls : (r0.limitRedirectUrl ? [r0.limitRedirectUrl] : []);
        var rb = (r0.blockRedirectUrls && r0.blockRedirectUrls.length) ? r0.blockRedirectUrls : (r0.blockRedirectUrl ? [r0.blockRedirectUrl] : []);
        redirect = '<p class="mbk-sub" style="margin-top:0">Add up to 2 for each — they alternate every time. You can change these only until your first block or limit is added. Leave them empty and you are sent to UPSC CSE syllabi and study resources.</p>' +
          '<div class="mbk-form"><div class="mbk-input-wrap">' + svg('compass') + '<input id="mbkRdLimit" class="mbk-in" type="url" placeholder="After a limit — site 1: https://www.insightsonindia.com/upsc-syllabus-and-exam-pattern-prelims-and-mains-ias/" value="' + esc(rl[0] || '') + '"></div></div>' +
          '<div class="mbk-form"><div class="mbk-input-wrap">' + svg('compass') + '<input id="mbkRdLimit2" class="mbk-in" type="url" placeholder="After a limit — site 2 (optional)" value="' + esc(rl[1] || '') + '"></div></div>' +
          '<div class="mbk-form"><div class="mbk-input-wrap">' + svg('compass') + '<input id="mbkRdBlock" class="mbk-in" type="url" placeholder="Blocked site — site 1: https://upsc.gov.in/" value="' + esc(rb[0] || '') + '"></div></div>' +
          '<div class="mbk-form"><div class="mbk-input-wrap">' + svg('compass') + '<input id="mbkRdBlock2" class="mbk-in" type="url" placeholder="Blocked site — site 2 (optional)" value="' + esc(rb[1] || '') + '"></div>' +
          '<button class="mbk-btn" data-act="save-redirects">Save</button></div>';
      }

      root.innerHTML = '<div class="mbk">' +
        '<div class="mbk-hero"><div class="ico">' + svg('shield') + '</div><div class="mbk-hero-b"><b>Commitment lock is on</b>' +
        '<p>Anything you add stays for at least ' + COOLOFF_H + ' hours. Removing or loosening it needs a request you can cancel anytime.</p>' +
        '<div class="mbk-stats"><span class="mbk-stat">' + state.blocklist.length + ' blocks</span><span class="mbk-stat">' + state.limits.length + ' limits</span><span class="mbk-stat">' + triesTotals().today + ' blocked tries today</span>' +
        (hasLockedItems() ? '<span class="mbk-stat ok">' + svg('lock') + ' Protected</span>' : '<span class="mbk-stat">' + svg('clock') + ' Setting up</span>') + '</div></div></div>' +
        renderConfirm() + attemptsCard() +
        '<div class="mbk-card"><div class="mbk-card-h"><span class="mbk-ico">' + svg('layers') + '</span><div><h3>Block a whole category</h3><p>One tap covers every site in the group, including ones you have not visited yet.</p></div></div><div class="mbk-cats">' + cats + '</div></div>' +
        '<div class="mbk-card"><div class="mbk-card-h"><span class="mbk-ico">' + svg('globe') + '</span><div><h3>Block a website</h3><p>Subdomains are blocked too.</p></div><span class="mbk-cnt">' + sites.length + ' / ' + MAX + '</span></div>' +
        '<div class="mbk-form"><div class="mbk-input-wrap">' + svg('link') + '<input id="mbkBlockDom" class="mbk-in" placeholder="e.g. instagram.com" autocomplete="off"></div><button class="mbk-btn p" data-act="ask-add-block">Block</button></div>' + siteRows + '</div>' +
        '<div class="mbk-card"><div class="mbk-card-h"><span class="mbk-ico">' + svg('clock') + '</span><div><h3>Daily time limits</h3><p>Once today\'s minutes run out, the site is blocked until tomorrow.</p></div><span class="mbk-cnt">' + state.limits.length + ' / ' + MAX + '</span></div>' +
        '<div class="mbk-form"><div class="mbk-seg" role="group" aria-label="Limit type"><button type="button" data-act="lim-type" data-type="d" class="' + (limType === 'd' ? 'on' : '') + '">Website</button><button type="button" data-act="lim-type" data-type="c" class="' + (limType === 'c' ? 'on' : '') + '">Category</button></div>' +
        '<select id="mbkLimType" class="mbk-in sm" style="display:none"><option value="d">Website</option><option value="c">Category</option></select></div>' +
        '<div class="mbk-form"><div class="mbk-input-wrap" id="mbkLimDomWrap" style="' + (limType === 'c' ? 'display:none' : '') + '">' + svg('link') + '<input id="mbkLimDom" class="mbk-in" placeholder="e.g. youtube.com" autocomplete="off"></div>' +
        '<select id="mbkLimCat" class="mbk-in" style="display:' + (limType === 'c' ? '' : 'none') + '">' + catOpts + '</select></div>' +
        '<div class="mbk-pre">' + presets + '</div>' +
        '<div class="mbk-form"><input id="mbkLimMin" class="mbk-in sm" type="number" min="1" max="1440" placeholder="Min / day"><button class="mbk-btn p" data-act="ask-add-limit">Set limit</button></div>' + limRows + '</div>' +
        '<details class="mbk-card mbk-adv"><summary><span class="mbk-ico">' + svg('compass') + '</span><span class="sum"><b>Where blocked pages send you</b><span class="sum-sub">Optional redirects</span></span><span class="chev">' + svg('chev') + '</span></summary><div class="mbk-adv-b">' + redirect + '</div></details>' +
        '</div>';

      Object.keys(keep).forEach(function (id) { var el = document.getElementById(id); if (el) el.value = keep[id]; });
      if (advWasOpen) { var adv = root.querySelector('.mbk-adv'); if (adv) adv.open = true; }
      syncLimTypeUi();
      if (ui.confirm && ui.confirm.fresh) {
        ui.confirm.fresh = false;
        var cf = document.getElementById('mbkConfirm');
        if (cf && cf.scrollIntoView) cf.scrollIntoView({ block: 'nearest' });
      }
    }

    function ask(op, data) {
      ui.confirm = Object.assign({ op: op, fresh: true }, data);
      render();
    }
    function msgAdd(what) {
      return 'Lock in <b>' + esc(what) + '</b>? You will not be able to remove or loosen it for at least ' + COOLOFF_H + ' hours.';
    }

    function onClick(ev) {
      var el = ev.target.closest ? ev.target.closest('[data-act]') : null;
      if (!el || !root.contains(el)) return;
      var act = el.getAttribute('data-act');
      var kind = el.getAttribute('data-kind');
      var target = el.getAttribute('data-target');

      if (act === 'preset') { document.getElementById('mbkLimMin').value = el.getAttribute('data-min'); return; }
      if (act === 'lim-type') {
        var lt = document.getElementById('mbkLimType');
        if (!lt) return;
        lt.value = el.getAttribute('data-type') || 'd';
        syncLimTypeUi();
        return;
      }

      if (act === 'ask-add-cat') {
        if (state.blocklist.length >= MAX) { global.alert('You can have up to ' + MAX + ' blocks.'); return; }
        ask('add-block', { target: target, yes: 'Lock it in', msg: msgAdd('Block all ' + label(target)) });
        return;
      }
      if (act === 'ask-add-block') {
        var d = normDomain(document.getElementById('mbkBlockDom').value);
        if (!d) { global.alert('Enter a valid website, like example.com'); return; }
        if (isBlocked(d)) { global.alert('Already blocked.'); return; }
        if (state.blocklist.length >= MAX) { global.alert('You can have up to ' + MAX + ' blocks.'); return; }
        ask('add-block', { target: d, yes: 'Lock it in', msg: msgAdd('Block ' + d) });
        return;
      }
      if (act === 'ask-add-limit') {
        var isCat = document.getElementById('mbkLimType').value === 'c';
        var t = isCat ? document.getElementById('mbkLimCat').value : normDomain(document.getElementById('mbkLimDom').value);
        var m = Math.round(Number(document.getElementById('mbkLimMin').value));
        if (!t) { global.alert('Enter a valid website, like example.com'); return; }
        if (!m || m < 1 || m > 1440) { global.alert('Enter minutes per day (1 to 1440).'); return; }
        var existing = state.limits.filter(function (l) { return l.target === t; })[0];
        if (existing) {
          if (m >= existing.minutes) { global.alert('That already has a limit of ' + existing.minutes + ' min. Use "Raise limit" on it if you need more (it takes ' + COOLOFF_H + ' hours). You can lower it right away.'); return; }
        } else if (state.limits.length >= MAX) { global.alert('You can have up to ' + MAX + ' limits.'); return; }
        ask('add-limit', { target: t, minutes: m, yes: 'Lock it in', msg: msgAdd(label(t) + ' to ' + m + ' min per day') });
        return;
      }
      if (act === 'ask-remove') {
        ask('remove', { kind: kind, target: target, yes: 'Start the ' + COOLOFF_H + 'h countdown',
          msg: 'Remove <b>' + esc(label(target)) + '</b>? It stays fully active for ' + COOLOFF_H + ' hours before it is removed. Type the sentence to confirm.' });
        return;
      }
      if (act === 'ask-raise') {
        ask('raise', { kind: 'limit', target: target, yes: 'Start the ' + COOLOFF_H + 'h countdown',
          msg: 'Raise the limit for <b>' + esc(label(target)) + '</b>? The new limit applies after ' + COOLOFF_H + ' hours. Enter the new minutes and type the sentence.' });
        return;
      }
      if (act === 'cancel') { transport.lockRequest({ op: 'cancel', kind: kind, target: target }); return; }
      if (act === 'confirm-no') { ui.confirm = null; render(); return; }
      if (act === 'save-redirects') {
        var l1 = document.getElementById('mbkRdLimit').value.trim();
        var l2el = document.getElementById('mbkRdLimit2'), l2 = l2el ? l2el.value.trim() : '';
        var b1 = document.getElementById('mbkRdBlock').value.trim();
        var b2el = document.getElementById('mbkRdBlock2'), b2 = b2el ? b2el.value.trim() : '';
        var urls = [l1, l2, b1, b2].filter(Boolean);
        for (var ui_i = 0; ui_i < urls.length; ui_i++) {
          if (redirectConflictsWithBlocklist(urls[ui_i], state.blocklist)) {
            global.alert('That redirect points at a site you\'ve blocked — it would just send you back into a loop. Choose a different site.');
            return;
          }
        }
        state.redirects = {
          limitRedirectUrls: [l1, l2].filter(Boolean),
          blockRedirectUrls: [b1, b2].filter(Boolean),
          limitRedirectUrl: l1,
          blockRedirectUrl: b1
        };
        saveLists();
        return;
      }
      if (act === 'confirm-yes') doConfirm();
    }

    function doConfirm() {
      var c = ui.confirm;
      if (!c) return;
      if (c.op === 'remove' || c.op === 'raise') {
        var typed = (document.getElementById('mbkPhrase').value || '').trim().toLowerCase();
        if (typed !== PHRASE.toLowerCase()) { global.alert('Type the sentence exactly: ' + PHRASE); return; }
      }
      if (c.op === 'add-block') {
        if (c.target.indexOf('category:') !== 0 && redirectTargetsHost(state.redirects || {}, c.target)) {
          global.alert('You\'re using that site as a redirect destination — blocking it would create a loop. Change your redirect first.');
          return;
        }
        if (!isBlocked(c.target)) state.blocklist = state.blocklist.concat([{ target: c.target }]);
        saveLists();
        var blockInput = document.getElementById('mbkBlockDom');
        if (blockInput) blockInput.value = '';
      } else if (c.op === 'add-limit') {
        var found = false;
        state.limits = state.limits.map(function (l) { if (l.target === c.target) { found = true; return { target: l.target, minutes: c.minutes }; } return l; });
        if (!found) state.limits = state.limits.concat([{ target: c.target, minutes: c.minutes }]);
        saveLists();
        var limitDomain = document.getElementById('mbkLimDom');
        var limitMinutes = document.getElementById('mbkLimMin');
        if (limitDomain) limitDomain.value = '';
        if (limitMinutes) limitMinutes.value = '';
      } else if (c.op === 'remove') {
        transport.lockRequest({ op: 'remove', kind: c.kind, target: c.target });
      } else if (c.op === 'raise') {
        var nm = Math.round(Number(document.getElementById('mbkRaiseMin').value));
        var cur = state.limits.filter(function (l) { return l.target === c.target; })[0];
        if (!nm || nm < 1 || nm > 1440 || (cur && nm <= cur.minutes)) { global.alert('Enter a number of minutes higher than the current limit (max 1440).'); return; }
        transport.lockRequest({ op: 'raise', kind: 'limit', target: c.target, minutes: nm });
      }
      ui.confirm = null;
      render();
    }

    root.addEventListener('click', onClick);
    root.addEventListener('change', function (ev) {
      if (ev.target && ev.target.id === 'mbkLimType') syncLimTypeUi();
    });

    root.addEventListener('pointerdown', function () { pressAt = Date.now(); }, true);
    function released() {
      pressAt = 0;
      // run after the click event has been delivered
      setTimeout(function () { if (pendingRender) softRender(); }, 0);
    }
    document.addEventListener('pointerup', released, true);
    document.addEventListener('pointercancel', released, true);
    root.addEventListener('focusout', function () { setTimeout(function () { if (pendingRender) softRender(); }, 0); });

    transport.onState(function (s) {
      state = {
        limits: Array.isArray(s.limits) ? s.limits : [],
        blocklist: Array.isArray(s.blocklist) ? s.blocklist : [],
        redirects: s.redirects || {},
        lock: s.lock || null,
        usage: s.usage || {},
        times: s.times || {},
        attempts: s.attempts || null
      };
      var wasReady = ready;
      ready = true;
      var sig = viewSig(state);
      if (!wasReady || sig !== lastSig) { lastSig = sig; softRender(); }
    });

    // countdown labels ("Removed in 71h 59m") need a periodic refresh
    setInterval(function () { if (root.isConnected) { lastSig = viewSig(state); softRender(); } }, 30000);

    render();
    return { refresh: function () { transport.requestState(); render(); } };
  }

  global.M2028BlockUI = { mount: mount };
})(typeof window !== 'undefined' ? window : this);




/* Website transport: talks to the extension through content.js (window.postMessage) */
(function () {
  'use strict';
  var root = null, mounted = false, listener = null, last = { redirects: {} };
  window.m2028BlockState = last;
  function extInstalled() { return document.documentElement.hasAttribute('data-m2028-ext'); }
  var transport = {
    onState: function (fn) { listener = fn; },
    requestState: function () { window.postMessage({ from: 'M2028_PAGE', type: 'BLOCK_REQUEST' }, '*'); },
    saveLists: function (s) {
      window.postMessage({ from: 'M2028_PAGE', type: 'BLOCK_UPDATE', limits: s.limits, blocklist: s.blocklist, redirects: s.redirects || last.redirects || {} }, '*');
    },
    lockRequest: function (r) {
      window.postMessage({ from: 'M2028_PAGE', type: 'BLOCK_LOCK', op: r.op, kind: r.kind, target: r.target, minutes: r.minutes }, '*');
    }
  };
  // Extension -> page. The UI never writes back when it receives this, so there is no echo loop.
  window.addEventListener('message', function (e) {
    var d = e.data;
    if (!d || d.from !== 'M2028_EXT' || d.type !== 'BLOCK_UPDATE') return;
    if (maybeRestore(d)) return;       // the extension will answer with the restored lists
    last = d;
    window.m2028BlockState = last;
    saveToAccount(d);
    if (listener) listener(d);
  });
  /* Account sync for blocks: the extension is the authority on this browser. Its lists are saved in the signed-in account
     ("blockState"), and a brand-new extension (never locked anything here) gets them back from the account. */
  var acctT = null, restoreTries = 0;
  function signedIn() { try { return !!localStorage.getItem('sb-lvzcctsqcpikisdzztot-auth-token'); } catch (e) { return false; } }
  function hasEntries(s) { return !!((s.blocklist && s.blocklist.length) || (s.limits && s.limits.length)); }
  function saveToAccount(d) {
    if (!signedIn() || typeof S === 'undefined' || !S.s) return;
    clearTimeout(acctT);
    acctT = setTimeout(function () {
      try {
        var next = { limits: d.limits || [], blocklist: d.blocklist || [], redirects: d.redirects || {} };
        var cur = S.g('blockState');
        if (cur && JSON.stringify([cur.limits, cur.blocklist, cur.redirects]) === JSON.stringify([next.limits, next.blocklist, next.redirects])) return;
        next.at = Date.now(); S.s('blockState', next);
      } catch (e) {}
    }, 1500);
  }
  function maybeRestore(d) {
    if (!signedIn() || typeof S === 'undefined' || !S.g || d.lock || hasEntries(d)) return false;   // lock present = this browser already has its own commitments
    var cloud = S.g('blockState');
    if (!cloud || !hasEntries(cloud)) return false;
    window.postMessage({ from: 'M2028_PAGE', type: 'BLOCK_UPDATE', limits: cloud.limits || [], blocklist: cloud.blocklist || [], redirects: cloud.redirects || {} }, '*');
    return true;
  }
  function retryRestore() {   // the account data can arrive a few seconds after the page opens
    if (restoreTries++ < 3 && extInstalled()) window.postMessage({ from: 'M2028_PAGE', type: 'BLOCK_REQUEST' }, '*');
  }
  setTimeout(retryRestore, 5000); setTimeout(retryRestore, 15000); setTimeout(retryRestore, 40000);
  window.m2028BlockRender = function () {
    root = document.getElementById('blockTabRoot');
    if (!root) return;
    if (!mounted) {
      mounted = true;
      window.M2028BlockUI.mount(root, transport, { available: extInstalled });
    }
    transport.requestState();
  };
  window.M2028Block = {
    getState: function () { return { installed: extInstalled(), blocklist: last.blocklist || [], limits: last.limits || [], locked: Boolean(last.lock && last.lock.entries && Object.keys(last.lock.entries).length) }; },
    addBlock: function (target) {
      if (!extInstalled()) return { ok: false, reason: 'no_extension' };
      var host = String(target || '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').split('/')[0];
      if (!host) return null;
      var list = Array.isArray(last.blocklist) ? last.blocklist.slice() : [];
      if (!list.some(function (b) { return b.target === host; })) list.push({ target: host });
      transport.saveLists({ limits: last.limits || [], blocklist: list, redirects: last.redirects || {} });
      return { ok: true, target: host };
    },
    addLimit: function (target, minutes) {
      if (!extInstalled()) return { ok: false, reason: 'no_extension' };
      var host = String(target || '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').split('/')[0];
      var mins = Math.max(1, Math.min(1440, Math.round(Number(minutes) || 0)));
      if (!host || !mins) return null;
      var limits = Array.isArray(last.limits) ? last.limits.slice() : [];
      var existing = limits.find(function (l) { return l.target === host; });
      var lockEntry = last.lock && last.lock.entries && last.lock.entries['limit:' + host];
      if (existing && lockEntry && mins > existing.minutes) return { ok: false, reason: 'locked_raise' };
      limits = existing ? limits.map(function (l) { return l.target === host ? { target: host, minutes: mins } : l; }) : limits.concat([{ target: host, minutes: mins }]);
      transport.saveLists({ limits: limits, blocklist: last.blocklist || [], redirects: last.redirects || {} });
      return { ok: true, target: host, minutes: mins };
    }
  };
})();
