
(function(){
  'use strict';
  function refresh(){
    try{ if(typeof renderDash==='function')renderDash(); }catch(e){}
    try{ if(typeof renderHabits==='function')renderHabits(); }catch(e){}
    try{ if(typeof renderPomLog==='function')renderPomLog(); }catch(e){}
    try{ if(typeof renderTasks==='function')renderTasks(); }catch(e){}
  }
  // The extension just force-pushed this account; pull it (and push anything only this tab has) right away.
  window.addEventListener('message',function(e){
    var d=e.data;
    if(!d||d.from!=='M2028_EXT'||d.type!=='FORCE_SYNC')return;
    try{
      var run;
      if(typeof doManualSync==='function')run=doManualSync();
      else if(typeof pull==='function')run=pull().then(function(){if(typeof pushAll==='function')return pushAll(true)});
      Promise.resolve(run).then(refresh).catch(function(){});
    }catch(err){}
  });
})();
