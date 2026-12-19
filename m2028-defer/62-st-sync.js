
(function(){'use strict';
  var ua=navigator.userAgent||'';
  // Touch + small-screen is meant to catch phones that slip past the UA check, but 900px as the cutoff is
  // too generous: a lot of real MacBooks (13" Pro/Air at default Retina scaling) report a logical screen
  // resolution of 1280x800, so a laptop whose browser reports any touch points (e.g. some privacy-hardened
  // browsers report a nonzero maxTouchPoints even with no touchscreen) gets misclassified as a phone and
  // loses the extension/download button entirely. No real phone's logical width or height is anywhere near
  // a laptop's, so tightening this to 540 keeps real phones covered while leaving laptops alone.
  var phone=/Android|iPhone|iPod|iPad|Mobile/i.test(ua)||(navigator.maxTouchPoints>1&&Math.min(screen.width,screen.height)<540)||!!(window.Capacitor&&Capacitor.isNativePlatform&&Capacitor.isNativePlatform());
  if(phone){
    document.documentElement.classList.add('m2028-phone');
    var st=document.createElement('style');st.id='m2028-phone-css';
    st.textContent='html.m2028-phone #extOpenBtn{display:none!important}';
    document.head.appendChild(st);
  }
  function today(){var d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');}
  function render(){try{window.renderScreenTimeWidget&&window.renderScreenTimeWidget();}catch(e){}}
  // the extension (laptop) hands over its time stats -> kept on this device, then shared to the account by the widget
  window.addEventListener('message',function(e){
    var d=e.data;if(!d||d.from!=='M2028_EXT')return;
    var v=null;
    if(d.type==='TIME_STATS')v=d.stats||d.value;
    else if(d.type==='EXT_DATA'&&/time_?stats/i.test(String(d.key||'')))v=d.value;
    if(!v||typeof v!=='object')return;
    var t=today(),day=v[t]||(v.totalSeconds!=null?v:null);
    var got=false,m={};
    try{m=JSON.parse(localStorage.getItem('m2028_time_stats')||'{}')||{};}catch(x){m={};}
    Object.keys(v).forEach(function(k){
      if(!/^\d{4}-\d{2}-\d{2}$/.test(k))return;
      var dd=v[k];if(!dd||!dd.totalSeconds)return;
      m[k]=(d.device&&k===t)?Object.assign({},dd,{device:d.device}):dd;got=true;
    });
    if(!got){
      if(!day||!day.totalSeconds)return;
      if(d.device)day=Object.assign({},day,{device:d.device});
      m[t]=day;
    }
    try{Object.keys(m).sort().slice(0,-10).forEach(function(k){delete m[k];});localStorage.setItem('m2028_time_stats',JSON.stringify(m));}catch(x){}
    render();
  });
  function ask(){try{window.postMessage({from:'M2028_PAGE',type:'TIME_REQUEST'},'*');}catch(e){}}
  setTimeout(ask,2500);
  setInterval(function(){if(!document.hidden){ask();render();}},30000);
  document.addEventListener('visibilitychange',function(){if(!document.hidden){ask();setTimeout(render,400);}});
})();
