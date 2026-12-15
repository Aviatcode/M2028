/* M2028 background reminders (imported by sw.js).
   - Web Push from the Supabase server is the reliable path: it arrives on time even if the app is closed.
   - Periodic Background Sync / stored list stay as a backup. */
(function(){
var DB='m2028-reminders';
/* iPhone/iPad and Safari on Mac revoke a push subscription if pushes arrive and no notification is shown, so there we always show one */
var UA=(self.navigator&&self.navigator.userAgent)||'';
/* Safari on Mac behaves like iPhone here: a push with no notification shown counts against the subscription, so always show one. */
var IOS=/iP(hone|ad|od)/.test(UA)||(/Safari/.test(UA)&&!/Chrome|Chromium|CriOS|Edg|OPR|Android/.test(UA));
function db(){return new Promise(function(ok,no){var r=indexedDB.open(DB,1);r.onupgradeneeded=function(){r.result.createObjectStore('kv')};r.onsuccess=function(){ok(r.result)};r.onerror=function(){no(r.error)}})}
function put(k,v){return db().then(function(d){return new Promise(function(ok){var t=d.transaction('kv','readwrite');t.objectStore('kv').put(v,k);t.oncomplete=ok;t.onerror=ok})})}
function get(k){return db().then(function(d){return new Promise(function(ok){var q=d.transaction('kv').objectStore('kv').get(k);q.onsuccess=function(){ok(q.result)};q.onerror=function(){ok()}})})}
var POM_TAG=/^m2028[-_](pom|pomo|bg-pom|live)/i;
function isPom(x){return !!(x&&(POM_TAG.test(x.tag||'')||/^pom[_-]/i.test(x.k||'')))}
function closeOldPom(keep){if(!self.registration.getNotifications)return Promise.resolve();return self.registration.getNotifications().then(function(l){l.forEach(function(n){var t=(n&&n.tag)||'';if(t===keep)return;if(POM_TAG.test(t))try{n.close()}catch(e){}})})}
function show(x){var tag=x.tag||('m2028-bg-'+(x.k||x.title)),go=function(){return self.registration.showNotification(x.title,{body:x.body||'',icon:'icon-192.png',badge:'icon-192.png',vibrate:[200,100,200],tag:tag,renotify:true,requireInteraction:!/^(m2028-)?pom/.test(tag||x.k||''),data:{url:self.registration.scope}})};return isPom(x)?closeOldPom(tag).then(go):go()}
function fireDue(){return Promise.all([get('list'),get('fired'),get('ext')]).then(function(r){
  var L=r[0]||[],F=r[1]||{},hasExt=!!r[2],now=Date.now(),jobs=[],keep={};
  L.forEach(function(x){if(F[x.k])keep[x.k]=1;if(x.ts<=now&&now-x.ts<216e5&&!F[x.k]){keep[x.k]=1;F[x.k]=1;if(!(hasExt&&!IOS&&isPom(x)))jobs.push(show(x))}});
  Object.keys(F).forEach(function(k){if(!keep[k])delete F[k]});
  return Promise.all(jobs).then(function(){return put('fired',F)}).then(function(){return jobs.length})})}
self.addEventListener('message',function(e){var d=e.data;if(d&&d.type==='m2028-reminders'&&Array.isArray(d.list))e.waitUntil(put('list',d.list));
  /* real text for the opaque jobs the push server holds; it never leaves this device */
  if(d&&d.type==='m2028-push-map'&&d.map)e.waitUntil(put('pmap',d.map));
  /* this browser runs the extension, so the extension already shows Pomodoro alerts */
  if(d&&d.type==='m2028-ext-present')e.waitUntil(put('ext',!!d.value))});
self.addEventListener('periodicsync',function(e){if(e.tag==='m2028-reminders')e.waitUntil(fireDue())});
self.addEventListener('push',function(e){var d={};try{d=e.data?e.data.json():{}}catch(x){}
  e.waitUntil(Promise.all([get('pmap'),get('ext')]).then(function(r){
    var map=r[0]||{},hasExt=!!r[1],x=(d&&d.k)?(map[d.k]||d):d;
    return self.clients.matchAll({type:'window',includeUncontrolled:true}).then(function(cs){
      /* the extension on this computer already shows the Pomodoro alert */
      if(!IOS&&hasExt&&isPom(x))return;
      /* if the app is on screen it already shows its own alert, so don't double up */
      if(!IOS&&cs.some(function(c){return c.visibilityState==='visible'}))return;
      if(d&&d.k)return show(x);
      return d&&d.title?show(d):fireDue().then(function(n){if(!n&&IOS)return show({title:'\u23F0 M2028',body:'You have a reminder',tag:'m2028-push'})})})}))});
/* notification taps are handled by sw.js */
})();
