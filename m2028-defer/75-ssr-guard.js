
/* Susurrus: (1) ignore synthetic seeks, (2) undo any jump the user did not ask for, (3) play from an in-memory copy so duration/seek never depend on server Range support */
(function(){var A=document.getElementById('nsdraudio');if(!A)return;var last=0,userAt=0,blob=false,loading=false,warned=0;
function mark(){userAt=Date.now();try{window.__ssrAllow&&window.__ssrAllow()}catch(e){}}
var sk=document.getElementById('ssrSeek');if(sk)['pointerdown','touchstart','keydown','mousedown'].forEach(function(n){sk.addEventListener(n,mark,{passive:true})});
var _s=window.nsdrSeek;if(typeof _s==='function')window.nsdrSeek=function(){var ev=window.event;if(ev&&ev.isTrusted===false)return;mark();return _s.apply(this,arguments)};
var _r=window.nsdrRestart;if(typeof _r==='function')window.nsdrRestart=function(){mark();last=0;return _r.apply(this,arguments)};
try{if(navigator.mediaSession){['seekbackward','seekforward'].forEach(function(a){var o=function(){mark();A.currentTime=Math.max(0,Math.min(A.duration||1e9,A.currentTime+(a==='seekforward'?10:-10)))};navigator.mediaSession.setActionHandler(a,o)});
navigator.mediaSession.setActionHandler('seekto',function(d){mark();if(d&&d.seekTime!=null)A.currentTime=d.seekTime})}}catch(e){}
A.addEventListener('timeupdate',function(){var t=A.currentTime;if(Date.now()-userAt>2500&&Math.abs(t-last)>15&&!A.paused){A.currentTime=last;if(Date.now()-warned>8e3){warned=Date.now();try{banner('Playback jumped on its own, so I put it back')}catch(e){}}return}last=t});
A.addEventListener('ended',function(){last=0});
var _t=window.toggleNSDR;if(typeof _t==='function')window.toggleNSDR=function(){
if(A.paused&&!blob&&!loading&&window.fetch&&window.URL&&URL.createObjectURL){loading=true;var src=(A.querySelector('source')||{}).src||A.currentSrc;try{banner('Loading audio…')}catch(e){}
fetch(src).then(function(r){if(!r.ok)throw 0;return r.blob()}).then(function(b){A.src=URL.createObjectURL(new Blob([b],{type:'audio/mpeg'}));blob=true;A.load()}).catch(function(){}).then(function(){loading=false;_t()});return}
if(loading)return;return _t()}})();
