
function openStreakMo(){
var cur=calcStreak(),best=S.go("bestSt",0),hd=S.go("hd",{}),habs=getHabs();
var key=function(d){return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0")};
var next=STREAK_MILESTONES.find(function(m){return m.days>cur}),
prev=STREAK_MILESTONES.slice().reverse().find(function(m){return m.days<=cur}),pd=prev?prev.days:0;
var pct=next?Math.min(100,Math.round((cur-pd)/(next.days-pd)*100)):100;
var week="",names=["S","M","T","W","T","F","S"],wk=0;
var _m=(new Date().getDay()+6)%7;for(var i=_m;i>=_m-6;i--){var d=new Date();d.setHours(0,0,0,0);d.setDate(d.getDate()-i);
var on=Object.values(hd[key(d)]||{}).some(function(v){return v===true});if(on)wk++;
week+='<div><i class="'+(on?"on":"")+'">'+(on?"\u2713":"")+'</i>'+names[d.getDay()]+'</div>'}
var rows=habs.map(function(h){return{h:h,st:calcHabitStreak(h.id)}}).sort(function(a,b){return b.st-a.st});
var list=rows.length?rows.map(function(r){
return '<div class="stk-hab"><span class="n">'+escAttr(r.h.label)+'</span><span class="v'+(r.st?"":" z")+'">'+(r.st?"\uD83D\uDD25 "+r.st:"0")+'</span></div>'}).join("")
:'<div style="font-size:12px;color:var(--mt);padding:8px 0">No habits yet. Add some from Daily Habits.</div>';
document.getElementById("stkBody").innerHTML=
'<div class="stk-big"><b>'+cur+'</b><span>day streak</span></div>'+
'<div class="stk-grid"><div><b>'+best+'</b><span>Best ever</span></div><div><b>'+wk+'/7</b><span>This week</span></div><div><b>'+habs.length+'</b><span>Habits</span></div></div>'+
'<div style="font-size:11px;color:var(--m2);display:flex;justify-content:space-between;margin-bottom:5px"><span>'+(next?(next.days-cur)+' days to '+next.label:'All milestones reached!')+'</span><span>'+pct+'%</span></div>'+
'<div class="pt" style="margin:0 0 16px"><div class="pf" style="width:'+pct+'%;background:var(--ai)"></div></div>'+
'<div style="font-size:10px;color:var(--m2);text-transform:uppercase;letter-spacing:.5px;margin-bottom:4px">Last 7 days</div><div class="stk-week">'+week+'</div>'+
'<div style="font-size:10px;color:var(--m2);text-transform:uppercase;letter-spacing:.5px;margin-bottom:2px">Habit streaks</div>'+list;
openMo("streakMo");
}
