
/* Pomodoro smart device behaviour.
   LAPTOP/desktop: when the device sleeps / shuts down / the browser closes, the timer pauses at the moment it went off (kept local, other devices keep running).
   PHONE/tablet: the timer never pauses - it is wall-clock based and every phase change plays a sound (works offline). Background keep-alive is a truly silent (all-zero) track that plays only while a pomodoro runs, with lock-screen play/pause that syncs to your other devices.
   Every device: after being offline/closed, the timer jumps to the correct phase of the chain and keeps playing automatically. */
(function(){
var UA=navigator.userAgent,PHONE=/Android|iPhone|iPad|iPod|Mobile/i.test(UA)||(navigator.platform==="MacIntel"&&navigator.maxTouchPoints>1),LAPTOP=!PHONE,GAP=20000,HB="m2028_hb",HOLD="m2028_hold";
function rd(){try{return JSON.parse(localStorage.getItem(POM_KEY)||"null")}catch(e){return null}}
function wr(s){try{localStorage.setItem(POM_KEY,JSON.stringify(s))}catch(e){}}
function ff(st){var now=Date.now(),done=[],n=0,tot=st.tot||4;
 while(st.run&&st.endTs&&st.endTs<=now&&n++<80){
  if(st.mode==="focus"){st.cur=(st.cur||0)+1;done.push(st.endTs);var len=st.cur%tot===0?PLB:PB;st.mode="break";st.phaseLen=len;st.endTs+=len*1e3}
  else if(st.cur>=tot){st.run=false;st.mode="focus";st.phaseLen=PF;st.rem=PF;st.cur=0;st.endTs=null}
  else{st.mode="focus";st.phaseLen=PF;st.endTs+=PF*1e3}}
 if(st.run)st.rem=Math.max(0,Math.round((st.endTs-now)/1e3));
 return done}
function log(ts,sub){try{var L=S.go("pomSessions",[]),d=new Date(ts),k=d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0"),t=d.toLocaleTimeString("en-IN",{hour:"2-digit",minute:"2-digit"});
 if(L.some(function(x){return x.d===k&&x.t===t}))return;
 L.push({d:k,sub:sub||"General",dur:PF,t:t});S.s("pomSessions",L);var p=S.go("pd",{});p[k]=(p[k]||0)+1;S.s("pd",p)}catch(e){}}
window.m2028FF=ff;window.m2028Log=log;
/* laptop: detect that the device was off and freeze the timer where it stopped */
function checkSleep(){if(!LAPTOP)return false;var st=rd(),hb=+localStorage.getItem(HB)||0,now=Date.now();
 if(!st||!st.run||!st.endTs||!hb||now-hb<GAP)return false;
 st.rem=Math.max(1,Math.round((st.endTs-hb)/1e3));st.run=false;st.endTs=null;st.sleepPaused=1;wr(st);
 try{localStorage.setItem(HOLD,"1")}catch(e){}
 try{clearInterval(pomInt);pomRun=false;pomRem=st.rem;updatePomUI();stopLiveNotifLoop();banner("\uD83D\uDCBB Laptop was off \u2014 timer paused. Tap Resume to continue.")}catch(e){}
 return true}
/* phase-change cue: rising = focus starts, falling = break starts */
function cue(mode){return;if(typeof pomSoundMuted==="function"&&pomSoundMuted())return;var c=getAudioCtx();if(!c)return;var f=mode==="break"?[784,587,440]:[523,659,880],go=function(){f.forEach(function(hz,i){var o=c.createOscillator(),g=c.createGain(),t=c.currentTime+2.7+i*.22;o.type="triangle";o.frequency.value=hz;g.gain.setValueAtTime(1e-4,t);g.gain.linearRampToValueAtTime(.4,t+.03);g.gain.exponentialRampToValueAtTime(1e-4,t+.35);o.connect(g);g.connect(c.destination);o.start(t);o.stop(t+.4)})};
 c.state==="suspended"?c.resume().then(go,go):go()}
var oh=window.handlePomComplete;
if(typeof oh==="function")window.handlePomComplete=function(){var r=oh.apply(this,arguments);try{if(pomRun&&!extOwnsPomoAudio())cue(pomMode)}catch(e){}return r};
var ol=window.loadPomState;
if(typeof ol==="function")window.loadPomState=function(){try{if(!checkSleep()){var st=rd();if(st&&st.run&&st.endTs&&st.endTs<=Date.now()){ff(st).forEach(function(t){log(t,st.sub)});wr(st)}}}catch(e){}return ol.apply(this,arguments)};
var oc=window.completeIfExpired;
if(typeof oc==="function")window.completeIfExpired=function(){
 try{if(checkSleep())return;var st=rd();
  if(st&&st.run&&st.endTs&&Date.now()-st.endTs>5000){var late=Date.now()-st.endTs;
   if(extOwnsPomoAudio()){clearInterval(pomInt);pomRun=false;pomRem=0;updatePomUI();_pomClearSyncFallback();_pomSyncFallback=setTimeout(function(){_pomSyncFallback=null;ff(st).forEach(function(t){log(t,st.sub)});wr(st);window.loadPomState();updatePomUI();try{updateLiveNotification()}catch(e){}savePomState()},6000);return}
   ff(st).forEach(function(t){log(t,st.sub)});wr(st);clearInterval(pomInt);pomRun=false;
   window.loadPomState();updatePomUI();try{updateLiveNotification()}catch(e){}savePomState();
   if(late<9e4&&pomRun&&pomMode==="break"){pomSound("session")}return}}catch(e){}
 return oc.apply(this,arguments)};
/* Background keep-alive (phone/tablet) + lock-screen remote.
   A REAL silent track (every sample is exactly 0, so it is inaudible at any volume - the old one was a 5% square wave) loops ONLY while a pomodoro is running.
   It keeps the page alive with the screen off (timer, phase sounds, cloud sync), and the lock-screen / notification Play-Pause buttons control the pomodoro,
   which is then synced to your other devices. Every device also holds a Web Lock while running so Chrome does not freeze the page. */
var KA={a:null,pend:0,last:0,metaOn:0,idleT:null,lock:0,lockRel:null,ms:("mediaSession"in navigator)?navigator.mediaSession:null};
function kaOn(){try{return localStorage.getItem("m2028_ka")!=="0"}catch(e){return true}}
function nsdrOn(){var N=document.getElementById("nsdraudio");return!!(N&&!N.paused&&!N.ended)}
function kaWant(){return PHONE&&kaOn()&&pomRun&&!nsdrOn()}
function kaMk(){if(KA.a)return KA.a;var sr=8000,n=sr*10,b=new ArrayBuffer(44+n*2),v=new DataView(b);
 function w(o,t){for(var i=0;i<t.length;i++)v.setUint8(o+i,t.charCodeAt(i))}
 w(0,"RIFF");v.setUint32(4,36+n*2,true);w(8,"WAVEfmt ");v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,sr,true);v.setUint32(28,sr*2,true);v.setUint16(32,2,true);v.setUint16(34,16,true);w(36,"data");v.setUint32(40,n*2,true);
 var a=new Audio(URL.createObjectURL(new Blob([b],{type:"audio/wav"})));a.loop=true;a.preload="auto";a.setAttribute("playsinline","");
 a.addEventListener("pause",function(){setTimeout(function(){if(kaWant()&&a.paused)kaPlay()},400)});
 KA.a=a;return a}
function kaPlay(){try{var p=kaMk().play();if(p&&p.catch)p.catch(function(){KA.pend=1})}catch(e){KA.pend=1}}
function kaHandlers(){var ms=KA.ms;if(!ms)return;
 function pl(){if(pomRun)return;try{if(pomCur===0&&pomMode==="focus"&&pomRem>=PF){_pomPickedSub=_sub||_pomPickedSub||"General";beginPomSession()}else pomToggle()}catch(e){}}
 function pa(){if(pomRun){try{pomToggle()}catch(e){}}}
 [["play",pl],["pause",pa],["stop",pa]].forEach(function(x){try{ms.setActionHandler(x[0],x[1])}catch(e){}})}
function kaMeta(paused){var ms=KA.ms;if(!ms)return;KA.last=Date.now();
 try{var left=Math.max(0,Math.ceil(pomRem/60)),foc=pomMode==="focus",ses=Math.min(pomTot,pomCur+(foc?1:0));
  ms.metadata=new MediaMetadata({title:(paused?"Paused \u00B7 ":(foc?"Focus \u00B7 ":"Break \u00B7 "))+left+" min left",artist:(_sub||"Pomodoro")+" \u00B7 session "+ses+"/"+pomTot,album:"M2028",artwork:[{src:"icon-192.png",sizes:"192x192",type:"image/png"},{src:"icon-512.png",sizes:"512x512",type:"image/png"}]});
  ms.playbackState=paused?"paused":"playing";kaHandlers();KA.metaOn=1;
  if(ms.setPositionState)ms.setPositionState({duration:Math.max(1,pomPhaseLen),position:Math.min(pomPhaseLen,Math.max(0,pomPhaseLen-pomRem)),playbackRate:1})}catch(e){}}
function kaClear(){var ms=KA.ms;if(ms&&KA.metaOn&&!nsdrOn()){try{ms.metadata=null;ms.playbackState="none"}catch(e){}}KA.metaOn=0;clearTimeout(KA.idleT);KA.idleT=null}
function kaLock(on){try{if(!navigator.locks||!navigator.locks.request)return;
 if(on&&!KA.lock){KA.lock=1;navigator.locks.request("m2028-pomo",function(){return new Promise(function(r){KA.lockRel=r})}).catch(function(){KA.lock=0})}
 else if(!on&&KA.lock){KA.lock=0;if(KA.lockRel){KA.lockRel();KA.lockRel=null}}}catch(e){}}
function kaRefresh(){try{
 kaLock(!!pomRun);
 if(kaWant()){clearTimeout(KA.idleT);KA.idleT=null;if(!KA.a||KA.a.paused)kaPlay();
  if(KA.ms&&(!KA.ms.metadata||Date.now()-KA.last>15000||KA.ms.playbackState!=="playing"))kaMeta(false)}
 else{if(KA.a&&!KA.a.paused)KA.a.pause();
  if(PHONE&&kaOn()&&!pomRun&&!nsdrOn()&&(pomCur>0||pomRem<pomPhaseLen-1)){if(!KA.metaOn||KA.ms&&KA.ms.playbackState!=="paused")kaMeta(true);if(!KA.idleT)KA.idleT=setTimeout(kaClear,9e5)}
  else if(KA.metaOn&&!nsdrOn())kaClear()}
}catch(e){}}
window.m2028KeepAlive=kaRefresh;
var oup=window.updatePomUI;if(typeof oup==="function")window.updatePomUI=function(){var r=oup.apply(this,arguments);kaRefresh();return r};
function kaGesture(){if(KA.pend){KA.pend=0;kaRefresh()}
 if(PHONE&&typeof IS_IOS!=="undefined"&&IS_IOS&&!kaGesture.u&&kaOn()){kaGesture.u=1;try{var p=kaMk().play();if(p&&p.then)p.then(function(){if(!kaWant())KA.a.pause()},function(){kaGesture.u=0})}catch(e){kaGesture.u=0}}}
["touchend","pointerup","click"].forEach(function(ev){document.addEventListener(ev,kaGesture,{capture:true,passive:true})});
document.addEventListener("visibilitychange",kaRefresh);window.addEventListener("pageshow",kaRefresh);
(function(){var sel=document.getElementById("pomKAsel"),lb=document.getElementById("pomKA");if(!lb)return;if(!PHONE){lb.style.display="none";return}if(sel){sel.value=kaOn()?"1":"0";sel.addEventListener("change",function(){try{localStorage.setItem("m2028_ka",sel.value)}catch(e){}kaRefresh()})}})();
function beat(){if(LAPTOP){checkSleep();try{localStorage.setItem(HB,Date.now())}catch(e){}}try{if(document.hidden&&window.m2028ApplyRemote)window.m2028ApplyRemote();kaRefresh()}catch(e){}}
try{var wk=new Worker(URL.createObjectURL(new Blob(["setInterval(function(){postMessage(1)},1000)"],{type:"text/javascript"})));wk.onmessage=beat}catch(e){setInterval(beat,1000)}
document.addEventListener("click",function(e){
 if(e.target&&e.target.closest&&e.target.closest("#pomBtn")&&(("Notification"in window&&Notification.permission==="default")||(window.m2028NativeNotify&&window.m2028NativeNotify.state&&window.m2028NativeNotify.state().permission==="prompt"))){try{reqNotif(true)}catch(x){}}
},true);
})();
