
(function(){
'use strict';
var KEY='activityReminders',FIRE_KEY='m2028_activityFired';
var DEF={ex:{on:false,time:'18:00',days:[1,3,5]},walk:{on:false,time:'08:00',days:[0,1,2,3,4,5,6]}};
var DN=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
function cleanTime(v,d){return /^([01]\d|2[0-3]):[0-5]\d$/.test(String(v||''))?String(v):d}
function get(){
  var raw=null;try{raw=S.go(KEY,null)}catch(e){}
  if(!raw||typeof raw!=='object')raw={};
  var out={};
  ['ex','walk'].forEach(function(k){
    var d=(raw[k]&&typeof raw[k]==='object')?raw[k]:{},def=DEF[k];
    var days=Array.isArray(d.days)?d.days.map(Number).filter(function(n){return n>=0&&n<=6}):def.days.slice();
    days=days.filter(function(v,i,a){return a.indexOf(v)===i}).sort();
    out[k]={on:d.on===true,time:cleanTime(d.time,def.time),days:days};
  });
  return out;
}
function save(cfg){
  try{S.s(KEY,cfg)}catch(e){}
  setTimeout(function(){
    try{window.m2028SyncReminders&&window.m2028SyncReminders()}catch(e){}
    try{window.m2028PushRegister&&window.m2028PushRegister()}catch(e){}
  },150);
}
function tk(d){return d.getFullYear()+'-'+('0'+(d.getMonth()+1)).slice(-2)+'-'+('0'+d.getDate()).slice(-2)}
function hm(t){var p=String(t||'').split(':'),h=+p[0],m=+p[1];if(!isFinite(h)||!isFinite(m))return'';var d=new Date();d.setHours(h,m,0,0);try{return d.toLocaleTimeString([],{hour:'numeric',minute:'2-digit'})}catch(e){return t}}
function dayNames(days){if(!days.length)return'No days';if(days.length===7)return'Every day';return days.map(function(d){return DN[d]}).join(', ')}
function summary(r){return r.on?(dayNames(r.days)+' · '+hm(r.time)):'Off'}
function paint(){
  var cfg=get();
  ['ex','walk'].forEach(function(k){
    var cb=document.querySelector('[data-ar-on="'+k+'"]');if(cb)cb.checked=cfg[k].on;
    var ti=document.querySelector('[data-ar-time="'+k+'"]');if(ti&&document.activeElement!==ti)ti.value=cfg[k].time;
    var row=document.querySelector('[data-ar-row="'+k+'"]');if(row)row.classList.toggle('off',!cfg[k].on);
    document.querySelectorAll('[data-ar-kind="'+k+'"]').forEach(function(b){
      var on=cfg[k].days.indexOf(+b.getAttribute('data-ar-day'))>=0;
      b.classList.toggle('on',on);b.setAttribute('aria-pressed',on?'true':'false');
    });
    var sum=document.querySelector('[data-ar-sum="'+k+'"]');if(sum)sum.textContent=summary(cfg[k]);
  });
}
window.arToggleDay=function(kind,day){
  var cfg=get();if(!cfg[kind])return;
  var i=cfg[kind].days.indexOf(day);i>=0?cfg[kind].days.splice(i,1):cfg[kind].days.push(day);
  cfg[kind].days.sort();save(cfg);paint();
};
function fallback(text,tag){try{sendNotif('🔔 Activity reminder',text,tag||'m2028-act')}catch(e){}}
function ring(text,tag){
  var fell=false,timer=null;
  function stop(){if(timer){clearTimeout(timer);timer=null}}
  function fb(){if(fell)return;fell=true;stop();fallback(text,tag)}
  function ok(){if(fell)return;fell=true;stop()}
  try{
    var ctx=getAudioCtx();
    if(!ctx){fb();return}
    timer=setTimeout(fb,1200);
    var play=function(){
      if(fell)return;
      if(ctx.state!=='running'){fb();return}
      try{pomSound('session');ok()}catch(e){fb()}
    };
    if(ctx.state==='suspended')ctx.resume().then(play).catch(fb);
    else play();
  }catch(e){fb()}
}
function firedMap(){try{var o=JSON.parse(localStorage.getItem(FIRE_KEY)||'{}');return o&&typeof o==='object'?o:{}}catch(e){return{}}}
function setFired(o){try{localStorage.setItem(FIRE_KEY,JSON.stringify(o))}catch(e){}}
function prune(o){var cut=tk(new Date(Date.now()-14*864e5));Object.keys(o).forEach(function(k){var m=/_(\d{4}-\d{2}-\d{2})$/.exec(k);if(m&&m[1]<cut)delete o[k]});return o}
function check(){
  if(document.hidden||!document.getElementById('actRemCard'))return;
  var cfg=get(),now=new Date(),ds=tk(now),fired=prune(firedMap()),due=[];
  ['ex','walk'].forEach(function(k){
    var r=cfg[k];if(!r.on||r.days.indexOf(now.getDay())<0)return;
    var p=r.time.split(':'),at=new Date(now.getFullYear(),now.getMonth(),now.getDate(),+p[0],+p[1],0,0),diff=now.getTime()-at.getTime();
    if(diff<0||diff>60*60*1000)return;
    var key='act_'+k+'_'+ds;if(fired[key])return;
    fired[key]=Date.now();
    due.push({kind:k,late:diff>10*60*1000,text:k==='ex'?'Time for your exercise session. Scheduled for '+hm(r.time)+'.':'Time to go for a walk. Scheduled for '+hm(r.time)+'.'});
  });
  if(!due.length){setFired(fired);return}
  setFired(fired);
  var fresh=due.filter(function(d){return!d.late});
  if(!fresh.length){
    try{banner('🔔 '+due.map(function(d){return d.text}).join(' '))}catch(e){}
    return;
  }
  var text=fresh.map(function(d){return d.text}).join(' ');
  try{banner('🔔 '+text)}catch(e){}
  ring(text,'m2028-act-'+fresh[0].kind+'-'+ds);
}
function items(){
  var cfg=get(),now=Date.now(),out=[],H=7*864e5;
  ['ex','walk'].forEach(function(kind){
    var r=cfg[kind];if(!r.on)return;
    for(var i=0;i<8;i++){
      var d=new Date();d.setHours(0,0,0,0);d.setDate(d.getDate()+i);
      if(r.days.indexOf(d.getDay())<0)continue;
      var p=r.time.split(':'),ts=new Date(d.getFullYear(),d.getMonth(),d.getDate(),+p[0],+p[1],0,0).getTime();
      if(ts<=now+3e4||ts-now>H)continue;
      out.push({k:'act_'+kind+'_'+tk(d),ts:ts,title:kind==='ex'?'🏋️ Exercise reminder':'🚶 Walk reminder',body:(kind==='ex'?'Time for your exercise session — ':'Time to go for a walk — ')+hm(r.time),tag:'m2028-act-'+kind+'-'+tk(d)});
    }
  });
  return out;
}
window.m2028Activity={get:get,check:check,ring:ring,items:items,test:function(t){ring(t||'This is your activity reminder sound.',null)}};
var base=window.m2028ReminderItems;
if(typeof base==='function')window.m2028ReminderItems=function(){var o=base();try{o=o.concat(items())}catch(e){}o.sort(function(a,b){return a.ts-b.ts});return o.slice(0,150)};
function bind(){
  var card=document.getElementById('actRemCard');if(!card)return;
  card.querySelectorAll('[data-ar-on]').forEach(function(cb){cb.addEventListener('change',function(){var cfg=get();cfg[cb.getAttribute('data-ar-on')].on=cb.checked;save(cfg);paint()})});
  card.querySelectorAll('[data-ar-time]').forEach(function(inp){var f=function(){var cfg=get(),k=inp.getAttribute('data-ar-time');cfg[k].time=cleanTime(inp.value,cfg[k].time);save(cfg);paint()};inp.addEventListener('change',f);inp.addEventListener('input',f)});
  card.querySelectorAll('[data-ar-kind]').forEach(function(b){b.addEventListener('click',function(){arToggleDay(b.getAttribute('data-ar-kind'),+b.getAttribute('data-ar-day'))})});
  paint();
  setTimeout(check,3500);
  setInterval(check,30000);
  document.addEventListener('visibilitychange',function(){if(!document.hidden)setTimeout(check,900)});
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',bind);else bind();
})();
