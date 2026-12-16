package com.example.m2028;   // <- change to your applicationId

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import org.json.JSONObject;

/**
 * Capacitor plugin matching ShareInboxPlugin.java.
 * Register in MainActivity.java: registerPlugin(M2028WidgetBridgePlugin.class);
 */
@CapacitorPlugin(name = "WidgetBridge")
public class M2028WidgetBridgePlugin extends Plugin {

    @PluginMethod
    public void updateSnapshot(PluginCall call) {
        String raw = call.getString("snapshot");
        if (raw == null || raw.isEmpty()) { call.reject("Missing snapshot"); return; }
        try {
            JSONObject snap = new JSONObject(raw);
            M2028WidgetStore.saveSnapshot(getContext(), snap);
            M2028WidgetProvider.refreshAll(getContext(), snap);
            call.resolve();
        } catch (Exception e) {
            call.reject("Invalid snapshot JSON", e);
        }
    }

    @PluginMethod
    public void setAuthConfig(PluginCall call) {
        try {
            JSONObject cfg = new JSONObject();
            cfg.put("url", call.getString("url", ""));
            cfg.put("anonKey", call.getString("anonKey", ""));
            cfg.put("accessToken", call.getString("accessToken", ""));
            cfg.put("refreshToken", call.getString("refreshToken", ""));
            cfg.put("userId", call.getString("userId", ""));
            M2028WidgetStore.saveAuthConfig(getContext(), cfg);
            call.resolve();
        } catch (Exception e) {
            call.reject("Could not save auth config", e);
        }
    }

    @PluginMethod
    public void drainPendingActions(PluginCall call) {
        JSObject r = new JSObject();
        try {
            r.put("actions", new JSArray(M2028WidgetStore.getPendingActions(getContext()).toString()));
        } catch (Exception e) {
            r.put("actions", new JSArray());
        }
        call.resolve(r);
    }

    @PluginMethod
    public void ackPendingActions(PluginCall call) {
        M2028WidgetStore.clearPendingActions(getContext());
        call.resolve();
    }

    @PluginMethod
    public void refresh(PluginCall call) {
        M2028WidgetProvider.refreshAll(getContext(), M2028WidgetStore.getSnapshot(getContext()));
        call.resolve();
    }
}
