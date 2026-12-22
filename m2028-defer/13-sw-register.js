(function(){
  if(location.protocol==="chrome-extension:"||!("serviceWorker"in navigator))return;
  if(window.Capacitor&&typeof window.Capacitor.isNativePlatform==="function"&&window.Capacitor.isNativePlatform()){
    try{navigator.serviceWorker.getRegistrations().then(function(rs){rs.forEach(function(r){r.unregister()})}).catch(function(){})}catch(e){}
    return;
  }
  var had=!!navigator.serviceWorker.controller,reg=null,lastChk=0,reloading=false;
  function autoReload(){
    if(reloading)return;
    var old=document.getElementById("m2028upd");if(old)old.remove();
    try{
      var prev=Number(sessionStorage.getItem("m2028_auto_upd_at")||0);
      if(Date.now()-prev<15000)return;
      sessionStorage.setItem("m2028_auto_upd_at",String(Date.now()));
    }catch(e){}
    reloading=true;
    location.reload();
  }
  window.m2028ShowUpd=autoReload;
  function check(force){
    if(!reg)return;
    var n=Date.now();
    if(!force&&n-lastChk<120000)return;
    lastChk=n;
    try{var p=reg.update();p&&p.catch&&p.catch(function(){})}catch(e){}
  }
  navigator.serviceWorker.addEventListener("controllerchange",function(){
    if(!had)return;
    had=0;
    autoReload();
  });
  navigator.serviceWorker.addEventListener("message",function(e){
    if(e.data&&e.data.type==="M2028_UPDATED"){
      try{window.m2028ExtRefresh&&window.m2028ExtRefresh()}catch(_){}
      autoReload();
    }
  });
  if(window.__m2028UpdReady)autoReload();
  function start(){
    navigator.serviceWorker.register("sw.js",{updateViaCache:"none"}).then(function(r){
      reg=r;
      if(r.waiting)try{r.waiting.postMessage({type:"SKIP_WAITING"})}catch(e){}
      r.addEventListener("updatefound",function(){
        var nw=r.installing;if(!nw)return;
        nw.addEventListener("statechange",function(){
          if(nw.state==="installed"&&navigator.serviceWorker.controller){
            try{nw.postMessage({type:"SKIP_WAITING"})}catch(e){}
          }
        });
      });
      setTimeout(function(){check(1)},2500);
      document.addEventListener("visibilitychange",function(){if(!document.hidden)check(0)});
      addEventListener("online",function(){check(0)});
      setInterval(function(){if(!document.hidden)check(0)},300000);
    }).catch(function(e){console.log("SW failed:",e)});
  }
  if(document.readyState==="complete")setTimeout(start,600);
  else addEventListener("load",function(){setTimeout(start,800)},{once:true});
})();
