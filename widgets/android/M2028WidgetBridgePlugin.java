package com.aviatcode.m2028;   // <- matches mobile-app/capacitor.config.json appId

import android.content.Intent;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Capacitor plugin matching ShareInboxPlugin.java.
 * Register in MainActivity.java: registerPlugin(M2028WidgetBridgePlugin.class);
 */
@CapacitorPlugin(name = "WidgetBridge")
public class M2028WidgetBridgePlugin extends Plugin {

    @Override
    public void load() {
        super.load();
        if (getActivity() != null) captureLaunchIntent(getActivity().getIntent());
    }

    @Override
    protected void handleOnNewIntent(Intent intent) {
        super.handleOnNewIntent(intent);
        captureLaunchIntent(intent);
    }

    private void captureLaunchIntent(Intent intent) {
        if (intent == null) return;
        String action = intent.getStringExtra(M2028WidgetProvider.EXTRA_LAUNCH_ACTION);
        if (action == null || action.isEmpty()) return;
        String actionId = intent.getStringExtra(M2028WidgetProvider.EXTRA_LAUNCH_ID);
        String actionK = intent.getStringExtra("m2028_action_k");
        String actionTab = intent.getStringExtra("m2028_action_tab");
        intent.removeExtra(M2028WidgetProvider.EXTRA_LAUNCH_ACTION);
        intent.removeExtra(M2028WidgetProvider.EXTRA_LAUNCH_ID);
        intent.removeExtra("m2028_action_k");
        intent.removeExtra("m2028_action_tab");
        try {
            JSONObject act = new JSONObject();
            act.put("action", action);
            if (actionId != null && !actionId.isEmpty()) act.put("id", actionId);
            if (actionK != null && !actionK.isEmpty()) act.put("k", actionK);
            if (actionTab != null && !actionTab.isEmpty()) act.put("tab", actionTab);
            M2028WidgetStore.queueAction(getContext(), act);
        } catch (Exception ignored) {}
    }

    @PluginMethod
    public void updateSnapshot(PluginCall call) {
        String raw = call.getString("snapshot");
        if (raw == null || raw.isEmpty()) { call.reject("Missing snapshot"); return; }
        try {
            JSONObject snap = new JSONObject(raw);
            M2028WidgetStore.saveSnapshot(getContext(), snap);
            M2028WidgetProvider.refreshAll(getContext(), snap);
            M2028PomoNotifier.sync(getContext(), snap);
            call.resolve();
        } catch (Exception e) {
            call.reject("Invalid snapshot JSON", e);
        }
    }

    @PluginMethod
    public void setAuthConfig(PluginCall call) {
        try {
            // Only a short-lived access token is shared with the native widget. The refresh token
            // stays exclusively in the WebView app so only one client ever rotates it.
            JSONObject cfg = new JSONObject();
            cfg.put("url", call.getString("url", ""));
            cfg.put("anonKey", call.getString("anonKey", ""));
            cfg.put("accessToken", call.getString("accessToken", ""));
            cfg.put("userId", call.getString("userId", ""));
            M2028WidgetStore.saveAuthConfig(getContext(), cfg);
            call.resolve();
        } catch (Exception e) {
            call.reject("Could not save auth config", e);
        }
    }

    @PluginMethod
    public void drainPendingActions(PluginCall call) {
        if (getActivity() != null) captureLaunchIntent(getActivity().getIntent());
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
        String raw = call.getString("actions");
        if (raw != null && !raw.isEmpty()) {
            try {
                M2028WidgetStore.ackActions(getContext(), new JSONArray(raw));
                call.resolve();
                return;
            } catch (Exception ignored) {}
        }
        M2028WidgetStore.clearPendingActions(getContext());
        call.resolve();
    }

    @PluginMethod
    public void refresh(PluginCall call) {
        M2028WidgetProvider.refreshAll(getContext(), M2028WidgetStore.getSnapshot(getContext()));
        call.resolve();
    }
}
