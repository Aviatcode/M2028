
/* Susurrus: (1) ignore synthetic seeks, (2) undo any jump the user did not ask for,
   (3) play from a local cached/in-memory copy so duration/seek never depend on server Range support,
   (4) optional one-tap "Save for offline" toggle (CacheStorage with IndexedDB fallback) so the APK stays ~2.9 MB by default. */
(function(){
var A=document.getElementById('nsdraudio');if(!A)return;
var last=0,userAt=0,blob=false,loading=false,warned=0,dlBusy=false,blobUrl=null;
var CACHE_NAME='m2028-offline-audio',IDB_NAME='m2028_offline_audio',IDB_STORE='files',KEY='sussurus1';
var remoteSrc=(function(){try{var s=A.querySelector('source');return (s&&(s.getAttribute('src')||s.src))||A.currentSrc||'https://aviatcode.github.io/M2028/sussurus1.mp3'}catch(e){return'https://aviatcode.github.io/M2028/sussurus1.mp3'}})();
var absKey=remoteSrc;try{absKey=new URL(remoteSrc,location.href).href}catch(e){}

function idbOpen(){return new Promise(function(res,rej){try{var r=indexedDB.open(IDB_NAME,1);r.onupgradeneeded=function(){r.result.createObjectStore(IDB_STORE)};r.onsuccess=function(){res(r.result)};r.onerror=function(){rej(r.error)}}catch(e){rej(e)}})}
function idbGet(){return idbOpen().then(function(d){return new Promise(function(res){try{var q=d.transaction(IDB_STORE,'readonly').objectStore(IDB_STORE).get(KEY);q.onsuccess=function(){d.close();res(q.result||null)};q.onerror=function(){d.close();res(null)}}catch(e){res(null)}})}).catch(function(){return null})}
function idbPut(b){return idbOpen().then(function(d){return new Promise(function(res,rej){try{var t=d.transaction(IDB_STORE,'readwrite');t.objectStore(IDB_STORE).put(b,KEY);t.oncomplete=function(){d.close();res(true)};t.onerror=function(){d.close();rej(t.error)}}catch(e){rej(e)}})})}
function idbDel(){return idbOpen().then(function(d){return new Promise(function(res){try{var t=d.transaction(IDB_STORE,'readwrite');t.objectStore(IDB_STORE).delete(KEY);t.oncomplete=t.onerror=function(){d.close();res(true)}}catch(e){res(false)}})}).catch(function(){return false})}

function readCachedBlob(){
  var tryCache=(typeof caches!=='undefined'&&caches&&caches.open)
    ? caches.open(CACHE_NAME).then(function(c){return c.match(absKey)}).then(function(r){return r?r.blob():null}).catch(function(){return null})
    : Promise.resolve(null);
  return tryCache.then(function(b){return b||idbGet()});
}
function saveCachedBlob(b){
  if(typeof caches!=='undefined'&&caches&&caches.open){
    return caches.open(CACHE_NAME).then(function(c){
      return c.put(absKey,new Response(b,{headers:{'Content-Type':'audio/mpeg'}}));
    }).then(function(){return true}).catch(function(){return idbPut(b)});
  }
  return idbPut(b);
}
function clearCachedBlob(){
  var p1=(typeof caches!=='undefined'&&caches&&caches.open)
    ? caches.open(CACHE_NAME).then(function(c){return c.delete(absKey)}).catch(function(){return false})
    : Promise.resolve(false);
  return Promise.all([p1,idbDel()]).then(function(){return true});
}
function hasCached(){return readCachedBlob().then(function(b){return !!(b&&b.size>0)})}

function applyBlob(b){
  try{if(blobUrl)URL.revokeObjectURL(blobUrl)}catch(e){}
  blobUrl=URL.createObjectURL(b.type==='audio/mpeg'?b:new Blob([b],{type:'audio/mpeg'}));
  A.src=blobUrl;blob=true;A.load();
}
function fmtMb(n){return (n/1048576).toFixed(1).replace(/\.0$/,'')+' MB'}
function note(m){try{if(typeof banner==='function')banner(m)}catch(e){}}

function mark(){userAt=Date.now();try{window.__ssrAllow&&window.__ssrAllow()}catch(e){}}
var sk=document.getElementById('ssrSeek');if(sk)['pointerdown','touchstart','keydown','mousedown'].forEach(function(n){sk.addEventListener(n,mark,{passive:true})});
var _s=window.nsdrSeek;if(typeof _s==='function')window.nsdrSeek=function(){var ev=window.event;if(ev&&ev.isTrusted===false)return;mark();return _s.apply(this,arguments)};
var _r=window.nsdrRestart;if(typeof _r==='function')window.nsdrRestart=function(){mark();last=0;return _r.apply(this,arguments)};
try{if(navigator.mediaSession){['seekbackward','seekforward'].forEach(function(a){var o=function(){mark();A.currentTime=Math.max(0,Math.min(A.duration||1e9,A.currentTime+(a==='seekforward'?10:-10)))};navigator.mediaSession.setActionHandler(a,o)});
navigator.mediaSession.setActionHandler('seekto',function(d){mark();if(d&&d.seekTime!=null)A.currentTime=d.seekTime})}}catch(e){}
A.addEventListener('timeupdate',function(){var t=A.currentTime;if(Date.now()-userAt>2500&&Math.abs(t-last)>15&&!A.paused){A.currentTime=last;if(Date.now()-warned>8e3){warned=Date.now();note('Playback jumped on its own, so I put it back')}return}last=t});
A.addEventListener('ended',function(){last=0});

var _t=window.toggleNSDR;
if(typeof _t==='function')window.toggleNSDR=function(){
  if(A.paused&&!blob&&!loading&&window.fetch&&window.URL&&URL.createObjectURL){
    loading=true;
    readCachedBlob().then(function(cb){
      if(cb&&cb.size>0){applyBlob(cb);return true}
      note('Loading audio\u2026');
      return fetch(remoteSrc).then(function(r){if(!r.ok)throw 0;return r.blob()}).then(function(b){applyBlob(b);return true});
    }).catch(function(){note('Offline \u2014 tap "Save for offline" when online.')}).then(function(){loading=false;_t()});
    return;
  }
  if(loading)return;
  return _t();
};

/* ---------- One-tap Offline Download Toggle ---------- */
function injectBtn(){
  if(document.getElementById('ssrOfflineRow'))return;
  var hint=document.querySelector('#ssrCard .ssr-hint')||document.querySelector('.ssr-hint');
  if(!hint||!hint.parentNode)return;
  var row=document.createElement('div');
  row.id='ssrOfflineRow';
  row.style.cssText='display:flex;justify-content:center;padding:0 18px 14px';
  var btn=document.createElement('button');
  btn.id='ssrOfflineBtn';
  btn.type='button';
  btn.style.cssText='display:inline-flex;align-items:center;gap:6px;padding:6px 12px;border-radius:18px;border:1px solid var(--b2);background:var(--s2);color:var(--tx);font:inherit;font-size:12px;cursor:pointer';
  row.appendChild(btn);
  hint.parentNode.insertBefore(row,hint.nextSibling);
  var dlSvg='<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v11M7 11l5 5 5-5M5 20h14"/></svg>';
  var okSvg='<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l5 5L19 7"/></svg>';
  function setUI(state,extra){
    if(state==='cached'){btn.innerHTML=okSvg+'<span>Offline ready'+(extra?' ('+extra+')':'')+' \u00b7 Remove</span>';btn.style.borderColor='var(--ai)';btn.disabled=false}
    else if(state==='loading'){btn.textContent=extra||'Downloading\u2026';btn.disabled=true;btn.style.borderColor='var(--b2)'}
    else{btn.innerHTML=dlSvg+'<span>Save for offline (~10 MB)</span>';btn.style.borderColor='var(--b2)';btn.disabled=false}
  }
  setUI('idle');
  readCachedBlob().then(function(b){if(b&&b.size>0)setUI('cached',fmtMb(b.size))});
  btn.addEventListener('click',function(){
    if(dlBusy)return;
    dlBusy=true;
    hasCached().then(function(isOn){
      if(isOn){
        return clearCachedBlob().then(function(){
          if(blob&&A.paused){try{if(blobUrl)URL.revokeObjectURL(blobUrl)}catch(e){}blobUrl=null;blob=false;A.removeAttribute('src');A.load()}
          setUI('idle');note('Removed offline ambient audio.');
        });
      }
      setUI('loading','Downloading\u2026');
      return fetch(remoteSrc).then(function(resp){
        if(!resp.ok)throw new Error('HTTP '+resp.status);
        var total=Number(resp.headers.get('content-length')||0);
        if(!resp.body||!resp.body.getReader)return resp.blob();
        var reader=resp.body.getReader(),parts=[],got=0,lastPct=-1;
        function pump(){
          return reader.read().then(function(step){
            if(step.done)return new Blob(parts,{type:'audio/mpeg'});
            parts.push(step.value);got+=step.value.byteLength;
            if(total>0){var pc=Math.min(100,Math.round(got/total*100));if(pc!==lastPct){lastPct=pc;setUI('loading','Downloading '+pc+'%')}}
            else setUI('loading','Downloading '+fmtMb(got));
            return pump();
          });
        }
        return pump();
      }).then(function(b){
        return saveCachedBlob(b).then(function(){applyBlob(b);setUI('cached',fmtMb(b.size));note('Saved ambient audio for offline ('+fmtMb(b.size)+').')});
      }).catch(function(err){
        setUI('idle');note('Could not download audio'+(err&&err.message?' ('+err.message+')':'')+'. Check connection and retry.');
      });
    }).then(function(){dlBusy=false},function(){dlBusy=false});
  });
}
window.m2028NsdrOffline={status:hasCached,clear:clearCachedBlob};
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',injectBtn);else injectBtn();
})();
