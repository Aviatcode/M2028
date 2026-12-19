
(function(){'use strict';
var D=document;
/* 1 · Journal button: a real pen icon so it never collapses to an empty pill */
var pill=D.getElementById('jnPill');
if(pill){pill.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14.5 4.5l5 5L9 20H4v-5z"/><path d="M12.5 6.5l5 5"/></svg><span>Journal</span>';pill.setAttribute('aria-label','Journal: draw, highlight and write on this page')}

/* 2 · Susurrus: visible play/pause in the bar + refuse any seek the listener did not ask for */
var A=D.getElementById('nsdraudio');
if(A){var sk=D.getElementById('ssrSeek');if(sk)sk.setAttribute('autocomplete','off');
var bar=D.querySelector('.ssr-bar'),rs=bar&&bar.querySelector('.ssr-rs');
if(bar&&rs&&!D.getElementById('ssrPlay2')){var b=D.createElement('button');b.type='button';b.id='ssrPlay2';b.setAttribute('aria-label','Play Susurrus');
b.innerHTML='<svg class="ic-play" viewBox="0 0 24 24" aria-hidden="true"><path d="M8.5 5.2v13.6L19 12z" fill="currentColor" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg><svg class="ic-pause" viewBox="0 0 24 24" aria-hidden="true"><rect x="6.2" y="5" width="4" height="14" rx="1" fill="currentColor"/><rect x="13.8" y="5" width="4" height="14" rx="1" fill="currentColor"/></svg>';
b.addEventListener('click',function(e){e.stopPropagation();if(typeof toggleNSDR==='function')toggleNSDR()});bar.insertBefore(b,rs)}
function sync(){var on=!A.paused&&!A.ended,x=D.getElementById('ssrPlay2');if(x){x.classList.toggle('on',on);x.setAttribute('aria-label',on?'Pause Susurrus':'Play Susurrus')}}
['play','playing','pause','ended','emptied'].forEach(function(n){A.addEventListener(n,sync)});
var good=0,okUntil=0,fix=false,warned=0;
window.__ssrAllow=function(){okUntil=Date.now()+1500};
if(sk)['pointerdown','touchstart','mousedown','keydown'].forEach(function(n){sk.addEventListener(n,window.__ssrAllow,{passive:true})});
A.addEventListener('timeupdate',function(){if(!A.seeking&&!fix)good=A.currentTime});
['emptied','loadstart'].forEach(function(n){A.addEventListener(n,function(){good=0})});
A.addEventListener('seeking',function(){if(fix||Date.now()<okUntil)return;if(Math.abs(A.currentTime-good)>3){fix=true;A.currentTime=good;if(Date.now()-warned>8e3){warned=Date.now();try{banner('Playback jumped on its own, so I put it back')}catch(e){}}}});
A.addEventListener('seeked',function(){fix=false});
sync()}

/* 3 · Screen Time & Hub: put the total in the always-visible title row */
function chip(){var v=D.getElementById('wScreenTimeVal'),t=D.querySelector('#dw-screentime .ct>span:first-child');if(!v||!t)return;var c=D.getElementById('wStChip');if(!c){c=D.createElement('b');c.id='wStChip';c.className='st-chip';t.appendChild(c)}if(c.textContent!==v.textContent)c.textContent=v.textContent}
var _rs=window.renderScreenTimeWidget;
if(typeof _rs==='function'){window.renderScreenTimeWidget=function(){var r=_rs.apply(this,arguments);try{Promise.resolve(r).then(chip,chip)}catch(e){}return r};setTimeout(chip,900)}

/* 4 · Sketch → widget (Phase 5). Geometric recognition only; no AI call is made. */
var J=window.__jn&&window.__jn.sk;
if(J){
var seen={},card=null,timer=0,made={};
function $(id){return D.getElementById(id)}
function segd(p,a,b){var dx=b[0]-a[0],dy=b[1]-a[1],l=dx*dx+dy*dy,t=l?Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dy)/l)):0;return Math.hypot(p[0]-a[0]-t*dx,p[1]-a[1]-t*dy)}
function bbox(P){var x0=1e9,y0=1e9,x1=-1e9,y1=-1e9;P.forEach(function(p){if(p[0]<x0)x0=p[0];if(p[0]>x1)x1=p[0];if(p[1]<y0)y0=p[1];if(p[1]>y1)y1=p[1]});return[x0,y0,x1,y1]}
function plen(P){var l=0;for(var i=1;i<P.length;i++)l+=Math.hypot(P[i][0]-P[i-1][0],P[i][1]-P[i-1][1]);return l}
function classify(e,n){var P=n.P;if(!P||!P.length)return null;var bb=bbox(P),w=bb[2]-bb[0],h=bb[3]-bb[1],o={id:e.i,bb:bb,w:w,h:h,cx:(bb[0]+bb[2])/2,cy:(bb[1]+bb[3])/2,kind:'scribble',P:P};
if(e.t==='h'){if(e.k==='rect')o.kind='rect';else if(e.k==='ellipse')o.kind=(Math.min(w,h)>0&&Math.max(w,h)/Math.min(w,h)<1.5)?'circle':'oval';else o.kind='line';return o}
var len=plen(P);if(len<10){o.kind='dot';return o}
var a=P[0],z=P[P.length-1],gap=Math.hypot(a[0]-z[0],a[1]-z[1]),maxd=0;for(var i=1;i<P.length-1;i++){var d=segd(P[i],a,z);if(d>maxd)maxd=d}
if(maxd<=Math.max(4,.09*len)&&gap>.6*len){o.kind='line';return o}
if(gap<.22*len&&Math.min(w,h)>=8){var tol=.07*Math.min(w,h)+3,near=0,sides=[0,0,0,0];
P.forEach(function(p){var dl=p[0]-bb[0],dr=bb[2]-p[0],dt=p[1]-bb[1],db=bb[3]-p[1],m=Math.min(dl,dr,dt,db);if(m<=tol){near++;if(m===dl)sides[0]=1;else if(m===dr)sides[1]=1;else if(m===dt)sides[2]=1;else sides[3]=1}});
if(near/P.length>=.8&&sides[0]+sides[1]+sides[2]+sides[3]===4){o.kind='rect';return o}
var m=0,s=0;P.forEach(function(p){m+=Math.hypot(p[0]-o.cx,p[1]-o.cy)});m/=P.length;P.forEach(function(p){var r=Math.hypot(p[0]-o.cx,p[1]-o.cy);s+=(r-m)*(r-m)});s=Math.sqrt(s/P.length);
if(m>0&&s/m<.22&&Math.min(w,h)/Math.max(w,h)>.65){o.kind='circle';return o}o.kind='blob';return o}
return o}
function std(a){var m=0;a.forEach(function(x){m+=x});m/=a.length;var s=0;a.forEach(function(x){s+=(x-m)*(x-m)});return Math.sqrt(s/a.length)}
function inside(o,R){return o.cx>=R.bb[0]-4&&o.cx<=R.bb[2]+4&&o.cy>=R.bb[1]-4&&o.cy<=R.bb[3]+4}
function isH(o){return o.kind==='line'&&o.w>=2.2*o.h}
function isV(o){return o.kind==='line'&&o.h>=2.2*o.w}
var DAYS=['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
function find(force){var L=J.live().filter(function(e){return(e.t==='s'||e.t==='h')&&J.node(e.i)}),items=[];L.forEach(function(e){var n=J.node(e.i),c=n&&classify(e,n);if(c)items.push(c)});
var rects=items.filter(function(o){return o.kind==='rect'&&o.w>=110&&o.h>=40&&!(seen[o.id]&&!force)}).sort(function(a,b){return b.w*b.h-a.w*a.h});
for(var r=0;r<rects.length;r++){var R=rects[r],In=items.filter(function(o){return o!==R&&inside(o,R)});
var circles=In.filter(function(o){return o.kind==='circle'&&Math.max(o.w,o.h)>=8&&Math.max(o.w,o.h)<=Math.min(80,R.h*.95)});
var boxes=circles.concat(In.filter(function(o){return o.kind==='rect'&&o.w>=8&&o.w<=70&&o.h>=8&&o.h<=70}));
var hl=In.filter(isH),vl=In.filter(isV),ids=[R.id].concat(In.map(function(o){return o.id})),base={root:R.id,ids:ids,box:{x:R.bb[0],y:R.bb[1],w:R.w,h:R.h}};
if(boxes.length===7){var avg=boxes.reduce(function(s,o){return s+Math.max(o.w,o.h)},0)/7;if(std(boxes.map(function(o){return o.cy}))<=.45*avg)return Object.assign(base,{kind:'habit',label:'weekly habit tracker',title:'Weekly Habits'})}
if(boxes.length>=2&&boxes.length<=14){var av=boxes.reduce(function(s,o){return s+Math.max(o.w,o.h)},0)/boxes.length;if(std(boxes.map(function(o){return o.cx}))<=.6*av)return Object.assign(base,{kind:'todo',label:'to-do list',title:'To-do',count:boxes.length})}
if(hl.length>=2&&vl.length>=3)return Object.assign(base,{kind:'calendar',label:'calendar',title:'Calendar'});
if(R.w>=4*R.h&&R.h<=80)return Object.assign(base,{kind:'goal',label:'goal / progress bar',title:'Goal'});
if(In.length<=8)return Object.assign(base,{kind:'note',label:'sticky note'})}
var big=items.filter(function(o){return o.kind==='circle'&&o.w>=50&&!(seen[o.id]&&!force)});
for(var c=0;c<big.length;c++){var C=big[c],hands=items.filter(function(o){return o.kind==='line'&&inside(o,C)&&Math.max(o.w,o.h)<=.6*Math.max(C.w,C.h)&&o.P.some(function(p){return Math.hypot(p[0]-C.cx,p[1]-C.cy)<.3*C.w})});
if(hands.length>=1&&hands.length<=3)return{kind:'timer',label:'timer',title:'Timer',root:C.id,ids:[C.id].concat(hands.map(function(o){return o.id})),box:{x:C.bb[0],y:C.bb[1],w:C.w,h:C.h}}}
return null}
function hide(){if(card){card.remove();card=null}}
function toast(t){try{banner(t)}catch(e){}}
function suggest(m){hide();card=D.createElement('div');card.className='jn-sk';card.setAttribute('role','dialog');card.setAttribute('aria-label','Turn drawing into widget');
var note=m.kind==='note';
card.innerHTML='<div class="sk-t">✨ Looks like a '+m.label+'</div><div class="sk-s">'+(note?'Turn this box into a real sticky note you can type in?':'Turn this drawing into a working widget on your Home page?')+'</div>'+(note?'':'<input class="sk-in" maxlength="40" aria-label="Widget title">')+'<div class="sk-b"><button type="button" class="sk-ok">Convert</button><button type="button" class="sk-no">Not now</button></div>';
D.body.appendChild(card);var inp=card.querySelector('.sk-in');if(inp)inp.value=m.title;
card.querySelector('.sk-no').onclick=function(){seen[m.root]=1;hide()};
card.querySelector('.sk-ok').onclick=function(){var t=inp?inp.value.trim()||m.title:'';seen[m.root]=1;hide();convert(m,t)}}
function widgetFor(m,t){var id='cw'+Date.now().toString(36)+Math.random().toString(36).slice(2,5);
if(m.kind==='habit')return{id:id,type:'checklist',title:t,items:DAYS.map(function(d){return newChecklistItem(d,0)}),enabled:true};
if(m.kind==='todo'){var it=[];for(var i=0;i<m.count;i++)it.push(newChecklistItem('',0));return{id:id,type:'checklist',title:t,items:it,enabled:true}}
if(m.kind==='calendar')return{id:id,type:'links',title:t,links:[{label:'Open calendar',tab:'sched'}],enabled:true};
if(m.kind==='timer')return{id:id,type:'links',title:t,links:[{label:'Start a Pomodoro',tab:'pomo'}],enabled:true};
if(m.kind==='goal')return{id:'builtin-goal',builtin:'goal',title:t}}
var W=window.__jnWidget={add:function(o){if(!o)return;made[o.id]=o;if(o.builtin){var c=getDashCfg();if(o.was===undefined)o.was=c.goal===true;c.goal=true;S.s('dashCfg',c)}
else{var a=S.go('customWidgets',[]);if(a.some(function(x){return x.id===o.id}))return;a.push(o);S.s('customWidgets',a);var c2=getDashCfg();_dashPutLast(c2,'cw:'+o.id);S.s('dashCfg',c2)}
try{applyDashCfg();renderDash()}catch(e){}},
remove:function(id){var o=made[id];if(o&&o.builtin){if(o.was===false){var c=getDashCfg();c.goal=false;S.s('dashCfg',c)}}else{S.s('customWidgets',S.go('customWidgets',[]).filter(function(x){return x.id!==id}))}try{applyDashCfg();renderDash()}catch(e){}}};
function convert(m,t){if(m.kind==='note'){J.convert(m.ids,m.box);toast('Now it\'s a real sticky note — tap it to type');return}
var o=widgetFor(m,t);if(!o)return;if(o.builtin&&getDashCfg().goal===true){o.was=true}
var h=J.convert(m.ids,null,{w:o.id,rw:o});if(!h)return;W.add(o);
toast(o.builtin?'Your Goal widget is now on Home':'“'+t+'” was added to Home — drag it into place with Customize')}
function analyze(force){if(!J.editing()||J.view()!=='dash'){hide();if(force)toast('Open the Home tab and press Customize, then sketch a box, circles or lines');return}
var m=find(!!force);if(m){suggest(m)}else{hide();if(force)toast('I couldn\'t recognise a widget yet. Try a box with checkbox circles, a grid, a clock or a long thin bar')}}
window.__jnChanged=function(){clearTimeout(timer);timer=setTimeout(function(){analyze(false)},1200)};
setInterval(function(){if(card&&!J.editing())hide()},1000);
/* what an AI classifier would be given later: a compact structured description, never raw images */
window.__jnSketch={analyze:analyze,describe:function(){return J.live().filter(function(e){return e.t==='s'||e.t==='h'}).map(function(e){var n=J.node(e.i),c=n&&classify(e,n);return c&&{id:c.id,kind:c.kind,bbox:c.bb.map(Math.round)}}).filter(Boolean)}}}
})();
