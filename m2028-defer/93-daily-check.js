
(function(){
'use strict';
var KEY='dailyCheck';
function today(){try{return TK()}catch(e){var d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')}}
function read(){
  try{var v=S.go(KEY,{});return v&&typeof v==='object'&&!Array.isArray(v)?v:{}}catch(e){return{}}
}
function row(ds){
  var m=read(),r=m[ds];
  return r&&typeof r==='object'&&!Array.isArray(r)?r:{};
}
function save(m){
  try{
    var cut=new Date();cut.setDate(cut.getDate()-180);
    var ck=cut.getFullYear()+'-'+String(cut.getMonth()+1).padStart(2,'0')+'-'+String(cut.getDate()).padStart(2,'0');
    Object.keys(m).forEach(function(k){if(k<ck)delete m[k]});
    S.s(KEY,m);
  }catch(e){}
}
function get(ds){return row(ds||today())}
function toggle(k){
  if(['ex','workout','food'].indexOf(k)<0)return;
  var ds=today(),m=read(),r=row(ds);
  r[k]=!r[k];
  if(!r.ex&&!r.workout&&!r.food)delete m[ds];else m[ds]=r;
  save(m);
  render();
}
function render(){
  var ds=today(),r=row(ds);
  window.__dcDay=ds;
  var items=[
    {k:'ex',t:'Exercise done',s:'Walk, cardio or any movement'},
    {k:'workout',t:'Workout done',s:'Gym or strength session'},
    {k:'food',t:'Food clean',s:'Home-cooked · no packaged or outside food'}
  ];
  var done=0;
  items.forEach(function(it){if(r[it.k])done++});
  var pct=Math.round(done/items.length*100),h='';
  var sig=ds+'|'+(r.ex?1:0)+(r.workout?1:0)+(r.food?1:0);
  if(sig===window.__dcSig)return;window.__dcSig=sig;
  items.forEach(function(it){
    var on=!!r[it.k];
    h+='<button type="button" data-dc="'+it.k+'" aria-pressed="'+(on?'true':'false')+'" onclick="toggleDailyCheck(\''+it.k+'\')" style="display:flex;align-items:center;gap:9px;width:100%;text-align:left;padding:8px 9px;margin:0 0 6px;border:1px solid '+(on?'var(--ai)':'var(--b)')+';border-radius:10px;background:'+(on?'rgba(79,216,160,.08)':'var(--s2)')+';color:var(--tx);cursor:pointer;font-family:inherit">'+
      '<span style="width:20px;height:20px;flex:0 0 20px;border-radius:50%;border:1.5px solid '+(on?'var(--ai)':'var(--b2)')+';background:'+(on?'var(--ai)':'transparent')+';color:'+(on?'#000':'transparent')+';display:flex;align-items:center;justify-content:center;font-size:12px;font-weight:700">✓</span>'+
      '<span style="flex:1;min-width:0"><span style="display:block;font-size:12px;font-weight:600;color:'+(on?'var(--ai)':'var(--tx)')+'">'+it.t+'</span><span style="display:block;font-size:10px;line-height:1.3;color:var(--m2);margin-top:1px">'+it.s+'</span></span>'+
    '</button>';
  });
  h+='<div style="display:flex;align-items:center;gap:8px;margin-top:8px"><div class="pt" style="flex:1;margin:0"><div class="pf" style="width:'+pct+'%;background:var(--ai)"></div></div><span style="font-size:10px;color:var(--m2)">'+done+'/'+items.length+'</span></div>';
  ['bodyDailyCheck','homeDailyCheck'].forEach(function(id){var el=document.getElementById(id);if(el)el.innerHTML=h});
  ['bodyDailyCount','homeDailyCount'].forEach(function(id){var el=document.getElementById(id);if(el)el.textContent=done+'/'+items.length});
}
window.getDailyCheck=get;
window.toggleDailyCheck=toggle;
window.renderDailyCheck=render;
function hook(name){
  var prev=window[name];
  if(typeof prev==='function'&&!prev.__dc){
    var w=function(){var r=prev.apply(this,arguments);try{render()}catch(e){}return r};
    w.__dc=1;window[name]=w;
  }
}
hook('renderBody');hook('renderDash');
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',render);else render();
setInterval(function(){if(window.__dcDay!==today()){window.__dcDay=today();render()}},30000);
})();
