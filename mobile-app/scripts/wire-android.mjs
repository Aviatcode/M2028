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
for (const file of [
  'M2028WidgetStore.java',
  'M2028WidgetProvider.java',
  'M2028WidgetBridgePlugin.java',
  'M2028WidgetArt.java',
  'M2028WidgetRenderer.java',
  'M2028WidgetService.java',
  'M2028WidgetFactory.java',
  'M2028PomoNotifier.java',
  'M2028SubjectPickerActivity.java',
  'M2028QuickNoteActivity.java',
  'M2028IconPlugin.java',
  'M2028WidgetBaseProvider.java',
  'M2028PomodoroWidgetProvider.java',
  'M2028TasksWidgetProvider.java',
  'M2028HabitsWidgetProvider.java',
  'M2028DailyCheckWidgetProvider.java',
  'M2028NotesWidgetProvider.java'
]) {
  const src = path.join(WIDGET_SRC, file);
  if (!fs.existsSync(src)) throw new Error(`Missing widget source: ${src}`);
  fs.copyFileSync(src, path.join(JAVA_DST, file));
}
// 1b. Copy Android Share Sheet receiver + Capacitor plugin from repo root
for (const file of ['ShareReceiverActivity.java', 'ShareInboxPlugin.java']) {
  const src = path.join(REPO_ROOT, file);
  if (!fs.existsSync(src)) throw new Error(`Missing share source: ${src}`);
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
{
  // Insert every widget receiver and RemoteViewsService (legacy + 5 themed widgets)
  // that is not already declared, so partially-wired manifests pick up new entries too.
  const snippet = fs.readFileSync(path.join(WIDGET_SRC, 'AndroidManifest-widget-snippet.xml'), 'utf8')
    .replace(/<!--[\s\S]*?-->\s*/g, '')
    .trim();
  if (!snippet.includes('android:name=".M2028WidgetService"')) {
    throw new Error('AndroidManifest-widget-snippet.xml must declare .M2028WidgetService');
  }
  if (!snippet.includes('android:name=".M2028SubjectPickerActivity"')) {
    throw new Error('AndroidManifest-widget-snippet.xml must declare .M2028SubjectPickerActivity');
  }
  if (!snippet.includes('android:name=".M2028QuickNoteActivity"')) {
    throw new Error('AndroidManifest-widget-snippet.xml must declare .M2028QuickNoteActivity');
  }
  if (!snippet.includes('com.aviatcode.m2028.POMO_DONE')) {
    throw new Error('AndroidManifest-widget-snippet.xml must include com.aviatcode.m2028.POMO_DONE');
  }
  const entries = snippet
    .split(/(?=<(?:receiver|service|activity)\b)/)
    .map((s) => s.trim())
    .filter((s) => s.startsWith('<receiver') || s.startsWith('<service') || s.startsWith('<activity'));
  for (const entry of entries) {
    const nameMatch = entry.match(/android:name="([^"]+)"/);
    if (!nameMatch) continue;
    const shortName = nameMatch[1].startsWith('.') ? nameMatch[1] : '.' + nameMatch[1].replace(/^com\.aviatcode\.m2028\./, '');
    const fullName = 'com.aviatcode.m2028.' + shortName.slice(1);
    if (manifest.includes(`android:name="${shortName}"`) || manifest.includes(`android:name="${fullName}"`)) {
      if (shortName === '.M2028PomodoroWidgetProvider' && !manifest.includes('com.aviatcode.m2028.POMO_DONE')) {
        manifest = manifest.replace(
          /(android:name="(\.|com\.aviatcode\.m2028\.)M2028PomodoroWidgetProvider"[\s\S]*?<intent-filter>[\s\S]*?)(<\/intent-filter>)/,
          '$1    <action android:name="com.aviatcode.m2028.POMO_DONE" />\n        $3'
        );
      }
      continue;
    }
    const closeIdx = manifest.lastIndexOf('</application>');
    if (closeIdx < 0) throw new Error('Could not find </application> in AndroidManifest.xml');
    manifest = manifest.slice(0, closeIdx) + '    ' + entry.replace(/\r?\n/g, '\n    ') + '\n' + manifest.slice(closeIdx);
  }
}
// 3b. Notification & media permissions (idempotent)
// - POST_NOTIFICATIONS: Android 13+ runtime permission (requested in-app via the plugin)
// - SCHEDULE_EXACT_ALARM / USE_EXACT_ALARM: exact reminder delivery without opening system settings
// - RECEIVE_BOOT_COMPLETED / WAKE_LOCK: reschedule + deliver reminders after reboot / in Doze
// - CAMERA / RECORD_AUDIO / MODIFY_AUDIO_SETTINGS: in-app Notes camera capture & voice-note recording
const APP_PERMISSIONS = [
  'POST_NOTIFICATIONS',
  'SCHEDULE_EXACT_ALARM',
  'USE_EXACT_ALARM',
  'RECEIVE_BOOT_COMPLETED',
  'WAKE_LOCK',
  'VIBRATE',
  'CAMERA',
  'RECORD_AUDIO',
  'MODIFY_AUDIO_SETTINGS'
];
{
  const missing = APP_PERMISSIONS.filter((p) => !manifest.includes(`android.permission.${p}`));
  if (missing.length) {
    const closeIdx = manifest.lastIndexOf('</manifest>');
    if (closeIdx < 0) throw new Error('Could not find </manifest> in AndroidManifest.xml');
    const block = missing.map((p) => `    <uses-permission android:name="android.permission.${p}" />`).join('\n') + '\n';
    manifest = manifest.slice(0, closeIdx) + block + manifest.slice(closeIdx);
  }
  const OPT_FEATURES = ['android.hardware.camera', 'android.hardware.microphone'];
  const missingFeat = OPT_FEATURES.filter((f) => !manifest.includes(`android:name="${f}"`));
  if (missingFeat.length) {
    const closeIdx = manifest.lastIndexOf('</manifest>');
    if (closeIdx < 0) throw new Error('Could not find </manifest> in AndroidManifest.xml');
    const block = missingFeat.map((f) => `    <uses-feature android:name="${f}" android:required="false" />`).join('\n') + '\n';
    manifest = manifest.slice(0, closeIdx) + block + manifest.slice(closeIdx);
  }
}
// 3b-ii. Share Sheet receiver (text, links, photos, videos, audio, files -> M2028 Notes)
{
  const shareSnippet = fs.readFileSync(path.join(REPO_ROOT, 'AndroidManifest-snippet.xml'), 'utf8')
    .replace(/<!--[\s\S]*?-->\s*/g, '')
    .trim();
  if (!shareSnippet.includes('android:name=".ShareReceiverActivity"') || !shareSnippet.includes('video/*') || !shareSnippet.includes('audio/*')) {
    throw new Error('AndroidManifest-snippet.xml must declare .ShareReceiverActivity with video/* and audio/*');
  }
  const shareIndented = '    ' + shareSnippet.replace(/\r?\n/g, '\n    ') + '\n';
  if (manifest.includes('android:name=".ShareReceiverActivity"') || manifest.includes('android:name="com.aviatcode.m2028.ShareReceiverActivity"')) {
    manifest = manifest.replace(
      /[ \t]*<activity\b[^>]*android:name="(?:\.|com\.aviatcode\.m2028\.)ShareReceiverActivity"[\s\S]*?<\/activity>\r?\n?/,
      shareIndented
    );
  } else {
    const closeIdx = manifest.lastIndexOf('</application>');
    if (closeIdx < 0) throw new Error('Could not find </application> in AndroidManifest.xml');
    manifest = manifest.slice(0, closeIdx) + shareIndented + manifest.slice(closeIdx);
  }
}
// 3c. Android Auto Backup / device transfer: WebView localStorage lives in
// app_webview under the app's data root, so include it explicitly along with
// shared prefs/databases/files. This gives Android a chance to restore streak
// data even after a reinstall, in addition to cloud sync + file backups.
if (!/android:fullBackupContent=/.test(manifest)) {
  manifest = manifest.replace(
    /(<application\b[^>]*)(>)/,
    (m, open, close) => open + '\n        android:fullBackupContent="@xml/m2028_backup_rules"' + close
  );
}
if (!/android:dataExtractionRules=/.test(manifest)) {
  manifest = manifest.replace(
    /(<application\b[^>]*)(>)/,
    (m, open, close) => open + '\n        android:dataExtractionRules="@xml/m2028_data_extraction_rules"' + close
  );
}
const XML_RES = path.join(RES_DST, 'xml');
fs.mkdirSync(XML_RES, { recursive: true });
fs.writeFileSync(
  path.join(XML_RES, 'm2028_backup_rules.xml'),
  `<?xml version="1.0" encoding="utf-8"?>
<full-backup-content>
    <include domain="root" path="app_webview" />
    <include domain="sharedpref" path="." />
    <include domain="database" path="." />
    <include domain="file" path="." />
</full-backup-content>
`,
  'utf8'
);
fs.writeFileSync(
  path.join(XML_RES, 'm2028_data_extraction_rules.xml'),
  `<?xml version="1.0" encoding="utf-8"?>
<data-extraction-rules>
    <cloud-backup>
        <include domain="root" path="app_webview" />
        <include domain="sharedpref" path="." />
        <include domain="database" path="." />
        <include domain="file" path="." />
    </cloud-backup>
    <device-transfer>
        <include domain="root" path="app_webview" />
        <include domain="sharedpref" path="." />
        <include domain="database" path="." />
        <include domain="file" path="." />
    </device-transfer>
</data-extraction-rules>
`,
  'utf8'
);
// 3d. Dynamic theme-synced launcher icons via 5 <activity-alias> entries
//     (Dark enabled by default; Light / Pink / JournalLight / JournalDark disabled).
//     Strip the LAUNCHER intent-filter from .MainActivity so only one icon shows.
{
  const LAUNCHER_ALIASES = [
    { name: '.MainActivityDark', enabled: 'true', icon: '@mipmap/ic_launcher', round: '@mipmap/ic_launcher_round' },
    { name: '.MainActivityLight', enabled: 'false', icon: '@mipmap/ic_launcher_light', round: '@mipmap/ic_launcher_light_round' },
    { name: '.MainActivityPink', enabled: 'false', icon: '@mipmap/ic_launcher_pink', round: '@mipmap/ic_launcher_pink_round' },
    { name: '.MainActivityJournalLight', enabled: 'false', icon: '@mipmap/ic_launcher_journal_light', round: '@mipmap/ic_launcher_journal_light_round' },
    { name: '.MainActivityJournalDark', enabled: 'false', icon: '@mipmap/ic_launcher_journal_dark', round: '@mipmap/ic_launcher_journal_dark_round' }
  ];
  manifest = manifest.replace(
    /(<activity\b[^>]*android:name="[^"]*MainActivity"[^>]*>[\s\S]*?<\/activity>)/,
    (actBlock) => actBlock.replace(
      /\s*<intent-filter>\s*<action android:name="android\.intent\.action\.MAIN"\s*\/>\s*<category android:name="android\.intent\.category\.LAUNCHER"\s*\/>\s*<\/intent-filter>/g,
      ''
    )
  );
  for (const a of LAUNCHER_ALIASES) {
    if (manifest.includes(`android:name="${a.name}"`)) {
      // Ensure existing aliases carry static app shortcuts metadata too.
      const re = new RegExp(`(<activity-alias\\b[^>]*android:name="${a.name.replace(/\./g, '\\.')}"[\\s\\S]*?)(<\\/activity-alias>)`);
      manifest = manifest.replace(re, (m, body, close) =>
        body.includes('android.app.shortcuts')
          ? m
          : `${body}    <meta-data\n            android:name="android.app.shortcuts"\n            android:resource="@xml/shortcuts" />\n    ${close}`
      );
      continue;
    }
    const aliasXml = [
      `    <activity-alias`,
      `        android:name="${a.name}"`,
      `        android:targetActivity=".MainActivity"`,
      `        android:enabled="${a.enabled}"`,
      `        android:exported="true"`,
      `        android:label="@string/app_name"`,
      `        android:icon="${a.icon}"`,
      `        android:roundIcon="${a.round}">`,
      `        <intent-filter>`,
      `            <action android:name="android.intent.action.MAIN" />`,
      `            <category android:name="android.intent.category.LAUNCHER" />`,
      `        </intent-filter>`,
      `        <meta-data`,
      `            android:name="android.app.shortcuts"`,
      `            android:resource="@xml/shortcuts" />`,
      `    </activity-alias>`
    ].join('\n');
    const closeIdx = manifest.lastIndexOf('</application>');
    if (closeIdx < 0) throw new Error('Could not find </application> in AndroidManifest.xml');
    manifest = manifest.slice(0, closeIdx) + aliasXml + '\n' + manifest.slice(closeIdx);
  }
}
fs.writeFileSync(manifestPath, manifest, 'utf8');

// 4. Patch MainActivity.java to register plugins (WidgetBridge, Icon, ShareInbox), fullscreen <video> rotation, Back handler & 90/120/144Hz display mode (idempotent)
const mainActivityPath = path.join(JAVA_DST, 'MainActivity.java');
if (!fs.existsSync(mainActivityPath)) {
  throw new Error(`Missing MainActivity.java at ${mainActivityPath}`);
}
let mainJava = fs.readFileSync(mainActivityPath, 'utf8');
if (
  !mainJava.includes('M2028WidgetBridgePlugin') ||
  !mainJava.includes('M2028IconPlugin') ||
  !mainJava.includes('ShareInboxPlugin') ||
  !mainJava.includes('M2028WebChromeClient') ||
  !mainJava.includes('OnBackPressedCallback') ||
  !mainJava.includes('requestHighRefreshRate')
) {
  const pkgMatch = mainJava.match(/^\s*(package\s+[^;]+;\s*)/);
  const pkgLine = pkgMatch ? pkgMatch[1].trim() : 'package com.aviatcode.m2028;';
  mainJava = `${pkgLine}

import android.content.Context;
import android.content.pm.ActivityInfo;
import android.graphics.Color;
import android.hardware.display.DisplayManager;
import android.os.Build;
import android.os.Bundle;
import android.view.Display;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.WebChromeClient;
import android.webkit.WebView;
import android.widget.FrameLayout;
import androidx.activity.OnBackPressedCallback;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebChromeClient;

public class MainActivity extends BridgeActivity {
    private DisplayManager displayManager;
    private int lastAppliedModeId = -1;
    private float lastAppliedRate = 0f;
    private OnBackPressedCallback backCallback;

    // True fullscreen <video> state (subclasses BridgeWebChromeClient so file chooser & permissions stay intact)
    private View customVideoView;
    private WebChromeClient.CustomViewCallback customVideoCallback;
    private FrameLayout fullscreenContainer;
    private int savedOrientation = ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED;

    private final DisplayManager.DisplayListener displayListener = new DisplayManager.DisplayListener() {
        @Override
        public void onDisplayAdded(int displayId) {}

        @Override
        public void onDisplayRemoved(int displayId) {}

        @Override
        public void onDisplayChanged(int displayId) {
            Display d = getCurrentDisplay();
            if (d != null && d.getDisplayId() == displayId) {
                requestHighRefreshRate();
            }
        }
    };

    private final class M2028WebChromeClient extends BridgeWebChromeClient {
        M2028WebChromeClient(com.getcapacitor.Bridge bridge) {
            super(bridge);
        }

        @Override
        public void onShowCustomView(View view, CustomViewCallback callback) {
            if (customVideoView != null) {
                try { callback.onCustomViewHidden(); } catch (Throwable ignored) {}
                return;
            }
            customVideoView = view;
            customVideoCallback = callback;
            savedOrientation = getRequestedOrientation();
            Window w = getWindow();
            if (w != null && w.getDecorView() instanceof ViewGroup) {
                fullscreenContainer = new FrameLayout(MainActivity.this);
                fullscreenContainer.setBackgroundColor(Color.BLACK);
                fullscreenContainer.addView(view, new FrameLayout.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
                ((ViewGroup) w.getDecorView()).addView(fullscreenContainer, new FrameLayout.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
                try {
                    WindowInsetsControllerCompat ctrl = WindowCompat.getInsetsController(w, w.getDecorView());
                    if (ctrl != null) {
                        ctrl.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
                        ctrl.hide(WindowInsetsCompat.Type.systemBars());
                    }
                } catch (Throwable ignored) {}
            }
            try { setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR); } catch (Throwable ignored) {}
        }

        @Override
        public void onHideCustomView() {
            exitFullscreenVideo();
        }
    }

    private boolean exitFullscreenVideo() {
        if (customVideoView == null) return false;
        Window w = getWindow();
        if (w != null && fullscreenContainer != null && w.getDecorView() instanceof ViewGroup) {
            try { ((ViewGroup) w.getDecorView()).removeView(fullscreenContainer); } catch (Throwable ignored) {}
            try {
                WindowInsetsControllerCompat ctrl = WindowCompat.getInsetsController(w, w.getDecorView());
                if (ctrl != null) ctrl.show(WindowInsetsCompat.Type.systemBars());
            } catch (Throwable ignored) {}
        }
        fullscreenContainer = null;
        customVideoView = null;
        WebChromeClient.CustomViewCallback cb = customVideoCallback;
        customVideoCallback = null;
        if (cb != null) {
            try { cb.onCustomViewHidden(); } catch (Throwable ignored) {}
        }
        try { setRequestedOrientation(savedOrientation); } catch (Throwable ignored) {}
        return true;
    }

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(M2028WidgetBridgePlugin.class);
        registerPlugin(M2028IconPlugin.class);
        registerPlugin(ShareInboxPlugin.class);
        super.onCreate(savedInstanceState);
        try {
            if (getBridge() != null && getBridge().getWebView() != null) {
                getBridge().getWebView().setWebChromeClient(new M2028WebChromeClient(getBridge()));
            }
        } catch (Throwable ignored) {}
        installBackHandler();
        requestHighRefreshRate();
        try {
            displayManager = (DisplayManager) getSystemService(Context.DISPLAY_SERVICE);
            if (displayManager != null) {
                displayManager.registerDisplayListener(displayListener, null);
            }
        } catch (Throwable ignored) {}
    }

    /** Exit fullscreen video, close active Notes overlays/modals, or return from non-Home tabs before exiting. */
    private void installBackHandler() {
        backCallback = new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                if (exitFullscreenVideo()) return;
                WebView wv = (getBridge() != null) ? getBridge().getWebView() : null;
                if (wv == null) {
                    passBackThrough();
                    return;
                }
                String js = "(function(){"
                    + "try{"
                    + "var cm=document.querySelector('.nt-cm');if(cm){cm.remove();return '1';}"
                    + "var nt=document.querySelectorAll('.nt-ov');"
                    + "if(nt.length){var t=nt[nt.length-1];if(typeof t.close==='function')t.close();else t.remove();return '1';}"
                    + "var ov=document.querySelectorAll('.ov.op');"
                    + "if(ov.length){var m=ov[ov.length-1];if(typeof closeMo==='function'&&m.id)closeMo(m.id);else m.classList.remove('op');return '1';}"
                    + "var cur=document.querySelector('.vw.on');"
                    + "if(cur&&cur.id&&cur.id!=='v-dash'&&typeof showV==='function'){showV('dash');return '1';}"
                    + "}catch(e){}"
                    + "return '0';"
                    + "})()";
                try {
                    wv.evaluateJavascript(js, value -> {
                        if ("\\"1\\"".equals(value)) return;
                        passBackThrough();
                    });
                } catch (Throwable ignored) {
                    passBackThrough();
                }
            }
        };
        getOnBackPressedDispatcher().addCallback(this, backCallback);
    }

    private void passBackThrough() {
        if (backCallback == null) return;
        backCallback.setEnabled(false);
        try {
            getOnBackPressedDispatcher().onBackPressed();
        } finally {
            backCallback.setEnabled(true);
        }
    }

    @Override
    public void onResume() {
        super.onResume();
        requestHighRefreshRate();
    }

    @Override
    public void onDestroy() {
        exitFullscreenVideo();
        try {
            if (displayManager != null) {
                displayManager.unregisterDisplayListener(displayListener);
            }
        } catch (Throwable ignored) {}
        super.onDestroy();
    }

    @SuppressWarnings("deprecation")
    private Display getCurrentDisplay() {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                Display d = getDisplay();
                if (d != null) return d;
            }
            WindowManager wm = getWindowManager();
            return wm != null ? wm.getDefaultDisplay() : null;
        } catch (Throwable ignored) {
            return null;
        }
    }

    /** Pick the highest refresh-rate Display.Mode (e.g. 90/120/144Hz) matching the current resolution. */
    private void requestHighRefreshRate() {
        try {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return;
            Window window = getWindow();
            Display display = getCurrentDisplay();
            if (window == null || display == null) return;

            Display.Mode current = display.getMode();
            Display.Mode[] modes = display.getSupportedModes();
            if (current == null || modes == null || modes.length == 0) return;

            Display.Mode best = current;
            int cw = current.getPhysicalWidth();
            int ch = current.getPhysicalHeight();
            float bestRate = current.getRefreshRate();

            for (Display.Mode m : modes) {
                if (m.getPhysicalWidth() == cw && m.getPhysicalHeight() == ch) {
                    float rate = m.getRefreshRate();
                    if (rate > bestRate + 0.1f) {
                        bestRate = rate;
                        best = m;
                    }
                }
            }

            // Cap preference only up to display's max native rate; prefer 120Hz+ when supported
            int modeId = best.getModeId();
            if (modeId == lastAppliedModeId && Math.abs(bestRate - lastAppliedRate) < 0.1f) return;

            WindowManager.LayoutParams lp = window.getAttributes();
            lp.preferredDisplayModeId = modeId;
            lp.preferredRefreshRate = bestRate;
            window.setAttributes(lp);
            lastAppliedModeId = modeId;
            lastAppliedRate = bestRate;
        } catch (Throwable ignored) {}
    }
}
`;
  fs.writeFileSync(mainActivityPath, mainJava, 'utf8');
}

// 5. Launcher + notification icons. Step 2 already copied the generated M2028
//    icon resources from widgets/android/res over the Capacitor template
//    (regenerate with: python widgets/android/tools/generate-icons.py).
//    Never copy the full-bleed icon-512.png into ic_launcher_foreground.png:
//    the adaptive icon draws its foreground on a 108dp canvas and launchers
//    mask it to 72dp, which cropped the AM glyph. The generated foreground is
//    the white glyph pre-scaled so it fits inside the round mask. There is no
//    runtime resize of PNG assets here, so just verify every required resource
//    landed and the notification icon names are wired up.
{
  const pngDims = (file) => {
    const b = fs.readFileSync(file);
    if (b.length < 24 || b.toString('ascii', 1, 4) !== 'PNG') throw new Error(`Not a PNG: ${file}`);
    return [b.readUInt32BE(16), b.readUInt32BE(20)];
  };
  const iconExpect = {
    'mipmap-mdpi': { legacy: 48, fg: 108, small: 24, large: 64 },
    'mipmap-hdpi': { legacy: 72, fg: 162, small: 36, large: 96 },
    'mipmap-xhdpi': { legacy: 96, fg: 216, small: 48, large: 128 },
    'mipmap-xxhdpi': { legacy: 144, fg: 324, small: 72, large: 192 },
    'mipmap-xxxhdpi': { legacy: 192, fg: 432, small: 96, large: 256 }
  };
  for (const [bucket, sizes] of Object.entries(iconExpect)) {
    const density = bucket.slice('mipmap-'.length);
    for (const [name, expected] of [
      [`${bucket}/ic_launcher.png`, [sizes.legacy, sizes.legacy]],
      [`${bucket}/ic_launcher_round.png`, [sizes.legacy, sizes.legacy]],
      [`${bucket}/ic_launcher_foreground.png`, [sizes.fg, sizes.fg]],
      [`drawable-${density}/ic_stat_m2028.png`, [sizes.small, sizes.small]],
      [`drawable-${density}/ic_notification_large.png`, [sizes.large, sizes.large]]
    ]) {
      const file = path.join(RES_DST, name);
      if (!fs.existsSync(file)) {
        throw new Error(`Missing M2028 icon resource: ${file}. Restore widgets/android/res (regenerate with widgets/android/tools/generate-icons.py).`);
      }
      const got = pngDims(file);
      if (got[0] !== expected[0] || got[1] !== expected[1]) {
        throw new Error(`Unexpected ${name} size ${got[0]}x${got[1]} (expected ${expected[0]}x${expected[1]}).`);
      }
    }
  }
  const adaptiveXml = (file) => {
    const xml = fs.readFileSync(file, 'utf8');
    for (const needle of ['@color/ic_launcher_background', '@mipmap/ic_launcher_foreground', '<monochrome']) {
      if (!xml.includes(needle)) throw new Error(`${file} is missing ${needle}`);
    }
  };
  adaptiveXml(path.join(RES_DST, 'mipmap-anydpi-v26', 'ic_launcher.xml'));
  adaptiveXml(path.join(RES_DST, 'mipmap-anydpi-v26', 'ic_launcher_round.xml'));
  const bgXml = fs.readFileSync(path.join(RES_DST, 'values', 'ic_launcher_background.xml'), 'utf8');
  if (!/name="ic_launcher_background">#000000</.test(bgXml)) {
    throw new Error('res/values/ic_launcher_background.xml must be #000000 for the adaptive icon.');
  }
  // Notification icons are looked up by name at runtime, so keep.xml protects
  // them from shrinkResources in the release build.
  const keepXml = fs.readFileSync(path.join(RES_DST, 'raw', 'keep.xml'), 'utf8');
  for (const icon of ['ic_stat_m2028', 'ic_notification_large']) {
    if (!keepXml.includes(icon)) throw new Error(`res/raw/keep.xml must keep @drawable/${icon}`);
  }
  const capConfigPath = path.join(APP_DIR, 'capacitor.config.json');
  const capConfig = JSON.parse(fs.readFileSync(capConfigPath, 'utf8'));
  const lnCfg = capConfig.plugins && capConfig.plugins.LocalNotifications;
  if (!lnCfg || lnCfg.smallIcon !== 'ic_stat_m2028') {
    throw new Error('capacitor.config.json must set plugins.LocalNotifications.smallIcon = "ic_stat_m2028".');
  }
  const syncedConfigPath = path.join(ANDROID_MAIN, 'assets', 'capacitor.config.json');
  if (fs.existsSync(syncedConfigPath)) {
    const synced = JSON.parse(fs.readFileSync(syncedConfigPath, 'utf8'));
    const syncedSmall = synced.plugins && synced.plugins.LocalNotifications && synced.plugins.LocalNotifications.smallIcon;
    if (syncedSmall !== 'ic_stat_m2028') {
      throw new Error('android/app/src/main/assets/capacitor.config.json is stale (missing LocalNotifications.smallIcon). Run "npx cap sync android" before wire:android.');
    }
  }
  // Verify widget row layouts and per-widget picker previews (XML + xhdpi PNG) landed.
  for (const row of ['m2028_widget_note_row.xml', 'm2028_widget_task_row.xml', 'm2028_widget_habit_row.xml']) {
    const rowPath = path.join(RES_DST, 'layout', row);
    if (!fs.existsSync(rowPath)) throw new Error(`Missing widget row layout: ${rowPath}`);
  }
  for (const kind of ['pomodoro', 'tasks', 'habits', 'dailycheck', 'notes']) {
    const previewLayout = path.join(RES_DST, 'layout', `m2028_widget_${kind}_preview.xml`);
    if (!fs.existsSync(previewLayout)) throw new Error(`Missing widget preview layout: ${previewLayout}`);
    const previewImg = path.join(RES_DST, 'drawable-xhdpi', `m2028_widget_${kind}_preview_img.png`);
    if (!fs.existsSync(previewImg)) throw new Error(`Missing widget preview PNG: ${previewImg}`);
    const [pw, ph] = pngDims(previewImg);
    if (pw < 100 || ph < 100) throw new Error(`Unexpected preview PNG size for ${kind}: ${pw}x${ph}`);
    const infoPath = path.join(RES_DST, 'xml', `m2028_widget_${kind}_info.xml`);
    const infoXml = fs.readFileSync(infoPath, 'utf8');
    if (!infoXml.includes(`android:previewLayout="@layout/m2028_widget_${kind}_preview"`)) {
      throw new Error(`${infoPath} must reference android:previewLayout="@layout/m2028_widget_${kind}_preview"`);
    }
    if (!infoXml.includes(`android:previewImage="@drawable/m2028_widget_${kind}_preview_img"`)) {
      throw new Error(`${infoPath} must reference android:previewImage="@drawable/m2028_widget_${kind}_preview_img"`);
    }
    if (!infoXml.includes('android:resizeMode="horizontal|vertical"')) {
      throw new Error(`${infoPath} must set android:resizeMode="horizontal|vertical"`);
    }
  }
  // Verify theme-synced launcher icon sets (light / pink / journal_light / journal_dark) landed.
  for (const variant of ['light', 'pink', 'journal_light', 'journal_dark']) {
    const anydpi = path.join(RES_DST, 'mipmap-anydpi-v26', `ic_launcher_${variant}.xml`);
    if (!fs.existsSync(anydpi)) throw new Error(`Missing adaptive icon XML: ${anydpi}`);
    const anydpiR = path.join(RES_DST, 'mipmap-anydpi-v26', `ic_launcher_${variant}_round.xml`);
    if (!fs.existsSync(anydpiR)) throw new Error(`Missing round adaptive icon XML: ${anydpiR}`);
    for (const [bucket, sizes] of Object.entries(iconExpect)) {
      const density = bucket.slice('mipmap-'.length);
      for (const [rel, expected] of [
        [`${bucket}/ic_launcher_${variant}.png`, [sizes.legacy, sizes.legacy]],
        [`${bucket}/ic_launcher_${variant}_round.png`, [sizes.legacy, sizes.legacy]],
        [`${bucket}/ic_launcher_${variant}_foreground.png`, [sizes.fg, sizes.fg]]
      ]) {
        const f = path.join(RES_DST, rel);
        if (!fs.existsSync(f)) throw new Error(`Missing theme icon: ${f}`);
        const got = pngDims(f);
        if (got[0] !== expected[0] || got[1] !== expected[1]) {
          throw new Error(`Unexpected ${rel} size ${got[0]}x${got[1]} (expected ${expected[0]}x${expected[1]})`);
        }
      }
      if (variant.startsWith('journal_')) {
        const bg = path.join(RES_DST, `drawable-${density}`, `ic_launcher_${variant}_background.png`);
        if (!fs.existsSync(bg)) throw new Error(`Missing journal grid background: ${bg}`);
        const got = pngDims(bg);
        if (got[0] !== sizes.fg || got[1] !== sizes.fg) {
          throw new Error(`Unexpected ${bg} size ${got[0]}x${got[1]} (expected ${sizes.fg}x${sizes.fg})`);
        }
      }
    }
  }
  const themeColors = path.join(RES_DST, 'values', 'ic_launcher_theme_colors.xml');
  if (!fs.existsSync(themeColors)) throw new Error(`Missing ${themeColors}`);
  // Verify static app shortcuts XML and vector icons landed.
  const shortcutsXml = path.join(RES_DST, 'xml', 'shortcuts.xml');
  if (!fs.existsSync(shortcutsXml)) throw new Error(`Missing app shortcuts XML: ${shortcutsXml}`);
  for (const scIc of ['ic_sc_add.xml', 'ic_sc_focus.xml', 'ic_sc_check.xml', 'ic_sc_body.xml', 'ic_sc_mic.xml']) {
    const f = path.join(RES_DST, 'drawable', scIc);
    if (!fs.existsSync(f)) throw new Error(`Missing shortcut icon: ${f}`);
  }
  for (const wgIc of ['m2028_ic_camera.xml', 'm2028_ic_mic.xml', 'm2028_ic_link.xml']) {
    const f = path.join(RES_DST, 'drawable', wgIc);
    if (!fs.existsSync(f)) throw new Error(`Missing widget quick-capture icon: ${f}`);
  }
}

// 6. R8 full mode + Baseline Profile (Jetpack ProfileInstaller / App Startup):
//    R8 shrinks/optimizes Java bytecode and resources in the release APK; the
//    baseline profile AOT-compiles the startup + widget code paths on device.
const APP_GRADLE = path.join(ANDROID_MAIN, '..', '..', 'build.gradle');
if (!fs.existsSync(APP_GRADLE)) {
  throw new Error(`Missing app/build.gradle at ${APP_GRADLE}`);
}
let appGradle = fs.readFileSync(APP_GRADLE, 'utf8');

// Monotonic versionCode / versionName so Android Package Installer always treats
// newer APKs as in-place upgrades (preserving all app data) instead of equal version 1.
{
  const rawVc = parseInt(process.env.M2028_VERSION_CODE || '', 10);
  const versionCode = Number.isFinite(rawVc) && rawVc >= 2 ? rawVc : 101;
  const versionName = (process.env.M2028_VERSION_NAME || '1.0.101').replace(/[^0-9A-Za-z._-]/g, '');
  if (/^\s*versionCode\s+\d+/m.test(appGradle)) {
    appGradle = appGradle.replace(/^(\s*versionCode\s+)\d+/m, `$1${versionCode}`);
  }
  if (/^\s*versionName\s+"[^"]*"/m.test(appGradle)) {
    appGradle = appGradle.replace(/^(\s*versionName\s+)"[^"]*"/m, `$1"${versionName}"`);
  }
}

// Persistent release signing. Without this, CI falls back to a fresh debug
// keystore on every runner, which changes the APK signature and forces Android
// to uninstall the old app (wiping WebView localStorage and the streak).
const signingPath = process.env.M2028_KEYSTORE_PATH;
const useReleaseSigning = !!(
  signingPath &&
  process.env.M2028_KEYSTORE_PASSWORD &&
  process.env.M2028_KEY_ALIAS &&
  process.env.M2028_KEY_PASSWORD
);
if (signingPath && !useReleaseSigning) {
  throw new Error('M2028_KEYSTORE_PATH is set but one of M2028_KEYSTORE_PASSWORD / M2028_KEY_ALIAS / M2028_KEY_PASSWORD is missing.');
}
if (useReleaseSigning) {
  const signingBlock = [
    '    signingConfigs {',
    '        release {',
    '            storeFile file(System.getenv("M2028_KEYSTORE_PATH"))',
    '            storePassword System.getenv("M2028_KEYSTORE_PASSWORD")',
    '            keyAlias System.getenv("M2028_KEY_ALIAS")',
    '            keyPassword System.getenv("M2028_KEY_PASSWORD")',
    '            storeType "PKCS12"',
    '        }',
    '    }',
    ''
  ].join('\n');
  if (/^    signingConfigs \{/m.test(appGradle)) {
    appGradle = appGradle.replace(/^    signingConfigs \{[\s\S]*?^    \}\r?\n/m, signingBlock);
  } else if (/^    buildTypes \{/m.test(appGradle)) {
    appGradle = appGradle.replace(/^    buildTypes \{/m, signingBlock + '    buildTypes {');
  } else {
    throw new Error('Could not find buildTypes block in app/build.gradle');
  }
}
const releaseBlock = [
  '        release {',
  '            minifyEnabled true',
  '            shrinkResources true',
  `            signingConfig signingConfigs.${useReleaseSigning ? 'release' : 'debug'}`,
  '            proguardFiles getDefaultProguardFile(\'proguard-android-optimize.txt\'), \'proguard-rules.pro\'',
  '        }'
].join('\n');
if (/    buildTypes \{[\s\S]*?\n    \}/.test(appGradle)) {
  appGradle = appGradle.replace(/(    buildTypes \{[\s\S]*?\n    \})/, function (block) {
    if (!/        release \{[\s\S]*?\n        \}/.test(block)) {
      throw new Error('Could not find release buildType block in app/build.gradle');
    }
    return block.replace(/        release \{[\s\S]*?\n        \}/, releaseBlock);
  });
} else {
  throw new Error('Could not find buildTypes block in app/build.gradle');
}
if (!appGradle.includes('androidx.profileinstaller:profileinstaller')) {
  if (!/(dependencies\s*\{\r?\n)/.test(appGradle)) {
    throw new Error('Could not find dependencies block in app/build.gradle');
  }
  appGradle = appGradle.replace(
    /(dependencies\s*\{\r?\n)/,
    '$1    implementation "androidx.profileinstaller:profileinstaller:1.4.1"\n'
  );
}
fs.writeFileSync(APP_GRADLE, appGradle, 'utf8');

const GRADLE_PROPS = path.join(APP_DIR, 'android', 'gradle.properties');
let gradleProps = fs.readFileSync(GRADLE_PROPS, 'utf8');
if (!gradleProps.includes('android.enableR8.fullMode')) {
  gradleProps = gradleProps.replace(/\s*$/, '\n') + 'android.enableR8.fullMode=true\n';
}
fs.writeFileSync(GRADLE_PROPS, gradleProps, 'utf8');

const PROGUARD_RULES = path.join(ANDROID_MAIN, '..', '..', 'proguard-rules.pro');
fs.writeFileSync(
  PROGUARD_RULES,
  `# M2028 R8 rules (R8 full mode is enabled in gradle.properties).
# Keep the app's own classes: MainActivity, the native widget provider/store and
# the Capacitor WidgetBridge plugin are instantiated via the manifest/reflection.
-keep class com.aviatcode.m2028.** { *; }

# Capacitor and Android WebView call @JavascriptInterface methods from JS.
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}
`,
  'utf8'
);

// Hand-authored Baseline + Startup Profile for cold start and widget updates.
// AGP 8 picks up src/main/baselineProfiles/*.txt, R8 rewrites the rules to match
// the obfuscated release code, and ProfileInstaller (which runs through Jetpack
// App Startup) installs the profile on device.
const BP_DIR = path.join(ANDROID_MAIN, 'baselineProfiles');
fs.mkdirSync(BP_DIR, { recursive: true });
fs.writeFileSync(
  path.join(BP_DIR, 'baseline-prof.txt'),
  `# M2028 cold start + home-screen widget hot path
Lcom/aviatcode/m2028/MainActivity;
Lcom/aviatcode/m2028/M2028WidgetProvider;
Lcom/aviatcode/m2028/M2028WidgetBaseProvider;
Lcom/aviatcode/m2028/M2028PomodoroWidgetProvider;
Lcom/aviatcode/m2028/M2028TasksWidgetProvider;
Lcom/aviatcode/m2028/M2028HabitsWidgetProvider;
Lcom/aviatcode/m2028/M2028DailyCheckWidgetProvider;
Lcom/aviatcode/m2028/M2028NotesWidgetProvider;
Lcom/aviatcode/m2028/M2028WidgetRenderer;
Lcom/aviatcode/m2028/M2028WidgetService;
Lcom/aviatcode/m2028/M2028WidgetFactory;
Lcom/aviatcode/m2028/M2028PomoNotifier;
Lcom/aviatcode/m2028/M2028SubjectPickerActivity;
Lcom/aviatcode/m2028/M2028QuickNoteActivity;
Lcom/aviatcode/m2028/M2028WidgetArt;
Lcom/aviatcode/m2028/M2028WidgetStore;
Lcom/aviatcode/m2028/M2028WidgetBridgePlugin;
Lcom/aviatcode/m2028/M2028IconPlugin;
Lcom/aviatcode/m2028/ShareInboxPlugin;
Lcom/aviatcode/m2028/ShareReceiverActivity;
HSPLcom/aviatcode/m2028/MainActivity;->onCreate(Landroid/os/Bundle;)V
HSPLcom/aviatcode/m2028/MainActivity;->onResume()V
HSPLcom/aviatcode/m2028/MainActivity;->requestHighRefreshRate()V
HSPLcom/aviatcode/m2028/M2028WidgetProvider;->onUpdate(Landroid/content/Context;Landroid/appwidget/AppWidgetManager;[I)V
HSPLcom/aviatcode/m2028/M2028WidgetProvider;->onReceive(Landroid/content/Context;Landroid/content/Intent;)V
HSPLcom/aviatcode/m2028/M2028WidgetProvider;->updateOne(Landroid/content/Context;Landroid/appwidget/AppWidgetManager;ILorg/json/JSONObject;Landroid/os/Bundle;)V
HSPLcom/aviatcode/m2028/M2028WidgetProvider;->refreshAll(Landroid/content/Context;Lorg/json/JSONObject;)V
HSPLcom/aviatcode/m2028/M2028WidgetBaseProvider;->onUpdate(Landroid/content/Context;Landroid/appwidget/AppWidgetManager;[I)V
HSPLcom/aviatcode/m2028/M2028WidgetBaseProvider;->onReceive(Landroid/content/Context;Landroid/content/Intent;)V
HSPLcom/aviatcode/m2028/M2028WidgetRenderer;->update(Landroid/content/Context;Landroid/appwidget/AppWidgetManager;ILjava/lang/String;ILorg/json/JSONObject;Landroid/os/Bundle;)V
HSPLcom/aviatcode/m2028/M2028WidgetService;->onGetViewFactory(Landroid/content/Intent;)Landroid/widget/RemoteViewsService$RemoteViewsFactory;
HSPLcom/aviatcode/m2028/M2028WidgetFactory;->onDataSetChanged()V
HSPLcom/aviatcode/m2028/M2028WidgetFactory;->getViewAt(I)Landroid/widget/RemoteViews;
HSPLcom/aviatcode/m2028/M2028PomoNotifier;->sync(Landroid/content/Context;Lorg/json/JSONObject;)V
HSPLcom/aviatcode/m2028/M2028WidgetArt;->palette(Lorg/json/JSONObject;)Lcom/aviatcode/m2028/M2028WidgetArt$Palette;
HSPLcom/aviatcode/m2028/M2028WidgetArt;->renderBackground(Ljava/lang/String;Lcom/aviatcode/m2028/M2028WidgetArt$Palette;II)Landroid/graphics/Bitmap;
HSPLcom/aviatcode/m2028/M2028PomodoroWidgetProvider;->refreshAll(Landroid/content/Context;Lorg/json/JSONObject;)V
HSPLcom/aviatcode/m2028/M2028WidgetStore;->getSnapshot(Landroid/content/Context;)Lorg/json/JSONObject;
HSPLcom/aviatcode/m2028/M2028WidgetStore;->saveSnapshot(Landroid/content/Context;Lorg/json/JSONObject;)V
HSPLcom/aviatcode/m2028/M2028WidgetStore;->pullSnapshotFromSupabaseAsync(Landroid/content/Context;Ljava/lang/Runnable;)V
HSPLcom/aviatcode/m2028/M2028WidgetStore;->dayObj(Lorg/json/JSONObject;Ljava/lang/String;)Lorg/json/JSONObject;
HSPLcom/aviatcode/m2028/M2028WidgetBridgePlugin;->updateSnapshot(Lcom/getcapacitor/PluginCall;)V
HSPLcom/aviatcode/m2028/M2028WidgetBridgePlugin;->drainPendingActions(Lcom/getcapacitor/PluginCall;)V
HSPLcom/aviatcode/m2028/M2028WidgetBridgePlugin;->load()V
HSPLcom/aviatcode/m2028/M2028IconPlugin;->setIcon(Lcom/getcapacitor/PluginCall;)V
HSPLcom/aviatcode/m2028/ShareInboxPlugin;->drain(Lcom/getcapacitor/PluginCall;)V
HSPLcom/aviatcode/m2028/ShareInboxPlugin;->ack(Lcom/getcapacitor/PluginCall;)V
HSPLcom/aviatcode/m2028/ShareInboxPlugin;->saveAndShareFile(Lcom/getcapacitor/PluginCall;)V
HSPLcom/aviatcode/m2028/ShareInboxPlugin;->beginExport(Lcom/getcapacitor/PluginCall;)V
HSPLcom/aviatcode/m2028/ShareInboxPlugin;->appendExportChunk(Lcom/getcapacitor/PluginCall;)V
HSPLcom/aviatcode/m2028/ShareInboxPlugin;->finishExport(Lcom/getcapacitor/PluginCall;)V
Lcom/getcapacitor/BridgeActivity;
Lcom/getcapacitor/Bridge;
Lcom/getcapacitor/MessageHandler;
Lcom/getcapacitor/WebViewLocalServer;
HSPLcom/getcapacitor/BridgeActivity;->onCreate(Landroid/os/Bundle;)V
HSPLcom/getcapacitor/BridgeActivity;->onResume()V
HSPLcom/getcapacitor/BridgeActivity;->load()V
`,
  'utf8'
);

console.log('Wired M2028 native Android AppWidget, WidgetBridgePlugin, launcher/notification icons, AndroidManifest.xml, MainActivity.java, R8 full mode and Baseline Profile.');
