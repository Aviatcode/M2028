import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const APP_DIR = path.resolve(__dirname, '..');
const REPO_ROOT = path.resolve(APP_DIR, '..');
const WWW_DIR = path.join(APP_DIR, 'www');

const REQUIRED = ['index.html', 'widget-bridge.js', 'app.webmanifest', 'sw.js'];
const FILES = [
  'index.html',
  'app.webmanifest',
  'sw.js',
  'reminders-sw.js',
  'push.js',
  'leaf-icons.css',
  'pom-duo.webp',
  'ios-share.js',
  'notes.js',
  'notes.css',
  'thalaivar.js',
  'thalaivar.css',
  'solid-tabs.js',
  'stickers.js',
  'widget-bridge.js',
  'wallpaper-bridge.js',
  'icon-192.png',
  'icon-512.png',
  'apple-touch-icon.png',
  'favicon-32.png',
  'favicon.ico',
  'sussurus1.mp3',
  'widgets/ios-scriptable/M2028-Widget.js'
];

for (const req of REQUIRED) {
  if (!fs.existsSync(path.join(REPO_ROOT, req))) {
    throw new Error(`Missing required file: ${req}`);
  }
}

fs.rmSync(WWW_DIR, { recursive: true, force: true });
fs.mkdirSync(WWW_DIR, { recursive: true });

let copied = 0;
for (const rel of FILES) {
  const src = path.join(REPO_ROOT, rel);
  if (!fs.existsSync(src)) continue;
  const dst = path.join(WWW_DIR, rel);
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  fs.copyFileSync(src, dst);
  copied++;
}

console.log(`Prepared mobile-app/www with ${copied} files.`);
