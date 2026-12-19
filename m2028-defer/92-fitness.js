
(function(){
'use strict';
var DEFAULT={sex:'male',age:22,height:175,weight:75,target:68,bf:18,activity:'moderate',exp:'beginner',goal:'fat',stress:3,sleep:7,layer:'auto'};
var _init=false;
function $(id){return document.getElementById(id)}
function n(v,d){v=parseFloat(v);return isFinite(v)?v:d}
function clamp(v,a,b){return Math.max(a,Math.min(b,v))}
function get(){
  var p=null;try{p=S.go('fitPlan',null)}catch(e){}
  p=(p&&typeof p==='object')?p:{};
  var out={};Object.keys(DEFAULT).forEach(function(k){out[k]=p[k]!==undefined?p[k]:DEFAULT[k]});
  out.sex=out.sex==='female'?'female':'male';
  out.age=clamp(n(out.age,DEFAULT.age),14,90);
  out.height=clamp(n(out.height,DEFAULT.height),120,230);
  out.weight=clamp(n(out.weight,DEFAULT.weight),35,250);
  out.target=clamp(n(out.target,DEFAULT.target),35,250);
  out.bf=clamp(n(out.bf,DEFAULT.bf),4,60);
  out.stress=clamp(n(out.stress,3),1,5);
  out.sleep=clamp(n(out.sleep,7),3,12);
  out.layer=String(out.layer||'auto');
  if(['auto','1','2','3'].indexOf(out.layer)<0)out.layer='auto';
  return out;
}
function setInputs(p){
  var map={fpSex:'sex',fpAge:'age',fpHeight:'height',fpWeight:'weight',fpTarget:'target',fpBF:'bf',fpActivity:'activity',fpExp:'exp',fpGoal:'goal',fpStress:'stress',fpSleep:'sleep',fpLayer:'layer'};
  Object.keys(map).forEach(function(id){var el=$(id);if(el&&document.activeElement!==el)el.value=p[map[id]]});
}
function read(){
  var p=get();
  var el;
  if(el=$('fpSex'))p.sex=el.value;
  if(el=$('fpAge'))p.age=clamp(n(el.value,p.age),14,90);
  if(el=$('fpHeight'))p.height=clamp(n(el.value,p.height),120,230);
  if(el=$('fpWeight'))p.weight=clamp(n(el.value,p.weight),35,250);
  if(el=$('fpTarget'))p.target=clamp(n(el.value,p.target),35,250);
  if(el=$('fpBF'))p.bf=clamp(n(el.value,p.bf),4,60);
  if(el=$('fpActivity'))p.activity=el.value;
  if(el=$('fpExp'))p.exp=el.value;
  if(el=$('fpGoal'))p.goal=el.value;
  if(el=$('fpStress'))p.stress=clamp(n(el.value,p.stress),1,5);
  if(el=$('fpSleep'))p.sleep=clamp(n(el.value,p.sleep),3,12);
  if(el=$('fpLayer'))p.layer=el.value;
  return p;
}
function save(p){try{S.s('fitPlan',p)}catch(e){}}
var _nf=typeof Intl==='object'&&Intl.NumberFormat?new Intl.NumberFormat('en-IN'):null;
function fmt(v){var n=Math.round(v);return _nf?_nf.format(n):n.toLocaleString('en-IN')}
function calc(p){
  var male=p.sex==='male';
  var bmr=10*p.weight+6.25*p.height-5*p.age+(male?5:-161);
  var af={sedentary:1.2,light:1.375,moderate:1.55,high:1.725,veryhigh:1.9}[p.activity]||1.55;
  var tdee=bmr*af;
  var high=male?20:30, low=male?15:25;
  var autoLayer=p.exp==='beginner'||p.bf>=high?1:(p.goal==='sixpack'||(p.exp==='advanced'&&p.bf<low))?3:2;
  var forced=parseInt(p.layer,10);
  var layer=(forced>=1&&forced<=3)?forced:autoLayer;
  var maintain=p.goal==='maintain'||p.weight<=p.target+0.3;
  var pct=maintain?0:(layer===1?0.15:(p.goal==='sixpack'?0.22:0.18));
  var floor=Math.max(male?1500:1200,bmr*1.1);
  var kcal=Math.max(floor,tdee*(1-pct));
  kcal=Math.round(kcal/10)*10;
  var goalW=maintain?p.weight:Math.min(p.target,p.weight);
  var proK=maintain?1.7:(layer===3||p.goal==='sixpack'?2.1:1.9);
  var protein=Math.round(goalW*proK);
  var fat=Math.round(goalW*0.9);
  var carbs=Math.max(0,Math.round((kcal-protein*4-fat*9)/4));
  var weekly=maintain?0:Math.max(0,(tdee-kcal)*7/7700);
  var weeks=weekly>0?Math.max(0,Math.round(Math.abs(p.weight-p.target)/weekly)):0;
  var steps=maintain?6000:(layer===1?8000:10000);
  var strain=p.stress>=4||p.sleep<6.5;
  var resetKcal=Math.round((kcal+250)/10)*10;
  return {bmr:bmr,tdee:tdee,layer:layer,maintain:maintain,kcal:kcal,protein:protein,fat:fat,carbs:carbs,steps:steps,weekly:weekly,weeks:weeks,strain:strain,resetKcal:resetKcal,goalW:goalW,male:male,high:high,low:low};
}
function dayRows(layer){
  if(layer===1)return [['Mon','Full Body A','lift'],['Tue','8k walk',''],['Wed','Full Body B','lift'],['Thu','8k walk',''],['Fri','Full Body C','lift'],['Sat','Walk + mobility',''],['Sun','Rest / 6k','rest']];
  return [['Mon','Upper','lift'],['Tue','Lower','lift'],['Wed','Walk + abs',''],['Thu','Upper','lift'],['Fri','Lower','lift'],['Sat','Walk + abs',''],['Sun','Rest / 6k','rest']];
}
function render(){
  var p=read();save(p);
  var c=calc(p);
  var six=p.goal==='sixpack'&&!c.maintain;
  var layerName=c.layer===1?'Foundation':c.layer===2?'Build':'Refine';
  var dayIdx=new Date().getDay();
  var dayMap=[6,0,1,2,3,4,5];
  var rows=dayRows(c.layer);
  var todayRow=rows[dayMap[dayIdx]]||rows[0];
  var latestWt=null,latestBF=null;
  try{var ml=S.go('ml',[]);if(Array.isArray(ml)){for(var i=ml.length-1;i>=0;i--){if(ml[i]&&isFinite(parseFloat(ml[i].wt))){latestWt=parseFloat(ml[i].wt);break}}}}catch(e){}
  try{var bfl=S.go('bfLog',[]);if(Array.isArray(bfl)&&bfl.length){var lv=parseFloat(bfl[bfl.length-1].val);if(isFinite(lv))latestBF=lv}}catch(e){}

  var subEl=$('bodySub');
  if(subEl){
    subEl.textContent=c.maintain
      ?('Goal reached · maintain '+(p.target-1).toFixed(1)+'–'+(p.target+1).toFixed(1)+' kg')
      :('Target '+p.target.toFixed(1)+' kg · '+(six?'Six-pack pace':'Lose fat steadily'));
  }
  var titleEl=$('fpCardTitle'),subCard=$('fpCardSub'),pillEl=$('fpStatusPill');
  if(titleEl)titleEl.textContent=c.maintain?'Maintenance Mode':six?'Your Six-Pack Plan':'Your Plan';
  if(subCard){
    subCard.textContent=c.maintain
      ?('You hit '+p.target.toFixed(1)+' kg — keep it steady without a strict deficit.')
      :('About '+c.weekly.toFixed(2)+' kg/week'+(c.weeks?' · ~'+c.weeks+'–'+(c.weeks+2)+' weeks left':'')+' · one day at a time.');
  }
  if(pillEl){
    if(c.strain){pillEl.textContent='Reset active';pillEl.className='bd-pill is-warn';}
    else if(c.maintain){pillEl.textContent='Goal reached';pillEl.className='bd-pill is-ok';}
    else{pillEl.textContent=layerName;pillEl.className='bd-pill';}
  }

  var sumEl=$('fpTodaySummary');
  if(sumEl){
    var curW=(latestWt!==null)?latestWt:p.weight;
    var diff=Math.max(0,curW-p.target);
    var span=Math.max(1,Math.max(p.weight,curW)-p.target);
    var pct=c.maintain?100:Math.round(clamp((1-diff/span)*100,0,100));
    if(!c.maintain&&latestWt===null)pct=0;
    sumEl.innerHTML=
      '<div class="bd-stats3">'+
        '<div class="bd-stat"><div class="k">Calories</div><div class="v">'+fmt(c.kcal)+'</div><div class="s">kcal / day</div></div>'+
        '<div class="bd-stat"><div class="k">Steps</div><div class="v">'+fmt(c.steps)+'</div><div class="s">'+(c.maintain?'minimum':'daily goal')+'</div></div>'+
        '<div class="bd-stat"><div class="k">Today · '+todayRow[0]+'</div><div class="v bd-stat-txt">'+todayRow[1]+'</div><div class="s">'+(c.layer===1?'3×/wk full body':'4×/wk upper/lower')+'</div></div>'+
      '</div>'+
      '<div class="bd-prog">'+
        '<div class="bd-prog-top"><span>'+(c.maintain?'Maintenance band':'Progress to goal')+'</span><b>'+(c.maintain?((p.target-1).toFixed(1)+'–'+(p.target+1).toFixed(1)+' kg'):(curW.toFixed(1)+' kg → '+p.target.toFixed(1)+' kg'))+'</b></div>'+
        '<div class="pt" style="margin:0"><div class="pf" style="width:'+pct+'%;background:var(--ai)"></div></div>'+
      '</div>';
  }

  var alertEl=$('fpAlertSlot');
  if(alertEl){
    var alerts='';
    if(c.strain){
      alerts+='<div class="fp-warn"><span class="ic">⚠️</span><div><b>14-day recovery reset unlocked.</b> Stress or sleep is off, so eat ~<b>'+fmt(c.resetKcal)+' kcal</b>, cut lifting volume 20–30%, and keep walking until sleep recovers.</div></div>';
    }
    if(c.maintain){
      alerts+='<div class="fp-warn fp-good"><span class="ic">✓</span><div><b>Goal reached — maintenance plan unlocked.</b> Stay inside <b>'+(p.target-1).toFixed(1)+'–'+(p.target+1).toFixed(1)+' kg</b> at ~'+fmt(c.tdee)+' kcal. Only use a small 10% deficit if you sit above the band 3 weigh-ins in a row.</div></div>';
    }else if(six&&(latestBF!==null?latestBF:p.bf)<=(c.male?15:25)){
      alerts+='<div class="fp-warn fp-good"><span class="ic">✦</span><div><b>Refinement phase unlocked.</b> Visible abs usually show around <b>'+(c.male?'10–12%':'18–20%')+' BF</b>. Add direct ab work 3×/week and take a 5–7 day diet break at maintenance every 6–8 weeks.</div></div>';
    }
    alertEl.innerHTML=alerts;
  }

  var out=$('fpOut');if(!out)return;
  var macros='<div class="fp-macros"><span class="fp-macro">Protein guide <b>'+c.protein+' g</b></span><span class="fp-macro">Carbs <b>'+c.carbs+' g</b></span><span class="fp-macro">Fat <b>'+c.fat+' g</b></span><span class="fp-macro">Fiber <b>30–40 g</b></span><span class="fp-macro">Water <b>2.5–3.5 L</b></span></div>';
  var week='<div class="fp-week">'+rows.map(function(d,idx){var isToday=idx===dayMap[dayIdx];return '<div class="fp-day '+d[2]+(isToday?' is-today':'')+'"><div class="d">'+d[0]+'</div><div class="n">'+d[1]+'</div></div>'}).join('')+'</div>';
  var rules;
  if(c.maintain){
    rules='<p><b>Calories:</b> around maintenance ('+fmt(c.tdee)+' kcal). Use a small <b>10% deficit</b> only if above your band for 3 weigh-ins in a row.</p>'+
      '<p><b>Training:</b> 3 full-body or 4 upper/lower sessions at 20–30% less volume. Deload every 6–8 weeks.</p>'+
      '<p><b>Rest:</b> 1–2 complete rest days/month; 6,000+ steps on other days.</p>';
  }else if(c.layer===1){
    rules='<p><b>Diet:</b> home-cooked meals, normal portions, 80/20 rule. No need to count every bite if the scale is moving.</p>'+
      '<p><b>Training:</b> 3 full-body sessions · 3–4 sets of 6–12 reps, 1–2 reps in reserve.</p>'+
      '<p><b>Steps:</b> 8,000/day. Build consistency before adding more.</p>';
  }else if(c.layer===2){
    rules='<p><b>Diet:</b> structured home-cooked meals; keep most carbs around training.</p>'+
      '<p><b>Training:</b> 4-day upper/lower · 3–4 sets of 6–12 reps with progressive overload.</p>'+
      '<p><b>Steps:</b> 10,000/day. Add 2 × 20–30 min easy cardio only if recovery allows.</p>';
  }else{
    rules='<p><b>Diet:</b> home-cooked meals with a moderate deficit. Diet break for 5–7 days at maintenance ('+fmt(c.tdee)+' kcal) every 6–8 weeks.</p>'+
      '<p><b>Training:</b> 4-day upper/lower + direct abs 3×/week (cable crunch, hanging leg raise, ab wheel, plank).</p>';
  }
  var foodBlock='<div class="fp-block"><h4>Food rules</h4>'+
    '<p><b>Simple rule:</b> calories, home-cooked food, and consistency matter most. Include one easy protein food per meal (dal, rajma, chana, curd, paneer, milk, eggs, soya chunks, peanuts, or chicken/fish).</p>'+
    '<p><b>Normal days:</b> skip packaged snacks, sweets, sugary drinks, and street food until your planned cheat day.</p>'+
    '<p><b>Cheat day:</b> once a week (or every 2 weeks), then right back to home food.</p></div>';
  out.innerHTML=
    '<div class="fp-block" style="border-top:0;padding-top:0;margin-top:0"><h4>Weekly split</h4>'+week+'</div>'+
    '<div class="fp-block"><h4>What to do</h4>'+rules+macros+'</div>'+
    foodBlock+
    '<div class="fp-block"><h4>Numbers &amp; free apps</h4><p>BMR '+fmt(c.bmr)+' kcal · TDEE '+fmt(c.tdee)+' kcal · '+(c.maintain?'maintenance':Math.round((1-c.kcal/c.tdee)*100)+'% deficit')+' · BF '+(latestBF!==null?latestBF:p.bf)+'%.</p><p><b>Hevy</b> (workouts) · <b>FatSecret</b> (calories, optional) · Phone Health app (steps).</p></div>';

  try{if(window.bdSyncSummaries)window.bdSyncSummaries()}catch(e){}
}
window.fpRender=function(){if(!_init){_init=true;setInputs(get())}render()};
window.fpTogglePlan=function(){
  var b=$('fpBody'),btn=$('fpToggleBtn');if(!b)return;
  var open=b.style.display==='none';
  b.style.display=open?'':'none';
  if(btn){btn.textContent=open?'Hide numbers':'Edit numbers';btn.setAttribute('aria-expanded',open?'true':'false')}
  try{S.s('fitPlanFormOpen',open)}catch(e){}
};
window.fpUseLatest=function(){
  var p=get(),used=false;
  try{var ml=S.go('ml',[]);if(ml&&ml.length){for(var i=ml.length-1;i>=0;i--){if(ml[i]&&ml[i].wt){p.weight=clamp(n(ml[i].wt,p.weight),35,250);used=true;break}}}
  }catch(e){}
  try{var bf=S.go('bfLog',[]);if(bf&&bf.length){p.bf=clamp(n(bf[bf.length-1].val,p.bf),4,60);used=true}}catch(e){}
  if(!used){try{banner('No weight or body-fat entries yet. Add one below first.')}catch(e){}return}
  setInputs(p);save(p);render();
  try{banner('Filled from your latest log.')}catch(e){}
};
window.fpResetPlan=function(){
  if(!confirm('Reset the fitness plan to its default values?'))return;
  setInputs(DEFAULT);save(DEFAULT);render();
  try{banner('Fitness plan reset.')}catch(e){}
};
function boot(){
  if(!$('fitPlanCard'))return;
  _init=true;setInputs(get());
  var open=false;try{open=S.go('fitPlanFormOpen',false)===true}catch(e){}
  var b=$('fpBody'),btn=$('fpToggleBtn');
  if(b)b.style.display=open?'':'none';
  if(btn){btn.textContent=open?'Hide numbers':'Edit numbers';btn.setAttribute('aria-expanded',open?'true':'false')}
  render();
  document.querySelectorAll('[data-fp]').forEach(function(el){
    el.addEventListener('input',function(){render()});
    el.addEventListener('change',function(){render()});
  });
  // re-render when the Body tab is opened or data changes
  var prev=window.renderBody;
  if(typeof prev==='function'&&!prev.__fp){
    var wrapped=function(){var r=prev.apply(this,arguments);try{render()}catch(e){}return r};wrapped.__fp=1;window.renderBody=wrapped;
  }
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot);else boot();
})();
