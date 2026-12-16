import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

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
  'leaf-icons.css',
  'pom-duo.webp',
  'thalaivar.js',
  'thalaivar.css',
  'solid-tabs.js',
  'stickers.js',
  'widget-bridge.js',
  'icon-192.png',
  'icon-512.png',
  'apple-touch-icon.png',
  'favicon-32.png',
  'favicon.ico'
];

for (const req of REQUIRED) {
  if (!fs.existsSync(path.join(REPO_ROOT, req))) {
    throw new Error(`Missing required file: ${req}`);
  }
}

fs.rmSync(WWW_DIR, { recursive: true, force: true });
fs.mkdirSync(WWW_DIR, { recursive: true });

let copied = 0;
let totalBytes = 0;
for (const rel of FILES) {
  const src = path.join(REPO_ROOT, rel);
  if (!fs.existsSync(src)) continue;
  const dst = path.join(WWW_DIR, rel);
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  if (rel === 'index.html') {
    let html = fs.readFileSync(src, 'utf8');
    // Stream the 10 MB ambient audio track online instead of bloating the APK by 10 MB
    html = html.replace(
      '<source src="sussurus1.mp3"',
      '<source src="https://aviatcode.github.io/M2028/sussurus1.mp3"'
    );
    // Drop iOS-only share script from the Android bundle (avoids 404 & dead parsing)
    html = html.replace(/\s*<script src="ios-share\.js" defer><\/script>/, '');
    fs.writeFileSync(dst, html, 'utf8');
    totalBytes += Buffer.byteLength(html, 'utf8');
  } else {
    fs.copyFileSync(src, dst);
    totalBytes += fs.statSync(dst).size;
  }
  copied++;
}

console.log(`Prepared mobile-app/www with ${copied} files (${(totalBytes / 1024 / 1024).toFixed(2)} MB, down from 12.47 MB).`);
