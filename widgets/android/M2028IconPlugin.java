package com.aviatcode.m2028;

import android.content.ComponentName;
import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Switches the M2028 Android home-screen / app-drawer icon to match the active
 * theme (dark / light / pink / journal-light / journal-dark) by toggling one
 * enabled <activity-alias> at a time with DONT_KILL_APP.
 */
@CapacitorPlugin(name = "M2028Icon")
public class M2028IconPlugin extends Plugin {

    private static final String PREFS = "m2028_icon_prefs";
    private static final String KEY_ACTIVE = "active_icon";

    private static final String[] KEYS = {
            "dark", "light", "pink", "journal-light", "journal-dark"
    };
    private static final String[] ALIASES = {
            "com.aviatcode.m2028.MainActivityDark",
            "com.aviatcode.m2028.MainActivityLight",
            "com.aviatcode.m2028.MainActivityPink",
            "com.aviatcode.m2028.MainActivityJournalLight",
            "com.aviatcode.m2028.MainActivityJournalDark"
    };

    private static int indexFor(String key) {
        if (key == null) return 0;
        String norm = key.trim().toLowerCase();
        for (int i = 0; i < KEYS.length; i++) {
            if (KEYS[i].equals(norm)) return i;
        }
        return 0;
    }

    private static String activeKey(Context ctx) {
        PackageManager pm = ctx.getPackageManager();
        for (int i = 0; i < ALIASES.length; i++) {
            ComponentName cn = new ComponentName(ctx, ALIASES[i]);
            int state = pm.getComponentEnabledSetting(cn);
            if (state == PackageManager.COMPONENT_ENABLED_STATE_ENABLED) return KEYS[i];
        }
        SharedPreferences sp = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        return sp.getString(KEY_ACTIVE, "dark");
    }

    @PluginMethod
    public void getIcon(PluginCall call) {
        JSObject r = new JSObject();
        r.put("icon", activeKey(getContext()));
        call.resolve(r);
    }

    @PluginMethod
    public void setIcon(PluginCall call) {
        String requested = call.getString("icon", "dark");
        int targetIdx = indexFor(requested);
        String targetKey = KEYS[targetIdx];
        Context ctx = getContext();
        PackageManager pm = ctx.getPackageManager();

        // Check if already in exact target state so rapid reloads never touch PackageManager.
        boolean already = true;
        for (int i = 0; i < ALIASES.length; i++) {
            ComponentName cn = new ComponentName(ctx, ALIASES[i]);
            int state = pm.getComponentEnabledSetting(cn);
            boolean isTarget = (i == targetIdx);
            boolean effectiveEnabled = (state == PackageManager.COMPONENT_ENABLED_STATE_ENABLED)
                    || (state == PackageManager.COMPONENT_ENABLED_STATE_DEFAULT && i == 0);
            if (effectiveEnabled != isTarget) {
                already = false;
                break;
            }
        }
        if (already) {
            JSObject r = new JSObject();
            r.put("icon", targetKey);
            r.put("changed", false);
            call.resolve(r);
            return;
        }

        try {
            // Enable the new alias FIRST so the launcher never sees zero enabled entry points.
            ComponentName enableCn = new ComponentName(ctx, ALIASES[targetIdx]);
            pm.setComponentEnabledSetting(
                    enableCn,
                    PackageManager.COMPONENT_ENABLED_STATE_ENABLED,
                    PackageManager.DONT_KILL_APP);
            for (int i = 0; i < ALIASES.length; i++) {
                if (i == targetIdx) continue;
                ComponentName disableCn = new ComponentName(ctx, ALIASES[i]);
                pm.setComponentEnabledSetting(
                        disableCn,
                        PackageManager.COMPONENT_ENABLED_STATE_DISABLED,
                        PackageManager.DONT_KILL_APP);
            }
            ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
                    .edit()
                    .putString(KEY_ACTIVE, targetKey)
                    .apply();

            JSObject r = new JSObject();
            r.put("icon", targetKey);
            r.put("changed", true);
            call.resolve(r);
        } catch (Throwable e) {
            call.reject("Could not switch launcher icon", e.getMessage());
        }
    }
}
