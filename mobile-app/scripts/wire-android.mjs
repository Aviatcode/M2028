import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const APP_DIR = path.resolve(__dirname, '..');
const REPO_ROOT = path.resolve(APP_DIR, '..');
const ANDROID_MAIN = path.join(APP_DIR, 'android', 'app', 'src', 'main');
const JAVA_DST = path.join(ANDROID_MAIN, 'java', 'com', 'aviatcode', 'm2028');
const RES_DST = path.join(ANDROID_MAIN, 'res');
const WIDGET_SRC = path.join(REPO_ROOT, 'widgets', 'android');

if (!fs.existsSync(ANDROID_MAIN)) {
  throw new Error('mobile-app/android does not exist yet. Run "npx cap add android" first.');
}

function copyDir(src, dst) {
  fs.mkdirSync(dst, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, entry.name);
    const d = path.join(dst, entry.name);
    if (entry.isDirectory()) copyDir(s, d);
    else fs.copyFileSync(s, d);
  }
}

// 1. Copy widget Java classes
fs.mkdirSync(JAVA_DST, { recursive: true });
for (const file of ['M2028WidgetStore.java', 'M2028WidgetProvider.java', 'M2028WidgetBridgePlugin.java']) {
  const src = path.join(WIDGET_SRC, file);
  if (!fs.existsSync(src)) throw new Error(`Missing widget source: ${src}`);
  fs.copyFileSync(src, path.join(JAVA_DST, file));
}

// 2. Copy widget XML layouts/drawables/provider metadata
copyDir(path.join(WIDGET_SRC, 'res'), RES_DST);

// 3. Patch AndroidManifest.xml with tablet screen support, resizable activity & AppWidget receiver (idempotent)
const manifestPath = path.join(ANDROID_MAIN, 'AndroidManifest.xml');
let manifest = fs.readFileSync(manifestPath, 'utf8');
if (!manifest.includes('<supports-screens')) {
  const supports = '    <supports-screens\n        android:smallScreens="true"\n        android:normalScreens="true"\n        android:largeScreens="true"\n        android:xlargeScreens="true"\n        android:anyDensity="true" />\n\n';
  const appIdx = manifest.indexOf('<application');
  if (appIdx >= 0) manifest = manifest.slice(0, appIdx) + supports + manifest.slice(appIdx);
}
if (!/<application\b[^>]*android:hardwareAccelerated=/.test(manifest)) {
  manifest = manifest.replace(
    /(<application\b[^>]*)(>)/,
    (m, open, close) => open + '\n        android:hardwareAccelerated="true"' + close
  );
}
if (!/<activity\b[^>]*MainActivity[^>]*android:resizeableActivity=/.test(manifest)) {
  manifest = manifest.replace(
    /(<activity\b[^>]*MainActivity[^>]*)(>)/,
    (m, open, close) => open + '\n            android:resizeableActivity="true"\n            android:hardwareAccelerated="true"' + close
  );
}
manifest = manifest.replace(/\s*android:screenOrientation="(portrait|reversePortrait|sensorPortrait)"/g, '');
if (!manifest.includes('M2028WidgetProvider')) {
  const snippet = fs.readFileSync(path.join(WIDGET_SRC, 'AndroidManifest-widget-snippet.xml'), 'utf8')
    .replace(/<!--[\s\S]*?-->\s*/g, '')
    .trim();
  const closeIdx = manifest.lastIndexOf('</application>');
  if (closeIdx < 0) throw new Error('Could not find </application> in AndroidManifest.xml');
  manifest = manifest.slice(0, closeIdx) + '    ' + snippet.replace(/\r?\n/g, '\n    ') + '\n\n' + manifest.slice(closeIdx);
}
fs.writeFileSync(manifestPath, manifest, 'utf8');

// 4. Patch MainActivity.java to register M2028WidgetBridgePlugin before super.onCreate (idempotent)
const mainActivityPath = path.join(JAVA_DST, 'MainActivity.java');
if (!fs.existsSync(mainActivityPath)) {
  throw new Error(`Missing MainActivity.java at ${mainActivityPath}`);
}
let mainJava = fs.readFileSync(mainActivityPath, 'utf8');
if (!mainJava.includes('M2028WidgetBridgePlugin')) {
  if (!mainJava.includes('import android.os.Bundle;')) {
    mainJava = mainJava.replace(
      /(package\s+[^;]+;\s*)/,
      '$1\nimport android.os.Bundle;\n'
    );
  }
  if (/onCreate\s*\(\s*Bundle\s+\w+\s*\)/.test(mainJava)) {
    mainJava = mainJava.replace(
      /(super\.onCreate\s*\([^)]*\)\s*;)/,
      'registerPlugin(M2028WidgetBridgePlugin.class);\n        $1'
    );
  } else {
    mainJava = mainJava.replace(
      /(public\s+class\s+MainActivity\s+extends\s+BridgeActivity\s*\{)/,
      `$1\n    @Override\n    public void onCreate(Bundle savedInstanceState) {\n        registerPlugin(M2028WidgetBridgePlugin.class);\n        super.onCreate(savedInstanceState);\n    }\n`
    );
  }
  fs.writeFileSync(mainActivityPath, mainJava, 'utf8');
}

// 5. Point Capacitor/Android app icons to M2028 icon-192.png / icon-512.png if not adaptive-only
const icon192 = path.join(REPO_ROOT, 'icon-192.png');
const icon512 = path.join(REPO_ROOT, 'icon-512.png');
if (fs.existsSync(icon192) && fs.existsSync(icon512)) {
  const mipmaps = [
    ['mipmap-mdpi', icon192],
    ['mipmap-hdpi', icon192],
    ['mipmap-xhdpi', icon192],
    ['mipmap-xxhdpi', icon512],
    ['mipmap-xxxhdpi', icon512]
  ];
  for (const [dir, iconSrc] of mipmaps) {
    const d = path.join(RES_DST, dir);
    if (!fs.existsSync(d)) continue;
    for (const name of ['ic_launcher.png', 'ic_launcher_round.png', 'ic_launcher_foreground.png']) {
      const target = path.join(d, name);
      if (fs.existsSync(target)) fs.copyFileSync(iconSrc, target);
    }
  }
}

console.log('Wired M2028 native Android AppWidget, WidgetBridgePlugin, AndroidManifest.xml, and MainActivity.java.');
