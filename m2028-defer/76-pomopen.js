
/* Opening the app while a Pomodoro session exists (running, or paused here / in the extension / on another device) lands on the Pomodoro tab.
   With no session it stays on Home. Only ever switches away from Home, never overrides a tab you opened yourself. */
(function(){
var userNav=false,auto=false,hiddenAt=0,timer=0,t0=0;
function hasSession(){
 try{
  if(typeof POM_KEY==='undefined')return false;
  var st=JSON.parse(localStorage.getItem(POM_KEY)||'null');if(!st)return false;
  var now=Date.now();
  if(st.run&&st.endTs)return st.endTs>now;                       /* running */
  if(st.u&&now-st.u>12*36e5)return false;                         /* paused long ago - treat as finished */
  var mode=st.mode||'focus',pf=typeof PF==='number'?PF:1500,pb=typeof PB==='number'?PB:300,len=st.phaseLen||(mode==='focus'?pf:pb),rem=+st.rem;
  if(!(rem>0))return false;
  if((st.cur||0)>=(st.tot||4)&&mode==='focus')return false;      /* whole cycle already done */
  return (st.cur||0)>0||mode==='break'||rem<len-1;                /* paused part-way */
 }catch(e){return false}
}
function go(){
 if(userNav||auto||window.__m2028TourOn)return false;
 var dash=document.getElementById('v-dash');if(!dash||!dash.classList.contains('on'))return false;
 if(!hasSession())return false;
 auto=true;try{showV('pomo');try{loadPomState();updatePomUI()}catch(e){}}finally{auto=false}
 return true;
}
function watch(){clearInterval(timer);t0=Date.now();timer=setInterval(function(){if(userNav||go()||Date.now()-t0>(window.__m2028TourOn?60000:20000))clearInterval(timer)},500)}  /* the extension / cloud may deliver the paused state a moment after load */
document.addEventListener('pointerdown',function(e){var t=e.target;if(t&&t.closest&&t.closest('[onclick*="showV("],.bnb,.tnb,.snb,#tnbNav'))userNav=true},true);
document.addEventListener('visibilitychange',function(){
 if(document.hidden){hiddenAt=Date.now();return}
 if(hiddenAt&&Date.now()-hiddenAt>12e4){userNav=false;if(!go())watch()}
});
window.addEventListener('pageshow',function(e){if(e.persisted){userNav=false;watch()}});
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',function(){setTimeout(watch,300)});else setTimeout(watch,300);
})();
