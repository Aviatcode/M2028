
(function(){
"use strict";
var DAYN=["sun","mon","tue","wed","thu","fri","sat"],DAYC=["S","M","T","W","T","F","S"];
var HOUR=3600000,MIN=60000,MED_LEAD=10*MIN;
var _takenOpen=false,_editDays=new Set(),_buyId=null,_viewDs=null;
function viewDs(){var t=ymd(new Date());if(_viewDs&&_viewDs<t)return _viewDs;_viewDs=null;return t}
var DN=["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"],DS=["Sun","Mon","Tue","Wed","Thu","Fri","Sat"],MF=["January","February","March","April","May","June","July","August","September","October","November","December"],MS=["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
function dayDate(ds){var p=String(ds).split("-"),d=new Date(+p[0],(+p[1]||1)-1,+p[2]||1);return isNaN(d.getTime())?new Date(ds+"T12:00:00"):d}
function dayLbl(ds,today){if(ds===today)return"Today";if(ds===dayOffset(-1))return"Yesterday";var d=dayDate(ds);return DS[d.getDay()]+", "+MS[d.getMonth()]+" "+d.getDate()}
function dayFull(ds){var d=dayDate(ds);return DN[d.getDay()]+", "+MF[d.getMonth()]+" "+d.getDate()}
window.medDay=function(n){
var today=ymd(new Date());
if(n===0){_viewDs=null;render(true);return}
var d=new Date(viewDs()+"T12:00:00");d.setDate(d.getDate()+n);var ns=ymd(d);
if(ns<dayOffset(-30)){banner("You can go back up to 30 days.");return}
_viewDs=ns>=today?null:ns;render(true);
};
var P={
pill:'<path d="M10.5 20.5a4.95 4.95 0 0 1-7-7l10-10a4.95 4.95 0 0 1 7 7z"/><path d="M8.5 8.5l7 7"/>',
check:'<path d="M5 12.5l4.5 4.5L19 7.5"/>',
clock:'<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
pen:'<path d="M4 20l1-4L16.5 4.5a2.1 2.1 0 0 1 3 3L8 19z"/><path d="M14.5 6.5l3 3"/>',
trash:'<path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/>',
cart:'<circle cx="9" cy="20" r="1.4"/><circle cx="17" cy="20" r="1.4"/><path d="M3 4h2.5l2.2 10.5a1.5 1.5 0 0 0 1.5 1.2h7.4a1.5 1.5 0 0 0 1.5-1.1L20 8H6.2"/>',
plus:'<path d="M12 5v14M5 12h14"/>',
bell:'<path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 21h4"/>',
cal:'<rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M8 3v4M16 3v4M3.5 10h17"/>'
};
function ico(n){return '<svg class="mi" viewBox="0 0 24 24" aria-hidden="true">'+P[n]+'</svg>'}
function $(id){return document.getElementById(id)}
function pad(n){return String(n).padStart(2,"0")}
function ymd(d){return d.getFullYear()+"-"+pad(d.getMonth()+1)+"-"+pad(d.getDate())}
function esc(s){return escAttr(s==null?"":s)}
function dayOffset(n){var d=new Date();d.setHours(12,0,0,0);d.setDate(d.getDate()+n);return ymd(d)}
function getMeds(){var a=S.go("meds",[]);return Array.isArray(a)?a:[]}
function putMeds(a){S.s("meds",a)}
function getLog(){var o=S.go("medLog",{});return o&&typeof o==="object"&&!Array.isArray(o)?o:{}}
function putLog(o){var c=new Date();c.setDate(c.getDate()-45);var cut=ymd(c);Object.keys(o).forEach(function(k){if(k<cut)delete o[k]});S.s("medLog",o)}
function pend(){try{return JSON.parse(localStorage.getItem("m_medAlertsPending"))||[]}catch(e){return[]}}
function setPend(a){try{localStorage.setItem("m_medAlertsPending",JSON.stringify(a))}catch(e){}}
function getSnooze(){try{return JSON.parse(localStorage.getItem("m_medSnooze"))||{}}catch(e){return{}}}
function setSnooze(o){try{localStorage.setItem("m_medSnooze",JSON.stringify(o))}catch(e){}}
function enabled(){return getDashCfg().meds===true}
function dowsOf(m){return habitDows({days:m.days||"daily"})}
function schedOn(m,ds){if(m.until&&ds>m.until)return false;return dowsOf(m).indexOf(new Date(ds+"T00:00:00").getDay())>-1}
function occOf(m,ds){return(m.times||[]).filter(Boolean).map(function(t){return{key:m.id+"@"+t,id:m.id,med:m,date:ds,time:t,ts:new Date(ds+"T"+t).getTime()}})}
function occFor(ds,meds){var out=[];(meds||getMeds()).forEach(function(m){if(schedOn(m,ds))out=out.concat(occOf(m,ds))});return out.sort(function(a,b){return a.ts-b.ts})}
function takenAt(L,o){return L[o.date]&&L[o.date][o.key]}
function nextOcc(L){for(var i=0;i<8;i++){var l=occFor(dayOffset(i)).filter(function(o){return!takenAt(L,o)});if(l.length)return l[0]}return null}
function fmtT(t){return fmtClock(t)}
function rel(ts){var d=ts-Date.now(),m=Math.round(Math.abs(d)/MIN);if(Math.abs(d)<MIN)return"right now";var h=Math.floor(m/60),mm=m%60,s=h?(h+"h"+(mm?" "+mm+"m":"")):(m+" min");return d>0?"in "+s:s+" late"}
function doseTxt(m){var a=[];if(m.dose)a.push(esc(m.dose));if(m.per&&m.per!==1)a.push(m.per+" pills/dose");return a.join(" · ")}
function perWeek(m){return(m.times||[]).length*dowsOf(m).length*(m.per||1)}
function daysLeft(m){if(typeof m.stock!=="number")return null;var pw=perWeek(m);return pw?m.stock/(pw/7):null}
function buyState(m){var dl=daysLeft(m);if(dl===null)return null;if(m.stock<=0)return{lvl:"out",dl:0};return{lvl:dl<=(m.warn||5)?"low":"ok",dl:dl}}
function daysTxt(dl){if(dl<1)return"less than a day";var n=Math.floor(dl);return n+(n===1?" day":" days")}
function takenChip(L,o){var ts=L[o.date][o.key];return ymd(new Date(ts))===o.date?"Taken "+takenClock(ts):"Taken \u00b7 added later"}
function takenClock(ts){var d=new Date(ts);return fmtClock(pad(d.getHours())+":"+pad(d.getMinutes()))}
function setTaken(ds,key,val){
var L=getLog(),meds=getMeds(),m=meds.find(function(x){return x.id===key.split("@")[0]});
L[ds]=L[ds]||{};
if(val&&!L[ds][key]){L[ds][key]=Date.now();if(m&&typeof m.stock==="number")m.stock=Math.max(0,+(m.stock-(m.per||1)).toFixed(2))}
else if(!val&&L[ds][key]){delete L[ds][key];if(m&&typeof m.stock==="number")m.stock=+(m.stock+(m.per||1)).toFixed(2)}
putLog(L);putMeds(meds);
setPend(pend().filter(function(a){return!(a.key===key&&a.date===ds)}));
var sn=getSnooze();delete sn[key+"|"+ds];setSnooze(sn);
}
window.medTake=function(ds,key){var L=getLog();setTaken(ds,key,!(L[ds]&&L[ds][key]));render(true);showAlerts();checkStock()};
function mark(k){_markReminderFired(k)}
function fireDue(o){
var name=o.med.name+(o.med.dose?" "+o.med.dose:""),t=fmtT(o.time);
var lf=o.ts-Date.now(),soon=lf>3e4,mn=Math.max(1,Math.round(lf/6e4));
try{sendNotif(soon?"Medicine in "+mn+" min":"Medicine reminder",name+" — "+t,"m2028-med-"+o.key+"-due")}catch(e){}
var p=pend();if(!p.some(function(a){return a.key===o.key&&a.date===o.date})){p.push({key:o.key,date:o.date,id:o.id,name:o.med.name,dose:o.med.dose||"",time:o.time});setPend(p)}
render(true);
}
window.getMedUpcoming=function(days){var out=[];try{if(!getMeds().length)return out;var now=Date.now(),L=getLog();for(var i=0;i<days;i++)occFor(dayOffset(i)).forEach(function(o){if(o.ts>now&&!takenAt(L,o))out.push(o)})}catch(e){}return out}; window.checkMedReminders=function(){
try{
if(!getMeds().length)return;
var now=Date.now(),fired=_remindersFired(),L=getLog();
[-1,0,1].forEach(function(off){
occFor(dayOffset(off)).forEach(function(o){
if(takenAt(L,o))return;
var kd="med_due_"+o.date+"_"+o.key,diff=o.ts-now;
/* exactly one alert: inside the 10-minute window before the dose, never after it */
if(diff>=0&&diff<=MED_LEAD&&!fired[kd]){mark(kd);fireDue(o)}
});
});
checkStock();
}catch(e){console.error("med reminders",e)}
};
function checkStock(){
try{
if((new Date).getHours()<9)return;
var fired=_remindersFired();
getMeds().forEach(function(m){
var bs=buyState(m);if(!bs||bs.lvl==="ok")return;
var k="med_buy_"+m.id+"_"+TK();if(fired[k])return;mark(k);
var msg=bs.lvl==="out"?"You have run out of "+m.name:m.name+" is running low: about "+daysTxt(bs.dl)+" left ("+m.stock+" pills)";
banner("Time to buy: "+msg);
try{sendNotif("Time to buy medicine",msg,"m2028-med-buy-"+m.id)}catch(e){}
});
}catch(e){}
}
function quietPast(m){
var now=Date.now();
[0,1].forEach(function(off){var ds=dayOffset(off);if(!schedOn(m,ds))return;occOf(m,ds).forEach(function(o){if(o.ts<=now)mark("med_due_"+o.date+"_"+o.key)})});
}
function showAlerts(){
var mo=$("medDueMo"),sh=$("appShell");if(!mo||(sh&&sh.style.display==="none"))return;
var L=getLog(),ids=getMeds().map(function(m){return m.id});
var all=pend(),list=all.filter(function(a){return!(L[a.date]&&L[a.date][a.key])&&ids.indexOf(a.id)>-1});
if(list.length!==all.length)setPend(list);
if(!list.length){if(mo.classList.contains("op"))closeMo("medDueMo");return}
$("medDueList").innerHTML=list.map(function(a){
return '<div class="mw-due"><div class="mw-due-t">'+fmtT(a.time)+'</div><div class="mw-dn"><b>'+esc(a.name)+'</b><span>'+esc(a.dose||"Scheduled dose")+'</span></div>'
+'<div class="mw-due-b"><button class="mw-take sm" onclick="medTake(\''+a.date+'\',\''+a.key+'\')">'+ico("check")+' Taken</button>'
+'</div></div>';
}).join("");
if(!mo.classList.contains("op"))openMo("medDueMo");
}
window.showMedAlerts=showAlerts;
window.medAckAlerts=function(){setPend([]);closeMo("medDueMo")};
function doseRow(o,L,done){
var now=Date.now(),late=!done&&o.ts<now,soon=!done&&!late&&o.ts-now<=HOUR;
var pastDay=o.date<ymd(new Date());
var chip=done?'<span class="mw-chip ok">'+takenChip(L,o)+'</span>':late?'<span class="mw-chip bad">'+(pastDay?"Not taken":rel(o.ts))+'</span>':'<span class="mw-chip '+(soon?"warn":"")+'">'+rel(o.ts)+'</span>';
return '<div class="mw-dose'+(done?" done":late?" late":soon?" soon":"")+'">'
+'<button class="mw-ck'+(done?" on":"")+'" onclick="medTake(\''+o.date+'\',\''+o.key+'\')" aria-label="'+(done?"Mark as not taken":"Mark as taken")+'">'+(done?ico("check"):"")+'</button>'
+'<div class="mw-dt">'+fmtT(o.time)+'</div>'
+'<div class="mw-dn"><b>'+esc(o.med.name)+'</b><span>'+(doseTxt(o.med)||"Scheduled dose")+'</span></div>'+chip+'</div>';
}
function medCard(m){
var bs=buyState(m),dows=dowsOf(m),days=dows.length===7?"Every day":DAYN.filter(function(d,i){return dows.indexOf(i)>-1}).map(function(d){return d.charAt(0).toUpperCase()+d.slice(1)}).join(" · ");
var stock="";
if(bs){
var cap=Math.max(m.cap||0,m.stock,1),pct=Math.max(0,Math.min(100,Math.round(m.stock/cap*100)));
stock='<div class="mw-stock '+bs.lvl+'"><div class="mw-stock-r"><b>'+(m.stock%1?m.stock:Math.round(m.stock))+' pills left</b><span>'+(bs.lvl==="out"?"Out of stock":"about "+daysTxt(bs.dl))+'</span></div><div class="mw-meter"><i style="width:'+pct+'%"></i></div>'
+(bs.lvl==="ok"?'':'<div class="mw-buyrow"><span class="mw-chip bad">'+(bs.lvl==="out"?"Buy now":"Buy soon")+'</span><button class="mw-bought" onclick="medOpenBuy(\''+m.id+'\')">'+ico("cart")+' I bought it</button></div>')+'</div>';
}else stock='<button class="mw-addstock" onclick="medOpenEdit(\''+m.id+'\')">'+ico("cart")+' Add stock to get buy reminders</button>';
return '<div class="mw-med"><div class="mw-med-top"><div style="min-width:0"><div class="mw-mname">'+esc(m.name)+'</div><div class="mw-mdose">'+(doseTxt(m)||"No dose set")+'</div></div>'
+'<div class="racts"><button class="ract" onclick="medOpenEdit(\''+m.id+'\')" title="Edit" aria-label="Edit medicine">'+ico("pen")+'</button><button class="ract del" onclick="medDelete(\''+m.id+'\')" title="Delete" aria-label="Delete medicine">'+ico("trash")+'</button></div></div>'
+'<div class="mw-tags"><span class="mw-tag">'+ico("cal")+days+'</span>'+(m.times||[]).map(function(t){return'<span class="mw-tag">'+ico("clock")+fmtT(t)+'</span>'}).join("")+(m.until?'<span class="mw-tag">until '+fmtDue(m.until,TK())+'</span>':"")+'</div>'
+(m.notes?'<div class="mw-note">'+esc(m.notes)+'</div>':"")+stock+'</div>';
}
function render(force){
var host=$("medBody");if(!host||!enabled())return;
var ae=document.activeElement;if(!force&&ae&&ae.id==="medQuick")return;
var keep=force&&ae&&ae.id==="medQuick"?$("medQuick").value:null;
var meds=getMeds(),L=getLog(),today=ymd(new Date()),vds=viewDs(),past=vds!==today,todays=occFor(vds,meds);
var done=todays.filter(function(o){return takenAt(L,o)}),left=todays.filter(function(o){return!takenAt(L,o)});
var pct=todays.length?Math.round(done.length/todays.length*100):0,now=Date.now();
var lowList=meds.filter(function(m){var b=buyState(m);return b&&b.lvl!=="ok"});
var h='<div class="mw-head"><div class="mw-ti"><span class="mw-pill">'+ico("pill")+'</span><div style="min-width:0"><div class="mw-h">Medicine</div><div class="mw-sub">'
+(meds.length?(todays.length?(past?dayLbl(vds,today):"Today")+" · "+done.length+" of "+todays.length+(todays.length===1?" dose":" doses")+" taken":(past?"Nothing scheduled that day":"Nothing scheduled today")):"Never miss a dose")+'</div></div></div>'
+'<button class="btn b-ai mw-add" onclick="medOpenEdit()">'+ico("plus")+' Add medicine</button></div>';
h+='<div class="mw-day"><button class="mw-dbtn" onclick="medDay(-1)" aria-label="Previous day">&#8249;</button><div class="mw-dlbl">'+esc(dayLbl(vds,today))+(vds===today||vds===dayOffset(-1)?'<small>'+esc(dayFull(vds))+'</small>':'')+'</div><button class="mw-dbtn" onclick="medDay(1)" aria-label="Next day"'+(past?'':' disabled')+'>&#8250;</button>'+(past?'<button class="mw-dtoday" onclick="medDay(0)">Back to today</button>':'')+'</div>';
if(past)h+='<div class="mw-past">Adding doses for <b>'+esc(dayFull(vds))+'</b>. Tick what you took. Your stock count updates too.</div>';
if(todays.length)h+='<div class="mw-prog"><i style="width:'+pct+'%"></i></div>';
if(lowList.length)h+='<div class="mw-buy">'+'<span class="mw-buy-i">'+ico("cart")+'</span><div><b>Time to buy</b><span>'+lowList.map(function(m){var b=buyState(m);return esc(m.name)+(b.lvl==="out"?" (out of stock)":" (about "+daysTxt(b.dl)+" left)")}).join(" · ")+'</span></div></div>';
var nx=past?null:nextOcc(L);
if(nx){
var late=nx.ts<now,soon=!late&&nx.ts-now<=HOUR;
h+='<div class="mw-hero'+(late?" late":soon?" soon":"")+'"><div><div class="mw-kick">'+(late?"Overdue dose":nx.date===today?"Next dose":"Next dose · "+fmtDue(nx.date,today))+'</div><div class="mw-bigtime">'+fmtT(nx.time)+'</div><div class="mw-rel">'+rel(nx.ts)+'</div></div>'
+'<div style="min-width:0"><div class="mw-hname">'+esc(nx.med.name)+'</div><div class="mw-hdose">'+(doseTxt(nx.med)||"Scheduled dose")+'</div></div>'
+'<button class="mw-take" onclick="medTake(\''+nx.date+'\',\''+nx.key+'\')">'+ico("check")+' Taken</button></div>';
}else if(meds.length&&!past)h+='<div class="mw-hero fin"><div><div class="mw-kick">All set</div><div class="mw-hname">No more doses scheduled</div><div class="mw-hdose">Add a time or day to a medicine to see it here.</div></div></div>';
h+='<div class="mw-compose"><input type="text" id="medQuick" class="inp" placeholder="Add a medicine\u2026" onkeydown="if(event.key===\'Enter\')medQuickAdd()"><button class="btn b-ai" onclick="medQuickAdd()">Add</button></div>';
if(todays.length){
h+='<div class="mw-sec">'+(past?"Doses \u00b7 "+esc(dayLbl(vds,today)):"Today\u2019s doses")+'</div>';
h+=left.length?left.map(function(o){return doseRow(o,L,false)}).join(""):'<div class="mw-empty">'+(past?"All doses for that day are done.":"All of today\u2019s doses are done.")+'</div>';
if(done.length)h+='<div class="rdone-tog'+(_takenOpen?" open":"")+'" onclick="medToggleTaken()"><span class="caret">&#9654;</span><span>'+(past?"Taken":"Taken today")+'</span><span style="color:var(--mt)">'+done.length+'</span></div><div style="display:'+(_takenOpen?"block":"none")+'">'+done.map(function(o){return doseRow(o,L,true)}).join("")+'</div>';
}
if(past&&!todays.length&&meds.length)h+='<div class="mw-empty">No medicines were scheduled on this day.</div>';
if(meds.length){h+='<div class="mw-sec">My medicines</div><div class="mw-meds">'+meds.map(medCard).join("")+'</div>'}
else h+='<div class="mw-start"><div class="mw-start-i">'+ico("pill")+'</div><div class="mw-start-t">Add your first medicine</div><div class="mw-start-s">Pick the days and times. You\u2019ll get one reminder 10 minutes before each dose. Add your stock and you\u2019ll also be reminded to buy more before it runs out.</div><button class="btn b-ai" onclick="medOpenEdit()">'+ico("plus")+' Add medicine</button></div>';
host.innerHTML=h;
if(keep!==null){var q=$("medQuick");if(q){q.value=keep;q.focus()}}
}
window.medToggleTaken=function(){_takenOpen=!_takenOpen;render(true)};
window.medQuickAdd=function(){var q=$("medQuick"),v=q?q.value.trim():"";if(q)q.value="";medOpenEdit(null,v)};
function paintDays(){document.querySelectorAll("#medDays .md").forEach(function(b){b.classList.toggle("on",_editDays.has(b.dataset.d))})}
window.medToggleDay=function(d){_editDays.has(d)?_editDays.delete(d):_editDays.add(d);paintDays()};
window.medDayPreset=function(p){_editDays=new Set(p==="all"?DAYN:p==="week"?["mon","tue","wed","thu","fri"]:[]);paintDays()};
window.medAddTimeRow=function(v){
var r=document.createElement("div");r.className="mt-row";
r.innerHTML='<input type="time" class="inp mt-in" value="'+(typeof v==="string"?v:"")+'"><button type="button" class="ract del" title="Remove this time" aria-label="Remove this time" onclick="if(document.querySelectorAll(\'#medTimes .mt-row\').length>1)this.parentNode.remove()">'+ico("trash")+'</button>';
$("medTimes").appendChild(r);
};
window.medOpenEdit=function(id,prefill){
var m=id?getMeds().find(function(x){return x.id===id}):null;
$("medEditId").value=m?m.id:"";$("medEditT").textContent=m?"Edit medicine":"Add medicine";
$("medName").value=m?m.name:(prefill||"");$("medDose").value=m&&m.dose||"";$("medPer").value=m&&m.per||1;
$("medStock").value=m&&typeof m.stock==="number"?m.stock:"";$("medWarn").value=m&&m.warn||5;$("medUntil").value=m&&m.until||"";$("medNotes").value=m&&m.notes||"";
$("medTimes").innerHTML="";(m&&m.times&&m.times.length?m.times:["08:00"]).forEach(function(t){medAddTimeRow(t)});
_editDays=new Set(m?dowsOf(m).map(function(i){return DAYN[i]}):DAYN);paintDays();
$("medEditDel").style.display=m?"":"none";
openMo("medEditMo");
if(!m)setTimeout(function(){var n=$("medName");n&&!n.value&&n.focus()},60);
};
window.medSave=function(){
var id=$("medEditId").value,name=$("medName").value.trim();
if(!name)return banner("Enter the medicine name.");
var times=[];document.querySelectorAll("#medTimes .mt-in").forEach(function(i){if(i.value&&times.indexOf(i.value)<0)times.push(i.value)});times.sort();
if(!times.length)return banner("Add at least one time.");
if(!_editDays.size)return banner("Pick at least one day.");
var per=parseFloat($("medPer").value);if(!(per>0))per=1;
var sr=$("medStock").value.trim(),stock=sr===""?null:Math.max(0,parseFloat(sr));if(stock!==null&&isNaN(stock))stock=null;
var warn=parseInt($("medWarn").value,10);if(!(warn>0))warn=5;
var meds=getMeds(),old=id?meds.find(function(x){return x.id===id}):null;
var m={id:old?old.id:"md"+Date.now(),name:name,dose:$("medDose").value.trim(),per:per,times:times,days:daysToStorage(_editDays),until:$("medUntil").value||"",notes:$("medNotes").value.trim(),stock:stock,warn:warn};
if(stock!==null)m.cap=Math.max(old&&old.cap||0,stock);
if(old&&old.pack)m.pack=old.pack;
if(old)meds[meds.indexOf(old)]=m;else meds.push(m);
putMeds(meds);quietPast(m);closeMo("medEditMo");render(true);
if(("Notification"in window&&Notification.permission==="default")||(window.m2028NativeNotify&&window.m2028NativeNotify.state&&window.m2028NativeNotify.state().permission==="prompt")){try{reqNotif(true)}catch(e){}}
checkStock();banner(old?"Medicine updated.":"Medicine added. One reminder 10 minutes before: "+times.map(fmtT).join(", ")+".");
};
window.medDelete=function(id){
var m=getMeds().find(function(x){return x.id===id});if(!m||!confirm('Delete "'+m.name+'"? Its reminders will stop.'))return;
putMeds(getMeds().filter(function(x){return x.id!==id}));setPend(pend().filter(function(a){return a.id!==id}));
closeMo("medEditMo");render(true);showAlerts();
};
window.medDeleteFromModal=function(){var id=$("medEditId").value;if(id)medDelete(id)};
window.medOpenBuy=function(id){
var m=getMeds().find(function(x){return x.id===id});if(!m)return;_buyId=id;
$("medBuyName").textContent=m.name;$("medBuyQty").value=m.pack||"";openMo("medBuyMo");
};
window.medSaveBuy=function(){
var q=parseFloat($("medBuyQty").value);if(!(q>0))return banner("Enter how many pills you bought.");
var meds=getMeds(),m=meds.find(function(x){return x.id===_buyId});if(!m)return;
m.stock=+((typeof m.stock==="number"?m.stock:0)+q).toFixed(2);m.cap=Math.max(m.cap||0,m.stock);m.pack=q;
putMeds(meds);closeMo("medBuyMo");render(true);banner("Restocked "+m.name+": "+m.stock+" pills now.");
};
window.enableMedWidget=function(){
var c=getDashCfg(),was=c.meds===true;c.meds=true;if(!was)_dashPutLast(c,"meds");S.s("dashCfg",c);
applyDashCfg();window.__back&&delete window.__back.dashCfgMo;closeMo("dashCfgMo");showV("dash");render(true);
setTimeout(function(){var e=$("dw-meds");e&&e.scrollIntoView({behavior:"smooth",block:"start"})},80);
banner(was?"Medicine Tracker is already on your Home tab.":"Medicine Tracker added to your Home tab.");
};
var _rd=window.renderDash;
window.renderDash=function(){var r=_rd.apply(this,arguments);try{render()}catch(e){console.error(e)}return r};
window.renderMeds=render;
window.M2028Meds={
  getState:function(ds){
    var day=ds||dayOffset(0),L=getLog();
    return{today:day,meds:getMeds().map(function(m){return{id:m.id,name:m.name,dose:m.dose||"",times:m.times||[],days:m.days||"daily",stock:m.stock}}),dosesToday:occFor(day).map(function(o){return{key:o.key,id:o.id,name:o.med.name,dose:o.med.dose||"",time:o.time,taken:!!takenAt(L,o)}})};
  },
  take:function(opts){
    opts=opts||{};var ds=opts.date||dayOffset(0),L=getLog(),q=String(opts.name||"").trim().toLowerCase(),list=occFor(ds);
    var matches=q?list.filter(function(o){return o.med.name.toLowerCase().indexOf(q)>=0}):list;
    if(!matches.length)return null;
    var target=opts.time?(matches.find(function(o){return o.time===opts.time})||matches[0]):(matches.find(function(o){return!takenAt(L,o)})||matches[0]);
    var nextVal=typeof opts.taken==="boolean"?opts.taken:!takenAt(L,target);
    setTaken(ds,target.key,nextVal);render(true);showAlerts();checkStock();
    return{name:target.med.name,time:target.time,taken:nextVal};
  },
  add:function(opts){
    opts=opts||{};var name=String(opts.name||"").trim();if(!name)return null;
    var meds=getMeds(),times=Array.isArray(opts.times)&&opts.times.length?opts.times.map(String):["08:00"];
    var per=Number(opts.per)>0?Number(opts.per):1;
    var stock=typeof opts.stock==="number"&&opts.stock>=0?opts.stock:null;
    var m={id:"md"+Date.now(),name:name,dose:String(opts.dose||"").trim(),per:per,times:times,days:String(opts.days||"daily"),until:String(opts.until||""),notes:String(opts.notes||"").trim(),stock:stock,warn:5};
    if(stock!==null)m.cap=stock;
    meds.push(m);putMeds(meds);
    try{var c=getDashCfg();if(c.meds!==true){c.meds=true;_dashPutLast(c,"meds");S.s("dashCfg",c);applyDashCfg()}}catch(e){}
    render(true);checkStock();return m;
  },
  restock:function(opts){
    opts=opts||{};var q=String(opts.name||"").trim().toLowerCase(),add=Number(opts.addStock);if(!(add>0))return null;
    var meds=getMeds(),m=meds.find(function(x){return x.name.toLowerCase().indexOf(q)>=0});if(!m)return null;
    m.stock=+((typeof m.stock==="number"?m.stock:0)+add).toFixed(2);m.cap=Math.max(m.cap||0,m.stock);putMeds(meds);render(true);return m;
  },
  remove:function(opts){
    opts=opts||{};var q=String(opts.name||"").trim().toLowerCase(),meds=getMeds(),m=meds.find(function(x){return x.name.toLowerCase().indexOf(q)>=0});if(!m)return null;
    putMeds(meds.filter(function(x){return x.id!==m.id}));setPend(pend().filter(function(a){return a.id!==m.id}));render(true);showAlerts();return m;
  },
  edit:function(opts){
    opts=opts||{};var q=String(opts.name||"").trim().toLowerCase(),meds=getMeds();
    var m=opts.id?meds.find(function(x){return x.id===opts.id}):meds.find(function(x){return x.name.toLowerCase().indexOf(q)>=0});
    if(!m)return null;
    if(opts.newName&&String(opts.newName).trim())m.name=String(opts.newName).trim().slice(0,80);
    if(opts.dose!==undefined)m.dose=String(opts.dose||"").trim().slice(0,40);
    if(Array.isArray(opts.times)&&opts.times.length)m.times=opts.times.map(String);
    if(opts.days!==undefined)m.days=String(opts.days||"daily");
    if(typeof opts.stock==="number"&&opts.stock>=0){m.stock=opts.stock;m.cap=Math.max(m.cap||0,m.stock)}
    if(opts.until!==undefined)m.until=String(opts.until||"");
    if(opts.notes!==undefined)m.notes=String(opts.notes||"").trim().slice(0,200);
    putMeds(meds);render(true);showAlerts();checkStock();return m;
  }
};
setInterval(function(){var o=document.querySelector(".ov.op");if(!document.hidden&&!o)render()},30000);
try{render(true)}catch(e){}
setTimeout(function(){try{checkMedReminders()}catch(e){}},350);
})();
