
(function(){
var KEY="period",ed=null,
MN=["January","February","March","April","May","June","July","August","September","October","November","December"],
SYM=["Cramps","Headache","Bloating","Backache","Fatigue","Acne","Cravings","Nausea","Mood swings","Low mood","Irritable","Happy"];
function z(n){return String(n).padStart(2,"0")}
function fmt(d){return d.getFullYear()+"-"+z(d.getMonth()+1)+"-"+z(d.getDate())}
function parse(s){var a=s.split("-");return new Date(+a[0],+a[1]-1,+a[2])}
function add(s,n){var d=parse(s);d.setDate(d.getDate()+n);return fmt(d)}
function diff(a,b){return Math.round((parse(b)-parse(a))/864e5)}
function nice(s){var d=parse(s);return d.getDate()+" "+MN[d.getMonth()].slice(0,3)}
function get(){var o=S.go(KEY,null);o=(o&&typeof o==="object")?o:{};o.days=o.days||{};o.cycle=+o.cycle||28;o.plen=+o.plen||5;return o}
function save(o){S.s(KEY,o)}
var now=new Date(),pY=now.getFullYear(),pM=now.getMonth();
function groups(o){var ds=Object.keys(o.days).filter(function(k){return o.days[k]&&o.days[k].p}).sort(),g=[];
ds.forEach(function(k){var l=g[g.length-1];if(l&&diff(l.end,k)<=2){l.end=k}else g.push({start:k,end:k})});
g.forEach(function(x){x.len=diff(x.start,x.end)+1});return g}
function avg(a){return Math.round(a.reduce(function(x,y){return x+y},0)/a.length)}
function calc(o){var g=groups(o),st=g.map(function(x){return x.start}),ds=[];
for(var i=Math.max(1,st.length-6);i<st.length;i++){var d=diff(st[i-1],st[i]);if(d>=15&&d<=60)ds.push(d)}
var cl=ds.length?avg(ds):o.cycle,ls=g.slice(-6).map(function(x){return x.len}),pl=ls.length?avg(ls):o.plen;
pl=Math.max(2,Math.min(10,pl));return{g:g,cl:cl,pl:pl,auto:ds.length>0,last:g.length?g[g.length-1].start:null}}
function predict(c){var r=[];for(var k=1;k<=4;k++){var ps=add(c.last,k*c.cl),ov=add(ps,-14);r.push({ps:ps,pe:add(ps,c.pl-1),ov:ov,fs:add(ov,-5),fe:add(ov,1)})}return r}
function phase(o,c,t){var cd=diff(c.last,t)+1,od=c.cl-14,lg=o.days[t]&&o.days[t].p;
if(lg)return"Menstrual phase";if(cd<1)return"";if(cd<=c.pl)return"Menstrual phase (est.)";
if(cd>c.cl+3)return"Period is late";
if(cd>=od-5&&cd<=od+1)return cd===od?"Ovulation (est.)":"Fertile window (est.)";
return cd<od-5?"Follicular phase":"Luteal phase"}
function render(){var v=document.getElementById("v-period");if(!v)return;
var o=get(),c=calc(o),t=fmt(new Date()),pr=c.last?predict(c):[],L="",R="";
var todayP=!!(o.days[t]&&o.days[t].p);
var st;
if(c.last){var nx=pr[0],dt=diff(t,nx.ps),cd=diff(c.last,t)+1,pct=Math.max(0,Math.min(100,Math.round(cd/c.cl*100))),big,lab,bs="";
if(dt>0){big=dt;lab=dt===1?"day until next period":"days until next period"}
else if(dt===0){big="Today";lab="period expected";bs="font-size:30px"}
else{big=-dt;lab=-dt===1?"day late":"days late"}
st='<div class="wc" style="text-align:center"><div class="ct" style="justify-content:center">Your cycle</div>'+
'<div class="cdwrap"><div class="cdring" style="--p:'+pct+';--ring:var(--ai)"></div><div class="cdin"><b style="color:var(--ai);'+bs+'">'+big+'</b><span>'+lab+'</span></div></div>'+
'<div style="margin-top:12px;font-size:14px;font-weight:700;color:var(--tx)">'+(phase(o,c,t)||"")+'</div>'+
'<div class="pc-sub" style="margin-top:3px">Cycle day '+(cd>0?cd:"-")+' of about '+c.cl+'</div></div>';
var f=pr[0];
st+='<div class="wc"><div class="ct">What to expect</div>'+
'<div class="pc-row"><span>Next period</span><b>'+nice(nx.ps)+' - '+nice(nx.pe)+'</b></div>'+
'<div class="pc-row"><span>Fertile window</span><b>'+nice(f.fs)+' - '+nice(f.fe)+'</b></div>'+
'<div class="pc-row"><span>Ovulation</span><b>'+nice(f.ov)+'</b></div></div>';
}else{
st='<div class="wc pc-start"><div class="pc-start-t">Start tracking</div>'+
'<div class="pc-start-s">Log the first day of your last period and I will predict your next period, fertile window and ovulation.</div></div>'}
L+=st;
L+='<div class="wc"><div class="ct">Today</div><div style="display:flex;flex-direction:column;gap:8px">'+
'<button class="btn '+(todayP?'b-gh':'b-ai')+'" onclick="perToday()">'+(todayP?'Period day logged - tap to undo':'Period started today')+'</button>'+
'<button class="btn b-gh" onclick="perDay(\''+t+'\')">Log symptoms &amp; notes</button><button class="btn b-gh" onclick="perRange()">Add a past period</button></div></div>';
var lastTxt=c.last?nice(c.last):"-";
L+='<div class="wc"><div class="ct">Your numbers</div>'+
'<div class="pc-row"><span>Average cycle</span><b>'+c.cl+' days'+(c.auto?'':' (default)')+'</b></div>'+
'<div class="pc-row"><span>Average period</span><b>'+c.pl+' days'+(c.g.length?'':' (default)')+'</b></div>'+
'<div class="pc-row"><span>Last period started</span><b>'+lastTxt+'</b></div>'+
'<div class="pc-row"><span>Periods logged</span><b>'+c.g.length+'</b></div></div>';
L+='<div class="wc"><div class="ct">Defaults</div><div style="display:flex;gap:10px">'+
'<label style="flex:1;font-size:11px;color:var(--m2)">Cycle length<input class="inp" type="number" min="20" max="45" value="'+o.cycle+'" style="margin-top:4px" onchange="perSet(\'cycle\',this.value)"></label>'+
'<label style="flex:1;font-size:11px;color:var(--m2)">Period length<input class="inp" type="number" min="2" max="10" value="'+o.plen+'" style="margin-top:4px" onchange="perSet(\'plen\',this.value)"></label></div>'+
'<div class="pc-info" style="margin-top:8px">Used until you have logged two or more periods, then your own average takes over.</div></div>';
var first=new Date(pY,pM,1).getDay(),dim=new Date(pY,pM+1,0).getDate(),cells="";
for(var i=0;i<first;i++)cells+='<div class="cal-d cal-om"></div>';
for(var d=1;d<=dim;d++){var ds=pY+"-"+z(pM+1)+"-"+z(d),rec=o.days[ds],cls="";
if(rec&&rec.p)cls="pc-p";
else if(ds>=t){for(var j=0;j<pr.length;j++){var x=pr[j];if(ds>=x.ps&&ds<=x.pe){cls="pc-pred";break}if(ds>=x.fs&&ds<=x.fe){cls="pc-fert"+(ds===x.ov?" pc-ov":"");break}}}
if(ds===t)cls+=" cal-today";
var dot=rec&&((rec.sym&&rec.sym.length)||rec.note)?'<i class="pc-dot"></i>':"";
cells+='<div class="cal-d '+cls+'" onclick="perDay(\''+ds+'\')">'+d+dot+'</div>'}
var dl="";["Su","Mo","Tu","We","Th","Fr","Sa"].forEach(function(x){dl+='<div class="cal-dl">'+x+'</div>'});
R+='<div class="wc"><div class="cal-h"><button class="cal-n" onclick="perNav(-1)">&lsaquo;</button><div class="cal-m">'+MN[pM]+' '+pY+'</div><button class="cal-n" onclick="perNav(1)">&rsaquo;</button></div>'+
'<div class="cal-g">'+dl+'</div><div class="cal-g">'+cells+'</div>'+
'<div class="pc-leg"><span><i style="background:var(--ai)"></i>Period</span><span><i style="border:1.5px dashed var(--ai)"></i>Expected</span><span><i style="background:color-mix(in srgb,var(--up) 40%,transparent)"></i>Fertile</span><span><i style="box-shadow:inset 0 0 0 2px var(--up)"></i>Ovulation</span></div>'+
'<div class="pc-info" style="margin-top:8px">Tap any day, including past days, to add or fix a period. Use "Add a past period" to log several days at once.</div></div>';
var hh="";c.g.slice(-6).reverse().forEach(function(x,idx,arr){var gi=c.g.length-1-idx,nxs=c.g[gi+1],cy=nxs?" - cycle "+diff(x.start,nxs.start)+" days":"";
hh+='<div class="pc-row"><span>'+nice(x.start)+(x.len>1?' - '+nice(x.end):'')+'</span><b>'+x.len+(x.len===1?' day':' days')+cy+'</b></div>'});
R+='<div class="wc"><div class="ct">History</div>'+(hh||'<div class="pc-info">Nothing logged yet.</div>')+'</div>'+
'<div class="pc-info" style="padding:2px 6px 10px">Predictions are estimates from your own logs, not medical advice. If your cycles are irregular or you have concerns, please talk to a doctor.</div>';
v.innerHTML='<div class="ph"><div class="ph-t">Period Tracker</div><div class="ph-s">Private to your account &middot; predictions get better with every cycle you log</div></div><div class="g2"><div>'+L+'</div><div>'+R+'</div></div>'}
window.renderPeriod=render;
window.perNav=function(n){pM+=n;if(pM>11){pM=0;pY++}if(pM<0){pM=11;pY--}render()};
window.perSet=function(k,v){var o=get();v=parseInt(v,10);if(isNaN(v))return render();
if(k==="cycle")o.cycle=Math.max(20,Math.min(45,v));else o.plen=Math.max(2,Math.min(10,v));save(o);render()};
window.perToday=function(){var o=get(),t=fmt(new Date()),r=o.days[t]||{};
if(r.p){delete r.p;delete r.flow}else r.p=true;
if(Object.keys(r).length)o.days[t]=r;else delete o.days[t];save(o);render()};
function drawDay(){var b=document.getElementById("perDayBox"),t=fmt(new Date()),d=parse(ed.ds),
title=["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"][d.getDay()]+", "+nice(ed.ds);
if(ed.ds>t){b.innerHTML='<div class="mot">'+title+'</div><div class="pc-info" style="font-size:13px;color:var(--m2);margin-bottom:14px">This day has not happened yet.</div><button class="btn b-gh" style="width:100%" onclick="closeMo(\'perDayMo\')">Close</button>';return}
var fl="";if(ed.p){fl='<div style="font-size:11px;color:var(--m2);margin:12px 0 6px">Flow</div><div style="display:flex;gap:6px">'+
["Light","Medium","Heavy"].map(function(f){return'<button class="btn sm '+(ed.flow===f?'b-ai':'b-gh')+'" style="flex:1" onclick="perFlow(\''+f+'\')">'+f+'</button>'}).join("")+'</div>'}
var sy=SYM.map(function(n,i){return'<span class="chip'+(ed.sym.indexOf(n)>-1?' on':'')+'" onclick="perSym('+i+')">'+n+'</span>'}).join("");
b.innerHTML='<div class="mot">'+title+'</div>'+
'<button class="btn '+(ed.p?'b-ai':'b-gh')+'" style="width:100%" onclick="perTogP()">'+(ed.p?'Period day (tap to undo)':'Mark as period day')+'</button>'+fl+
'<div style="font-size:11px;color:var(--m2);margin:14px 0 6px">Symptoms &amp; mood</div><div style="display:flex;flex-wrap:wrap;gap:6px">'+sy+'</div>'+
'<div style="font-size:11px;color:var(--m2);margin:14px 0 6px">Note</div><textarea class="ta" id="perNote" rows="2" placeholder="Anything to remember about today" oninput="perNoteIn(this.value)"></textarea>'+
'<div style="display:flex;gap:8px;margin-top:14px"><button class="btn b-gh" onclick="closeMo(\'perDayMo\')">Cancel</button><button class="btn b-ai" style="flex:1" onclick="perSave()">Save</button></div>';
var n=document.getElementById("perNote");if(n)n.value=ed.note}
window.perDay=function(ds){var o=get(),r=o.days[ds]||{};ed={ds:ds,p:!!r.p,flow:r.flow||"",sym:(r.sym||[]).slice(),note:r.note||""};drawDay();openMo("perDayMo")};
window.perTogP=function(){ed.p=!ed.p;if(!ed.p)ed.flow="";drawDay()};
window.perFlow=function(f){ed.flow=ed.flow===f?"":f;drawDay()};
window.perSym=function(i){var n=SYM[i],k=ed.sym.indexOf(n);if(k>-1)ed.sym.splice(k,1);else ed.sym.push(n);drawDay()};
window.perNoteIn=function(v){ed.note=v};
window.perRange=function(){var t=fmt(new Date()),b=document.getElementById("perRangeBox");if(!b)return;
b.innerHTML='<div class="mot">Add a past period</div><div class="pc-info" style="font-size:13px;color:var(--m2);margin-bottom:12px">Forgot to log it? Pick the first and last day of the period and every day in between will be marked.</div>'+
'<label style="display:block;font-size:11px;color:var(--m2)">First day<input class="inp" type="date" id="perRs" max="'+t+'" style="margin-top:4px;width:100%"></label>'+
'<label style="display:block;font-size:11px;color:var(--m2);margin-top:10px">Last day<input class="inp" type="date" id="perRe" max="'+t+'" style="margin-top:4px;width:100%"></label>'+
'<div id="perRerr" style="font-size:12px;color:var(--rd);min-height:18px;margin-top:8px"></div>'+
'<div style="display:flex;gap:8px;margin-top:6px"><button class="btn b-gh" onclick="closeMo(\'perRangeMo\')">Cancel</button><button class="btn b-ai" style="flex:1" onclick="perRangeSave()">Save period</button></div>';
openMo("perRangeMo")};
window.perRangeSave=function(){var s=document.getElementById("perRs").value,e=document.getElementById("perRe").value||s,er=document.getElementById("perRerr"),t=fmt(new Date());
if(!s){er.textContent="Choose the first day of the period.";return}
if(e<s){er.textContent="The last day must be on or after the first day.";return}
if(e>t){er.textContent="Future dates cannot be logged yet.";return}
var n=diff(s,e)+1;if(n>14){er.textContent="That is more than 14 days. Please check the dates.";return}
var o=get();for(var i=0;i<n;i++){var k=add(s,i),r=o.days[k]||{};r.p=true;o.days[k]=r}
save(o);pY=parse(s).getFullYear();pM=parse(s).getMonth();closeMo("perRangeMo");render()};
window.perSave=function(){var o=get(),r={};if(ed.p){r.p=true;if(ed.flow)r.flow=ed.flow}
if(ed.sym.length)r.sym=ed.sym;if(ed.note.trim())r.note=ed.note.trim();
if(Object.keys(r).length)o.days[ed.ds]=r;else delete o.days[ed.ds];save(o);closeMo("perDayMo");render()};
if(typeof showV==="function"){var _sv=showV;showV=function(e){var r=_sv.apply(this,arguments);if(e==="period")render();return r}}
if(typeof window.paintTheme==="function"){var _pt=window.paintTheme;window.paintTheme=function(){var r=_pt.apply(this,arguments);
if(!document.body.classList.contains("pink")){var v=document.getElementById("v-period");if(v&&v.classList.contains("on"))showV("dash")}return r}}
window.M2028Period={
  getState:function(){var o=get(),c=calc(o),t=fmt(new Date());return{today:t,cycle:o.cycle,plen:o.plen,todayEntry:o.days[t]||null,phase:c.last?phase(o,c,t):""}},
  log:function(opts){
    opts=opts||{};var ds=opts.date||fmt(new Date()),o=get();
    if(typeof opts.cycle==="number"&&opts.cycle>=15&&opts.cycle<=60)o.cycle=Math.round(opts.cycle);
    if(typeof opts.plen==="number"&&opts.plen>=2&&opts.plen<=10)o.plen=Math.round(opts.plen);
    var cur=o.days[ds]||{};
    if(typeof opts.period==="boolean"){if(opts.period)cur.p=true;else delete cur.p}
    if(opts.flow)cur.flow=String(opts.flow);
    if(Array.isArray(opts.symptoms))cur.sym=opts.symptoms.slice(0,6);
    if(typeof opts.note==="string"&&opts.note.trim())cur.note=opts.note.trim();
    if(Object.keys(cur).length)o.days[ds]=cur;else delete o.days[ds];
    save(o);render();return o.days[ds]||null;
  }
};
})();
