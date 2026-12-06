#!/usr/bin/env bash
# M2028 extension installer / updater for macOS and Linux.
# Usage: curl -fsSL https://aviatcode.github.io/M2028/install.sh | bash -s -- brave|chrome|edge
# (Windows PowerShell users: this is a Bash script and will not run in PowerShell.
#  Use install.ps1 instead — see README.md.)
#
# Optional flags (any position, e.g. "brave --schedule"):
#   --schedule     Set up a background job that checks for a new version at login, whenever the
#                  network changes (macOS) and every 5 minutes, and installs it. The extension
#                  (v2.9.1 or newer) notices the new files and reloads itself, so no clicks are
#                  needed. Uses launchd on macOS, cron on Linux. No root/sudo needed.
#   --unschedule   Remove that background job.
#   --quiet        Print less and skip copying the folder path to the clipboard (used by the scheduled run itself).
#
# This installer NEVER opens a browser, Finder or file-manager window. When it finishes it copies the
# install folder path to your clipboard, so the one-time "Load unpacked" step is just: paste.
set -e
BASE="https://aviatcode.github.io/M2028"
DIR="$HOME/M2028-Extension"
TMP="$DIR.new"
BAK="$DIR.bak"
SCHEDULE=0; UNSCHEDULE=0; QUIET=0; BROWSER=""
for arg in "$@"; do
  case "$arg" in
    --schedule) SCHEDULE=1 ;;
    --unschedule) UNSCHEDULE=1 ;;
    --quiet) QUIET=1 ;;
    *) [ -z "$BROWSER" ] && BROWSER="$arg" ;;
  esac
done
BROWSER="$(printf '%s' "${BROWSER:-brave}" | tr '[:upper:]' '[:lower:]')"
case "$BROWSER" in
  brave|chrome|edge) ;;
  *) echo "Unknown browser '$BROWSER' — expected brave, chrome, or edge. Defaulting to brave."; BROWSER="brave" ;;
esac

CRON_TAG="# m2028-autoupdate"
PLIST="$HOME/Library/LaunchAgents/com.m2028.autoupdate.plist"
if [ "$UNSCHEDULE" = 1 ]; then
  if [ "$(uname)" = "Darwin" ]; then
    launchctl bootout "gui/$(id -u)/com.m2028.autoupdate" 2>/dev/null || launchctl unload "$PLIST" 2>/dev/null || true
    rm -f "$PLIST"
  else
    (crontab -l 2>/dev/null | grep -v "$CRON_TAG") | crontab - 2>/dev/null || true
  fi
  echo "Removed the background auto-update job (if it existed). Manual updates are back to how they were."
  exit 0
fi
CURL=(curl -fsSL --connect-timeout 15 --max-time 180)
REQ=(manifest.json background.js content.js detect.js wallpaper-bridge.js popup.html popup.js block-ui.js blocked.html blocked.js options.html options.js favicon-32.png icon-192.png)
OPT=(video-watch.js popup.css options.css leaf-icons.css stickers.js offscreen.html offscreen.js index.html pom-duo.webp sussurus1.mp3 icon-512.png apple-touch-icon.png favicon.ico)
STAMP="$(date +%s)"

fail() { echo "ERROR: $1"; rm -rf "$TMP"; exit 1; }

# Pull just the "version" field out of a manifest.json precisely — not by stripping
# every non-digit from the file, which would also grab the "3" in manifest_version
# or any digits in the app name if the JSON is ever minified onto one line.
# (No python here: on a Mac without developer tools, calling python3 pops up an install dialog.)
manifest_version() {
  grep -o '"version"[[:space:]]*:[[:space:]]*"[0-9][0-9.]*"' "$1" 2>/dev/null | head -1 | sed -E 's/.*"([0-9][0-9.]*)"$/\1/'
}
manifest_name() {
  grep -o '"version_name"[[:space:]]*:[[:space:]]*"[^"]*"' "$1" 2>/dev/null | head -1 | sed -E 's/.*:[[:space:]]*"([^"]*)"$/\1/'
}

# The background run: compare the version and build stamp, and stop unless they differ from the installed copy.
# The network is often not ready yet right after waking or joining Wi-Fi, so try for about a minute.
if [ "$QUIET" = 1 ] && [ "$SCHEDULE" = 0 ] && [ -f "$DIR/manifest.json" ]; then
  REMOTE=""; REMOTE_NAME=""
  for try in 1 2 3 4 5 6; do
    REMOTE_MAN="$("${CURL[@]}" "$BASE/manifest.json?t=$STAMP" 2>/dev/null || true)"
    REMOTE="$(printf '%s' "$REMOTE_MAN" | grep -o '"version"[[:space:]]*:[[:space:]]*"[0-9][0-9.]*"' | head -1 | sed -E 's/.*"([0-9][0-9.]*)"$/\1/' || true)"
    REMOTE_NAME="$(printf '%s' "$REMOTE_MAN" | grep -o '"version_name"[[:space:]]*:[[:space:]]*"[^"]*"' | head -1 | sed -E 's/.*:[[:space:]]*"([^"]*)"$/\1/' || true)"
    [ -n "$REMOTE" ] && break
    [ "$try" = 6 ] || sleep 10
  done
  [ -n "$REMOTE" ] || exit 0
  [ "$REMOTE" = "$(manifest_version "$DIR/manifest.json" || true)" ] && [ "$REMOTE_NAME" = "$(manifest_name "$DIR/manifest.json" || true)" ] && exit 0
fi

rm -rf "$TMP"; mkdir -p "$TMP"
echo "Downloading the latest M2028 extension files to a staging folder..."
for f in "${REQ[@]}"; do
  "${CURL[@]}" "$BASE/$f?t=$STAMP" -o "$TMP/$f" || fail "could not download $f"
  # Catch empty/truncated downloads (e.g. a 200 response with no body or an error page).
  [ -s "$TMP/$f" ] || fail "downloaded $f but it was empty — the file may have moved or the host returned an error page"
done
for f in "${OPT[@]}"; do
  # Skip a file only when the site does not have it (404). A dropped connection must not delete it from the install.
  CODE="$(curl -sSL --connect-timeout 15 --max-time 180 -w '%{http_code}' "$BASE/$f?t=$STAMP" -o "$TMP/$f" 2>/dev/null)" || fail "connection lost while downloading $f"
  case "$CODE" in
    200) [ -s "$TMP/$f" ] || rm -f "$TMP/$f" ;;
    404) rm -f "$TMP/$f" ;;
    *) fail "could not download $f (HTTP $CODE)" ;;
  esac
done

# Validate the manifest before it goes anywhere near the real install.
if command -v plutil >/dev/null 2>&1; then
  plutil -convert json -o /dev/null "$TMP/manifest.json" || fail "manifest.json is not valid JSON"
  grep -q '"manifest_version"' "$TMP/manifest.json" || fail "downloaded manifest.json has no manifest_version field"
elif command -v python3 >/dev/null 2>&1; then
  python3 -c "
import json, sys
try:
    m = json.load(open('$TMP/manifest.json'))
except Exception as e:
    sys.exit('manifest.json is not valid JSON: %s' % e)
for k in ('manifest_version', 'version', 'name'):
    if not m.get(k):
        sys.exit('manifest.json is missing required field: %s' % k)
" || fail "manifest.json failed validation"
else
  grep -q '"manifest_version"' "$TMP/manifest.json" || fail "downloaded manifest.json has no manifest_version field"
fi
VER="$(manifest_version "$TMP/manifest.json")"
[ -n "$VER" ] || fail "could not read a version from the downloaded manifest.json"

EXISTED=0
[ -f "$DIR/manifest.json" ] && EXISTED=1
PREV_VER=""
[ "$EXISTED" = 1 ] && PREV_VER="$(manifest_version "$DIR/manifest.json")"

# Stage the swap with a backup so a failure mid-copy can be rolled back.
rm -rf "$BAK"
if [ "$EXISTED" = 1 ]; then mv "$DIR" "$BAK"; fi
if mkdir -p "$DIR" && cp -R "$TMP"/. "$DIR"/; then
  # The folder is rebuilt from the download, which does not contain install.sh itself. Keep the copy the
  # scheduled job runs, otherwise the daily update would silently stop after its first run.
  if [ -f "$BAK/install.sh" ]; then
    cp -f "$BAK/install.sh" "$DIR/install.sh"
    # ...and bring that copy up to date too, so fixes to the installer reach this computer
    if "${CURL[@]}" "$BASE/install.sh?t=$STAMP" -o "$DIR/install.sh.new" 2>/dev/null && bash -n "$DIR/install.sh.new" 2>/dev/null; then
      mv -f "$DIR/install.sh.new" "$DIR/install.sh"
    fi
    rm -f "$DIR/install.sh.new"
    chmod +x "$DIR/install.sh"
  fi
  rm -rf "$BAK" "$TMP"
else
  echo "ERROR: install step failed — restoring previous version."
  rm -rf "$DIR"
  [ "$EXISTED" = 1 ] && mv "$BAK" "$DIR"
  rm -rf "$TMP"
  exit 1
fi

if [ "$EXISTED" = 1 ]; then
  echo "Updated M2028 from v${PREV_VER:-unknown} to v$VER in $DIR."
  echo "Extension v2.9.1 or newer reloads itself within about a minute. Coming from an older version, click the reload arrow on the M2028 card once."
else
  echo "Installed v$VER in $DIR."
  echo "This does NOT load it into the browser automatically. Turn on Developer mode, click 'Load unpacked', and choose that folder."
fi

# Optional: schedule this installer to run in the background, so new versions arrive by themselves.
if [ "$SCHEDULE" = 1 ]; then
  SELF="$DIR/install.sh"
  if "${CURL[@]}" "$BASE/install.sh?t=$STAMP" -o "$SELF.new" && mv -f "$SELF.new" "$SELF" && chmod +x "$SELF"; then
    if [ "$(uname)" = "Darwin" ]; then
      mkdir -p "$HOME/Library/LaunchAgents"
      cat > "$PLIST" << PLIST_EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>com.m2028.autoupdate</string>
  <key>ProgramArguments</key>
  <array><string>/bin/bash</string><string>$SELF</string><string>$BROWSER</string><string>--quiet</string></array>
  <key>RunAtLoad</key><true/>
  <key>StartInterval</key><integer>300</integer>
  <key>WatchPaths</key>
  <array><string>/private/var/run/resolv.conf</string></array>
</dict></plist>
PLIST_EOF
      launchctl bootout "gui/$(id -u)/com.m2028.autoupdate" 2>/dev/null || launchctl unload "$PLIST" 2>/dev/null || true
      launchctl bootstrap "gui/$(id -u)" "$PLIST" 2>/dev/null || launchctl load "$PLIST" 2>/dev/null || true
      echo "Automatic updates are on: checked at login, when the network changes and every 5 minutes."
    elif command -v crontab >/dev/null 2>&1; then
      # "|| true": grep -v exits 1 when the crontab is empty, and under set -e that would abort before the new line is written
      (crontab -l 2>/dev/null | grep -v "$CRON_TAG" || true; echo "*/5 * * * * \"$SELF\" $BROWSER --quiet $CRON_TAG") | crontab -
      echo "Automatic updates are on: checked every 5 minutes via cron. Run with --unschedule to turn this off."
    else
      echo "No cron on this system, so --schedule can't set up a background job here. The install itself still succeeded — update manually by re-running this installer."
    fi
  else
    echo "Could not set up the scheduled job. The install itself still succeeded — you can keep updating manually, or try --schedule again."
  fi
fi

[ "$QUIET" = 1 ] && exit 0

# No windows are opened. Put the folder path on the clipboard so "Load unpacked" is just paste.
COPIED=0
if command -v pbcopy >/dev/null 2>&1; then printf '%s' "$DIR" | pbcopy && COPIED=1
elif command -v wl-copy >/dev/null 2>&1; then printf '%s' "$DIR" | wl-copy && COPIED=1
elif command -v xclip >/dev/null 2>&1; then printf '%s' "$DIR" | xclip -selection clipboard && COPIED=1
elif command -v xsel >/dev/null 2>&1; then printf '%s' "$DIR" | xsel --clipboard --input && COPIED=1
fi
case "$BROWSER" in brave) URL="brave://extensions" ;; edge) URL="edge://extensions" ;; *) URL="chrome://extensions" ;; esac
if [ "$(uname)" = "Darwin" ]; then PASTE="press Cmd+Shift+G, then Cmd+V"; else PASTE="press Ctrl+L, then Ctrl+V"; fi
echo ""
echo "Folder: $DIR$([ "$COPIED" = 1 ] && echo '   (path copied to your clipboard)')"
if [ "$EXISTED" != 1 ]; then
  echo "Next (first time only): open $URL, switch on Developer mode, click Load unpacked, $PASTE, press Enter, then select the folder."
fi
