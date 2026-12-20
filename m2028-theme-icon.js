/* M2028 theme-synced app logo:
 * - dark          : black bg + white AM
 * - light         : white bg + black AM
 * - pink          : pink bg (#FFB7CE) + black AM
 * - journal-light : cream square-grid paper + greyish pencil AM
 * - journal-dark  : dark slate square-grid paper + light greyish pencil AM
 *
 * Updates in-app AM logos, favicon, apple-touch-icon, dynamic PWA manifest
 * (install-time / re-install icon; browsers freeze an already-installed PWA
 * home-screen icon after install), and calls native Capacitor M2028Icon.setIcon
 * to switch the real Android APK launcher icon via activity-alias.
 */
(function () {
  'use strict';

  var META = {
    dark: { bg: '#000000', theme: '#070a0f' },
    light: { bg: '#FFFFFF', theme: '#f2fbf8' },
    pink: { bg: '#FFB7CE', theme: '#ffb7ce' },
    'journal-light': { bg: '#F6F1E7', theme: '#f6f1e7' },
    'journal-dark': { bg: '#18171C', theme: '#17161a' }
  };

  var lastWebVariant = '';
  var lastNativeVariant = '';
  var nativeTimer = 0;
  var manifestUrl = null;
  var baseManifest = null;
  var origManifestHref = null;

  function isNative() {
    try {
      var cap = window.Capacitor;
      return !!(cap && typeof cap.isNativePlatform === 'function' && cap.isNativePlatform());
    } catch (e) {
      return false;
    }
  }

  function nativePlugin() {
    try {
      var cap = window.Capacitor;
      if (!cap || !isNative()) return null;
      return (cap.Plugins && cap.Plugins.M2028Icon) ||
        (cap.registerPlugin ? cap.registerPlugin('M2028Icon') : null);
    } catch (e) {
      return null;
    }
  }

  function isJournalBgLight() {
    try {
      if (document.body.classList.contains('jlight')) return true;
      var probe = document.createElement('div');
      probe.style.cssText = 'position:fixed;left:-99px;top:0;width:1px;height:1px;background:var(--bg);pointer-events:none';
      document.body.appendChild(probe);
      var c = getComputedStyle(probe).backgroundColor;
      probe.remove();
      var m = c && c.match(/[\d.]+/g);
      if (!m || m.length < 3) return false;
      var lin = function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
      return 0.2126 * lin(+m[0]) + 0.7152 * lin(+m[1]) + 0.0722 * lin(+m[2]) > 0.4;
    } catch (e) {
      return false;
    }
  }

  function currentVariant() {
    var b = document.body;
    if (!b) return 'dark';
    var cl = b.classList;
    if (cl.contains('pink')) return 'pink';
    if (cl.contains('light')) return 'light';
    if (cl.contains('journal')) return isJournalBgLight() ? 'journal-light' : 'journal-dark';
    return 'dark';
  }

  function iconPath(variant, size) {
    return 'icons/icon-' + variant + '-' + size + '.png';
  }

  function absUrl(rel) {
    try { return new URL(rel, location.href).href; } catch (e) { return rel; }
  }

  function updateLinkIcons(variant) {
    var u192 = iconPath(variant, 192);
    document.querySelectorAll('link[rel="icon"], link[rel="shortcut icon"]').forEach(function (el) {
      if (el.getAttribute('href') !== u192) el.setAttribute('href', u192);
      if (el.getAttribute('type') !== 'image/png') el.setAttribute('type', 'image/png');
    });
    document.querySelectorAll('link[rel="apple-touch-icon"]').forEach(function (el) {
      if (el.getAttribute('href') !== u192) el.setAttribute('href', u192);
    });
  }

  function updateInAppLogos(variant) {
    var u192 = iconPath(variant, 192);
    document.querySelectorAll('.logo-img').forEach(function (img) {
      if (!img.dataset.origSrc) img.dataset.origSrc = img.getAttribute('src') || '';
      if (img.getAttribute('src') !== u192) {
        img.onerror = function () {
          if (img.dataset.origSrc && img.getAttribute('src') !== img.dataset.origSrc) {
            img.setAttribute('src', img.dataset.origSrc);
          }
          img.onerror = null;
        };
        img.setAttribute('src', u192);
      }
      img.setAttribute('data-icon-variant', variant);
    });
  }

  function updateManifest(variant) {
    if (isNative()) return;
    var link = document.querySelector('link[rel="manifest"]');
    if (!link) return;
    if (!origManifestHref) origManifestHref = link.getAttribute('href') || 'app.webmanifest';

    var apply = function (srcObj) {
      try {
        var m = JSON.parse(JSON.stringify(srcObj));
        var meta = META[variant] || META.dark;
        var u192 = absUrl(iconPath(variant, 192));
        var u512 = absUrl(iconPath(variant, 512));
        m.id = absUrl(m.id || './index.html');
        m.start_url = absUrl(m.start_url || './index.html');
        m.scope = absUrl(m.scope || './');
        m.background_color = meta.bg;
        m.theme_color = meta.theme;
        m.icons = [
          { src: u192, sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: u192, sizes: '192x192', type: 'image/png', purpose: 'maskable' },
          { src: u512, sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: u512, sizes: '512x512', type: 'image/png', purpose: 'maskable' }
        ];
        if (Array.isArray(m.shortcuts)) {
          m.shortcuts.forEach(function (sc) {
            if (sc.url) sc.url = absUrl(sc.url);
            sc.icons = [{ src: u192, sizes: '192x192', type: 'image/png' }];
          });
        }
        if (m.share_target && m.share_target.action) {
          m.share_target.action = absUrl(m.share_target.action);
        }
        if (manifestUrl) {
          try { URL.revokeObjectURL(manifestUrl); } catch (e) {}
        }
        manifestUrl = URL.createObjectURL(new Blob([JSON.stringify(m)], { type: 'application/manifest+json' }));
        link.setAttribute('href', manifestUrl);
      } catch (e) {}
    };

    if (baseManifest) {
      apply(baseManifest);
      return;
    }
    if (typeof fetch !== 'function' || location.protocol === 'file:') return;
    fetch(origManifestHref).then(function (r) { return r.ok ? r.json() : null; }).then(function (j) {
      if (j && typeof j === 'object') {
        baseManifest = j;
        apply(j);
      }
    }).catch(function () {});
  }

  function scheduleNativeIcon(variant) {
    var plugin = nativePlugin();
    if (!plugin || typeof plugin.setIcon !== 'function') return;
    clearTimeout(nativeTimer);
    nativeTimer = setTimeout(function () {
      if (variant === lastNativeVariant) return;
      Promise.resolve(plugin.setIcon({ icon: variant })).then(function () {
        lastNativeVariant = variant;
      }).catch(function () {});
    }, 600);
  }

  function sync(force) {
    var variant = currentVariant();
    if (!force && variant === lastWebVariant) return variant;
    lastWebVariant = variant;
    updateLinkIcons(variant);
    updateInAppLogos(variant);
    updateManifest(variant);
    scheduleNativeIcon(variant);
    return variant;
  }

  function wrap(name) {
    var orig = window[name];
    if (typeof orig !== 'function' || orig.__m2028IconWrapped) return;
    var wrapped = function () {
      var r = orig.apply(this, arguments);
      setTimeout(function () { sync(false); }, 0);
      setTimeout(function () { sync(false); }, 180);
      return r;
    };
    wrapped.__m2028IconWrapped = 1;
    window[name] = wrapped;
  }

  function boot() {
    wrap('paintTheme');
    wrap('ccApplyAll');
    wrap('toggleTheme');
    try {
      new MutationObserver(function () { sync(false); })
        .observe(document.body, { attributes: true, attributeFilter: ['class'] });
    } catch (e) {}
    try {
      new MutationObserver(function (ms) {
        for (var i = 0; i < ms.length; i++) {
          var list = [].slice.call(ms[i].addedNodes || []).concat([].slice.call(ms[i].removedNodes || []));
          for (var j = 0; j < list.length; j++) {
            if (list[j].id === 'ccStyle' || list[j].id === 'palOverride') {
              setTimeout(function () { sync(false); }, 20);
              return;
            }
          }
        }
      }).observe(document.head, { childList: true });
    } catch (e) {}
    sync(true);
    setTimeout(function () { sync(false); }, 450);
    setTimeout(function () { sync(false); }, 1100);
  }

  window.M2028ThemeIcon = {
    sync: function () { return sync(true); },
    currentVariant: currentVariant,
    iconPath: iconPath
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
  addEventListener('load', function () { setTimeout(function () { sync(false); }, 250); });
})();
