
(function(){
  'use strict';
  function $(id){return document.getElementById(id)}
  var MAP={
    plan:{panel:'fpOutWrap',btn:'fpDetailsBtn',card:null,onLbl:'Hide full plan',offLbl:'Full plan & food'},
    log:{panel:'bdLogPanel',card:'bdLogDrawer'},
    miles:{panel:'bdMilesPanel',card:'bdMilesDrawer'},
    rem:{panel:'bdRemPanel',card:'actRemCard'}
  };
  function setOpen(key,open){
    var m=MAP[key];if(!m)return;
    var p=$(m.panel);if(!p)return;
    p.style.display=open?'':'none';
    if(m.card){var c=$(m.card);if(c)c.classList.toggle('is-open',open);var hd=c&&c.querySelector('.bd-drawer-hd');if(hd)hd.setAttribute('aria-expanded',open?'true':'false')}
    if(m.btn){var b=$(m.btn);if(b){b.setAttribute('aria-expanded',open?'true':'false');b.textContent=open?m.onLbl:m.offLbl}}
  }
  window.bdToggleSection=function(key,force){
    var m=MAP[key];if(!m)return;
    var p=$(m.panel);if(!p)return;
    var open=(typeof force==='boolean')?force:(p.style.display==='none');
    setOpen(key,open);
  };
  window.bdOpenLog=function(){
    setOpen('log',true);
    var d=$('bdLogDrawer');
    if(d&&d.scrollIntoView)try{d.scrollIntoView({behavior:'smooth',block:'nearest'})}catch(e){}
    setTimeout(function(){var w=$('mWt');if(w)try{w.focus()}catch(e){}},180);
  };
  function syncSummaries(){
    var dcEl=$('bodyDailyDone');
    if(dcEl){
      var done=false;
      try{var r=window.getDailyCheck&&window.getDailyCheck();done=!!(r&&r.ex&&r.workout&&r.food)}catch(e){}
      dcEl.hidden=!done;
    }
    var logSum=$('bdLogSum');
    if(logSum){
      var wt=null,bf=null;
      try{var ml=S.go('ml',[]);if(Array.isArray(ml)){for(var i=ml.length-1;i>=0;i--){if(ml[i]&&ml[i].wt){wt=ml[i].wt;break}}}}catch(e){}
      try{var bfl=S.go('bfLog',[]);if(Array.isArray(bfl)&&bfl.length)bf=bfl[bfl.length-1].val}catch(e){}
      var parts=[];
      if(wt!==null)parts.push(wt+' kg');
      if(bf!==null)parts.push(bf+'% BF');
      logSum.textContent=parts.length?('Latest: '+parts.join(' · ')):'Not logged yet';
    }
    var mSum=$('bdMilesSum');
    if(mSum){
      try{
        var ms=(typeof getMiles==='function')?getMiles():[];
        var bfl2=S.go('bfLog',[]);
        var curBF=(Array.isArray(bfl2)&&bfl2.length)?bfl2[bfl2.length-1].val:18;
        var hit=0,next=null;
        ms.forEach(function(x){if(curBF<=x.v)hit++;else if(!next||x.v>next.v)next=x});
        if(!ms.length)mSum.textContent='None yet';
        else if(hit>=ms.length)mSum.textContent='All '+ms.length+' reached';
        else mSum.textContent=hit+'/'+ms.length+' · Next: '+next.v+'% BF';
      }catch(e){mSum.textContent='View goals'}
    }
    var rSum=$('bdRemSum');
    if(rSum){
      try{
        var cfg=window.m2028Activity&&window.m2028Activity.get();
        var active=[];
        if(cfg&&cfg.ex&&cfg.ex.on)active.push('Exercise '+cfg.ex.time);
        if(cfg&&cfg.walk&&cfg.walk.on)active.push('Walk '+cfg.walk.time);
        rSum.textContent=active.length?active.join(' · '):'Off';
      }catch(e){rSum.textContent='Off'}
    }
  }
  window.bdSyncSummaries=syncSummaries;

  ['renderBody','renderDailyCheck','toggleDailyCheck','saveBF','saveMeasure'].forEach(function(name){
    var orig=window[name];
    if(typeof orig==='function'&&!orig.__bdCalm){
      var w=function(){var r=orig.apply(this,arguments);try{syncSummaries()}catch(e){}return r};
      w.__bdCalm=1;window[name]=w;
    }
  });
  function boot(){
    syncSummaries();
    try{
      var cfg=window.m2028Activity&&window.m2028Activity.get();
      if(cfg&&((cfg.ex&&cfg.ex.on)||(cfg.walk&&cfg.walk.on)))setOpen('rem',true);
    }catch(e){}
    var card=$('actRemCard');
    if(card)card.addEventListener('change',function(){setTimeout(syncSummaries,40)});
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot);else boot();
})();
