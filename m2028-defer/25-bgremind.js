
(function(){
function clock(ts){try{return new Date(ts).toLocaleTimeString([],{hour:"numeric",minute:"2-digit"})}catch(e){return""}}
function items(){var out=[],now=Date.now(),H=7*864e5,HT=60*864e5;
try{getTasks().forEach(function(t){if(t.done||!t.date||!t.time)return;var ts=new Date(t.date+"T"+t.time).getTime();if(isNaN(ts)||ts<=now||ts-now>HT)return;
if(ts-18e5>now)out.push({k:"t_"+t.id+"_pre",ts:ts-18e5,title:"\u23F0 Task coming up",body:'"'+t.text+'" is due at '+clock(ts)});
if(ts-12e4>now)out.push({k:"t_"+t.id+"_due",ts:ts-12e4,title:"\u23F0 Task due in 2 min",body:'"'+t.text+'" is due at '+clock(ts)})})}catch(e){}
try{if(window.getMedUpcoming)window.getMedUpcoming(7).forEach(function(o){if(o.ts-now>H)return;if(o.ts-6e5<=now)return;out.push({k:"m_"+o.key+"_"+o.date,ts:o.ts-6e5,title:"\uD83D\uDC8A Medicine in 10 min",body:o.med.name+(o.med.dose?" "+o.med.dose:"")+" \u2014 "+clock(o.ts)})})}catch(e){}
/* 9 PM daily streak reminder: one job per upcoming evening, skipped for any day that already has a habit ticked.
   Re-registered with the push server every few seconds / on hide, so ticking a habit removes that night's reminder. */
try{var hdS=S.go("hd",{}),pkS=function(d){return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0")},
keptS=function(d){var o=hdS[pkS(d)]||{};return Object.keys(o).some(function(q){return o[q]===true})};
for(var iS=0;iS<7;iS++){var dS=new Date();dS.setHours(0,0,0,0);dS.setDate(dS.getDate()+iS);
var tsS=new Date(dS.getFullYear(),dS.getMonth(),dS.getDate(),21,0,0).getTime();
if(tsS<=now||keptS(dS))continue;
var bodyS;
if(iS===0){var curS=calcStreak();bodyS=curS>0?"Your "+curS+"-day streak ends at midnight. Tick one habit to keep it alive.":"No habit ticked yet today. Tick one to start a new streak."}
else bodyS="Log at least one habit today to keep your streak alive.";
out.push({k:"streak_"+pkS(dS),ts:tsS,title:"\uD83D\uDD25 Keep your streak alive",body:bodyS})}}catch(e){}
out.sort(function(a,b){return a.ts-b.ts});return out.slice(0,150)}
var ps=0;
function sync(){if(!("serviceWorker" in navigator)||!("Notification" in window)||Notification.permission!=="granted")return;
navigator.serviceWorker.ready.then(function(reg){if(reg.active)reg.active.postMessage({type:"m2028-reminders",list:items()});
if(reg.periodicSync&&!ps){ps=1;navigator.permissions.query({name:"periodic-background-sync"}).then(function(q){if(q.state==="granted")return reg.periodicSync.register("m2028-reminders",{minInterval:9e5})}).catch(function(){})}}).catch(function(){})}
window.m2028SyncReminders=sync;window.m2028ReminderItems=items;
var st=window.saveTasks;if(typeof st==="function")window.saveTasks=function(){var r=st.apply(this,arguments);sync();return r};
["togH","markAll","resetToday"].forEach(function(n){var f=window[n];if(typeof f==="function")window[n]=function(){var r=f.apply(this,arguments);setTimeout(function(){sync();if(window.m2028PushRegister)window.m2028PushRegister()},400);return r}});
/* hide the Tasks + Medicine widgets from the dashboard; their reminders keep running in the background.
   Set to false to bring the widgets back. */
var HIDE_REMINDER_WIDGETS=false;
if(HIDE_REMINDER_WIDGETS){var hs=document.createElement("style");hs.id="m2028-hide-rem";hs.textContent="#dw-tasks,#dw-meds{display:none!important}";document.head.appendChild(hs)}
document.addEventListener("visibilitychange",function(){if(document.hidden)sync()});
addEventListener("pagehide",sync);setInterval(function(){if(!document.hidden)sync()},3e5);
addEventListener("load",function(){setTimeout(sync,4000)});
})();
