
/* Instant reminders: any change to tasks / habits / habit ticks / medicines hands the reminder list to the service
   worker AND the push server in the same tick (no 400 ms wait, no waiting for the next poll). Calls are coalesced so a
   burst of edits sends one request, and one trailing request catches the final state. */
(function(){
  var KEYS={tasks:1,habs:1,hd:1,meds:1},last=0;
  function coalesce(name){
    var f=window[name];if(typeof f!=="function"||f.__co)return;
    var busy=0,again=0,t;
    function done(){busy=0;clearTimeout(t);if(again){again=0;w()}}
    function w(){
      if(busy){again=1;return}
      busy=1;t=setTimeout(done,8000);
      try{var r=f.apply(window,arguments);if(r&&typeof r.then==="function")r.then(done,done);else setTimeout(done,120);return r}
      catch(e){done()}
    }
    w.__co=1;window[name]=w;
  }
  function kick(){
    last=Date.now();
    coalesce("m2028PushRegister");coalesce("m2028SyncReminders");
    try{window.m2028SyncReminders&&window.m2028SyncReminders()}catch(e){}
    try{window.m2028PushRegister&&window.m2028PushRegister()}catch(e){}
  }
  var s0=S.s,p0=S.sPushOnly;
  S.s=function(k){var r=s0.apply(this,arguments);if(KEYS[k])kick();return r};
  S.sPushOnly=function(k){var r=p0.apply(this,arguments);if(KEYS[k])kick();return r};
  addEventListener("pagehide",kick);
  document.addEventListener("visibilitychange",function(){if(!document.hidden&&Date.now()-last>6e5)kick()});
  setTimeout(kick,2500);
  var rdy=function(){setTimeout(function(){document.documentElement.classList.add('m-ready')},900)};
  if(document.readyState==='complete')rdy();else addEventListener('load',rdy);
  setTimeout(function(){document.documentElement.classList.add('m-ready')},4000);
  function showUpd(){if(document.getElementById('m2028upd'))return;var b=document.createElement('button');b.id='m2028upd';b.textContent='New version ready - tap to refresh';b.style.cssText='position:fixed;left:50%;transform:translateX(-50%);bottom:calc(84px + env(safe-area-inset-bottom,0px));z-index:99999;padding:10px 16px;border-radius:12px;border:none;background:var(--ai,#4fd8a0);color:#000;font:600 13px system-ui;box-shadow:0 6px 24px rgba(0,0,0,.35);cursor:pointer';b.onclick=function(){location.reload()};document.body.appendChild(b)}
  window.m2028ShowUpd=showUpd;if(window.__m2028UpdReady){showUpd();try{window.m2028ExtRefresh&&window.m2028ExtRefresh()}catch(_){}}
  if('serviceWorker' in navigator)navigator.serviceWorker.addEventListener('message',function(e){if(e.data&&e.data.type==='M2028_UPDATED'){showUpd();try{window.m2028ExtRefresh&&window.m2028ExtRefresh()}catch(_){}}});
})();
