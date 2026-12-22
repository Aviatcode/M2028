import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { transform } from 'esbuild';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const APP_DIR = path.resolve(__dirname, '..');
const REPO_ROOT = path.resolve(APP_DIR, '..');
const WWW_DIR = path.join(APP_DIR, 'www');

// Only bundle runtime assets actually needed inside the Android APK.
// Excluded to keep APK small & fast:
//  - sussurus1.mp3 (10.0 MB uncompressed -> streamed from GitHub Pages on play)
//  - notes.js / notes.css (already inlined in index.html)
//  - ios-share.js / widgets/ios-scriptable/M2028-Widget.js (iOS only)
//  - sw.js / reminders-sw.js (service worker is skipped inside Capacitor native)
//  - wallpaper-bridge.js (browser extension only)
const REQUIRED = ['index.html', 'widget-bridge.js', 'app.webmanifest'];
const FILES = [
  'index.html',
  'app.webmanifest',
  'push.js',
  'm2028-theme-icon.js',
  'leaf-icons.css',
  'pom-duo.webp',
  'thalaivar.js',
  'thalaivar.css',
  'solid-tabs.js',
  'stickers.js',
  'widget-bridge.js',
  'icon-192.png',
  'icon-512.png',
  'icons/icon-dark-192.png',
  'icons/icon-dark-512.png',
  'icons/icon-light-192.png',
  'icons/icon-light-512.png',
  'icons/icon-pink-192.png',
  'icons/icon-pink-512.png',
  'icons/icon-journal-light-192.png',
  'icons/icon-journal-light-512.png',
  'icons/icon-journal-dark-192.png',
  'icons/icon-journal-dark-512.png',
  'apple-touch-icon.png',
  'favicon-32.png',
  'favicon.ico',
  'm2028-defer/11-launch.js',
  'm2028-defer/13-sw-register.js',
  'm2028-defer/16-streak.js',
  'm2028-defer/17-roadedit.js',
  'm2028-defer/18-period.js',
  'm2028-defer/20-pom-ring.js',
  'm2028-defer/22-meds.js',
  'm2028-defer/24-stickers-layer.js',
  'm2028-defer/25-bgremind.js',
  'm2028-defer/26-pomsync.js',
  'm2028-defer/27-pom-pink.js',
  'm2028-defer/28-pom-duo.js',
  'm2028-defer/29-wall-fit.js',
  'm2028-defer/31-encsync.js',
  'm2028-defer/34-view-resize.js',
  'm2028-defer/36-stickers.js',
  'm2028-defer/39-instant.js',
  'm2028-defer/42-pwa.js',
  'm2028-defer/43-profile.js',
  'm2028-defer/44-streak-watch.js',
  'm2028-defer/45-nav.js',
  'm2028-defer/46-list-fit.js',
  'm2028-defer/47-keepscroll.js',
  'm2028-defer/48-pomsmart.js',
  'm2028-defer/49-hub-widget.js',
  'm2028-defer/50-block-ui.js',
  'm2028-defer/51-ext-downloader.js',
  'm2028-defer/52-clean-look.js',
  'm2028-defer/55-notes.js',
  'm2028-defer/56-money.js',
  'm2028-defer/60-guest-tour.js',
  'm2028-defer/61-extras.js',
  'm2028-defer/62-st-sync.js',
  'm2028-defer/64-forget-device.js',
  'm2028-defer/65-install-help.js',
  'm2028-defer/66-reset-guest.js',
  'm2028-defer/67-leftover-wipe.js',
  'm2028-defer/68-delete-account.js',
  'm2028-defer/69-notes-owner.js',
  'm2028-defer/70-installcheck.js',
  'm2028-defer/71-journal.js',
  'm2028-defer/72-journal-bg.js',
  'm2028-defer/73-girl-effects.js',
  'm2028-defer/74-jn.js',
  'm2028-defer/75-ssr-guard.js',
  'm2028-defer/76-pomopen.js',
  'm2028-defer/77-ssr-release.js',
  'm2028-defer/78-v25.js',
  'm2028-defer/80-fix-menu-journal.js',
  'm2028-defer/81-draw.js',
  'm2028-defer/83-tabswipe.js',
  'm2028-defer/84-ext-theme.js',
  'm2028-defer/85-thalaivar-loader.js',
  'm2028-defer/87-thalaivar-cfg.js',
  'm2028-defer/88-merge-cloud.js',
  'm2028-defer/89-sidepill.js',
  'm2028-defer/91-force-sync.js',
  'm2028-defer/92-fitness.js',
  'm2028-defer/93-daily-check.js',
  'm2028-defer/94-activity-reminders.js',
  'm2028-defer/95-float-links.js',
  'm2028-defer/97-body-calm.js',
  'm2028-defer/98-autofit.js',
  'm2028-defer/99-coverflow-nav.js'
];

for (const req of REQUIRED) {
  if (!fs.existsSync(path.join(REPO_ROOT, req))) {
    throw new Error(`Missing required file: ${req}`);
  }
}

// R8 only shrinks/optimizes Java/Kotlin bytecode. The WebView loads this JS/CSS
// on every cold start, so minify the bundled web assets too (esbuild). Plugins
// are enabled so unused packages/classes are stripped from the release APK.
const MINIFY_TARGET = ['chrome100'];
const LEGAL = 'none';

async function minifyJs(code, label) {
  if (!code.trim()) return code;
  const out = await transform(code, {
    loader: 'js',
    minify: true,
    legalComments: LEGAL,
    target: MINIFY_TARGET,
    sourcefile: label
  });
  return out.code;
}

async function minifyCss(code, label) {
  if (!code.trim()) return code;
  const out = await transform(code, {
    loader: 'css',
    minify: true,
    legalComments: LEGAL,
    target: MINIFY_TARGET,
    sourcefile: label
  });
  return out.code;
}

// Keep minified code safe to paste inside an HTML <script>/<style> element.
const inlineSafeJs = (js) =>
  js.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');
const inlineSafeCss = (css) => css.replace(/<\/style/gi, '<\\/style');

async function minifyHtmlInline(html) {
  const scripts = [];
  html.replace(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi, (m, attrs, body) => {
    if (!/\bsrc\s*=/i.test(attrs) && body.trim()) scripts.push({ attrs, body });
    return m;
  });
  const minifiedScripts = [];
  for (const s of scripts) {
    minifiedScripts.push(inlineSafeJs(await minifyJs(s.body, 'index.html#script')));
  }
  let i = 0;
  html = html.replace(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi, (m, attrs, body) => {
    if (/\bsrc\s*=/i.test(attrs) || !body.trim()) return m;
    return `<script${attrs}>${minifiedScripts[i++]}</script>`;
  });

  const styles = [];
  html.replace(/<style\b([^>]*)>([\s\S]*?)<\/style>/gi, (m, attrs, body) => {
    if (body.trim()) styles.push(body);
    return m;
  });
  const minifiedStyles = [];
  for (const css of styles) {
    minifiedStyles.push(inlineSafeCss(await minifyCss(css, 'index.html#style')));
  }
  i = 0;
  html = html.replace(/<style\b([^>]*)>([\s\S]*?)<\/style>/gi, (m, attrs, body) => {
    if (!body.trim()) return m;
    return `<style${attrs}>${minifiedStyles[i++]}</style>`;
  });
  return html;
}

fs.rmSync(WWW_DIR, { recursive: true, force: true });
fs.mkdirSync(WWW_DIR, { recursive: true });

let copied = 0;
let totalBytes = 0;
let sourceBytes = 0;
for (const rel of FILES) {
  const src = path.join(REPO_ROOT, rel);
  if (!fs.existsSync(src)) continue;
  const dst = path.join(WWW_DIR, rel);
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  const ext = path.extname(rel).toLowerCase();
  if (rel === 'index.html') {
    let html = fs.readFileSync(src, 'utf8');
    // Stream the 10 MB ambient audio track online instead of bloating the APK by 10 MB
    html = html.replace(
      '<source src="sussurus1.mp3"',
      '<source src="https://aviatcode.github.io/M2028/sussurus1.mp3"'
    );
    // Drop iOS-only share script from the Android bundle (avoids 404 & dead parsing)
    html = html.replace(/\s*<script src="ios-share\.js" defer><\/script>/, '');
    html = await minifyHtmlInline(html);
    fs.writeFileSync(dst, html, 'utf8');
    totalBytes += Buffer.byteLength(html, 'utf8');
    sourceBytes += fs.statSync(src).size;
  } else if (ext === '.js') {
    const code = fs.readFileSync(src, 'utf8');
    const out = await minifyJs(code, rel);
    fs.writeFileSync(dst, out, 'utf8');
    totalBytes += Buffer.byteLength(out, 'utf8');
    sourceBytes += fs.statSync(src).size;
  } else if (ext === '.css') {
    const code = fs.readFileSync(src, 'utf8');
    const out = await minifyCss(code, rel);
    fs.writeFileSync(dst, out, 'utf8');
    totalBytes += Buffer.byteLength(out, 'utf8');
    sourceBytes += fs.statSync(src).size;
  } else {
    fs.copyFileSync(src, dst);
    totalBytes += fs.statSync(dst).size;
    sourceBytes += fs.statSync(dst).size;
  }
  copied++;
}

console.log(
  `Prepared mobile-app/www with ${copied} files (${(sourceBytes / 1024 / 1024).toFixed(2)} MB -> ` +
    `${(totalBytes / 1024 / 1024).toFixed(2)} MB minified, down from 12.47 MB).`
);
