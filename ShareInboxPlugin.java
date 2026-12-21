package com.aviatcode.m2028;

import android.content.Intent;
import android.net.Uri;
import androidx.core.content.FileProvider;
import com.getcapacitor.*;
import com.getcapacitor.annotation.CapacitorPlugin;
import org.json.JSONObject;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;

/**
 * Capacitor plugin:
 *  - drain / ack: lets 55-notes.js stream files saved by ShareReceiverActivity via
 *    Capacitor.convertFileSrc(path) instead of Base64-encoding multi-MB videos.
 *  - saveAndShareFile: lets m2028Backup.export() open the Android Share/Save sheet
 *    instead of clicking a no-op blob <a download>.
 */
@CapacitorPlugin(name = "ShareInbox")
public class ShareInboxPlugin extends Plugin {
    private final java.util.List<File> drained = new java.util.ArrayList<>();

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
        String rawName = call.getString("filename", "M2028-backup.json");
        String content = call.getString("content", "");
        String mime = call.getString("mime", "application/json");
        String safeName = rawName.replaceAll("[^a-zA-Z0-9._-]", "_");
        if (safeName.isEmpty()) safeName = "M2028-backup.json";
        try {
            File expDir = new File(getContext().getCacheDir(), "exports");
            if (!expDir.exists()) expDir.mkdirs();
            File out = new File(expDir, safeName);
            try (FileOutputStream fos = new FileOutputStream(out)) {
                fos.write(content.getBytes(StandardCharsets.UTF_8));
            }
            Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", out);
            Intent send = new Intent(Intent.ACTION_SEND);
            send.setType(mime);
            send.putExtra(Intent.EXTRA_STREAM, uri);
            send.putExtra(Intent.EXTRA_SUBJECT, safeName);
            send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            Intent chooser = Intent.createChooser(send, "Save or share " + safeName);
            chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(chooser);
            JSObject r = new JSObject();
            r.put("ok", true);
            call.resolve(r);
        } catch (Exception e) {
            call.reject("Could not share file: " + e.getMessage(), e);
        }
    }
}
