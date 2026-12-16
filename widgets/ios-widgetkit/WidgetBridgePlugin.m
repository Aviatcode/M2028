#import <Foundation/Foundation.h>
#import <Capacitor/Capacitor.h>

CAP_PLUGIN(WidgetBridgePlugin, "WidgetBridge",
           CAP_PLUGIN_METHOD(updateSnapshot, CAPPluginReturnPromise);
           CAP_PLUGIN_METHOD(setAuthConfig, CAPPluginReturnPromise);
           CAP_PLUGIN_METHOD(drainPendingActions, CAPPluginReturnPromise);
           CAP_PLUGIN_METHOD(ackPendingActions, CAPPluginReturnPromise);
           CAP_PLUGIN_METHOD(refresh, CAPPluginReturnPromise);
)
