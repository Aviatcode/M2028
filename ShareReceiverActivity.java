package com.aviatcode.m2028;

import android.app.Activity;
import android.content.ClipData;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.os.Bundle;
import android.provider.OpenableColumns;
import android.webkit.MimeTypeMap;
import android.widget.Toast;
import org.json.JSONObject;
import java.io.*;
import java.util.UUID;

/** Receives Share-sheet content (text, links, photos, videos, audio, files), writes to private inbox, mirrors into widget, finishes. Never starts MainActivity. */
public class ShareReceiverActivity extends Activity {
    static final long MAX = 150_000_000L; // 150 MB local device-only limit

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        int saved = 0, rejected = 0;
        JSONObject lastSnap = null;
        try {
            Intent in = getIntent();
            File dir = new File(getFilesDir(), "share_inbox");
            if (!dir.exists()) dir.mkdirs();
            String text = in.getStringExtra(Intent.EXTRA_TEXT);
            String title = in.getStringExtra(Intent.EXTRA_SUBJECT);
            String intentType = in.getType();
            java.util.List<Uri> uris = new java.util.ArrayList<>();
            ClipData cd = in.getClipData();
            if (cd != null) {
                for (int i = 0; i < cd.getItemCount(); i++) {
                    Uri u = cd.getItemAt(i).getUri();
                    if (u != null) uris.add(u);
                }
            }
            if (uris.isEmpty()) {
                @SuppressWarnings("deprecation")
                Uri u = in.getParcelableExtra(Intent.EXTRA_STREAM);
                if (u != null) uris.add(u);
            }
            if (uris.isEmpty()) {
                if (text != null && !text.trim().isEmpty()) {
                    String noteId = "sh_" + System.currentTimeMillis() + "_" + UUID.randomUUID().toString().substring(0, 6);
                    String cleanText = text.trim();
                    String url = extractUrl(cleanText);
                    String body = (!url.isEmpty() && cleanText.equals(url)) ? "" : cleanText;
                    write(dir, noteId, title, text, null, null, null);
                    lastSnap = M2028WidgetStore.addQuickNote(this, noteId, title, body, url, false);
                    saved++;
                }
            } else {
                for (Uri u : uris) {
                    String name = "shared";
                    long size = -1;
                    try (Cursor c = getContentResolver().query(u, null, null, null, null)) {
                        if (c != null && c.moveToFirst()) {
                            int n = c.getColumnIndex(OpenableColumns.DISPLAY_NAME);
                            int s = c.getColumnIndex(OpenableColumns.SIZE);
                            if (n >= 0 && !c.isNull(n)) {
                                String dn = c.getString(n);
                                if (dn != null && !dn.trim().isEmpty()) name = dn.trim();
                            }
                            if (s >= 0 && !c.isNull(s)) size = c.getLong(s);
                        }
                    } catch (Exception ignored) {}

                    String mime = resolveMime(u, name, intentType);
                    name = ensureExtension(name, mime);
                    if (size > MAX) { rejected++; continue; }

                    String id = UUID.randomUUID().toString();
                    File f = new File(dir, id + ".bin");
                    try (InputStream is = getContentResolver().openInputStream(u);
                         OutputStream os = new FileOutputStream(f)) {
                        if (is == null) continue;
                        byte[] buf = new byte[65536];
                        long tot = 0;
                        int r;
                        while ((r = is.read(buf)) > 0) {
                            tot += r;
                            if (tot > MAX) break;
                            os.write(buf, 0, r);
                        }
                        if (tot > MAX) { f.delete(); rejected++; continue; }
                    }
                    String noteId = "sh_" + id.substring(0, 12);
                    write(dir, noteId, title, text, name, mime, id);
                    String dispTitle = (title != null && !title.trim().isEmpty()) ? title.trim() : name;
                    String dispBody = (text != null && !text.trim().isEmpty()) ? text.trim() : name;
                    lastSnap = M2028WidgetStore.addQuickNote(this, noteId, dispTitle, dispBody, extractUrl(text), false);
                    saved++;
                }
            }
            if (lastSnap != null) M2028WidgetProvider.refreshAll(this, lastSnap);
        } catch (Exception e) { /* fall through to toast */ }
        Toast.makeText(
            this,
            saved > 0
                ? "Saved to Notes" + (rejected > 0 ? " (" + rejected + " too large)" : "")
                : rejected > 0 ? "File too large (150 MB max)" : "Could not save",
            Toast.LENGTH_SHORT
        ).show();
        finish(); // main app is never opened
    }

    private static String extractUrl(String text) {
        if (text == null || text.isEmpty()) return "";
        java.util.regex.Matcher m = java.util.regex.Pattern.compile("https?://[^\\s<>\"']+").matcher(text);
        return m.find() ? m.group(0) : "";
    }

    private String resolveMime(Uri u, String name, String intentType) {
        String mime = null;
        try { mime = getContentResolver().getType(u); } catch (Exception ignored) {}
        if (isGenericMime(mime) && intentType != null && !intentType.contains("*") && !isGenericMime(intentType)) {
            mime = intentType;
        }
        if (isGenericMime(mime) && name != null) {
            int dot = name.lastIndexOf('.');
            if (dot >= 0 && dot < name.length() - 1) {
                String ext = name.substring(dot + 1).toLowerCase(java.util.Locale.US);
                String guessed = MimeTypeMap.getSingleton().getMimeTypeFromExtension(ext);
                if (guessed != null && !guessed.isEmpty()) mime = guessed;
            }
        }
        if (isGenericMime(mime) && intentType != null && !intentType.isEmpty() && !"*/*".equals(intentType)) {
            mime = intentType;
        }
        return mime == null ? "application/octet-stream" : mime;
    }

    private static boolean isGenericMime(String mime) {
        return mime == null || mime.trim().isEmpty() || "application/octet-stream".equalsIgnoreCase(mime.trim());
    }

    private static String ensureExtension(String name, String mime) {
        if (name.contains(".") || isGenericMime(mime)) return name;
        String ext = MimeTypeMap.getSingleton().getExtensionFromMimeType(mime.toLowerCase(java.util.Locale.US));
        if (ext == null || ext.isEmpty()) {
            if ("image/jpeg".equalsIgnoreCase(mime)) ext = "jpg";
            else if ("video/mp4".equalsIgnoreCase(mime)) ext = "mp4";
            else if ("audio/mp4".equalsIgnoreCase(mime)) ext = "m4a";
            else if ("audio/mpeg".equalsIgnoreCase(mime)) ext = "mp3";
        }
        return (ext != null && !ext.isEmpty()) ? (name + "." + ext) : name;
    }

    private void write(File dir, String noteId, String title, String text, String name, String mime, String fileId) throws Exception {
        JSONObject j = new JSONObject();
        j.put("noteId", noteId == null ? "" : noteId);
        j.put("title", title == null ? "" : title);
        j.put("text", text == null ? "" : text);
        j.put("name", name == null ? "" : name);
        j.put("mime", mime == null ? "" : mime);
        j.put("file", fileId == null ? "" : fileId + ".bin");
        try (FileWriter w = new FileWriter(new File(dir, UUID.randomUUID() + ".json"))) {
            w.write(j.toString());
        }
    }
}
