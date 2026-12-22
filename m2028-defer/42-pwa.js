
(function(){
"use strict";
var LIB="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/dist/umd/supabase.min.js";
var STORE_KEY="sb-"+SUPA_URL.replace("https://","").split(".")[0]+"-auth-token";
var $=function(id){return document.getElementById(id)};

/* =========================================================
   1. Offline-safe login: never sign out because the network is down
   ========================================================= */
function readStored(){try{var s=JSON.parse(localStorage.getItem(STORE_KEY));return s&&s.user?s:null}catch(e){return null}}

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
var _restoring=false;
window.m2028RestoreSession=async function(){
  if(_restoring||!S.go("hadSession",false))return;
  _restoring=true;
  try{
    /* a) identity straight from the stored token - works with no network at all */
    if(!_user){
      var st=readStored();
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
    if(!ok)return;
    cacheLib();
    /* c) ask Supabase; only a real "no session" while online signs the user out */
    var res;try{res=await supa.auth.getSession()}catch(e){return}
    var session=res&&res.data&&res.data.session,err=res&&res.error;
    if(session){
      _user=session.user;var _swB=guardAccountSwitch(_user);setupRealtimeSync();
      await pull();window.__m2028Verified=true;
      if(_swB){try{renderDash();renderHabits();renderTasks()}catch(e){}}
      return;
    }
    var transient=!navigator.onLine||(err&&(err.name==="AuthRetryableFetchError"||!err.status||err.status>=500));
    if(transient)return; /* stay signed in, keep working locally, retry when back online */
    S.d("hadSession");teardownRealtimeSync();_user=null;
    showLoginScreen("Your session has ended. Please sign in again so your data keeps syncing to your account.");
  }finally{_restoring=false}
};
function retryRestore(){if(!window.__m2028Verified&&S.go("hadSession",false)&&navigator.onLine)window.m2028RestoreSession()}
addEventListener("online",function(){setTimeout(retryRestore,700)});
document.addEventListener("visibilitychange",function(){if(!document.hidden)retryRestore()});
setInterval(retryRestore,20000);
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
