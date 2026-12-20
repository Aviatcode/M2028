/* M2028 push reminders: registers this device + its upcoming task/medicine reminders with the push server,
   so notifications arrive on time even when the app is closed. */
(function(){
if (typeof location !== "undefined" && location.protocol === "chrome-extension:") return;
var API="https://lvzcctsqcpikisdzztot.supabase.co/functions/v1/smooth-api";
var ANON="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imx2emNjdHNxY3Bpa2lzZHp6dG90Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODE3MDk4OTQsImV4cCI6MjA5NzI4NTg5NH0.Z1GejKEAkFuJmum-amd5zin8TFEIaeptroRtjFmojdw";
var VAPID="BKXNMDQ70tAt4e-JvpUPI7C4pSd9r2rMdY__2aJqgNKDyiBiPv2SybsoNlgtftqPrNQLzjNLYP6XMBCtpXqOb2k";
var last="",busy=0,again=0,fails=0,lastPom=null,pomFan=0;
function uid(){try{return(typeof _user!=="undefined"&&_user&&_user.id)||null}catch(e){return null}}
function isPom(x){return /^pom[_-]/.test(x.k)}
function isLive(x){return /^pom_live_/.test(x.k)}
/* On a computer that runs the M2028 extension, the extension itself shows the Pomodoro
   alerts. Tell the service worker so web push never shows a second copy on that device. */
function hasExt(){try{return document.documentElement.hasAttribute("data-m2028-ext")}catch(e){return false}}
function key(s){var p="=".repeat((4-s.length%4)%4),r=atob((s+p).replace(/-/g,"+").replace(/_/g,"/")),o=new Uint8Array(r.length);for(var i=0;i<r.length;i++)o[i]=r.charCodeAt(i);return o}
function jobs(){var out=[],now=Date.now();
 try{(window.m2028ReminderItems?window.m2028ReminderItems():[]).forEach(function(x){
  var k=x.k,tag="m2028-bg-"+k;
  if(/^t_.+_(pre|due)$/.test(k))tag="m2028-task-"+k.slice(2,k.lastIndexOf("_"))+"-"+k.slice(k.lastIndexOf("_")+1);
  else if(k.indexOf("m_")===0){var mk=k.slice(2,k.lastIndexOf("_"));tag="m2028-med-"+mk+"-due"}
  out.push({k:k,ts:x.ts,title:x.title,body:x.body,tag:tag})})}catch(e){}
 try{getTasks().forEach(function(t){if(t.done||!t.date||t.time)return;var ts=new Date(t.date+"T08:00").getTime();
  if(!isNaN(ts)&&ts>now&&ts-now<5184e6)out.push({k:"t_"+t.id+"_day",ts:ts,title:"\u23F0 Task due today",body:t.text,tag:"m2028-task-"+t.id+"-day"})})}catch(e){}
 out.sort(function(a,b){return a.ts-b.ts});return out.slice(0,150)}
function hex(b){return Array.from(new Uint8Array(b)).map(function(x){return("0"+x.toString(16)).slice(-2)}).join("")}
function salt(){try{var s=localStorage.getItem("m2028_push_salt");if(!s){s=hex(crypto.getRandomValues(new Uint8Array(16)));localStorage.setItem("m2028_push_salt",s)}return s}catch(e){return"x"}}
/* the server only gets a time + an opaque id + a generic title; the real text stays on this device (see reminders-sw.js) */
async function opaque(list){var s=salt(),map={},pub=[];
 for(var i=0;i<list.length;i++){var x=list[i],h=hex(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(s+x.k))).slice(0,16);
  pub.push({k:h,ts:x.ts,title:"\u23F0 M2028",body:"You have a reminder",tag:"m2028-"+h});map[h]=x}
 return{pub:pub,map:map}}
async function register(){
 if(busy){again=1;return}if(!("serviceWorker" in navigator)||!("PushManager" in window)||!("Notification" in window)||Notification.permission!=="granted")return;
 busy=1;try{
  var reg=await navigator.serviceWorker.ready,sub=await reg.pushManager.getSubscription();
  if(!sub){try{sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:key(VAPID)})}
   catch(e){var o=await reg.pushManager.getSubscription();if(o)await o.unsubscribe();sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:key(VAPID)})}}
  var all=jobs(),pom=all.filter(isPom),u=uid();
  /* Pomodoro phase ends are readable (no private text) and go to the server as ONE per-account list, so every device you are
     signed in on gets the notification, even with the app closed. This needs the "pomo" action on the server and the server
     must answer {pomo:true}; until then (or if it fails) they are sent as normal per-device jobs, exactly like tasks. */
  if(u){var ps=u+"|"+sub.endpoint+"|"+JSON.stringify(pom.map(function(x){return[x.k,x.ts]}));
   if(ps!==lastPom){try{var pr=await fetch(API,{method:"POST",keepalive:true,headers:{"Content-Type":"application/json",apikey:ANON,Authorization:"Bearer "+ANON},
     body:JSON.stringify({action:"pomo",uid:u,subscription:sub.toJSON(),jobs:pom.map(function(x){return{k:x.k,ts:x.ts,title:x.title,body:x.body,tag:"m2028-pom"}})})});
     var pj={};try{pj=await pr.json()}catch(e){}
     pomFan=(pr.ok&&pj&&pj.pomo===true)?1:0;window.__m2028PomFan=pomFan;if(pomFan)lastPom=ps}catch(e){pomFan=0}}}
  var op=await opaque(pomFan?all.filter(function(x){return!isPom(x)}):all.filter(function(x){return!isLive(x)})),list=op.pub,sig=sub.endpoint+JSON.stringify(list)+JSON.stringify(op.map);
  var sw=reg.active||navigator.serviceWorker.controller;
  if(!sw){try{sw=(await navigator.serviceWorker.ready).active||null}catch(e){}}
  if(sw){sw.postMessage({type:"m2028-push-map",map:op.map});sw.postMessage({type:"m2028-ext-present",value:hasExt()})}
  if(sig===last)return;
  var r=await fetch(API,{method:"POST",keepalive:true,headers:{"Content-Type":"application/json",apikey:ANON,Authorization:"Bearer "+ANON},
   body:JSON.stringify({action:"register",subscription:sub.toJSON(),jobs:list})});
  if(r.ok){last=sig;fails=0}else if(++fails<6)setTimeout(register,4000);
 }catch(e){if(++fails<6)setTimeout(register,4000)}finally{busy=0;if(again){again=0;setTimeout(register,0)}}}
/* ---------- Native Android/iOS (Capacitor): local notifications via @capacitor/local-notifications ---------- */
var CAP = (typeof window !== "undefined" && window.Capacitor) || null;
function nativePlatform() {
  try { return !!(CAP && typeof CAP.isNativePlatform === "function" && CAP.isNativePlatform()); } catch (e) { return false; }
}
if (nativePlatform()) {
  var LN = null;
  try { LN = CAP.registerPlugin ? CAP.registerPlugin("LocalNotifications") : (CAP.Plugins && CAP.Plugins.LocalNotifications); } catch (e) { LN = null; }
  if (LN) {
    var CHANNEL = "m2028-reminders", useChannel = CHANNEL, channelReady = 0;
    var SIG_KEY = "m2028_native_sched_sig", PERM_KEY = "m2028_native_perm_asked", POM_KEY = "m2028_native_poms";
    var SCHED_MAX = 1400000000, IMM_BASE = 1500000000;
    var perm = "unknown", exactOk = false, syncing = 0, syncAgain = 0, sessionSynced = 0, ready = 0;
    /* M2028 logo for every native notification: white AM silhouette in the status bar
       (ic_stat_m2028) and the full-colour black/AM tile in the notification body
       (ic_notification_large). Both are generated from icon-512.png by
       widgets/android/tools/generate-icons.py and protected from R8/resource shrinking
       by res/raw/keep.xml; capacitor.config.json sets ic_stat_m2028 as the default too. */
    var NOTIF_SMALL_ICON = "ic_stat_m2028", NOTIF_LARGE_ICON = "ic_notification_large";

    function hashId(str) {
      var h = 2166136261, s = String(str);
      for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
      return ((h >>> 0) % SCHED_MAX) + 1;
    }
    function note(msg) { try { if (typeof window.banner === "function") window.banner(msg); } catch (e) {} }
    function updateBtn() {
      if (perm === "unknown") return;
      var b = document.getElementById("nBtn"); if (!b) return;
      b.textContent = perm === "granted" ? "Notifications On" : perm === "denied" ? "Notifications Blocked" : "\uD83D\uDD14 Alerts";
    }
    function refreshState() {
      return Promise.resolve().then(function () { return LN.checkPermissions(); }).then(function (r) {
        perm = (r && r.display) || "denied";
        return LN.checkExactNotificationSetting ? LN.checkExactNotificationSetting().catch(function () { return {}; }) : {};
      }).then(function (x) {
        exactOk = !!(x && x.exact_alarm === "granted");
        updateBtn();
        return perm;
      }).catch(function () { return perm; });
    }
    function ensureChannel() {
      if (channelReady) return Promise.resolve();
      try {
        return Promise.resolve(LN.createChannel({ id: CHANNEL, name: "M2028 reminders", description: "Task, medicine, habit, note, activity and streak reminders", importance: 4, visibility: 1, vibration: true, lights: true, lightColor: "#0e9c84" })).then(function () {
          channelReady = 1;
          useChannel = CHANNEL;
        }).catch(function () {
          channelReady = 0;
          useChannel = null;
        });
      } catch (e) { channelReady = 0; useChannel = null; return Promise.resolve(); }
    }
    function nativeHandlesPomo() {
      try { return !!(CAP && CAP.Plugins && CAP.Plugins.WidgetBridge); } catch (e) { return false; }
    }
    function nativeJobs() {
      var now = Date.now(), out = [], used = {}, src = [];
      var skipPom = nativeHandlesPomo();
      try { src = jobs() || []; } catch (e) { src = []; }
      for (var i = 0; i < src.length; i++) {
        var x = src[i];
        if (!x || !x.ts || !x.title || !x.body || x.ts <= now + 1000) continue;
        if (skipPom && /^pom[_-]/.test(String(x.k || ""))) continue;
        var id = hashId(x.k || x.tag || (x.ts + "|" + x.title));
        while (used[id]) id = id >= SCHED_MAX ? 1 : id + 1;
        used[id] = 1;
        out.push({ id: id, ts: x.ts, title: String(x.title).slice(0, 180), body: String(x.body).slice(0, 400), tag: String(x.tag || ""), k: String(x.k || "") });
        if (out.length >= 120) break;
      }
      return out;
    }
    function schedPayload(list, exact) {
      return { notifications: list.map(function (x) {
        var o = { id: x.id, title: x.title, body: x.body, smallIcon: NOTIF_SMALL_ICON, largeIcon: NOTIF_LARGE_ICON, autoCancel: true, isExactNotification: !!exact, isExactMandatory: false, extra: { tag: x.tag, k: x.k, ts: x.ts }, schedule: { at: new Date(x.ts), allowWhileIdle: true } };
        if (useChannel) o.channelId = useChannel;
        return o;
      }) };
    }
    function syncNative(force) {
      if (syncing) { syncAgain = 1; return Promise.resolve(); }
      syncing = 1;
      return refreshState().then(function () {
        if (perm !== "granted") return;
        var list = nativeJobs();
        var sig = JSON.stringify(list.map(function (x) { return [x.id, x.ts, x.title, x.body]; }));
        if (!force && sessionSynced && sig === localStorage.getItem(SIG_KEY)) return;
        var keepIds = {};
        for (var k = 0; k < list.length; k++) keepIds[list[k].id] = 1;
        return ensureChannel().then(function () {
          return Promise.resolve(LN.getPending()).then(function (r) { return (r && r.notifications) || []; }).catch(function () { return []; });
        }).then(function (existing) {
          var sendList = list.length ? function (exact) { return LN.schedule(schedPayload(list, exact)); } : null;
          var schedP = sendList
            ? sendList(exactOk).catch(function (e) { if (exactOk) return sendList(false); throw e; })
            : Promise.resolve();
          return schedP.then(function () {
            var stale = existing.filter(function (n) { return n && n.id && !keepIds[n.id]; }).map(function (n) { return { id: n.id }; });
            var cancelP = stale.length ? LN.cancel({ notifications: stale }).catch(function () {}) : Promise.resolve();
            return cancelP.then(function () {
              localStorage.setItem(SIG_KEY, sig);
              sessionSynced = 1;
            });
          });
        });
      }).catch(function (e) {
        try { console.warn("M2028 native reminders:", (e && e.message) || e); } catch (_) {}
        setTimeout(function () { syncNative(true); }, 5000);
      }).then(function () {
        syncing = 0;
        if (syncAgain) { syncAgain = 0; return syncNative(false); }
      });
    }
    function trackPom(id) {
      try {
        var arr = JSON.parse(localStorage.getItem(POM_KEY) || "[]"); if (!Array.isArray(arr)) arr = [];
        var old = arr.filter(function (x) { return x !== id; });
        if (old.length && LN.removeDeliveredNotifications) { try { LN.removeDeliveredNotifications({ notifications: old.map(function (x) { return { id: x }; }) }).catch(function () {}); } catch (e) {} }
        old.push(id);
        localStorage.setItem(POM_KEY, JSON.stringify(old.slice(-12)));
      } catch (e) {}
    }
    function notifyNow(title, body, tag) {
      if (!LN) return;
      var safeTag = tag ? String(tag) : ("m2028-day-" + hashId(String(title || "") + "|" + String(body || "")));
      if (!/^m2028-(task|med|test|act|pom|streak|hab|day|note)/.test(safeTag)) return;
      if (nativeHandlesPomo() && /^m2028-pom-(break|all|live)/.test(safeTag)) return;
      var send = function () {
        if (perm !== "granted") return;
        var id = IMM_BASE + (hashId(safeTag) % 500000000);
        if (safeTag.indexOf("m2028-pom") === 0) trackPom(id);
        ensureChannel().then(function () {
          var o = { id: id, title: String(title || "M2028").slice(0, 180), body: String(body || "").slice(0, 400), smallIcon: NOTIF_SMALL_ICON, largeIcon: NOTIF_LARGE_ICON, autoCancel: true, isExactNotification: false, isExactMandatory: false, extra: { tag: safeTag } };
          if (useChannel) o.channelId = useChannel;
          return LN.schedule({ notifications: [o] });
        }).catch(function () {});
      };
      if (perm === "granted") send(); else refreshState().then(function () { if (perm === "granted") send(); });
    }
    function requestNative(silent) {
      return Promise.resolve().then(function () { return LN.requestPermissions(); }).then(function (r) {
        perm = (r && r.display) || "denied";
        updateBtn();
        if (perm === "granted") {
          if (!silent) note("Notifications enabled!");
          return syncNative(true).then(function () { return perm; });
        }
        if (!silent) note("Notifications blocked. Enable them in phone Settings \u2192 Apps \u2192 M2028 \u2192 Notifications.");
        return perm;
      }).catch(function () { return perm; });
    }
    function bootNative() {
      ready = 1;
      refreshState().then(function () {
        updateBtn();
        if (perm === "granted") { setTimeout(function () { syncNative(true); }, 500); return; }
        if ((perm === "prompt" || perm === "prompt-with-rationale") && localStorage.getItem(PERM_KEY) !== "1") {
          try { localStorage.setItem(PERM_KEY, "1"); } catch (e) {}
          setTimeout(function () { if (perm !== "granted") requestNative(true); }, 900);
        }
      });
    }

    /* Reuse every existing hook: the app calls reqNotif/sendNotif/m2028PushRegister/m2028SyncReminders when data changes. */
    var baseReq = window.reqNotif;
    window.reqNotif = function (e) { return requestNative(e === true); };
    var baseSend = window.sendNotif;
    window.sendNotif = function (title, body, tag) { try { notifyNow(title, body, tag); } catch (e) {} };
    window.m2028PushRegister = function () { return syncNative(false); };
    var baseSyncRem = window.m2028SyncReminders;
    window.m2028SyncReminders = function () { try { syncNative(false); } catch (e) {} return baseSyncRem && baseSyncRem.apply(this, arguments); };
    window.m2028NativeNotify = {
      available: true,
      notify: notifyNow,
      test: function () { notifyNow("M2028 notifications on", "Task, medicine, habit, note, activity and streak reminders are active.", "m2028-test-" + Date.now()); },
      pendingCount: function () { return Promise.resolve(LN.getPending()).then(function (r) { return ((r && r.notifications) || []).length; }).catch(function () { return 0; }); },
      request: function () { return requestNative(false); },
      sync: function () { return syncNative(true); },
      state: function () { return { permission: perm, exact: exactOk }; }
    };

    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", bootNative); else bootNative();
    addEventListener("load", function () { setTimeout(function () { syncNative(true); }, 1200); });
    addEventListener("m2028-deferred-ready", function () { setTimeout(function () { syncNative(true); }, 250); });
    setInterval(function () { if (!document.hidden) syncNative(false); }, 30000);
    document.addEventListener("visibilitychange", function () { if (!document.hidden) refreshState().then(function () { syncNative(true); }); });
    addEventListener("pagehide", function () { try { syncNative(true); } catch (e) {} });
    if (typeof baseReq !== "function" || typeof baseSend !== "function") { /* wrappers are still valid if core loads later */ }
  }
  return; /* native builds never use Web Push / service worker registration */
}
window.m2028PushRegister=register;
setTimeout(register,3000);setInterval(register,15000);
document.addEventListener("visibilitychange",function(){if(document.hidden)register()});
addEventListener("pagehide",register);
})();
