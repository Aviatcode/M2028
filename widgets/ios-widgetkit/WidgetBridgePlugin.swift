import Foundation
import Capacitor
import WidgetKit

// Capacitor plugin matching ShareViewController.swift App Group convention.
// Register in your iOS target alongside WidgetBridgePlugin.m.
@objc(WidgetBridgePlugin)
public class WidgetBridgePlugin: CAPPlugin {

    @objc func updateSnapshot(_ call: CAPPluginCall) {
        guard let raw = call.getString("snapshot"), !raw.isEmpty else {
            call.reject("Missing snapshot")
            return
        }
        M2028WidgetStore.saveSnapshotRaw(raw)
        if #available(iOS 14.0, *) {
            WidgetCenter.shared.reloadAllTimelines()
        }
        call.resolve()
    }

    @objc func setAuthConfig(_ call: CAPPluginCall) {
        let cfg = M2028AuthConfig(
            url: call.getString("url") ?? "",
            anonKey: call.getString("anonKey") ?? "",
            accessToken: call.getString("accessToken") ?? "",
            refreshToken: call.getString("refreshToken") ?? "",
            userId: call.getString("userId") ?? ""
        )
        M2028WidgetStore.saveAuthConfig(cfg)
        call.resolve()
    }

    @objc func drainPendingActions(_ call: CAPPluginCall) {
        let actions = M2028WidgetStore.loadPendingActions().map { a -> [String: Any] in
            var dict: [String: Any] = ["action": a.action, "queuedAt": a.queuedAt]
            if let k = a.k { dict["k"] = k }
            if let id = a.id { dict["id"] = id }
            return dict
        }
        call.resolve(["actions": actions])
    }

    @objc func ackPendingActions(_ call: CAPPluginCall) {
        M2028WidgetStore.clearPendingActions()
        call.resolve()
    }

    @objc func refresh(_ call: CAPPluginCall) {
        if #available(iOS 14.0, *) {
            WidgetCenter.shared.reloadAllTimelines()
        }
        call.resolve()
    }
}
