
(function(){
  'use strict';
  var SKIP={m_guestMode:1,m_hadSession:1,m_sync_dirty:1,m_theme_dummy:1};
  function note(t){try{banner(t)}catch(e){}}
  /* ---- 1. backup / restore (one JSON file with everything) ---- */
  window.m2028Backup={
    export:function(){
      try{
        var d={};for(var i=0;i<localStorage.length;i++){var k=localStorage.key(i);if(k&&k.indexOf('m_')===0&&!SKIP[k])d[k]=localStorage.getItem(k)}
        var json=JSON.stringify({app:'M2028',v:1,at:new Date().toISOString(),data:d});
        var t=new Date();var fname='M2028-backup-'+t.getFullYear()+'-'+String(t.getMonth()+1).padStart(2,'0')+'-'+String(t.getDate()).padStart(2,'0')+'.json';
        var SI=window.Capacitor&&window.Capacitor.Plugins&&window.Capacitor.Plugins.ShareInbox;
        if(SI&&typeof SI.saveAndShareFile==='function'&&window.Capacitor.isNativePlatform&&window.Capacitor.isNativePlatform()){
          Promise.resolve(SI.saveAndShareFile({filename:fname,content:json,mime:'application/json'})).then(function(){note('Backup ready to save or share.')}).catch(function(){note('Could not export the backup.')});
          return;
        }
        var blob=new Blob([json],{type:'application/json'});
        var a=document.createElement('a');a.href=URL.createObjectURL(blob);
        a.download=fname;
        document.body.appendChild(a);a.click();a.remove();setTimeout(function(){URL.revokeObjectURL(a.href)},4000);
        note('Backup downloaded.');
      }catch(e){note('Could not create the backup.')}
    },
    import:function(inp){
      var f=inp.files&&inp.files[0];inp.value='';if(!f)return;
      var r=new FileReader();
      r.onerror=function(){note('Could not read that file.')};
      r.onload=function(){
        try{
          var j=JSON.parse(r.result);if(!j||j.app!=='M2028'||!j.data||typeof j.data!=='object')throw 0;
          var keys=Object.keys(j.data).filter(function(k){return k.indexOf('m_')===0&&!SKIP[k]&&typeof j.data[k]==='string'});
          if(!keys.length)throw 0;
          if(!confirm('Restore '+keys.length+' items from this backup?\n\nThis replaces the matching data on this device.'))return;
          keys.forEach(function(k){
            try{localStorage.setItem(k,j.data[k]);var v=JSON.parse(j.data[k]);if(window.S&&S.s)S.s(k.slice(2),v)}catch(e){}
          });
          note('Backup restored. Reloading…');setTimeout(function(){location.reload()},900);
        }catch(e){note('That is not a valid M2028 backup file.')}
      };
      r.readAsText(f);
    }
  };
  /* ---- 2. app icon badge = habits still to tick today (Chrome, Edge, Brave, installed iPhone/iPad app) ---- */
  function badge(){
    try{
      if(!('setAppBadge' in navigator))return;
      var sh=document.getElementById('appShell');if(!sh||sh.style.display==='none')return;
      var done=(S.go('hd',{})[TK()])||{},left=getTHabs().filter(function(h){return !done[h.id]}).length;
      if(left>0)navigator.setAppBadge(left).catch(function(){});else navigator.clearAppBadge&&navigator.clearAppBadge().catch(function(){});
    }catch(e){}
  }
  setInterval(badge,20000);setTimeout(badge,2500);
  document.addEventListener('visibilitychange',function(){if(document.hidden)badge()});
  /* ---- 3. keyboard shortcuts (laptop / Linux / iPad keyboard) ---- */
  document.addEventListener('keydown',function(e){
    var t=e.target,tag=t&&t.tagName;
    if(tag==='INPUT'||tag==='TEXTAREA'||tag==='SELECT'||(t&&t.isContentEditable))return;
    if(e.ctrlKey||e.metaKey||e.defaultPrevented)return;
    var sh=document.getElementById('appShell');if(!sh||sh.style.display==='none'||document.querySelector('.ov.op, #m2028Tour'))return;
    if(e.altKey&&/^[1-9]$/.test(e.key)){
      var tabs=document.querySelectorAll('.tnb .nb'); if(!tabs.length||!tabs[0].offsetParent)tabs=document.querySelectorAll('.bnb .bnbt');
      var el=tabs[+e.key-1];if(el){e.preventDefault();el.click()}return;
    }
    if(e.altKey&&(e.key==='p'||e.key==='P')&&typeof pomToggle==='function'){e.preventDefault();pomToggle();return}
    if(!e.altKey&&!e.shiftKey&&(e.key==='n'||e.key==='N')){
      e.preventDefault();try{showV('dash')}catch(_){}
      setTimeout(function(){var i=document.getElementById('tskInp');if(i){i.scrollIntoView({block:'center',behavior:'smooth'});i.focus()}},80);
    }
  });
  /* ---- 4. silent offline/online sync (no popup banners) ---- */
  /* ---- 5. alert() is blocked or suppressed in some browsers and installed apps: show it in the app instead ---- */
  var _al=window.alert;
  window.alert=function(m){try{note(String(m))}catch(e){try{_al.call(window,m)}catch(_){}}};
})();
