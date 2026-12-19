
/* M2028 encrypted sync for tasks, medicines and the medicine log.
   - The data is locked in this browser with AES-GCM before it is uploaded. The key comes from a passphrase
     (PBKDF2) that never leaves the device, so the database only ever holds unreadable text.
   - Local copies are never touched destructively: cloud data is merged in, never blindly overwritten. */
(function(){
"use strict";
if(!window.crypto||!crypto.subtle||!window.indexedDB)return;
var ENC=["tasks","meds","medLog"],PRE="enc_",META="enc_meta",ITER=310000,OK="m2028-enc-ok";
var te=new TextEncoder(),td=new TextDecoder();
var st={uid:null,key:null,keySalt:null,meta:null,state:"idle",busy:false,sAgain:false,flushing:false,fAgain:false,modal:false,ver:{},applying:false};
var timer=null;

function log(){try{console.warn.apply(console,["[enc]"].concat([].slice.call(arguments)))}catch(e){}}
function uid(){try{return(_user&&_user.id)||null}catch(e){return null}}
function online(){try{return!!(_user&&_cloudOK&&supa&&_syncReady)}catch(e){return false}}
function J(k,d){try{var v=JSON.parse(localStorage.getItem(k));return v==null?d:v}catch(e){return d}}
function W(k,v){try{localStorage.setItem(k,JSON.stringify(v));return true}catch(e){return false}}
function kd(u){return"m2028_enc_dirty_"+u}
function kt(u){return"m2028_enc_ts_"+u}
function ks(u){return"m2028_enc_seen_"+u}
function kz(u){return"m2028_enc_snooze_"+u}
function UE(m){var e=new Error(m);e.userMsg=m;return e}

/* ---------- base64 / IndexedDB key store / crypto ---------- */
function b64e(buf){var a=new Uint8Array(buf),s="";for(var i=0;i<a.length;i+=8192)s+=String.fromCharCode.apply(null,a.subarray(i,i+8192));return btoa(s)}
function b64d(s){var r=atob(s),a=new Uint8Array(r.length);for(var i=0;i<r.length;i++)a[i]=r.charCodeAt(i);return a}
function idb(){return new Promise(function(ok,no){var r=indexedDB.open("m2028-enc",1);r.onupgradeneeded=function(){r.result.createObjectStore("kv")};r.onsuccess=function(){ok(r.result)};r.onerror=function(){no(r.error)}})}
function idbGet(k){return idb().then(function(d){return new Promise(function(ok){var q=d.transaction("kv").objectStore("kv").get(k);q.onsuccess=function(){d.close();ok(q.result||null)};q.onerror=function(){d.close();ok(null)}})}).catch(function(){return null})}
function idbPut(k,v){return idb().then(function(d){return new Promise(function(ok,no){var t=d.transaction("kv","readwrite");t.objectStore("kv").put(v,k);t.oncomplete=function(){d.close();ok()};t.onerror=function(){d.close();no(t.error)}})})}
function idbDel(k){return idb().then(function(d){return new Promise(function(ok){var t=d.transaction("kv","readwrite");t.objectStore("kv").delete(k);t.oncomplete=function(){d.close();ok()};t.onerror=function(){d.close();ok()}})}).catch(function(){})}
function derive(pass,salt,iter){return crypto.subtle.importKey("raw",te.encode(String(pass).normalize("NFKC")),"PBKDF2",false,["deriveKey"]).then(function(b){return crypto.subtle.deriveKey({name:"PBKDF2",salt:salt,iterations:iter,hash:"SHA-256"},b,{name:"AES-GCM",length:256},false,["encrypt","decrypt"])})}
function seal(key,plain,aad){var iv=crypto.getRandomValues(new Uint8Array(12));return crypto.subtle.encrypt({name:"AES-GCM",iv:iv,additionalData:te.encode(aad)},key,te.encode(plain)).then(function(ct){return{v:1,iv:b64e(iv),ct:b64e(ct)}})}
function unseal(key,env,aad){return crypto.subtle.decrypt({name:"AES-GCM",iv:b64d(env.iv),additionalData:te.encode(aad)},key,b64d(env.ct)).then(function(p){return td.decode(p)})}

/* ---------- cloud ---------- */
function allKeys(){return[META].concat(ENC.map(function(k){return PRE+k}))}
function fetchRows(){return supa.from("user_data").select("data_key,data_value,updated_at").eq("user_id",uid()).in("data_key",allKeys()).then(function(r){if(r.error)throw r.error;return r.data||[]})}
function upsertRow(k,v,ts,ignoreDup){return supa.from("user_data").upsert({user_id:uid(),data_key:k,data_value:v,updated_at:new Date(ts).toISOString()},{onConflict:"user_id,data_key",ignoreDuplicates:!!ignoreDup}).then(function(r){if(r.error)throw r.error})}
function findRow(rows,k){for(var i=0;i<rows.length;i++)if(rows[i].data_key===k)return rows[i];return null}

/* ---------- local bookkeeping (per account) ---------- */
function ensureDirty(u,k){var d=J(kd(u),[]);if(d.indexOf(k)<0){d.push(k);W(kd(u),d)}}
function clearDirty(u,k){W(kd(u),J(kd(u),[]).filter(function(x){return x!==k}))}
function markSeen(u,k){var s=J(ks(u),{});s[k]=1;W(ks(u),s)}
function markDirty(k){var u=uid();if(!u)return;st.ver[k]=(st.ver[k]||0)+1;ensureDirty(u,k);var t=J(kt(u),{});t[k]=Date.now();W(kt(u),t);schedule(1500)}
function schedule(ms){clearTimeout(timer);timer=setTimeout(function(){flush()},ms)}

/* ---------- merging ---------- */
function same(a,b){try{return JSON.stringify(a)===JSON.stringify(b)}catch(e){return false}}
function idOf(x){return x&&typeof x==="object"&&(x.id||x.key)?String(x.id||x.key):JSON.stringify(x)}
function isObj(x){return x&&typeof x==="object"&&!Array.isArray(x)}
function merge(l,c){
  if(l===null||l===undefined)return c;if(c===null||c===undefined)return l;
  if(Array.isArray(l)&&Array.isArray(c)){var out=c.slice(),idx={};out.forEach(function(x,i){idx[idOf(x)]=i});l.forEach(function(x){var f=idOf(x);if(f in idx)out[idx[f]]=x;else{idx[f]=out.length;out.push(x)}});return out}
  if(isObj(l)&&isObj(c)){var o=Object.assign({},c);Object.keys(l).forEach(function(d){var a=l[d],b=c[d];o[d]=(isObj(a)&&isObj(b))?Object.assign({},b,a):a});return o}
  return l}
function applyLocal(k,val){st.applying=true;try{localStorage.setItem("m_"+k,JSON.stringify(val))}catch(e){}finally{st.applying=false}}
function refreshUI(){
  try{var a=document.activeElement;if(a&&(a.tagName==="INPUT"||a.tagName==="TEXTAREA")&&a.closest&&a.closest("#tskList,#medBody")){setTimeout(refreshUI,4000);return}}catch(e){}
  try{renderTasks()}catch(e){}
  try{window.renderMeds&&window.renderMeds(true)}catch(e){}
  try{checkTaskReminders()}catch(e){}
  try{window.m2028SyncReminders&&window.m2028SyncReminders()}catch(e){}
  try{window.m2028PushRegister&&window.m2028PushRegister()}catch(e){}}

/* ---------- push / reconcile ---------- */
async function pushKey(u,k){
  var raw=localStorage.getItem("m_"+k);if(raw===null)return;
  var v=st.ver[k]||0,ts=Date.now();
  var env=await seal(st.key,raw,u+"|"+PRE+k);
  await upsertRow(PRE+k,env,ts);
  if((st.ver[k]||0)===v){clearDirty(u,k);var t=J(kt(u),{});t[k]=ts;W(kt(u),t);markSeen(u,k)}}
async function flush(){
  if(st.flushing){st.fAgain=true;return}
  if(!online()||st.state!=="ready"||!st.key)return;
  var u=uid();st.flushing=true;
  try{var d=J(kd(u),[]).slice();for(var i=0;i<d.length;i++)await pushKey(u,d[i])}
  catch(e){log("upload failed",e&&e.message);schedule(30000)}
  finally{st.flushing=false;if(st.fAgain){st.fAgain=false;schedule(300)}}}
async function reconcile(rows){
  var u=uid(),seen=J(ks(u),{}),ts=J(kt(u),{}),dirty=J(kd(u),[]),changed=false,tsChanged=false;
  for(var i=0;i<ENC.length;i++){
    var k=ENC[i],row=findRow(rows,PRE+k),raw=localStorage.getItem("m_"+k),local=null;
    if(raw!==null){try{local=JSON.parse(raw)}catch(e){local=null}}
    var isDirty=dirty.indexOf(k)>=0;
    if(!row){if(local!==null)ensureDirty(u,k);continue}
    var cloud;
    try{cloud=JSON.parse(await unseal(st.key,row.data_value,u+"|"+row.data_key))}catch(e){log("could not read",k);continue}
    var cts=Date.parse(row.updated_at)||0,lts=ts[k]||0;
    if(!seen[k]){
      /* first time this device meets the cloud copy: combine both, lose nothing */
      var m=merge(local,cloud);
      if(!same(m,local)){applyLocal(k,m);changed=true}
      if(!same(m,cloud))ensureDirty(u,k);else{seen[k]=1;ts[k]=cts;tsChanged=true}
    }else if(isDirty){
      if(cts>lts){var m2=merge(local,cloud);if(!same(m2,local)){applyLocal(k,m2);changed=true}ensureDirty(u,k)}
    }else if(cts>lts){
      if(!same(cloud,local)){applyLocal(k,cloud);changed=true}
      ts[k]=cts;tsChanged=true}}
  if(tsChanged){W(kt(u),ts);var s2=J(ks(u),{});Object.keys(seen).forEach(function(x){s2[x]=1});W(ks(u),s2)}
  if(changed)refreshUI();
  flush()}

/* ---------- key handling ---------- */
async function checkMeta(rows){
  var u=uid(),mr=findRow(rows,META);
  if(!mr){if(st.key||st.keySalt){st.key=null;st.keySalt=null;await idbDel("k_"+u)}st.meta=null;st.state="off";uiState();promptFor("setup");return}
  var meta=mr.data_value;st.meta=meta;
  if(st.key&&st.keySalt===meta.salt){st.state="ready";uiState();return}
  var rec=await idbGet("k_"+u);
  if(rec&&rec.key&&rec.salt===meta.salt){try{if(await unseal(rec.key,meta.check,u+"|enc_check")===OK){st.key=rec.key;st.keySalt=meta.salt;st.state="ready";uiState();return}}catch(e){}}
  if(rec)await idbDel("k_"+u);
  st.key=null;st.keySalt=null;st.state="locked";uiState();promptFor("unlock")}
async function finishKey(key,meta){
  var u=uid();st.key=key;st.keySalt=meta.salt;st.meta=meta;st.state="ready";
  try{await idbPut("k_"+u,{key:key,salt:meta.salt})}catch(e){log("key not stored on device; passphrase will be needed next time")}
  uiState();sync()}
async function doSetup(pass){
  var u=uid(),salt=crypto.getRandomValues(new Uint8Array(16)),key=await derive(pass,salt,ITER);
  var check=await seal(key,OK,u+"|enc_check"),meta={v:1,salt:b64e(salt),iter:ITER,check:check};
  await upsertRow(META,meta,Date.now(),true);
  var row=findRow(await fetchRows(),META);
  if(row&&row.data_value&&row.data_value.salt!==meta.salt){
    /* another device set it up at the same moment: join theirs if the passphrase matches */
    st.meta=row.data_value;
    try{await doUnlock(pass);return}catch(e){throw UE("Another device just turned this on with a different passphrase. Close this and enter that one to unlock.")}}
  await finishKey(key,meta)}
async function doUnlock(pass){
  var u=uid(),meta=st.meta;if(!meta)throw UE("Not ready yet. Try again in a moment.");
  var key=await derive(pass,b64d(meta.salt),meta.iter||ITER),okv=null;
  try{okv=await unseal(key,meta.check,u+"|enc_check")}catch(e){}
  if(okv!==OK)throw UE("That passphrase isn't right.");
  await finishKey(key,meta)}
async function doReset(){
  var u=uid(),r=await supa.from("user_data").delete().eq("user_id",u).in("data_key",allKeys());
  if(r.error)throw r.error;
  st.key=null;st.keySalt=null;st.meta=null;st.state="off";await idbDel("k_"+u);
  var s=J(ks(u),{});ENC.forEach(function(k){delete s[k]});W(ks(u),s);
  uiState()}

/* ---------- sync loop ---------- */
async function sync(){
  if(st.busy){st.sAgain=true;return}
  if(!uid()||!online())return;
  st.busy=true;
  try{var rows=await fetchRows();await checkMeta(rows);if(st.state==="ready")await reconcile(rows)}
  catch(e){log("sync",e&&e.message)}
  finally{st.busy=false;if(st.sAgain){st.sAgain=false;setTimeout(sync,300)}}}

/* ---------- UI ---------- */
function promptFor(mode){
  var u=uid();if(st.modal||!u)return;
  if((J(kz(u),0)||0)>Date.now())return;
  var sh=document.getElementById("appShell");if(sh&&sh.style.display==="none")return;
  showModal(mode)}
function showModal(mode){
  if(st.modal)return;st.modal=true;
  var setup=mode==="setup",ov=document.createElement("div");
  ov.className="ov op";ov.id="encOv";ov.style.zIndex="100000";
  ov.innerHTML='<div class="mo" style="max-width:380px"><div class="mot">'+(setup?"\uD83D\uDD12 Protect tasks &amp; medicines":"\uD83D\uDD12 Unlock tasks &amp; medicines")+'</div>'+
  '<div style="font-size:12.5px;color:var(--m2);line-height:1.55;margin-bottom:12px">'+(setup
    ?"Your tasks and medicines will sync between your devices, locked with a passphrase only you know. Nobody else, not even the app owner, can read them in the database.<br><br><b>Write the passphrase down.</b> If you forget it, the synced copy can't be recovered. You can reset it, and each device keeps its own copy."
    :"Enter the passphrase you chose for tasks and medicines. It is asked once on each device.")+'</div>'+
  '<input id="encP1" class="inp" type="password" autocomplete="'+(setup?"new-password":"current-password")+'" placeholder="Passphrase" style="width:100%;box-sizing:border-box;margin-bottom:8px">'+
  (setup?'<input id="encP2" class="inp" type="password" autocomplete="new-password" placeholder="Repeat passphrase" style="width:100%;box-sizing:border-box;margin-bottom:8px">':"")+
  '<div id="encErr" style="font-size:12px;color:var(--rd);min-height:16px;margin:2px 0 8px"></div>'+
  '<div style="display:flex;gap:8px"><button class="btn b-ai" id="encGo" style="flex:1">'+(setup?"Turn on":"Unlock")+'</button><button class="btn b-gh" id="encLater">Not now</button></div>'+
  (setup?"":'<button class="btn b-gh sm" id="encForgot" style="margin-top:10px;width:100%">Forgot passphrase\u2026</button>')+'</div>';
  document.body.appendChild(ov);
  function $(id){return ov.querySelector("#"+id)}
  function close(){st.modal=false;if(ov.parentNode)ov.parentNode.removeChild(ov)}
  function fail(m){$("encErr").textContent=m||""}
  function busy(b){$("encGo").disabled=b;$("encLater").disabled=b;$("encGo").textContent=b?"Working\u2026":(setup?"Turn on":"Unlock");var f=$("encForgot");if(f)f.disabled=b}
  $("encLater").onclick=function(){var u=uid();if(u)W(kz(u),Date.now()+432e5);close()};
  $("encGo").onclick=async function(){
    var p1=$("encP1").value,p2=setup?$("encP2").value:"";fail("");
    if(setup){if(p1.length<8)return fail("Use at least 8 characters.");if(p1!==p2)return fail("The two passphrases don't match.")}
    else if(!p1)return fail("Enter your passphrase.");
    busy(true);
    try{if(setup)await doSetup(p1);else await doUnlock(p1);close()}
    catch(e){busy(false);fail((e&&e.userMsg)||"Something went wrong. Check your connection and try again.");log(e&&e.message)}};
  var f=$("encForgot");
  if(f)f.onclick=async function(){
    if(!confirm("Reset the passphrase?\n\nThe synced (encrypted) copy of your tasks and medicines is deleted from the cloud. Each of your devices keeps its own copy and you will set a new passphrase now.\n\nA device that has no copy of its own cannot get that data back."))return;
    busy(true);try{await doReset();close();showModal("setup")}catch(e){busy(false);fail("Could not reset. Check your connection and try again.");log(e&&e.message)}};
  [$("encP1"),setup?$("encP2"):null].forEach(function(inp){if(inp)inp.addEventListener("keydown",function(ev){if(ev.key==="Enter")$("encGo").click()})});
  setTimeout(function(){try{$("encP1").focus()}catch(e){}},50)}
function ensureRow(){
  var s=document.getElementById("acctStatus");if(!s||document.getElementById("encAcctRow"))return uiState();
  var host=s.parentNode,row=document.createElement("div");row.id="encAcctRow";
  row.style.cssText="padding:6px 0 0;margin:0;display:flex;align-items:center;gap:8px";
  row.innerHTML='<div id="encAcctTxt" style="flex:1;font-size:12px;color:var(--m2);line-height:1.4"></div><button class="btn b-gh sm" id="encAcctBtn" style="flex-shrink:0"></button>';
  host.parentNode.insertBefore(row,host.nextSibling);
  row.querySelector("#encAcctBtn").onclick=function(){
    var u=uid();if(!u||!online())return;
    if(st.state==="off"){W(kz(u),0);showModal("setup")}
    else if(st.state==="locked"){W(kz(u),0);showModal("unlock")}
    else if(st.state==="ready"){if(confirm("Reset the passphrase? The synced copy is deleted from the cloud and you choose a new passphrase. Each device keeps its own copy.")){doReset().then(function(){showModal("setup")}).catch(function(){alert("Could not reset. Check your connection and try again.")})}}
    else sync()};
  uiState()}
function uiState(){
  var t=document.getElementById("encAcctTxt"),b=document.getElementById("encAcctBtn");if(!t||!b)return;
  var on=!!(uid()&&online()),m={
    idle:["Checking sync\u2026","Refresh"],
    off:["Encrypted sync off","Turn on"],
    locked:["\uD83D\uDD12 Sync locked","Unlock"],
    ready:["\uD83D\uDD12 Encrypted sync on","Reset"]}[st.state];
  if(!on){t.innerHTML="Sign in to sync";b.style.display="none";return}
  b.style.display="";t.innerHTML=m[0];b.textContent=m[1]}

/* ---------- wiring ---------- */
function hook(){
  if(typeof S==="undefined"||S.__enc)return;S.__enc=1;
  ["s","sLocalOnly"].forEach(function(n){var o=S[n];if(typeof o!=="function")return;S[n]=function(k){var r=o.apply(this,arguments);try{if(ENC.indexOf(k)>=0&&!st.applying)markDirty(k)}catch(e){}return r}});
  var po=S.sPushOnly;if(typeof po==="function")S.sPushOnly=function(k){var r=po.apply(this,arguments);try{if(ENC.indexOf(k)>=0&&uid())schedule(400)}catch(e){}return r}}
function wrapAll(){
  var om=window.openMo;if(typeof om==="function"&&!om.__enc){var w=function(id){var r=om.apply(this,arguments);if(id==="acctMo"){try{ensureRow();sync()}catch(e){}}return r};w.__enc=1;window.openMo=w}
  var ps=window._preSignOutFlush;if(typeof ps==="function"&&!ps.__enc){var w2=async function(){try{await Promise.race([flush(),new Promise(function(r){setTimeout(r,8000)})])}catch(e){}return ps.apply(this,arguments)};w2.__enc=1;window._preSignOutFlush=w2}}
function tick(){
  try{hook();wrapAll()}catch(e){}
  var u=uid();
  if(st.uid!==u){st.uid=u;st.key=null;st.keySalt=null;st.meta=null;st.state="idle";st.ver={};uiState()}
  if(u&&online()&&st.state==="idle")sync()}
setInterval(tick,2500);
var _ec=0;setInterval(function(){if(document.hidden||!uid()||!online())return;_ec++;var live=false;try{live=!!_rtLive}catch(e){}if(!live||_ec%10===0)sync()},30000);addEventListener("m2028-enc-changed",function(){if(!document.hidden)sync()});
document.addEventListener("visibilitychange",function(){if(document.hidden)flush();else{tick();sync()}});
addEventListener("online",function(){sync()});
addEventListener("pagehide",function(){flush()});
tick();
if(window.__M2028_TEST__)window.__encTest={doSetup:doSetup,doUnlock:doUnlock,doReset:doReset,st:st,flush:flush,sync:sync,merge:merge,markDirty:markDirty};
})();
