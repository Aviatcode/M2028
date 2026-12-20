
/* Journal drawing layer — phase 1. Strokes live in ONE document per tab (user_data key "jn_<tab>"),
   persisted through the app's own S.s() sync engine. Coordinates: x = 1/10000 of tab width, y = px
   (same model as the free-layout engine, so strokes follow free-layout cards when the window resizes). */
(function(){'use strict';
var D=document,NS='http://www.w3.org/2000/svg',SC=1e4,MAXB=3e5,DAY30=2592e6;
var T={ballpoint:{i:'🖊️',n:'Ballpoint pen',c:'#2d4a8a',w:2.5,o:1,e:.5},fountain:{i:'🖋️',n:'Fountain pen',c:'#1f1d24',w:4,o:1,e:.35},
pencil:{i:'✏️',n:'Pencil',c:'#55525c',w:2.5,o:.9,e:.5},brush:{i:'🖌️',n:'Paintbrush',c:'#e68fac',w:10,o:.85,e:.5},
highlighter:{i:'🖍️',n:'Highlighter',c:'#f2c230',w:18,o:.4,e:.8},eraser:{i:'🧽',n:'Eraser (journal marks only, never the page)',w:18},
select:{i:'👆',n:'Select · move · resize (tap a selected note to type)'},
line:{i:'／',n:'Line',c:'#2d4a8a',w:2.5,o:1},arrow:{i:'➜',n:'Arrow',c:'#c8423b',w:2.5,o:1},rect:{i:'▭',n:'Rectangle',c:'#2d4a8a',w:2.5,o:1},ellipse:{i:'◯',n:'Circle / ellipse',c:'#c8423b',w:2.5,o:1},
note:{i:'🗒️',n:'Sticky note',c:'#fff0a6'},stk:{i:'⭐',n:'Sticker'}};
var COL=['#1f1d24','#2d4a8a','#c8423b','#e68fac','#2f7d5b','#f2c230','#8e6fd0','#4db3d6'];
var tool='ballpoint',view=null,key=null,doc=null,ov=null,hostEl=null,ro=null,editing=false,hist=[],redo=[],lastU=0,svgW=0,nodes={},cur=null,saveT=0,busy=false,stT=0,dirtyAt=0,raf=0;
var $=function(id){return D.getElementById(id)};var chg=false,ovBg=null,COARSE=!!(window.matchMedia&&matchMedia('(pointer:coarse)').matches);
function svg(n,a){var e=D.createElementNS(NS,n);for(var k in a||{})e.setAttribute(k,a[k]);return e}
function tick(){lastU=Math.max(Date.now(),lastU+1);return lastU}
function uid(){return Date.now().toString(36)+Math.random().toString(36).slice(2,7)}
function curView(){var e=D.querySelector('.vw.on');return e?e.id.replace('v-',''):'dash'}
function dirty(k){try{return _dirty.has(k)}catch(e){return false}}
function signed(){try{return !!(_user&&_cloudOK)}catch(e){return false}}

/* ---------- document model: id -> element, tombstones for deletes, merge = per-id newest wins ---------- */
function mergeDocs(a,b){var m={v:1,e:{}};[a,b].forEach(function(d){if(!d||!d.e)return;for(var id in d.e){var x=d.e[id],y=m.e[id];if(!y||x.u>y.u)m.e[id]=x}});for(var q in m.e){if(m.e[q].u>lastU)lastU=m.e[q].u}return m}
function sig(d){return d&&d.e?Object.keys(d.e).sort().map(function(i){return i+':'+d.e[i].u+(d.e[i].d?'x':'')}).join('|'):''}
function load(v){key='jn_'+v;var d=S.g(key);doc=d&&d.e?d:{v:1,e:{}};for(var q in doc.e){if(doc.e[q].u>lastU)lastU=doc.e[q].u}}
function live(){return Object.keys(doc.e).map(function(i){return doc.e[i]}).filter(function(e){return!e.d}).sort(function(a,b){return a.z-b.z})}
function delEl(id){var o=doc.e[id];doc.e[id]={i:id,d:1,u:tick(),z:o.z};return o}
function revive(o){doc.e[o.i]=Object.assign({},o,{u:tick(),d:0})}

/* ---------- geometry ---------- */
function segd(p,a,b){var dx=b[0]-a[0],dy=b[1]-a[1],l=dx*dx+dy*dy,t=l?Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dy)/l)):0;return Math.hypot(p[0]-a[0]-t*dx,p[1]-a[1]-t*dy)}
function simp(P,e){var n=P.length;if(n<3)return P;var k=new Uint8Array(n),s=[[0,n-1]];k[0]=k[n-1]=1;
while(s.length){var r=s.pop(),md=0,ix=-1;for(var i=r[0]+1;i<r[1];i++){var d=segd(P[i],P[r[0]],P[r[1]]);if(d>md){md=d;ix=i}}if(md>e&&ix>0){k[ix]=1;s.push([r[0],ix],[ix,r[1]])}}
return P.filter(function(_,i){return k[i]})}
function enc(P){var o=[];P.forEach(function(p){o.push(Math.round(p[0]/svgW*SC),Math.round(p[1]))});return o}
function dec(a){var P=[];for(var i=0;i<a.length;i+=2)P.push([a[i]/SC*svgW,a[i+1]]);return P}
function line(P){var d='M'+P[0][0].toFixed(1)+' '+P[0][1].toFixed(1);if(P.length<2)return d+'h.01';
for(var i=1;i<P.length-1;i++)d+='Q'+P[i][0].toFixed(1)+' '+P[i][1].toFixed(1)+' '+((P[i][0]+P[i+1][0])/2).toFixed(1)+' '+((P[i][1]+P[i+1][1])/2).toFixed(1);
var l=P[P.length-1];return d+'L'+l[0].toFixed(1)+' '+l[1].toFixed(1)}
/* pen with simulated pressure: slow = wider, fast = thinner (derived from point spacing, so nothing extra is stored) */
function poly(P,w,v){var n=P.length,L=[],R=[],pw=w;if(n<2){var r=w/2,x=P[0][0],y=P[0][1];return'M'+(x-r)+' '+y+'a'+r+' '+r+' 0 1 0 '+2*r+' 0a'+r+' '+r+' 0 1 0 '+-2*r+' 0'}
for(var i=0;i<n;i++){var a=P[Math.max(0,i-1)],b=P[Math.min(n-1,i+1)],dx=b[0]-a[0],dy=b[1]-a[1],l=Math.hypot(dx,dy)||1,s=l/((i&&i<n-1)?2:1);
pw=pw*.7+w*(1+v*(.5-Math.min(1,s/(w*3)))*1.6)*.3;var h=pw/2,nx=-dy/l*h,ny=dx/l*h;L.push([P[i][0]+nx,P[i][1]+ny]);R.push([P[i][0]-nx,P[i][1]-ny])}
var d='M'+L[0][0].toFixed(1)+' '+L[0][1].toFixed(1);for(i=1;i<n;i++)d+='L'+L[i][0].toFixed(1)+' '+L[i][1].toFixed(1);
for(i=n-1;i>=0;i--)d+='L'+R[i][0].toFixed(1)+' '+R[i][1].toFixed(1);return d+'Z'}
function stroke(d,c,w,o,cap){return svg('path',{d:d,fill:'none',stroke:c,'stroke-width':w,'stroke-opacity':o,'stroke-linecap':cap,'stroke-linejoin':'round'})}
function paint(k,c,o,w,P){var g=svg('g'),p;
if(k==='fountain'||k==='brush'){p=svg('path',{d:poly(P,w,k==='brush'?.25:.55),fill:c,'fill-opacity':o});
 if(k==='brush'){p.setAttribute('stroke',c);p.setAttribute('stroke-opacity',o*.3);p.setAttribute('stroke-width',3);p.setAttribute('stroke-linejoin','round')}g.appendChild(p)}
else{var d=line(P);g.appendChild(stroke(d,c,w,k==='pencil'?o*.55:o,k==='highlighter'?'butt':'round'));
 if(k==='pencil'){p=stroke(d,c,w*1.1,o,'round');p.setAttribute('stroke-dasharray','.7 1.6');g.appendChild(p)}}
return g}

/* ---------- overlay ---------- */
function renderAll(){if(!ov)return;while(ov.firstChild)ov.removeChild(ov.firstChild);if(ovBg)while(ovBg.firstChild)ovBg.removeChild(ovBg.firstChild);nodes={};selG=null;if(svgW>0){live().forEach(function(e){addNode(e)});drawSel()}}
function shapePoly(k,P){var a=P[0],b=P[1];if(k==='rect')return[a,[b[0],a[1]],b,[a[0],b[1]],a];if(k!=='ellipse')return P;
var o=[],cx=(a[0]+b[0])/2,cy=(a[1]+b[1])/2,rx=Math.abs(b[0]-a[0])/2,ry=Math.abs(b[1]-a[1])/2;for(var i=0;i<=32;i++)o.push([cx+rx*Math.cos(i/16*Math.PI),cy+ry*Math.sin(i/16*Math.PI)]);return o}
function shapeG(k,c,o,w,P){var a=P[0],b=P[1],g=svg('g'),st={fill:'none',stroke:c,'stroke-width':w,'stroke-opacity':o,'stroke-linecap':'round','stroke-linejoin':'round'},s;
if(k==='rect')s=svg('rect',Object.assign({x:Math.min(a[0],b[0]),y:Math.min(a[1],b[1]),width:Math.abs(b[0]-a[0]),height:Math.abs(b[1]-a[1])},st));
else if(k==='ellipse')s=svg('ellipse',Object.assign({cx:(a[0]+b[0])/2,cy:(a[1]+b[1])/2,rx:Math.abs(b[0]-a[0])/2,ry:Math.abs(b[1]-a[1])/2},st));
else{var d='M'+a[0]+' '+a[1]+'L'+b[0]+' '+b[1];if(k==='arrow'){var t=Math.atan2(b[1]-a[1],b[0]-a[0]),h=Math.max(10,w*4);
[Math.PI-.45,Math.PI+.45].forEach(function(r){d+='M'+b[0]+' '+b[1]+'L'+(b[0]+h*Math.cos(t+r))+' '+(b[1]+h*Math.sin(t+r))})}s=svg('path',Object.assign({d:d},st))}
g.appendChild(s);return g}
function noteG(e){var x=e.x/SC*svgW,w=e.nw/SC*svgW,g=svg('g');
if(e.k==='stk'){var q=svg('text',{x:x+w/2,y:e.y+e.nh/2,'font-size':e.nh*.8,'text-anchor':'middle','dominant-baseline':'central'});q.textContent=e.em||'⭐';g.appendChild(q);return g}
var f=svg('foreignObject',{x:x,y:e.y,width:w,height:e.nh}),d=D.createElement('div'),t=D.createElement('textarea');
d.className='jn-note';d.style.background=e.c;t.value=e.tx||'';t.maxLength=500;t.tabIndex=-1;t.setAttribute('aria-label','Sticky note text');
t.addEventListener('input',function(){var o=doc.e[e.i];if(o&&!o.d){doc.e[e.i]=Object.assign({},o,{tx:t.value,u:tick()});saved()}});
d.appendChild(t);f.appendChild(d);g.appendChild(f);g.ta=t;if(e.r)g.setAttribute('transform','rotate('+e.r+' '+(x+w/2)+' '+(e.y+e.nh/2)+')');return g}
function addNode(e,ref){var g,P=[],bb;
if(e.t==='n'){g=noteG(e);var x=e.x/SC*svgW;bb=[x,e.y,x+e.nw/SC*svgW,e.y+e.nh]}
else{P=dec(e.t==='h'?e.g:e.p);g=e.t==='h'?shapeG(e.k,e.c,e.o,e.w,P):paint(e.k,e.c,e.o,e.w,P);
 var xs=P.map(function(p){return p[0]}),ys=P.map(function(p){return p[1]});bb=[Math.min.apply(0,xs),Math.min.apply(0,ys),Math.max.apply(0,xs),Math.max.apply(0,ys)];if(e.t==='h')P=shapePoly(e.k,P)}
var par=(e.pl==='bg'||e.pl==='wm')&&ovBg&&e.k!=='note'?ovBg:ov;if(par===ovBg&&e.pl==='wm')g.setAttribute('opacity','.5');par.insertBefore(g,ref&&ref.parentNode===par?ref:null);nodes[e.i]={g:g,P:P,bb:bb,ta:g.ta}}
function swap(n){var o=nodes[n.i];addNode(n,o?o.g.nextSibling:null);if(o)o.g.remove();drawSel()}
function place(){raf=0;if(!ov||!hostEl)return;var r=hostEl.getBoundingClientRect(),W=Math.round(r.width),H=Math.round(r.height);
ov.style.display=W?'':'none';ov.style.left=(r.left+scrollX)+'px';ov.style.top=(r.top+scrollY)+'px';ov.style.width=W+'px';ov.style.height=H+'px';
var o=ov.getBoundingClientRect();if(Math.abs(o.left-r.left)>.5||Math.abs(o.top-r.top)>.5){ov.style.left=(r.left+scrollX+r.left-o.left)+'px';ov.style.top=(r.top+scrollY+r.top-o.top)+'px'}
if(ovBg){ovBg.style.display=ov.style.display;ovBg.style.left=ov.style.left;ovBg.style.top=ov.style.top;ovBg.style.width=ov.style.width;ovBg.style.height=ov.style.height}
if(W!==svgW){svgW=W;renderAll()}}
function sched(){if(!raf)raf=requestAnimationFrame(place)}
function ensureOv(){if(ov||!hostEl)return;ovBg=svg('svg',{'class':'jn-ov jn-bg','aria-hidden':'true'});D.body.insertBefore(ovBg,D.body.firstChild);ov=svg('svg',{'class':'jn-ov','aria-hidden':'true'});D.body.appendChild(ov);bind();if(window.ResizeObserver){ro=ro||new ResizeObserver(sched);ro.observe(hostEl)}place();setTimeout(sched,250)}
function mount(v){saveNow();if(ov){ov.remove();ov=null}if(ovBg){ovBg.remove();ovBg=null}if(ro)ro.disconnect();hostEl=null;doc=null;key=null;view=null;svgW=0;sel=null;selG=null;hist=[];redo=[];chg=false;
if(!v||v==='wall')return;hostEl=$('v-'+v);if(!hostEl)return;view=v;load(v);
/* Keep SVG layers lazy when a tab has no drawings yet so tab switching stays instant */
if(editing||live().length>0)ensureOv()}

/* ---------- objects, pointer input, undo ---------- */
var SH={line:1,arrow:1,rect:1,ellipse:1},STK=['⭐','❤️','✨','🌸','🍀','☀️','🌙','📌','✅','🎯'],NC=['#fff0a6','#ffd1dc','#c9f0d8','#cfe4ff','#e6d9ff'],stk=STK[0],sel=null,selG=null;
function gone(id){var e=doc&&doc.e[id];return!e||e.d||!nodes[id]}
function selEl(){return sel&&!gone(sel)?doc.e[sel]:null}
function drawSel(){if(selG){selG.remove();selG=null}if(!ov||!sel||gone(sel))return;var b=nodes[sel].bb;selG=svg('g');
selG.appendChild(svg('rect',{x:b[0]-4,y:b[1]-4,width:b[2]-b[0]+8,height:b[3]-b[1]+8,fill:'none',stroke:'#4d8bf5','stroke-width':1.5,'stroke-dasharray':'5 4'}));
selG.appendChild(svg('circle',{cx:b[2],cy:b[3],r:COARSE?13:8,fill:'#4d8bf5',stroke:'#fff','stroke-width':2}));ov.appendChild(selG)}
function select(id){sel=id||null;drawSel();ui()}
function commit(el){if(JSON.stringify(doc).length+60>MAXB){setSt('Page is full — erase something first');return false}
doc.e[el.i]=el;hpush({a:[el]});addNode(el);drawSel();saved();return true}
function hitObj(p){var L=live().reverse();for(var i=0;i<L.length;i++){var e=L[i],n=nodes[e.i];if(e.t==='s'||!n)continue;var b=n.bb;if(p[0]>=b[0]-8&&p[0]<=b[2]+8&&p[1]>=b[1]-8&&p[1]<=b[3]+8)return e}return null}
function xf(o,dx,dy,rs){var n=Object.assign({},o),k=dx/svgW*SC,R=Math.round;
if(o.t==='n'){if(!rs){n.x=R(Math.max(0,o.x+k));n.y=R(o.y+dy)}else if(o.k==='stk'){var z=Math.max(24,o.nw/SC*svgW+dx);n.nw=R(z/svgW*SC);n.nh=R(z)}else{n.nw=R(Math.max(60/svgW*SC,o.nw+k));n.nh=R(Math.max(50,o.nh+dy))}}
else{var g=o.g.slice();if(rs){g[2]+=k;g[3]+=dy}else{g[0]+=k;g[1]+=dy;g[2]+=k;g[3]+=dy}n.g=g.map(R)}return n}
function editNote(id){var n=nodes[id],t=n&&n.ta;if(!t||doc.e[id].lk)return;t.style.pointerEvents='auto';t.focus();t.onblur=function(){t.style.pointerEvents=''}}
function stopTyping(){var a=D.activeElement;if(a&&a.tagName==='TEXTAREA'&&ov&&ov.contains(a))a.blur()}
function startSel(p){stopTyping();var was=sel,b=selEl()&&nodes[sel].bb;
if(b&&!doc.e[sel].lk&&Math.hypot(p[0]-b[2],p[1]-b[3])<=(COARSE?30:14)){cur={mv:1,rs:1,o:Object.assign({},doc.e[sel]),p0:p};return}
var e=hitObj(p);select(e&&e.i);if(e&&!e.lk)cur={mv:1,o:Object.assign({},e),p0:p,again:was===e.i}}
function drop(p){var k=tool,w=k==='note'?170:56,e={i:uid(),t:'n',k:k,c:k==='note'?T.note.c:'',x:Math.round(Math.max(0,p[0]-w/2)/svgW*SC),y:Math.round(p[1]-(k==='note'?60:w/2)),nw:Math.round(w/svgW*SC),nh:k==='note'?130:w,z:tick(),u:lastU,d:0};
if(k==='stk')e.em=stk;if(!commit(e)||k==='stk')return;tool='select';select(e.i);setTimeout(function(){editNote(e.i)},0)}
function delSel(){var e=selEl();if(!e)return;if(e.lk){setSt('Unlock it first to delete it');return}peel(e);hpush({r:[delEl(e.i)]});nodes[e.i].g.remove();delete nodes[e.i];sel=null;drawSel();saved();ui()}
function dupSel(){var o=selEl();if(!o)return;var n=Object.assign({},o,{i:uid(),z:tick(),u:lastU,lk:0}),k=Math.round(16/svgW*SC);
if(n.t==='n'){n.x+=k;n.y+=16}else{n.g=[o.g[0]+k,o.g[1]+16,o.g[2]+k,o.g[3]+16]}if(commit(n))select(n.i)}
function patch(e,o,re){var n=Object.assign({},e,o,{u:tick()});doc.e[e.i]=n;hpush({m:[[e,n]]});if(re)renderAll();else swap(n);saved();ui()}
function recolor(e,c){patch(e,{c:c})}
function bind(){
function pt(e){var r=ov.getBoundingClientRect();return[e.clientX-r.left,e.clientY-r.top]}
ov.addEventListener('pointerdown',function(e){if(!editing||!e.isPrimary||(e.pointerType==='mouse'&&e.button!==0))return;
e.preventDefault();try{ov.setPointerCapture(e.pointerId)}catch(_){}var p=pt(e);
if(tool==='eraser'){cur={er:1,rm:[]};erase(p);return}
if(tool==='select'){startSel(p);return}
if(tool==='note'||tool==='stk'){drop(p);return}
if(SH[tool]){cur={sh:1,a:p,b:p};return}
cur={pts:[p],g:null}});
ov.addEventListener('pointermove',function(e){if(!cur||!e.isPrimary)return;
if(cur.mv){var q=pt(e),dx=q[0]-cur.p0[0],dy=q[1]-cur.p0[1];if(Math.hypot(dx,dy)>3)cur.moved=1;if(cur.moved){cur.n=xf(cur.o,dx,dy,cur.rs);swap(cur.n)}return}
if(cur.sh){cur.b=pt(e);if(cur.g)cur.g.remove();var h=T[tool];cur.g=shapeG(tool,h.c,h.o,h.w,[cur.a,cur.b]);ov.appendChild(cur.g);return}
var ev=e.getCoalescedEvents?e.getCoalescedEvents():[e];if(!ev.length)ev=[e];
ev.forEach(function(x){var p=pt(x);if(cur.er){erase(p);return}var l=cur.pts[cur.pts.length-1];if(Math.hypot(p[0]-l[0],p[1]-l[1])>=1.5)cur.pts.push(p)});
if(!cur.er&&!cur.raf)cur.raf=requestAnimationFrame(function(){if(!cur)return;cur.raf=0;var s=T[tool];if(cur.g)cur.g.remove();cur.g=paint(tool,s.c,s.o,s.w,simp(cur.pts,s.e));ov.appendChild(cur.g)})});
function up(e){if(!cur||!e.isPrimary)return;var c=cur;cur=null;if(c.raf)cancelAnimationFrame(c.raf);if(c.g)c.g.remove();
if(c.er){if(c.rm.length){hpush({r:c.rm});drawSel();saved()}return}
if(c.mv){if(!c.moved){if(c.again&&c.o.k==='note')editNote(c.o.i);return}var n=Object.assign({},c.n,{u:tick()});doc.e[n.i]=n;hpush({m:[[c.o,n]]});saved();return}
var s=T[tool];
if(c.sh){if(Math.hypot(c.b[0]-c.a[0],c.b[1]-c.a[1])<4)return;commit({i:uid(),t:'h',k:tool,c:s.c,o:s.o,w:s.w,g:enc([c.a,c.b]),z:tick(),u:lastU,d:0});return}
commit({i:uid(),t:'s',k:tool,c:s.c,o:s.o,w:s.w,p:enc(simp(c.pts,s.e)),z:tick(),u:lastU,d:0})}
ov.addEventListener('pointerup',up);
ov.addEventListener('pointercancel',function(e){var c=cur;if(c&&c.g)c.g.remove();if(c&&c.er&&c.rm.length)up(e);cur=null;if(c&&c.mv)renderAll()})}
function erase(p){var r=T.eraser.w/2;for(var id in doc.e){var e=doc.e[id],n=nodes[id];if(e.d||!n||e.lk)continue;var b=n.bb,m=r+(e.w||0)/2;
if(p[0]<b[0]-m||p[0]>b[2]+m||p[1]<b[1]-m||p[1]>b[3]+m)continue;var hit=e.t==='n';
for(var i=0;i<n.P.length&&!hit;i++)hit=segd(p,n.P[i],n.P[i+1]||n.P[i])<=m;
if(hit){peel(e);cur.rm.push(delEl(id));n.g.remove();delete nodes[id]}}}
function hpush(h){hist.push(h);if(hist.length>100)hist.shift();redo=[];ui()}
function undo(){var h=hist.pop();if(!h)return;(h.a||[]).forEach(function(e){delEl(e.i)});(h.r||[]).forEach(revive);(h.m||[]).forEach(function(x){doc.e[x[0].i]=Object.assign({},x[0],{u:tick()})});if(h.w&&window.__jnWidget)window.__jnWidget.remove(h.w);redo.push(h);renderAll();saved();ui()}
function redoF(){var h=redo.pop();if(!h)return;(h.a||[]).forEach(revive);(h.r||[]).forEach(function(e){delEl(e.i)});(h.m||[]).forEach(function(x){doc.e[x[1].i]=Object.assign({},x[1],{u:tick()})});if(h.rw&&window.__jnWidget)window.__jnWidget.add(h.rw);hist.push(h);renderAll();saved();ui()}

/* ---------- saving: local write is immediate-ish, cloud push is the app's own debounced engine ---------- */
function saved(){chg=true;setSt();clearTimeout(saveT);saveT=setTimeout(saveNow,400);try{window.__jnChanged&&window.__jnChanged()}catch(e){}}
function saveNow(){clearTimeout(saveT);saveT=0;if(!doc||!key)return true;if(!chg)return true;if(!Object.keys(doc.e).length&&S.g(key)===null){chg=false;return true}
for(var id in doc.e){var e=doc.e[id];if(e.d&&Date.now()-e.u>DAY30)delete doc.e[id]}
var j=JSON.stringify(doc),ok=false;try{S.s(key,doc);ok=localStorage.getItem('m_'+key)===j}catch(e){}
if(!ok){setSt("Couldn't save on this device (storage full)");return false}chg=false;dirtyAt=dirtyAt||Date.now();setSt();return true}
function status(){if(saveT)return'Saving on this device…';if(!signed())return'Saved on this device';if(!dirty(key)){dirtyAt=0;return'Saved to your account ✓'}
if(!navigator.onLine)return'Offline — stored on this device';var rt=0;try{rt=_retry[key]||0}catch(e){}return(rt>0||Date.now()-dirtyAt>2e4)?'Sync failed — tap to retry':'Syncing…'}
function setSt(msg){var b=$('jnSt');if(b)b.textContent=msg||status()}

/* ---------- palette ---------- */
var IC={sketch:'M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8zM18 15l.8 2.2L21 18l-2.2.8L18 21l-.8-2.2L15 18l2.2-.8z',ballpoint:'M14.5 4.5l5 5L9 20H4v-5zM12.5 6.5l5 5',fountain:'M12 3c2.5 3 4.5 5.5 4.5 8.5S14 16 12 21c-2-5-4.5-7-4.5-9.5S9.5 6 12 3zM12 10v4',pencil:'M4 20l1.2-4.2L16 5a2.1 2.1 0 013 3L8.2 18.8zM13.5 7.5l3 3',
brush:'M20 4c-4 1-8 5-9 9l2 2c4-1 8-5 7-11zM9.5 14.5C7 14 5 16 5.5 19.5 9 20 11 18 10.5 15.5z',highlighter:'M14 4l6 6-8 8-3-1-1-3zM17 7l-6 6M4 21h7',eraser:'M4 15l9-9 7 7-6 6H8zM9 11l7 7M13 20h7',
select:'M5 3l14 7-6 2-2 6z',line:'M5 19L19 5',arrow:'M5 19L19 5M9 5h10v10',rect:'M4 6h16v12H4z',ellipse:'M12 4a8 8 0 100 16 8 8 0 000-16z',note:'M5 4h14v11l-5 5H5zM14 20v-5h5',
stk:'M12 3l2.6 5.6 6 .8-4.4 4.1 1.1 6-5.3-2.7-5.3 2.7 1.1-6-4.4-4.1 6-.8z',hand:'M8 12V6.5a1.5 1.5 0 013 0V11M11 11V4.5a1.5 1.5 0 013 0V11M14 11V6.5a1.5 1.5 0 013 0V14c0 4-2 7-6 7s-5-2-7-5l-1-2a1.5 1.5 0 012.5-1.5L8 14',
undo:'M9 14L4 9l5-5M4 9h10a5.5 5.5 0 010 11H9',redo:'M15 14l5-5-5-5M20 9H10a5.5 5.5 0 000 11h5',del:'M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13',dup:'M8 8h11v11H8zM5 16V5h11',lock:'M6 11h12v9H6zM8 11V8a4 4 0 018 0v3',front:'M12 19V6M6 12l6-6 6 6',back:'M12 5v13M6 12l6 6 6-6'};
function ico(k){return'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+(IC[k]||'')+'"/></svg>'}
function palette(){if($('jnPal'))return;var p=D.createElement('div');p.id='jnPal';p.setAttribute('role','toolbar');p.setAttribute('aria-label','Art palette');
var tb=Object.keys(T).map(function(k){return'<button data-t="'+k+'" title="'+T[k].n+'" aria-label="'+T[k].n+'" aria-pressed="false">'+ico(k)+'</button>'}).join('');
var ab=function(a,i,t){return'<button data-a="'+a+'" title="'+t+'" aria-label="'+t+'"'+(a==='hand'?' aria-pressed="false"':'')+'>'+ico(a)+'</button>'};
p.innerHTML='<div class="jh"><span>Art palette</span><button id="jnSt" class="jst" title="Save status"></button></div>'+
'<div class="jt">'+tb+ab('hand','✋','Scroll the page (drawing off)')+ab('undo','↶','Undo (Ctrl+Z)')+ab('redo','↷','Redo (Ctrl+Shift+Z)')+ab('del','🗑️','Delete selected (Del)')+ab('dup','⧉','Duplicate selected')+ab('lock','🔒','Lock / unlock selected')+ab('front','⬆️','Bring to front')+ab('back','⬇️','Send to back')+ab('sketch','✨','Turn your drawing into a working widget')+'</div>'+'<div class="jl" id="jnPl" style="display:none"><button data-a="pl-fg" aria-pressed="false" title="Above the widgets">Above</button><button data-a="pl-bg" aria-pressed="false" title="Underneath the widgets">Below</button><button data-a="pl-wm" aria-pressed="false" title="Underneath, faded 50%">Faded</button></div>'+
'<div class="jc" id="jnStk">'+STK.map(function(e){return'<button data-s="'+e+'" aria-label="Sticker '+e+'" aria-pressed="false">'+e+'</button>'}).join('')+'</div>'+
'<div class="jc" id="jnRow"><span id="jnCol" style="display:contents"></span><input type="color" id="jnCust" aria-label="Custom colour"></div>'+
'<label id="jnWL"><span>Size</span><input type="range" id="jnW" min="1" max="40" step=".5"></label><label id="jnOL"><span>Opacity</span><input type="range" id="jnO" min=".1" max="1" step=".05"></label>';
D.body.appendChild(p);
p.addEventListener('click',function(e){var b=e.target.closest('button');if(!b)return;
if(b.dataset.t){tool=b.dataset.t;D.body.classList.remove('jn-hand');if(tool!=='select'&&tool!=='note'&&tool!=='stk')select(null)}
else if(b.dataset.s){stk=b.dataset.s}
else if(b.dataset.c)setCol(b.dataset.c);
else if(b.dataset.a==='undo')undo();else if(b.dataset.a==='redo')redoF();else if(b.dataset.a==='del')delSel();else if(b.dataset.a==='dup')dupSel();else if(b.dataset.a==='lock'){var q=selEl();q&&patch(q,{lk:q.lk?0:1})}else if(b.dataset.a==='front'){var q2=selEl();q2&&patch(q2,{z:tick()},1)}else if(b.dataset.a==='back'){var q3=selEl();q3&&patch(q3,{z:live().reduce(function(m,x){return Math.min(m,x.z)},Infinity)-1},1)}
else if(b.dataset.a==='hand')D.body.classList.toggle('jn-hand');
else if(b.dataset.a&&b.dataset.a.indexOf('pl-')===0){var q4=selEl();if(q4&&q4.k!=='note')patch(q4,{pl:b.dataset.a.slice(3)},1)}else if(b.dataset.a==='sketch'){window.__jnSketch&&window.__jnSketch.analyze(true)}
else if(b.id==='jnSt'&&signed()&&dirty(key))try{push_(key)}catch(_){}
ui()});
$('jnW').oninput=function(){if(T[tool]&&T[tool].w)T[tool].w=+this.value};$('jnO').oninput=function(){if(T[tool]&&T[tool].o)T[tool].o=+this.value};
$('jnCust').oninput=function(){setCol(this.value);ui()}}
function setCol(c){var e=selEl();if(tool==='select'&&e){if(e.k!=='stk'&&e.c!==c)recolor(e,c)}else if(T[tool]&&T[tool].c)T[tool].c=c}
function push_(k){return window.push?window.push(k,true):0}
function ui(){var p=$('jnPal');if(!p)return;var s=T[tool]||{},hand=D.body.classList.contains('jn-hand'),e=selEl(),paper=tool==='note'||(tool==='select'&&e&&e.k==='note'),cur_=tool==='select'&&e?e.c:s.c;
p.querySelectorAll('[data-t]').forEach(function(b){b.setAttribute('aria-pressed',String(!hand&&b.dataset.t===tool))});
p.querySelector('[data-a=hand]').setAttribute('aria-pressed',String(hand));
p.querySelector('[data-a=undo]').disabled=!hist.length;p.querySelector('[data-a=redo]').disabled=!redo.length;
['del','dup','lock','front','back'].forEach(function(a){p.querySelector('[data-a='+a+']').disabled=!e});p.querySelector('[data-a=lock]').setAttribute('aria-pressed',String(!!(e&&e.lk)));
$('jnCol').innerHTML=(paper?NC:COL).map(function(c){return'<button data-c="'+c+'" style="background:'+c+'" aria-label="Colour '+c+'" aria-pressed="'+(c===cur_)+'"></button>'}).join('');
$('jnStk').style.display=tool==='stk'?'':'none';$('jnStk').querySelectorAll('button').forEach(function(b){b.setAttribute('aria-pressed',String(b.dataset.s===stk))});
$('jnRow').style.display=(tool==='eraser'||tool==='stk'||(tool==='select'&&(!e||e.k==='stk')))?'none':'';
$('jnWL').style.display=s.w?'':'none';$('jnOL').style.display=s.o?'':'none';
if(s.w)$('jnW').value=s.w;if(s.o)$('jnO').value=s.o;if(cur_&&/^#/.test(cur_))$('jnCust').value=cur_;var pl_=$('jnPl');if(pl_){var okp=!!(e&&e.k!=='note');pl_.style.display=okp?'flex':'none';if(okp)pl_.querySelectorAll('button').forEach(function(b){b.setAttribute('aria-pressed',String(b.dataset.a==='pl-'+(e.pl||'fg')))})}setSt()}

/* ---------- enter / Done ---------- */
function setBtn(on){var b=$('reorderBtn');if(!b)return;b.textContent=on?'✓ Done':'🎨 Customize';b.classList.toggle('b-ai',on);b.classList.toggle('b-gh',!on)}
function enter(){if(editing)return;try{if(D.body.classList.contains('cv-edit'))window.__cv.exit()}catch(e){}
var v=curView();if(v==='wall')return;editing=true;mount(v);palette();D.body.classList.add('jn-edit');setBtn(true);ui();
clearInterval(stT);stT=setInterval(function(){setSt()},1000);try{banner('Draw anywhere · ✋ scrolls the page · press Done when finished')}catch(e){}}
function leave(){editing=false;cur=null;stopTyping();sel=null;drawSel();clearInterval(stT);D.body.classList.remove('jn-edit','jn-hand');setBtn(false)}
async function done(){if(busy)return;busy=true;setSt('Saving…');var local=saveNow(),k=key,msg;
try{if(local&&signed()){var ok=false;try{ok=await Promise.race([flushAllToCloud(),new Promise(function(r){setTimeout(r,12000,false)})])}catch(e){}
 msg=(ok&&!dirty(k)&&!(typeof isLocalOnlyKey==='function'&&isLocalOnlyKey(k)))?'✓ Journal saved to your account':'Saved on this device'}
 else msg=local?'Journal saved on this device (not signed in, so not synced)':"⚠️ Couldn't save the journal on this device (storage full)"}
finally{leave();busy=false}try{banner(msg)}catch(e){}}

/* ---------- sticky note for a task, and the peel-off ---------- */
function peel(e){var n=nodes[e.i];if(!n||e.k!=='note'||!ov||!Element.prototype.animate||matchMedia('(prefers-reduced-motion:reduce)').matches)return;
var r=ov.getBoundingClientRect(),b=n.bb,g=D.createElement('div'),base=e.r?'rotate('+e.r+'deg) ':'';
g.textContent=n.ta?n.ta.value:'';
g.style.cssText='position:absolute;pointer-events:none;z-index:41;box-sizing:border-box;padding:9px;white-space:pre-wrap;overflow:hidden;font:600 16px/1.25 var(--hand,Caveat,cursive);color:#2a2a2a;border-radius:3px;transform-origin:50% 0;box-shadow:2px 5px 12px rgba(0,0,0,.28);'
+'left:'+(r.left+scrollX+b[0])+'px;top:'+(r.top+scrollY+b[1])+'px;width:'+(b[2]-b[0])+'px;height:'+(b[3]-b[1])+'px;background:linear-gradient(to top,rgba(0,0,0,.2),transparent 45%),'+e.c;
D.body.appendChild(g);
/* hinged on the sticky strip at the top: the bottom edge lifts toward you, curls up and the note comes away */
var a=g.animate([{transform:base+'perspective(700px) rotateX(0)',opacity:1},{transform:base+'perspective(700px) rotateX(-40deg) translateY(-4px)',opacity:1,offset:.42},
{transform:base+'perspective(700px) rotateX(-100deg) translateY(-34px) scale(.9)',opacity:0}],{duration:720,easing:'cubic-bezier(.45,0,.85,.4)'});
a.onfinish=a.oncancel=function(){g.remove()}}
function pinTask(id,at){if(!doc||view!=='dash'||!hostEl)return;ensureOv();if(!ov)return;var t=(window.getTasks?getTasks():[]).filter(function(x){return x.id===id})[0];if(!t)return;
var mine=live().filter(function(e){return e.lt});if(mine.some(function(e){return e.lt===id})){try{banner('That task is already stuck on your page')}catch(_){}return}
var tw=$('dw-tasks').getBoundingClientRect(),hr=hostEl.getBoundingClientRect(),k=mine.length,nw=180,nh=104;
var x=Math.max(8,tw.right-hr.left-nw-150-(k%4)*62),y=Math.max(8,tw.top-hr.top-40-(k%2)*12);if(at){x=Math.max(0,at[0]-nw/2);y=Math.max(0,at[1]-nh/2)}
var el={i:uid(),t:'n',k:'note',c:NC[k%NC.length],x:Math.round(x/svgW*SC),y:Math.round(y),nw:Math.round(nw/svgW*SC),nh:nh,tx:t.text||'',lt:id,r:[-3,2,-1.5,3][k%4],z:tick(),u:lastU,d:0};
if(commit(el))try{banner('Stuck on your page — it peels off when you finish the task')}catch(_){}}
function sweepNotes(){if(!doc||view!=='dash'||!window.getTasks)return;var tk=getTasks()||[];
live().forEach(function(e){if(!e.lt||e.lk)return;var t=tk.filter(function(x){return x.id===e.lt})[0];if(t?!t.done:!tk.length)return;
peel(e);delEl(e.i);if(nodes[e.i]){nodes[e.i].g.remove();delete nodes[e.i]}if(sel===e.i){sel=null;drawSel()}saved()})}
function decorateTasks(){var L=$('tskList');if(!L)return;L.querySelectorAll('.row').forEach(function(row){if(row.querySelector('.jn-pin'))return;
var c=row.querySelector('.rck'),m=c&&/togTask\('([^']+)'\)/.exec(c.getAttribute('onclick')||'');if(!m)return;
var b=D.createElement('button');b.type='button';b.className='jn-pin';b.dataset.tid=m[1];b.title='Stick this task on your journal page';b.setAttribute('aria-label','Stick this task as a sticky note');b.innerHTML='<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 4h6l-1 6 3 3H7l3-3zM12 13v8"/></svg>';row.appendChild(b)})}
var supClick=0,ghost=null,MIME='application/x-m2028-journal';
D.addEventListener('click',function(e){var b=e.target.closest&&e.target.closest('.jn-pin');if(b){e.preventDefault();e.stopPropagation();if(supClick){supClick=0;return}pinTask(b.dataset.tid)}},true);
/* ---------- placing things on the page: one structured payload for mouse, touch, stylus and native drag-and-drop ----------
   payload = {v:1, type:'task', id:'<source object id>', src:'tasks', meta:{...}}   (images/other types are rejected until the journal has image objects) */
function hostPt(x,y){if(!hostEl)return null;var r=hostEl.getBoundingClientRect();return(x>=r.left&&x<=r.right&&y>=r.top&&y<=r.bottom)?[x-r.left,y-r.top]:null}
function ghostAt(x,y,on){if(!ghost){ghost=D.createElement('div');ghost.className='jn-ghost';D.body.appendChild(ghost)}ghost.style.left=(x-90)+'px';ghost.style.top=(y-52)+'px';ghost.classList.toggle('ok',!!on)}
function ghostOff(){if(ghost){ghost.remove();ghost=null}}
function dropPayload(pl,pt){if(!pl||pl.v!==1||!pt)return false;if(pl.type==='task'){pinTask(pl.id,pt);return true}try{banner("The journal can't hold that kind of item yet")}catch(e){}return false}
D.addEventListener('pointerdown',function(e){var b=e.target.closest&&e.target.closest('.jn-pin');if(!b||!e.isPrimary||(e.pointerType==='mouse'&&e.button!==0))return;
var sx=e.clientX,sy=e.clientY,drag=false,tid=b.dataset.tid;
function mv(ev){if(!drag&&Math.hypot(ev.clientX-sx,ev.clientY-sy)>8){drag=true;try{b.setPointerCapture(e.pointerId)}catch(_){}}if(drag){ev.preventDefault();ghostAt(ev.clientX,ev.clientY,!!hostPt(ev.clientX,ev.clientY))}}
function end(){D.removeEventListener('pointermove',mv);D.removeEventListener('pointerup',up);D.removeEventListener('pointercancel',cn)}
function up(ev){end();if(drag){supClick=1;setTimeout(function(){supClick=0},400);var pt=hostPt(ev.clientX,ev.clientY);ghostOff();if(pt)dropPayload({v:1,type:'task',id:tid,src:'tasks'},pt)}}
function cn(){end();ghostOff()}
D.addEventListener('pointermove',mv,{passive:false});D.addEventListener('pointerup',up);D.addEventListener('pointercancel',cn)},true);
D.addEventListener('dragover',function(e){var t=e.dataTransfer&&e.dataTransfer.types;if(!t||Array.prototype.indexOf.call(t,MIME)<0)return;if(hostPt(e.clientX,e.clientY)){e.preventDefault();e.dataTransfer.dropEffect='copy';ghostAt(e.clientX,e.clientY,true)}else ghostOff()});
D.addEventListener('drop',function(e){var dt=e.dataTransfer;if(!dt||Array.prototype.indexOf.call(dt.types||[],MIME)<0)return;var pt=hostPt(e.clientX,e.clientY);ghostOff();if(!pt)return;e.preventDefault();var pl=null;try{pl=JSON.parse(dt.getData(MIME))}catch(_){}dropPayload(pl,pt)});
D.addEventListener('dragend',ghostOff);
function makeDraggable(el,fn){el.draggable=true;el.addEventListener('dragstart',function(e){var pl=fn();if(!pl)return;e.dataTransfer.setData(MIME,JSON.stringify(pl));e.dataTransfer.setData('text/plain',(pl.meta&&pl.meta.text)||'');e.dataTransfer.effectAllowed='copy'})}
/* used by the sketch-to-widget module: swap a drawing for a sticky note / hand it over to a real widget, as ONE undo step */
function convert(ids,box,extra){if(!doc||!ov||svgW<=0)return null;var rm=[];ids.forEach(function(i){if(doc.e[i]&&!doc.e[i].d)rm.push(delEl(i))});var h={r:rm};
if(box){var el={i:uid(),t:'n',k:'note',c:NC[0],x:Math.round(Math.max(0,box.x)/svgW*SC),y:Math.round(box.y),nw:Math.round(box.w/svgW*SC),nh:Math.round(box.h),tx:'',z:tick(),u:lastU,d:0};doc.e[el.i]=el;h.a=[el]}
if(extra)Object.assign(h,extra);hist.push(h);if(hist.length>100)hist.shift();redo=[];renderAll();saved();ui();if(h.a){select(h.a[0].i);setTimeout(function(){editNote(h.a[0].i)},0)}return h}
var _rt=window.renderTasks;if(typeof _rt==='function')window.renderTasks=function(){var r=_rt.apply(this,arguments);try{decorateTasks();sweepNotes()}catch(e){}return r};

/* ---------- integration hooks (same wrapping style the app already uses) ---------- */
var _roc=window.reorderOrCustomize;window.reorderOrCustomize=function(){if(editing){done();return}return _roc.apply(this,arguments)};
var _sv=window.showV;window.showV=function(){var r=_sv.apply(this,arguments);try{var v=curView();if(editing&&v==='wall')done();else{mount(v);ui()}}catch(e){}return r};
var _gk=window.getAllKeys;if(typeof _gk==='function')window.getAllKeys=function(){var a=_gk.apply(this,arguments);try{for(var i=0;i<localStorage.length;i++){var k=localStorage.key(i);if(k&&k.indexOf('m_jn_')===0)a.push(k.slice(2))}}catch(e){}return a};
var _mcv=window.mergeCloudValue;if(typeof _mcv==='function')window.mergeCloudValue=function(k,t,ts){
if(k.indexOf('jn_')!==0)return _mcv.apply(this,arguments);
try{_lastCloudValues[k]=t;var a=S.g(k),m=mergeDocs(a,t),ch=sig(m)!==sig(a),np=sig(m)!==sig(t);
if(ch){_origS(k,m);_setLocalTs(k,_ts(ts)||Date.now())}
if(np)window.push(k);else if(!ch&&_dirty.has(k)&&_dirty.delete(k))_saveDirty();
if(ch)dispatchEvent(new CustomEvent('jn-remote',{detail:k}));return ch}catch(e){console.warn('jn merge failed',e);return false}};
addEventListener('jn-remote',function(e){if(e.detail!==key||!doc)return;doc=mergeDocs(doc,S.g(key));if(!ov&&live().length>0)ensureOv();renderAll();if(saveT)saved()});
addEventListener('resize',sched);addEventListener('online',function(){setSt()});addEventListener('offline',function(){setSt()});
addEventListener('pagehide',saveNow);D.addEventListener('visibilitychange',function(){if(D.hidden)saveNow()});
D.addEventListener('keydown',function(e){if(!editing)return;var t=e.target&&e.target.tagName;if(t==='TEXTAREA'||(t==='INPUT'&&e.target.type==='text'))return;
if(e.key==='Escape'){done();return}var z=(e.ctrlKey||e.metaKey)&&e.key.toLowerCase();
if((e.key==='Delete'||e.key==='Backspace')&&sel){e.preventDefault();delSel();return}
if(z==='z'){e.preventDefault();e.shiftKey?redoF():undo()}else if(z==='y'){e.preventDefault();redoF()}});

var pill=D.createElement('button');pill.id='jnPill';pill.type='button';pill.className='btn b-gh';pill.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14.5 4.5l5 5L9 20H4v-5z"/><path d="M12.5 6.5l5 5"/></svg><span>Journal</span>';pill.title='Draw, highlight and write on this page';pill.setAttribute('aria-label','Journal: draw, highlight and write on this page');pill.addEventListener('click',enter);var acct=$('acctBtn');if(acct&&acct.parentNode)acct.parentNode.insertBefore(pill,acct);else D.body.appendChild(pill);
function boot(){mount(curView());decorateTasks();sweepNotes()}
if(D.readyState==='complete')setTimeout(boot,300);else addEventListener('load',function(){setTimeout(boot,300)});
window.__jn={enter:enter,done:done,mergeDocs:mergeDocs,sig:sig,simp:simp,makeDraggable:makeDraggable,dropPayload:dropPayload,sk:{live:live,node:function(i){return nodes[i]},view:function(){return view},editing:function(){return editing},w:function(){return svgW},convert:convert},state:function(){return{key:key,n:live().length,chg:chg,sel:sel,tool:tool}}};
})();
