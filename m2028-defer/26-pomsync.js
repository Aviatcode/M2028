
/* Pomodoro across devices: (1) state is published to the cloud key "pomLive" and followed by your other devices,
   (2) the end of every upcoming phase is handed to push.js, so the push server notifies you with the app closed.
   Pomodoro notifications: break start, all sessions complete, and manual end.
   Nothing during focus/break countdowns and nothing when the last break ends. */
(function(){
var DEV;try{DEV=localStorage.getItem("m2028_dev");if(!DEV){DEV=Math.random().toString(36).slice(2)+Date.now().toString(36);localStorage.setItem("m2028_dev",DEV)}}catch(e){DEV="x"}
var seen=0,seenRev=0,applying=0,bump=0;
function reg(){setTimeout(function(){try{if(window.m2028PushRegister)window.m2028PushRegister()}catch(e){}},500)}
var sps=window.savePomState;
if(typeof sps==="function")window.savePomState=function(){
 var r=sps.apply(this,arguments);
 if(!applying){try{localStorage.removeItem("m2028_hold")}catch(e){}try{var st=JSON.parse(localStorage.getItem(POM_KEY)||"null");if(st){st.u=Date.now();st.dev=DEV;var cl0=null;try{cl0=S.g("pomLive")}catch(e){}var base0=Math.max(seenRev,cl0&&cl0.rev||0);st.rev=bump?base0+1:base0;seenRev=st.rev;seen=st.u;S.s("pomLive",st);window.postMessage({from:"M2028_PAGE",type:"POMO_UPDATE",state:st},"*");if(typeof chrome!=="undefined"&&chrome.storage&&chrome.storage.local)chrome.storage.local.set({pom_state:st,m_pomLive:st})}}catch(e){}}
 reg();return r};
function applyRemote(){
 var r;try{r=S.g("pomLive")}catch(e){}
 if(!r||!r.u)return;
 var rv=r.rev||0;if(rv<seenRev||(rv===seenRev&&r.u<=seen))return;
 seenRev=rv;seen=r.u;if(r.dev===DEV)return;
 if(localStorage.getItem("m2028_hold"))return;if(r.run&&r.endTs&&r.endTs<=Date.now()){r=Object.assign({},r);var dn=window.m2028FF(r);if(!r.run)return;dn.forEach(function(t){window.m2028Log(t,r.sub)})} /* the other device's chain is long over: ignore stale state */
 var was=!!pomRun;applying=1;
 try{_pomClearSyncFallback();clearInterval(pomInt);pomRun=false;localStorage.setItem(POM_KEY,JSON.stringify(r));loadPomState();updatePomUI()}catch(e){}
 finally{applying=0}
 try{if(pomRun)startLiveNotifLoop();else stopLiveNotifLoop()}catch(e){}
 try{if(was!==!!pomRun)banner(pomRun?"\u25B6 Pomodoro started from another device":"\u23F8 Pomodoro paused from another device")}catch(e){}
 reg()}
window.m2028ApplyRemote=applyRemote;
setInterval(applyRemote,700);
["pomToggle","pomEndSession","adjS","beginPomSession"].forEach(function(n){var f=window[n];if(typeof f==="function")window[n]=function(){bump=1;try{return f.apply(this,arguments)}finally{bump=0}}});
document.addEventListener("visibilitychange",function(){if(!document.hidden)applyRemote()});
addEventListener("focus",applyRemote);addEventListener("online",applyRemote);
window.addEventListener("message",function(e){
 if(e.data&&e.data.from==="M2028_EXT"){
  if(e.data.type==="POMO_UPDATE"&&e.data.state){
   var r=e.data.state;if(!r||!r.u||r.u<=seen)return;seen=r.u;applying=1;
   try{_pomClearSyncFallback();clearInterval(pomInt);pomRun=false;localStorage.setItem(POM_KEY,JSON.stringify(r));loadPomState();updatePomUI();if(typeof _user!=="undefined"&&_user&&typeof _cloudOK!=="undefined"&&_cloudOK&&typeof S!=="undefined")S.s("pomLive",r)}catch(err){}
   finally{applying=0}reg()}
  else if(e.data.type==="SESSIONS_UPDATE"&&e.data.sessions){try{S.s("pomSessions",e.data.sessions);renderPomLog()}catch(err){}}
  else if(e.data.type==="PD_UPDATE"&&e.data.pd){try{S.s("pd",e.data.pd);var p=document.getElementById("pomToday");if(p)p.textContent=e.data.pd[TK()]||0}catch(err){}}
  else if(e.data.type==="NOTES_UPDATE"&&typeof e.data.value==="string"){try{if(S.go("hubNotes","")!==e.data.value)S.s("hubNotes",e.data.value)}catch(err){}}
 }
});
window.addEventListener("storage",function(e){if(e.key===POM_KEY||e.key==="m_pomLive")applyRemote()});
if(typeof chrome!=="undefined"&&chrome.storage&&chrome.storage.onChanged){
 chrome.storage.onChanged.addListener(function(changes,area){
  if(area==="local"&&(changes.pom_state||changes.m_pomLive)){applyRemote()}
 });
}
function pomItems(){var out=[],now=Date.now();
 try{var st=JSON.parse(localStorage.getItem(POM_KEY)||"null");if(!st||!st.run||!st.endTs||st.endTs<=now)return out;
  var mode=st.mode||"focus",ts=st.endTs,cur=st.cur||0,tot=st.tot||4;
  function addBreak(at,num){if(at<=now+5000)return;var lg=num%tot===0,len=Math.round((lg?PLB:PB)/60);
   if(lg)out.push({k:"pom_all_"+at,ts:at,title:"\ud83c\udfc6 All "+tot+" Sessions Complete!",body:"Great work today \u2014 take a "+len+"-min long break."});
   else out.push({k:"pom_break_"+at,ts:at,title:"\u2615 Break time",body:"Your "+len+"-min break starts now."})}
  /* Only break starts and the all-sessions moment are scheduled. The end of the
     final break is deliberately silent (no daily-cycle notification). */
  var guard=24;
  while(guard-->0){
   if(mode==="focus"){cur++;addBreak(ts,cur);ts+=(cur%tot===0?PLB:PB)*1000;mode="break"}
   else{if(cur>=tot)break;ts+=PF*1000;cur++;addBreak(ts,cur);ts+=(cur%tot===0?PLB:PB)*1000}
   if(ts-now>7*864e5)break
  }
 }catch(e){}
 return out}
var base=window.m2028ReminderItems;
if(typeof base==="function")window.m2028ReminderItems=function(){var o=base();try{o=o.concat(pomItems())}catch(e){}o.sort(function(a,b){return a.ts-b.ts});return o.slice(0,150)};
})();
