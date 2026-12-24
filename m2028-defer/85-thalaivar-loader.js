
/* THALAIVAR is optional: load its CSS + 170 KB script only after the app shell is visible. */
(function(){
  var started=false;
  function load(){
    if(started)return;started=true;
    if(window.Capacitor&&typeof window.Capacitor.isNativePlatform==='function'&&window.Capacitor.isNativePlatform()){
      try{
        var ep=String(localStorage.getItem('m2028_thalaivar_endpoint')||'');
        if(!ep||/^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?(\/|$)/i.test(ep))return;
      }catch(e){return}
    }
    var l=document.createElement('link');l.rel='stylesheet';l.href='thalaivar.css';document.head.appendChild(l);
    var s=document.createElement('script');s.src='thalaivar.js?v=85';s.defer=true;document.body.appendChild(s);
  }
  function schedule(){setTimeout(function(){if('requestIdleCallback' in window)try{requestIdleCallback(load,{timeout:2500});return}catch(e){}setTimeout(load,600)},2000)}
  function visible(){var a=document.getElementById('appShell');return a&&getComputedStyle(a).display!=='none'}
  function boot(){
    if(visible()){schedule();return}
    var a=document.getElementById('appShell');if(!a){schedule();return}
    var mo=new MutationObserver(function(){if(visible()){mo.disconnect();schedule()}});
    mo.observe(a,{attributes:true,attributeFilter:['style','class']});
  }
  if(document.readyState==='complete')boot();else addEventListener('load',boot,{once:true});
})();
