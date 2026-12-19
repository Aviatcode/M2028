
/* Susurrus: when it is paused and the page goes to the background / screen locks, release the audio so iOS drops its lock-screen "Now Playing" card.
   Position is kept and restored the moment the page is visible again. */
(function(){var A=document.getElementById('nsdraudio');if(!A)return;var held=null;
function clearCard(){try{if(navigator.mediaSession&&(A.paused||A.ended)){navigator.mediaSession.metadata=null;navigator.mediaSession.playbackState='none'}}catch(e){}}
function release(){clearCard();if(held||!A.paused||A.ended)return;var src=A.currentSrc||'';if(src.indexOf('blob:')!==0)return;
 held={src:A.src,t:A.currentTime};try{A.removeAttribute('src');A.load()}catch(e){held=null}}
function restore(){if(!held)return;var h=held;held=null;
 try{A.src=h.src;A.load();A.addEventListener('loadedmetadata',function f(){A.removeEventListener('loadedmetadata',f);try{window.__ssrAllow&&window.__ssrAllow();A.currentTime=h.t}catch(e){}})}catch(e){}}
document.addEventListener('visibilitychange',function(){document.hidden?release():restore()});
window.addEventListener('pagehide',release);window.addEventListener('pageshow',restore);
A.addEventListener('pause',clearCard);
})();
