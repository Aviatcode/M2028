# M2028 Home-Screen Widgets (Android & iOS)

Pure websites/PWAs **cannot** install native Android `AppWidget`s or iOS `WidgetKit` widgets directly from the browser. This folder + `widget-bridge.js` provides a complete, honest two-tier solution matching the repo's existing Capacitor native scaffolds (`ShareInboxPlugin.java`, `ShareViewController.swift`).

## Options at a Glance

| Option | Platform | Requires build/store? | Works from Home Screen? |
|---|---|---|---|
| **PWA Icon Shortcuts** (`app.webmanifest`) | Android & Desktop | **No** (live now) | Long-press app icon → Add task, Focus, Exercise, Body |
| **Scriptable Widget** (`widgets/ios-scriptable/M2028-Widget.js`) | iPhone & iPad | **No** (free Scriptable app) | Live streak, Daily Check, habits, tasks & Pomodoro with one-tap action links (+ optional Shortcuts background toggle) |
| **KWGT / HTTP Shortcuts** | Android | **No** | Custom widget box firing M2028 `?action=...` deep links |
| **Native Android AppWidget** (`widgets/android/`) | Android | Yes (Capacitor + Android SDK) | **True in-place buttons** (Daily Check, habits, task, Pomodoro) without opening the app |
| **Native iOS WidgetKit** (`widgets/ios-widgetkit/`) | iPhone & iPad | Yes (Capacitor + macOS Xcode) | **True iOS 17+ in-place buttons** via `AppIntents` without opening the app |

---

## 1. Shared Action Deep Links (already live in `widget-bridge.js`)

Any widget, shortcut, or launcher can trigger these URLs on `https://aviatcode.github.io/M2028/index.html`:

- `?action=add-task` — opens Quick Add Task modal
- `?action=toggle-daily&k=ex` (or `workout` / `food`) — toggles Daily Check item
- `?action=toggle-habit&id=<habitId>` — toggles today's habit (e.g. `hindu`, `ai`, `ncert`, `rev`, `workout`)
- `?action=toggle-task&id=<taskId>` — toggles task done/undone
- `?action=pomo-start` / `pomo-pause` / `pomo-toggle` / `pomo-stop` — controls the Pomodoro timer
- `?action=open&tab=body` (or `dash`, `pomo`, `sched`, `wall`, `upsc`, `ai`, `road`, `block`, `period`, `notes`, `money`, `draw`)

Processed query params are stripped with `history.replaceState` so refreshing the app never double-toggles.

Open **Profile → Settings → Home Screen Widgets** inside M2028: it **auto-detects your device, OS version, browser, install state, and sign-in mode first**, then displays the exact numbered steps for that device (plus a manual switcher to preview iPhone/iPad or Android steps from a laptop) and a live interactive preview.

---

## 2. iPhone & iPad — Ready Right Now (Scriptable)

1. Install **Scriptable** from the App Store (free).
2. Open M2028 → **Profile → Settings → Home Screen Widgets → Copy Scriptable code** (or copy `widgets/ios-scriptable/M2028-Widget.js`).
3. Create a new script in Scriptable named **`M2028`**, paste the script, and tap **Run** once.
4. Sign in with your M2028 email & password (stored locally in **iOS Keychain** — never hardcoded in the script), or pick **Skip (quick-link mode)**.
5. Long-press your Home Screen → **+** → **Scriptable** (Small, Medium, or Large) → long-press the widget → **Edit Widget** → set Script to **`M2028`**.

### Optional: iOS Shortcuts silent toggle (no app open)
Create an iOS Shortcut calling **Run Script → M2028** with **Texts** input:
- `toggle-daily:ex`, `toggle-daily:workout`, or `toggle-daily:food`
- `toggle-habit:<habitId>`
- `toggle-task:<taskId>`

---

## 3. Android — Ready Right Now (No Build)

- **PWA Icon Shortcuts:** Install M2028 in Chrome (`⋮ → Install app`). Long-press the home-screen icon for **Add task**, **Focus**, **Exercise**, and **Body**.
- **Custom widget box:** In **KWGT** or **HTTP Shortcuts**, bind tap actions to the `?action=...` URLs listed in section 1 (also copyable from **Settings → Home Screen Widgets**).

---

## 4. True Native Interactive Widgets (Capacitor Shell)

### Android (`widgets/android/`)
**Five native, theme-aware, interactive home-screen widgets** (2×2 unless noted) that follow the active M2028 app theme (**White / Girl / Black / Journal**) using generated bitmap art:

| Widget | Provider class | Layout | What you can do in place |
|---|---|---|---|
| **M2028 Pomodoro Clock** | `M2028PomodoroWidgetProvider` | `m2028_widget_pomodoro.xml` | Live countdown ring, native subject picker dialog (`M2028SubjectPickerActivity`), live countdown notification (`M2028PomoNotifier`) with Pause/Resume/Subject/End actions, Start/Pause/Resume & End session |
| **M2028 Daily Tasks** | `M2028TasksWidgetProvider` | `m2028_widget_tasks.xml` | Scrollable pending tasks (`ListView`, up to 50) with done toggle, delete `×`, due-date link and quick add |
| **M2028 Daily Habits** | `M2028HabitsWidgetProvider` | `m2028_widget_habits.xml` | Scrollable daily habits (`ListView`, up to 40) with streak badges, progress bar and one-tap check-offs; “Show all” opens the app |
| **M2028 Daily Check** | `M2028DailyCheckWidgetProvider` | `m2028_widget_dailycheck.xml` | Tap Exercise / Workout / Food clean to toggle, progress bar |
| **M2028 Notes** (4×2, resizes freely) | `M2028NotesWidgetProvider` | `m2028_widget_notes.xml` | Google Keep-style layout: `Take a note...` bar, scrollable rounded note cards (`ListView`, up to 60), `+ Add note` footer |

All 5 widgets resize horizontally and vertically (`minResizeWidth="56dp"`, `minResizeHeight="56dp"`, no max cap) and ship dedicated static picker previews (`m2028_widget_<kind>_preview.xml` for Android 12+ and `res/drawable-xhdpi/m2028_widget_<kind>_preview_img.png` for older launchers). The scrollable widgets share `M2028WidgetService` + `M2028WidgetFactory` (`m2028_widget_{note,task,habit}_row.xml`). The legacy combined **M2028 Tracker** widget (`M2028WidgetProvider`) is still shipped alongside them.

1. Copy **all** Java files in `widgets/android/` (store, base provider, renderer, service, factory, art, legacy provider, the 5 widget providers, and `M2028WidgetBridgePlugin.java`) into your Capacitor `android/app/src/main/java/<your-package>/` folder (update `package com.example.m2028;`). `mobile-app/scripts/wire-android.mjs` does this automatically for the M2028 Capacitor shell.
2. Copy `widgets/android/res/layout/*.xml`, `res/xml/*.xml`, `res/values/m2028_widget_strings.xml`, `res/drawable/*.xml`, and `res/drawable-xhdpi/m2028_widget_*_preview_img.png` into `android/app/src/main/res/`.
3. Merge `AndroidManifest-widget-snippet.xml` into `android/app/src/main/AndroidManifest.xml` (all 6 `<receiver>` entries + the `.M2028WidgetService` `<service>` bound with `BIND_REMOTEVIEWS`).
4. Register the plugin in `MainActivity.java`:
   ```java
   registerPlugin(M2028WidgetBridgePlugin.class);
   ```
5. `widget-bridge.js` automatically detects `Capacitor.Plugins.WidgetBridge`, pushes live snapshots (theme, habits, tasks, notes, Pomodoro + subject list, Daily Check), syncs auth config, and drains queued offline taps whenever the app opens or resumes. Widget app launches carry `m2028_action` (and `m2028_action_id` when relevant) so the app opens the right tab/sheet; `pomo-toggle`, `pomo-end`, `pomo-subject`, `toggle-*`, `delete-task`, `add-task`, `habits-toggle`, `open-*` are handled directly in place or queued offline and replayed once. To remove a placed widget from the Android home screen, long-press it and drag to **Remove**.

#### App icon and notification icon
- `widgets/android/res/mipmap-anydpi-v26/ic_launcher*.xml` defines the adaptive icon as a black background plus the white **AM** glyph foreground, scaled down so the launcher's 72dp mask never clips it (the legacy square icon uses the literal 5% reduction; the round/adaptive layers use 0.92× so every glyph pixel stays inside a circular mask). The foreground is also declared as `<monochrome>` for Android 13+ themed icons.
- `widgets/android/res/mipmap-<dpi>/` holds the adaptive foreground and legacy square/round launcher PNGs.
- `widgets/android/res/drawable-<dpi>/ic_stat_m2028.png` is the white-on-transparent **AM** notification small icon (status bar + notification header) and `ic_notification_large.png` is the full-colour black/AM tile shown in the notification body. `res/raw/keep.xml` keeps both drawables when `shrinkResources` is enabled (they are resolved by name at runtime), and `mobile-app/capacitor.config.json` sets `plugins.LocalNotifications.smallIcon = "ic_stat_m2028"` as the fallback default. `push.js` also attaches both icons to every native scheduled/immediate notification.
- Regenerate all of these icons from the root `icon-512.png` with Pillow: `python widgets/android/tools/generate-icons.py` (outputs are committed, so the CI build needs no Python/Pillow).
- `mobile-app/scripts/wire-android.mjs` copies `widgets/android/res/` over the Capacitor template and verifies every icon PNG's dimensions, the adaptive XMLs, `keep.xml`, and the synced Capacitor config, so a missing/mis-sized icon fails the build instead of silently shipping the generic Android icon.

### iOS (`widgets/ios-widgetkit/`)
1. In Xcode (macOS required), add a **Widget Extension** target (iOS 17+ for interactive `Button(intent:)` toggles).
2. Enable the **App Groups** capability on **both** the main app and widget targets using the same ID as `ShareViewController.swift` (default `group.com.example.m2028`).
3. Add `M2028WidgetStore.swift`, `M2028WidgetIntents.swift`, and `M2028Widget.swift` to the **Widget Extension** target (and include `M2028WidgetStore.swift` in the main app target too).
4. Add `WidgetBridgePlugin.swift` and `WidgetBridgePlugin.m` to the **main app** target.
5. Note: `M2028WidgetIntents.swift` queues offline taps in App Group `UserDefaults` so `widget-bridge.js` reconciles them cleanly when M2028 opens, and optionally PATCHes `dailyCheck` directly to Supabase REST when signed in.

---

## Verification Status

- **Native Android AppWidget** (`widgets/android/` + `mobile-app/`) supports **both Android phones and Android tablets** (portrait & landscape, split-screen/freeform `resizeableActivity="true"`, `<supports-screens>` large/xlarge). Resizing the widget taller on a tablet automatically expands it from **2 habits + 1 task** up to **5 habits + 3 tasks**.
- **Runtime-tested:** `widget-bridge.js` deep-link actions, URL param cleanup, `window.M2028Widget.getSnapshot()`, device detection across phones/tablets/desktop, live preview & setup modal UI, `app.webmanifest` JSON, `sw.js` `v63`, and `M2028-Widget.js` JS syntax check.
- **Android APK compiled in CI** via `.github/workflows/android-apk.yml` (Capacitor `8.7.1`, `com.aviatcode.m2028`). Native iOS `.swift` (`widgets/ios-widgetkit/`) requires macOS/Xcode and has not been compiled here.
