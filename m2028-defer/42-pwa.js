
(function(){
"use strict";
var LIB="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/dist/umd/supabase.min.js";
var STORE_KEY="sb-"+SUPA_URL.replace("https://","").split(".")[0]+"-auth-token";
var BACKUP_KEY="m2028_session_backup";
var $=function(id){return document.getElementById(id)};

/* =========================================================
   1. Offline-safe login: never sign out unless the user explicitly does
   ========================================================= */
function parseSession(raw){
  try{
    var s=JSON.parse(raw);
    if(s&&s.currentSession)s=s.currentSession;
    return s&&s.user&&(s.access_token||s.refresh_token)?s:null;
  }catch(e){return null}
}
function isSigningOut(){try{return window.__m2028SigningOut===true}catch(e){return false}}
function isGuestMode(){try{return S.go("guestMode",false)===true}catch(e){return false}}
function backupSession(session){
  try{
    if(isSigningOut()||isGuestMode()||!session||!session.access_token)return;
    if(!session.user){
      var prev=null;
      try{prev=parseSession(localStorage.getItem(STORE_KEY))||parseSession(localStorage.getItem(BACKUP_KEY))}catch(e){}
      if(!prev||!prev.user)return;
      session=Object.assign({},session,{user:prev.user});
    }
    var raw=JSON.stringify(session);
    if(localStorage.getItem(BACKUP_KEY)!==raw)localStorage.setItem(BACKUP_KEY,raw);
  }catch(e){}
}
function readBackup(){try{return parseSession(localStorage.getItem(BACKUP_KEY))}catch(e){return null}}
function readStored(){
  try{
    var s=parseSession(localStorage.getItem(STORE_KEY));
    if(s)backupSession(s); /* keep the backup at least as fresh as the live session */
    return s;
  }catch(e){return null}
}
function restorePrimaryFromBackup(){
  try{
    if(isSigningOut()||isGuestMode()||!S.go("hadSession",false))return false;
    if(readStored())return false;
    var b=readBackup();
    if(!b)return false;
    localStorage.setItem(STORE_KEY,JSON.stringify(b));
    return true;
  }catch(e){return false}
}
window.m2028SessionBackup=backupSession;
window.m2028ClearSessionBackup=function(){try{localStorage.removeItem(BACKUP_KEY)}catch(e){}};

function cacheLib(){
  try{
    if(!("caches" in window)||typeof supabase==="undefined"||!navigator.onLine)return;
    caches.open("pwa-lib").then(function(c){
      return c.match(LIB).then(function(h){
        if(h)return;
        return fetch(LIB,{mode:"cors"}).then(function(r){if(r&&r.ok)return c.put(LIB,r)})
      })
    }).catch(function(){});
  }catch(e){}
}

function libFromCache(){
  return caches.match(LIB).then(function(r){return r}).then(function(r){
    if(!r)return false;
    return r.blob().then(function(b){
      var url=URL.createObjectURL(b);
      return new Promise(function(ok,no){var s=document.createElement("script");s.src=url;s.onload=ok;s.onerror=no;document.head.appendChild(s)});
    }).then(function(){
      supa=supabase.createClient(SUPA_URL,SUPA_KEY);_cloudOK=true;_supaP=Promise.resolve(true);return true;
    });
  }).catch(function(){return false});
}

window.__m2028Verified=false;
var _restoring=false,_failedRestores=0,_nextRestoreAt=0,_restoreTimer=null,_authWatched=false;

function scheduleRestore(ms){
  if(isSigningOut()||isGuestMode())return;
  if(_restoreTimer)clearTimeout(_restoreTimer);
  _restoreTimer=setTimeout(function(){_restoreTimer=null;retryRestore(true)},Math.max(0,ms||0));
}
function scheduleNextRetry(transient){
  _failedRestores++;
  var delay=transient
    ?Math.min(120000,15000*Math.pow(2,Math.min(_failedRestores-1,3)))
    :Math.min(300000,30000*Math.pow(2,Math.min(_failedRestores-1,4)));
  _nextRestoreAt=Date.now()+delay;
  scheduleRestore(delay);
  return delay;
}
function attachAuthWatch(){
  if(_authWatched)return;
  if(typeof supa==="undefined"||!supa||!supa.auth||typeof supa.auth.onAuthStateChange!=="function")return;
  try{
    supa.auth.onAuthStateChange(function(event,session){
      try{
        if(isSigningOut()||isGuestMode())return;
        if(session){
          if(event==="SIGNED_IN"||event==="TOKEN_REFRESHED"||event==="INITIAL_SESSION"||event==="USER_UPDATED"){
            backupSession(session);
            try{if(window.M2028Widget&&typeof window.M2028Widget.syncNativeAuth==="function")window.M2028Widget.syncNativeAuth()}catch(e){}
            if(_failedRestores>0&&S.go("hadSession",false)){
              _failedRestores=0;_nextRestoreAt=0;
              if(!window.__m2028Verified)scheduleRestore(0);
            }
          }
        }else if(event==="SIGNED_OUT"){
          /* Supabase deletes its stored session when a token refresh is rejected (invalid / rotated /
             expired refresh token, server hiccup, clock skew). That is NOT the user signing out:
             put the last good session back, keep the account signed in, and retry with backoff. */
          if(S.go("hadSession",false)&&readBackup()){
            restorePrimaryFromBackup();
            try{if(typeof _user!=="undefined"&&!_user){var b=readBackup();if(b&&b.user)_user=b.user}}catch(e){}
            try{if(window.M2028Widget&&typeof window.M2028Widget.syncNativeAuth==="function")window.M2028Widget.syncNativeAuth()}catch(e){}
            window.__m2028Verified=false;
            /* If a restore is already running it schedules the next attempt after its own
               getSession() fails. Otherwise back off; retrying a rejected refresh token
               immediately would just loop on the same failure. */
            if(!_restoring){
              if(_restoreTimer){clearTimeout(_restoreTimer);_restoreTimer=null}
              scheduleNextRetry(!navigator.onLine);
            }
          }
        }
      }catch(e){}
    });
    _authWatched=true;
  }catch(e){}
}
/* Attach the auth listener as soon as Supabase is available (including after a fresh sign-in). */
try{
  if(typeof window.loadSupa==="function"&&!window.loadSupa.__m2028Watched){
    var _origLoadSupa=window.loadSupa;
    var _wrappedLoadSupa=function(){
      var p=_origLoadSupa.apply(this,arguments);
      try{p&&typeof p.then==="function"&&p.then(function(ok){if(ok){try{restorePrimaryFromBackup();attachAuthWatch()}catch(e){}}})}catch(e){}
      return p;
    };
    _wrappedLoadSupa.__m2028Watched=true;
    window.loadSupa=_wrappedLoadSupa;
  }
}catch(e){}

window.m2028RestoreSession=async function(){
  if(_restoring||!S.go("hadSession",false)||isSigningOut()||isGuestMode())return;
  _restoring=true;
  try{
    /* a) identity straight from the stored token (or our last good backup) - works with no network at all */
    restorePrimaryFromBackup();
    if(!_user){
      var st=readStored()||readBackup();
      if(st&&st.user){
        var _lo={};try{["tasks","meds","medLog","hubNotes"].forEach(function(k){_lo[k]=localStorage.getItem("m_"+k)})}catch(e){}
        _user=st.user;var _swA=guardAccountSwitch(_user),_chA=_swA;
        if(!_chA){try{_chA=["tasks","meds","medLog","hubNotes"].some(function(k){return localStorage.getItem("m_"+k)!==_lo[k]})}catch(e){}}
        if(_chA){try{renderDash();renderHabits();renderTasks()}catch(e){}}
      }
    }
    /* b) cloud library: network first, then the copy we cached earlier.
       If the CDN load failed (offline / flaky mobile data), clear the failed promise so
       the next retry can load the library instead of staying stuck in local-only mode. */
    var ok=await loadSupa();
    if(!ok){
      try{_supaP=null}catch(e){}
      ok=await loadSupa();                 /* a cached failed promise must not block a real retry */
      if(!ok){try{_supaP=null}catch(e){}ok=await libFromCache()}
    }
    if(isSigningOut()||!S.go("hadSession",false))return;
    if(!ok){_nextRestoreAt=Date.now()+20000;return}
    cacheLib();
    attachAuthWatch();
    restorePrimaryFromBackup();            /* in case the library bootstrap dropped an expired session */
    /* c) ask Supabase. ANY failure keeps the account signed in: never clear hadSession or show the login
       screen from here. Only an explicit sign-out / delete-account flow does that. */
    var res;try{res=await supa.auth.getSession()}catch(e){
      scheduleNextRetry(!navigator.onLine);return;
    }
    if(isSigningOut()||!S.go("hadSession",false))return;
    var session=res&&res.data&&res.data.session,err=res&&res.error;
    if(session){
      backupSession(session);
      _user=session.user||_user;var _swB=guardAccountSwitch(_user);setupRealtimeSync();
      await pull();
      if(isSigningOut()||!S.go("hadSession",false))return;
      window.__m2028Verified=true;_failedRestores=0;_nextRestoreAt=0;
      try{if(window.M2028Widget&&typeof window.M2028Widget.syncNativeAuth==="function")window.M2028Widget.syncNativeAuth()}catch(e){}
      try{if(window.M2028Widget&&typeof window.M2028Widget.drainPendingActions==="function")window.M2028Widget.drainPendingActions()}catch(e){}
      if(_swB){try{renderDash();renderHabits();renderTasks()}catch(e){}}
      return;
    }
    /* Supabase has no session right now (usually a rejected refresh that deleted the stored copy).
       Put the backup back immediately, keep the signed-in UI/data, and retry later. */
    restorePrimaryFromBackup();
    if(!_user){var bk=readBackup();if(bk&&bk.user)_user=bk.user}
    var transient=!navigator.onLine||(err&&(err.name==="AuthRetryableFetchError"||!err.status||err.status>=500));
    window.__m2028Verified=false;
    scheduleNextRetry(transient);
  }finally{_restoring=false}
};
function retryRestore(force){
  if(window.__m2028Verified||!S.go("hadSession",false)||isSigningOut()||isGuestMode()||!navigator.onLine)return;
  if(_restoring)return;
  if(!force&&Date.now()<_nextRestoreAt)return;
  window.m2028RestoreSession();
}
addEventListener("online",function(){_failedRestores=0;_nextRestoreAt=0;setTimeout(function(){retryRestore(true)},700)});
document.addEventListener("visibilitychange",function(){if(!document.hidden)retryRestore(false)});
setInterval(function(){retryRestore(false)},20000);
try{if(typeof supa!=="undefined"&&supa)attachAuthWatch()}catch(e){}
setTimeout(cacheLib,5000);

/* =========================================================
   2. Install prompt
   ========================================================= */
var _bip=null;
function standalone(){return(window.matchMedia&&matchMedia("(display-mode: standalone)").matches)||navigator.standalone===true}
function instCard(){
  var c=$("m2028Inst");if(c)return c;
  c=document.createElement("div");c.id="m2028Inst";
  c.innerHTML='<img src="icon-192.png" alt=""><div class="tt">Install M2028</div><div class="tx">Add tasks straight from your home screen and keep working offline.</div><div class="btns"><button type="button" class="go" id="m2028InstGo">Install</button><button type="button" id="m2028InstNo">Not now</button></div>';
  document.body.appendChild(c);
  $("m2028InstNo").onclick=function(){try{localStorage.setItem("m2028_inst_no",String(Date.now()))}catch(e){}c.classList.remove("on")};
  $("m2028InstGo").onclick=function(){
    c.classList.remove("on");if(!_bip)return;
    _bip.prompt();_bip.userChoice.then(function(r){if(r&&r.outcome!=="accepted"){try{localStorage.setItem("m2028_inst_no",String(Date.now()))}catch(e){}}_bip=null}).catch(function(){});
  };
  return c;
}
function maybeInstall(){
  if(!_bip||standalone())return;
  var d=0;try{d=+localStorage.getItem("m2028_inst_no")||0}catch(e){}
  if(Date.now()-d<7*864e5)return;
  instCard().classList.add("on");
}
addEventListener("beforeinstallprompt",function(e){e.preventDefault();_bip=e;window.__m2028Bip=e;setTimeout(maybeInstall,2500)});
addEventListener("appinstalled",function(){
  _bip=null;var c=$("m2028Inst");if(c)c.classList.remove("on");
  try{banner("Installed. Long-press the M2028 icon and tap Add task.")}catch(e){}
});

/* =========================================================
   3. Quick-add sheet: opens from the icon shortcut or the share menu
   ========================================================= */
var qaDate=null,qaAdded=0;
function qaBuild(){
  if($("qaOv"))return;
  var o=document.createElement("div");o.id="qaOv";
  o.innerHTML='<div id="qaBox" role="dialog" aria-label="Add task"><div class="qa-h">Add task</div>'
   +'<input id="qaInp" type="text" placeholder="What needs doing?" enterkeyhint="done" autocomplete="off">'
   +'<div id="qaChips"><button type="button" data-d="" class="on">No date</button><button type="button" data-d="today">Today</button><button type="button" data-d="tomorrow">Tomorrow</button></div>'
   +'<div id="qaRow"><span id="qaMsg"></span><button type="button" id="qaClose">Open app</button><button type="button" id="qaAdd">Add task</button></div></div>';
  document.body.appendChild(o);
  o.addEventListener("click",function(e){if(e.target===o)qaClose()});
  $("qaChips").addEventListener("click",function(e){
    var b=e.target.closest("button");if(!b)return;
    qaDate=b.dataset.d||null;
    [].forEach.call($("qaChips").children,function(x){x.classList.toggle("on",x===b)});
    $("qaInp").focus();
  });
  $("qaAdd").onclick=qaSave;
  $("qaClose").onclick=qaClose;
  $("qaInp").addEventListener("keydown",function(e){if(e.key==="Enter"){e.preventDefault();qaSave()}});
}
function qaOpen(prefill){
  qaBuild();qaAdded=0;qaDate=null;
  $("qaMsg").textContent="";$("qaInp").value=prefill||"";
  [].forEach.call($("qaChips").children,function(x,i){x.classList.toggle("on",i===0)});
  $("qaOv").classList.add("on");
  setTimeout(function(){try{$("qaInp").focus()}catch(e){}},250);
}
function qaClose(){
  var o=$("qaOv");if(o)o.classList.remove("on");
  try{history.replaceState(null,"",location.pathname)}catch(e){}
}
function qaSave(){
  var inp=$("qaInp"),t=(inp.value||"").trim();
  if(!t){inp.focus();return}
  var date=qaDate==="today"?TK():qaDate==="tomorrow"?nxtDay(TK()):null;
  var list=getTasks();
  list.unshift({id:Date.now().toString(),text:t,date:date,time:null,done:false,created:new Date().toISOString()});
  saveTasks(list);
  try{renderTasks()}catch(e){}
  try{checkTaskReminders()}catch(e){}
  qaAdded++;inp.value="";
  $("qaMsg").textContent="Added"+(qaAdded>1?" ("+qaAdded+")":"")+(navigator.onLine?"":" - saved on this device");
  inp.focus();
}
function qaFromParams(p){
  try{
    var shared=[p.get("title"),p.get("text"),p.get("url")].filter(Boolean).join(" - ");
    if(p.get("action")==="add-task"||shared)qaOpen(shared);
    else if(p.get("action")&&window.M2028Widget&&window.M2028Widget.handleParams)window.M2028Widget.handleParams(p);
  }catch(e){}
}
function qaFromUrl(){try{qaFromParams(new URLSearchParams(location.search))}catch(e){}}
/* the manifest uses focus-existing, so a shortcut tap on an already-open app arrives here instead of reloading the page */
if("launchQueue" in window)launchQueue.setConsumer(function(l){
  try{if(l&&l.targetURL)qaFromParams(new URL(l.targetURL).searchParams)}catch(e){}
});
window.m2028QuickAdd=qaOpen;
setTimeout(qaFromUrl,500);
addEventListener("pageshow",function(e){if(e.persisted)qaFromUrl()});

/* =========================================================
   4. Silent background sync (bottom-left pill removed)
   ========================================================= */
function pill(){var p=$("m2028Pill");if(p)p.remove()}
pill();
addEventListener("online",function(){try{if(typeof _resumePull==="function")_resumePull()}catch(e){}});
})();
