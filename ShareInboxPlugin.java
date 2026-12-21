package com.aviatcode.m2028;

import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.util.Base64;
import androidx.core.content.FileProvider;
import com.getcapacitor.*;
import com.getcapacitor.annotation.CapacitorPlugin;
import org.json.JSONObject;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Capacitor plugin:
 *  - drain / ack: lets 55-notes.js stream files saved by ShareReceiverActivity via
 *    Capacitor.convertFileSrc(path) instead of Base64-encoding multi-MB videos.
 *  - saveAndShareFile: lets m2028Backup.export() open the Android Share/Save sheet.
 *  - beginExport / appendExportChunk / finishExport: chunked FileProvider export for
 *    individual Notes attachments (photos, videos, audio, PDFs, .docx) supporting both
 *    ACTION_SEND (share) and ACTION_VIEW (open in external app) with minimal RAM.
 */
@CapacitorPlugin(name = "ShareInbox")
public class ShareInboxPlugin extends Plugin {
    private final java.util.List<File> drained = new java.util.ArrayList<>();
    private final Map<String, ExportEntry> exports = new ConcurrentHashMap<>();

    private static final class ExportEntry {
        final File file;
        final String name;
        final String mime;
        ExportEntry(File file, String name, String mime) {
            this.file = file;
            this.name = name;
            this.mime = mime;
        }
    }

    private static String sanitizeName(String raw, String fallback) {
        String s = raw == null ? "" : raw.replaceAll("[^a-zA-Z0-9._-]", "_");
        return s.isEmpty() ? fallback : s;
    }

    @PluginMethod
    public void drain(PluginCall call) {
        JSArray items = new JSArray();
        drained.clear();
        File dir = new File(getContext().getFilesDir(), "share_inbox");
        File[] fs = dir.listFiles((d, n) -> n.endsWith(".json"));
        if (fs != null) {
            java.util.Arrays.sort(fs, (a, b) -> Long.compare(a.lastModified(), b.lastModified()));
            for (File jf : fs) {
                try {
                    JSONObject j = new JSONObject(new String(Files.readAllBytes(jf.toPath()), StandardCharsets.UTF_8));
                    JSObject o = new JSObject();
                    o.put("noteId", j.optString("noteId"));
                    o.put("title", j.optString("title"));
                    o.put("text", j.optString("text"));
                    o.put("name", j.optString("name"));
                    o.put("mime", j.optString("mime"));
                    String fn = j.optString("file");
                    if (!fn.isEmpty()) {
                        File bf = new File(dir, fn);
                        if (bf.exists() && bf.isFile()) {
                            o.put("path", bf.getAbsolutePath());
                            o.put("size", bf.length());
                            drained.add(bf);
                        }
                    }
                    items.put(o);
                    drained.add(jf);
                } catch (Exception ignored) {}
            }
        }
        JSObject r = new JSObject();
        r.put("items", items);
        call.resolve(r);
    }

    /** Delete only after the app has persisted the items to IndexedDB. */
    @PluginMethod
    public void ack(PluginCall call) {
        for (File f : drained) {
            try { f.delete(); } catch (Exception ignored) {}
        }
        drained.clear();
        call.resolve();
    }

    /** Write UTF-8 text (e.g. M2028 backup JSON) to cache/exports and open Android share/save chooser. */
    @PluginMethod
    public void saveAndShareFile(PluginCall call) {
        String safeName = sanitizeName(call.getString("filename", "M2028-backup.json"), "M2028-backup.json");
        String content = call.getString("content", "");
        String mime = call.getString("mime", "application/json");
        try {
            File expDir = new File(getContext().getCacheDir(), "exports");
            if (!expDir.exists()) expDir.mkdirs();
            File out = new File(expDir, safeName);
            try (FileOutputStream fos = new FileOutputStream(out)) {
                fos.write(content.getBytes(StandardCharsets.UTF_8));
            }
            launchShare(out, safeName, mime);
            JSObject r = new JSObject();
            r.put("ok", true);
            call.resolve(r);
        } catch (Exception e) {
            call.reject("Could not share file: " + e.getMessage(), e);
        }
    }

    @PluginMethod
    public void beginExport(PluginCall call) {
        String safeName = sanitizeName(call.getString("filename", "attachment"), "attachment");
        String mime = call.getString("mime", "application/octet-stream");
        try {
            File expDir = new File(getContext().getCacheDir(), "exports");
            if (!expDir.exists()) expDir.mkdirs();
            String token = UUID.randomUUID().toString();
            File out = new File(expDir, token.substring(0, 8) + "_" + safeName);
            try (FileOutputStream fos = new FileOutputStream(out, false)) {
                fos.flush();
            }
            exports.put(token, new ExportEntry(out, safeName, mime));
            JSObject r = new JSObject();
            r.put("token", token);
            call.resolve(r);
        } catch (Exception e) {
            call.reject("Could not start export: " + e.getMessage(), e);
        }
    }

    @PluginMethod
    public void appendExportChunk(PluginCall call) {
        String token = call.getString("token", "");
        String b64 = call.getString("base64", "");
        ExportEntry entry = exports.get(token);
        if (entry == null) { call.reject("Invalid export token"); return; }
        try {
            byte[] bytes = Base64.decode(b64, Base64.DEFAULT);
            try (FileOutputStream fos = new FileOutputStream(entry.file, true)) {
                fos.write(bytes);
            }
            call.resolve();
        } catch (Exception e) {
            try { entry.file.delete(); } catch (Exception ignored) {}
            exports.remove(token);
            call.reject("Could not write export chunk: " + e.getMessage(), e);
        }
    }

    @PluginMethod
    public void finishExport(PluginCall call) {
        String token = call.getString("token", "");
        String mode = call.getString("mode", "share");
        ExportEntry entry = exports.remove(token);
        if (entry == null) { call.reject("Invalid export token"); return; }
        try {
            if ("open".equalsIgnoreCase(mode)) {
                Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", entry.file);
                Intent view = new Intent(Intent.ACTION_VIEW);
                view.setDataAndType(uri, entry.mime);
                view.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
                try {
                    getContext().startActivity(view);
                } catch (ActivityNotFoundException nf) {
                    launchShare(entry.file, entry.name, entry.mime);
                }
            } else {
                launchShare(entry.file, entry.name, entry.mime);
            }
            JSObject r = new JSObject();
            r.put("ok", true);
            call.resolve(r);
        } catch (Exception e) {
            call.reject("Could not open/share file: " + e.getMessage(), e);
        }
    }

    private void launchShare(File out, String safeName, String mime) {
        Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", out);
        Intent send = new Intent(Intent.ACTION_SEND);
        send.setType((mime == null || mime.isEmpty()) ? "application/octet-stream" : mime);
        send.putExtra(Intent.EXTRA_STREAM, uri);
        send.putExtra(Intent.EXTRA_SUBJECT, safeName);
        send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        Intent chooser = Intent.createChooser(send, "Share " + safeName);
        chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        getContext().startActivity(chooser);
    }
}
