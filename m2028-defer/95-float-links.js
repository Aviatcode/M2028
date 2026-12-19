
(function(){
'use strict';
/* Standalone floating link buttons: bare icons on Home, no widget card
   and no "Rearrange Widgets" step. Positions stay local to each device and
   snap to a placement matrix (evenly spaced columns + rows) so buttons stay
   levelled; the matrix can be shown across Home to add/place buttons. */
var DEV='laptop';
try{DEV=(window.M2028Device&&M2028Device.cls)||'laptop'}catch(e){}
var POS_KEY='m_floatLinkPos__'+DEV;
var DEFS_KEY='floatLinks';
var TABS={dash:'Home',pomo:'Pomo',habits:'Habits',tasks:'Tasks',upsc:'UPSC',ai:'AI Courses',sched:'Timetable',road:'Roadmap',body:'Body',period:'Period',notes:'Notes'};
var GRID_TOP=6, ROW_GAP=12, COL_GAP=10;
var layer=null,gridEl=null,gridBar=null,drag=null,suppress=null,rafId=0,zTop=50,booted=false,pendingCell=null,cellCache=null,flW=0,flH=0,flSizeAt=0,flSizeDirty=true;

function $(id){return document.getElementById(id)}
function clamp(n,a,b){return Math.max(a,Math.min(b,n))}
function normUrl(u){try{return normalizeUrl(u)}catch(e){return''}}
function glyph(s){s=String(s||'').trim();if(!s)return'?';var c=Array.from(s)[0]||'?';return c.toUpperCase?c.toUpperCase():c}
function tabLabel(t){return TABS[t]||String(t||'')}

function readPos(){try{var p=JSON.parse(localStorage.getItem(POS_KEY)||'{}');return p&&typeof p==='object'&&!Array.isArray(p)?p:{}}catch(e){return{}}}
function writePos(p){try{localStorage.setItem(POS_KEY,JSON.stringify(p))}catch(e){}}
function readDefs(){
  var src=[];try{src=S.go(DEFS_KEY,[])}catch(e){}
  if(!Array.isArray(src))src=[];
  var out=[],seen={};
  src.forEach(function(d,i){
    if(!d||typeof d!=='object')return;
    var label=String(d.label||'').trim();if(!label)return;
    var id=String(d.id||('fl'+(i+1))),url=d.url?normUrl(String(d.url)):'',tab=d.tab?String(d.tab):'';
    if(!url&&!tab)return;
    if(seen[id])id=id+'_'+(i+1);
    seen[id]=1;
    var o={id:id,label:label};
    if(url)o.url=url;else o.tab=tab;
    if(d.freq==='daily'||d.freq==='weekly')o.freq=d.freq;
    out.push(o);
  });
  return out;
}
function saveDefs(a){try{S.s(DEFS_KEY,a)}catch(e){}}
function isDone(d){try{return lnkDone('fl',{id:d.id,freq:d.freq,label:d.label,url:d.url,tab:d.tab})}catch(e){return false}}
function markVisit(d){
  if(!d||!d.freq)return;
  try{
    var m=S.go('lnkVisits',{})||{},cut=Date.now()-45*864e5,k='fl|'+d.id;
    m[k]=TK();
    Object.keys(m).forEach(function(q){var t=Date.parse(m[q]+'T00:00:00');if(!isNaN(t)&&t<cut)delete m[q]});
    S.s('lnkVisits',m);
  }catch(e){}
}

/* ---------------- placement matrix ---------------- */
function cellSize(){
  if(cellCache)return cellCache;
  var dw=DEV==='phone'?60:66,dh=DEV==='phone'?58:60;
  if(!layer)return {iw:dw,ih:dh};
  var ref=layer.querySelector('.flink');
  if(!ref){
    ref=document.createElement('div');ref.className='flink';
    ref.style.cssText='left:-9999px;top:0;visibility:hidden;pointer-events:none';
    ref.innerHTML='<span class="flink-ic">A</span><span class="flink-lbl">Label</span>';
    layer.appendChild(ref);
    var w=ref.offsetWidth||dw,h=ref.offsetHeight||dh;
    if(ref.parentNode)ref.parentNode.removeChild(ref);
    cellCache={iw:w,ih:h};return cellCache;
  }
  cellCache={iw:ref.offsetWidth||dw,ih:ref.offsetHeight||dh};return cellCache;
}
function snapSaved(g,p){
  var px=p&&typeof p.x==='number'?p.x:0, py=p&&typeof p.y==='number'?p.y:0;
  var col=clamp(Math.round(px*(g.cols-1)),0,g.cols-1);
  var row=clamp(Math.round((py-g.top)/g.rowStep),0,g.rows-1);
  return {col:col,row:row,x:xForCol(g,col),y:rowY(g,row)};
}
function gridFor(dash,iw,ih,m){
  var W=Math.max(1,(m&&m.W)||dash.clientWidth||window.innerWidth||390);
  var H=m&&m.H!=null?m.H:dash.scrollHeight;
  var maxLeft=Math.max(0,W-iw);
  var cols=clamp(Math.round(maxLeft/Math.max(1,iw+COL_GAP))+1,2,26);
  var colStep=cols>1?maxLeft/(cols-1):0;
  var rowStep=Math.max(1,ih+ROW_GAP);
  var maxTop=Math.max(0,H-ih);
  var rows=Math.max(1,Math.floor((maxTop-GRID_TOP)/rowStep)+1);
  return {W:W,H:H,iw:iw,ih:ih,cols:cols,rows:rows,colStep:colStep,rowStep:rowStep,top:GRID_TOP,maxLeft:maxLeft,maxTop:maxTop,pageH:Math.max(H||0,GRID_TOP+ih)};
}
function colX(g,col){return g.cols>1?col*g.colStep:0}
function rowY(g,row){return g.top+row*g.rowStep}
function xForCol(g,col){return g.cols>1?clamp(col,0,g.cols-1)/(g.cols-1):0.5}
function snapFromPx(g,left,top){
  var col=clamp(Math.round(g.colStep?left/g.colStep:0),0,g.cols-1);
  var row=clamp(Math.round((top-g.top)/g.rowStep),0,g.rows-1);
  return {col:col,row:row,x:xForCol(g,col),y:rowY(g,row)};
}
function snapSaved(g,p){
  var px=p&&typeof p.x==='number'?p.x:0, py=p&&typeof p.y==='number'?p.y:0;
  var col=clamp(Math.round(px*(g.cols-1)),0,g.cols-1);
  var row=clamp(Math.round((py-g.top)/g.rowStep),0,g.rows-1);
  return {col:col,row:row,x:xForCol(g,col),y:rowY(g,row)};
}
function ensureLayer(){
  var dash=$('v-dash');if(!dash)return null;
  var l=$('floatLinks');
  if(!l){
    l=document.createElement('div');
    l.id='floatLinks';
    l.setAttribute('aria-label','Floating link buttons');
    dash.insertBefore(l,dash.firstChild);
  }
  layer=l;
  return l;
}
function ensureGrid(){
  var dash=$('v-dash');if(!dash)return null;
  var g=$('floatGrid');
  if(!g){
    g=document.createElement('div');g.id='floatGrid';g.setAttribute('aria-hidden','true');
    dash.insertBefore(g,layer&&layer.parentNode===dash?layer.nextSibling:dash.firstChild);
  }
  if(!g._bound){g._bound=1;g.addEventListener('click',onGridClick);}
  gridEl=g;
  return g;
}
function ensureGridBar(){
  if(gridBar&&gridBar.parentNode)return gridBar;
  var bar=$('flGridBar');
  if(!bar){
    bar=document.createElement('div');bar.id='flGridBar';
    bar.innerHTML='<span class="flg-tip">Tap an empty cell to add a button · drag icons to snap them to the matrix</span>'+
      '<button type="button" id="flGridAdd">＋ Add link</button>'+
      '<button type="button" id="flGridDone">Done</button>';
    document.body.appendChild(bar);
    $('flGridAdd').addEventListener('click',function(){openFloatLinkEditor('')});
    $('flGridDone').addEventListener('click',function(){setFloatPlacement(false)});
  }
  gridBar=bar;
  return bar;
}
function renderGridOverlay(dash,g){
  if(!dash||!g)return;
  var el=ensureGrid();if(!el)return;
  var hh=(g.pageH!=null?g.pageH:Math.max(dash.scrollHeight||0,g.top+g.ih))+'px';
  var sig=[g.W,g.H,g.iw,g.ih,g.cols,g.rows,g.colStep,g.rowStep,g.top,g.maxLeft,hh].join('|');
  if(el._sig===sig){el._g=g;el._dash=dash;return}
  el._sig=sig;
  if(el.style.height!==hh)el.style.height=hh;
  var bgkey=g.iw+'x'+g.ih;
  if(el._bgKey!==bgkey){
    var svg='<svg xmlns="http://www.w3.org/2000/svg" width="'+g.iw+'" height="'+g.ih+'"><rect x="0.5" y="0.5" width="'+(g.iw-1)+'" height="'+(g.ih-1)+'" rx="13" fill="rgba(128,140,165,0.06)" stroke="rgba(128,145,170,0.5)" stroke-width="1" stroke-dasharray="4 4"/></svg>';
    el.style.backgroundImage='url("data:image/svg+xml,'+encodeURIComponent(svg)+'")';
    el._bgKey=bgkey;
  }
  el.style.backgroundSize=(g.cols>1?g.colStep:g.iw)+'px '+g.rowStep+'px';
  el.style.backgroundPosition='0px '+g.top+'px';
  el.dataset.cols=String(g.cols);el.dataset.rows=String(g.rows);
  el.dataset.stepX=(+g.colStep).toFixed(3);el.dataset.stepY=String(g.rowStep);
  el.dataset.top=String(g.top);el.dataset.iw=String(g.iw);el.dataset.ih=String(g.ih);
  el.dataset.w=String(g.W);el.dataset.maxLeft=String(g.maxLeft);
  el._g=g;el._dash=dash;
}
function heroBottom(dash){
  var h=dash.querySelector(':scope > .hero');
  if(!h)return 20;
  var t=dash.getBoundingClientRect().top;
  return Math.max(20,h.getBoundingClientRect().bottom-t+12);
}
function cellFree(g,col,row,placed){
  var r={x:colX(g,col),y:rowY(g,row),w:g.iw,h:g.ih};
  return !placed.some(function(q){return r.x<q.x+q.w-1&&r.x+r.w>q.x+1&&r.y<q.y+q.h-1&&r.y+r.h>q.y+1});
}
/* Buttons never stack on top of each other: an occupied cell resolves to the
   closest free cell (orthogonal neighbours first, deterministic order). */
function findFreeCell(g,col,row,placed){
  col=clamp(col,0,g.cols-1);row=clamp(row,0,g.rows-1);
  if(cellFree(g,col,row,placed))return {col:col,row:row};
  var maxR=Math.max(g.cols,g.rows),r,dr,dc,c,rr,cands;
  for(r=1;r<=maxR;r++){
    cands=[];
    for(dr=-r;dr<=r;dr++)for(dc=-r;dc<=r;dc++){
      if(Math.max(Math.abs(dr),Math.abs(dc))!==r)continue;
      c=col+dc;rr=row+dr;
      if(c<0||c>=g.cols||rr<0||rr>=g.rows)continue;
      if(cellFree(g,c,rr,placed))cands.push({col:c,row:rr,score:dr*dr+dc*dc});
    }
    if(cands.length){
      cands.sort(function(a,b){return a.score-b.score||a.row-b.row||a.col-b.col});
      return {col:cands[0].col,row:cands[0].row};
    }
  }
  return {col:col,row:row};
}
function placedFromDom(except){
  var out=[];
  if(!layer)return out;
  Array.prototype.forEach.call(layer.children,function(c){
    if(c===except||!c.classList||!c.classList.contains('flink'))return;
    out.push({x:parseFloat(c.style.left)||0,y:parseFloat(c.style.top)||0,w:c.offsetWidth||66,h:c.offsetHeight||60});
  });
  return out;
}
function defaultPos(dash,g,placed){
  var hb=heroBottom(dash),startRow=0;
  if(DEV==='phone'){
    /* Phones: sit on the lower half of the hero so the first card heading stays readable. */
    startRow=Math.max(0,Math.round((hb-g.ih-26-g.top)/g.rowStep));
  }else{
    startRow=Math.max(0,Math.ceil((hb-g.top)/g.rowStep));
  }
  startRow=Math.min(startRow,g.rows-1);
  for(var row=startRow;row<g.rows;row++){
    for(var col=g.cols-1;col>=0;col--){
      if(cellFree(g,col,row,placed))return {col:col,row:row,x:xForCol(g,col),y:rowY(g,row)};
    }
  }
  var fr=Math.max(0,g.rows-1);
  return {col:g.cols-1,row:fr,x:xForCol(g,g.cols-1),y:rowY(g,fr)};
}
function setFloatPlacement(on){
  on=!!on;
  if(on){
    if(document.body.classList.contains('cv-edit')&&window.__cv&&typeof window.__cv.exit==='function'){try{window.__cv.exit()}catch(e){}}
    var dash=$('v-dash');
    if(dash&&!dash.classList.contains('on')){try{showV('dash')}catch(e){}}
    try{closeMo('dashCfgMo')}catch(e){}
    ensureGridBar();
    document.body.classList.add('fl-grid-on');
    renderFloatLinks();
    dash=$('v-dash');
    if(dash&&gridEl){
      var cs=cellSize();
      renderGridOverlay(dash,gridFor(dash,cs.iw,cs.ih));
    }
    banner('Grid on — tap a cell to add a button, drag icons to align. Tap Done when finished.');
  }else{
    leaveGridMode();
    var d=$('v-dash');
    if(d&&d.classList.contains('on'))renderFloatLinks();
  }
  return on;
}
function leaveGridMode(){
  document.body.classList.remove('fl-grid-on');
  if(gridEl){delete gridEl.dataset.activeCol;delete gridEl.dataset.activeRow;}
}

/* ---------------- floating buttons ---------------- */
function makeLink(d){
  var el=document.createElement(d.url?'a':'button');
  if(d.url){
    el.href=d.url;el.target='_blank';el.rel='noopener noreferrer';
  }else{
    el.type='button';
  }
  el.className='flink';
  el.dataset.flid=d.id;
  el.setAttribute('draggable','false');
  el.setAttribute('data-tab-swipe','off');
  el.setAttribute('aria-label',d.label+(d.url?' (opens link)':' (jump to section)'));
  el.title=d.url?d.label+' — '+d.url.replace(/^https?:\/\//i,''):d.label+' — '+tabLabel(d.tab||'');
  var ic=document.createElement('span');
  ic.className='flink-ic';ic.textContent=glyph(d.label);
  var lb=document.createElement('span');
  lb.className='flink-lbl';lb.textContent=d.label;
  el.appendChild(ic);el.appendChild(lb);
  if(isDone(d))el.classList.add('visited');
  return el;
}
function renderFloatLinks(){
  if(drag)return;
  if(!ensureLayer())return;
  var dash=$('v-dash');if(!dash||!dash.classList.contains('on'))return;
  var defs=readDefs(),pos=readPos();
  if(!defs.length&&!document.body.classList.contains('fl-grid-on')){
    if(layer._flInp!==''){try{layer.textContent=''}catch(e){}layer._flInp='';layer._flSig='';layer._flDefs=''}
    return;
  }
  if(flSizeDirty||!(flW>=40)||Date.now()-flSizeAt>30000){
    var w0=dash.clientWidth;if(w0<40)return;
    flW=w0;flH=dash.scrollHeight;flSizeAt=Date.now();flSizeDirty=false;
  }
  var W=flW,H=flH;
  var cs=cellSize();
  var defsKey=defs.map(function(d){return [d.id,d.label,d.url||'',d.tab||'',d.freq||''].join('\u0001')});
  var doneFlags=defs.map(function(d){try{return isDone(d)}catch(e){return false}});
  var posSig=Object.keys(pos).sort().map(function(k){var p=pos[k]||{};return k+':'+p.x+','+p.y+','+p.z}).join(';');
  var inpKey=W+'|'+H+'|'+cs.iw+'|'+cs.ih+'|'+defsKey.join('\u0002')+'|'+posSig+'|'+doneFlags.map(function(x){return x?1:0}).join('');
  if(layer._flInp===inpKey)return;
  var g=gridFor(dash,cs.iw,cs.ih,{W:W,H:H});
  var dirty=false,placed=[],zMax=0;
  Object.keys(pos).forEach(function(k){var z=parseInt(pos[k]&&pos[k].z,10);if(isFinite(z)&&z>zMax)zMax=z});
  if(zMax>zTop)zTop=zMax;
  var plan=[];
  defs.forEach(function(d,i){
    var p=pos[d.id];
    if(!p||typeof p!=='object'||typeof p.x!=='number'||typeof p.y!=='number'||!isFinite(p.x)||!isFinite(p.y)){
      var dp=defaultPos(dash,g,placed);p={x:dp.x,y:dp.y};pos[d.id]=p;dirty=true;
    }
    if(p.x<0||p.x>1){p.x=clamp(p.x,0,1);dirty=true}
    if(!isFinite(p.z)||p.z<=0){p.z=++zTop;dirty=true}
    var s=snapSaved(g,p);
    s=findFreeCell(g,s.col,s.row,placed);
    var nx=xForCol(g,s.col),ny=rowY(g,s.row);
    if(Math.abs(nx-p.x)>1e-6||ny!==p.y){p.x=nx;p.y=ny;dirty=true}
    var left=Math.round(colX(g,s.col)),top=Math.round(rowY(g,s.row));
    if(p.y!==top){p.y=top;dirty=true}
    placed.push({x:left,y:top,w:g.iw,h:g.ih});
    plan.push({d:d,left:left,top:top,z:String(p.z),done:doneFlags[i]});
  });
  if(dirty)writePos(pos);
  layer._flInp=W+'|'+H+'|'+cs.iw+'|'+cs.ih+'|'+defsKey.join('\u0002')+'|'+Object.keys(pos).sort().map(function(k){var p=pos[k]||{};return k+':'+p.x+','+p.y+','+p.z}).join(';')+'|'+doneFlags.map(function(x){return x?1:0}).join('');
  var defsSig=defsKey.join('\u0002');
  var visSig=plan.map(function(x){return x.d.id+','+x.left+','+x.top+','+x.z+','+(x.done?1:0)}).join(';');
  var sig=W+'|'+H+'|'+cs.iw+'|'+cs.ih+'|'+defsSig+'|'+visSig;
  if(layer._flSig!==sig){
    layer._flSig=sig;
    if(layer._flDefs===defsSig&&layer.children.length===plan.length){
      for(var i=0;i<plan.length;i++){
        var x=plan[i],el=layer.children[i];if(!el)continue;
        el.style.left=x.left+'px';el.style.top=x.top+'px';el.style.zIndex=x.z;
        el.style.visibility='';
        if(el.classList.contains('visited')!==x.done)el.classList.toggle('visited',x.done);
      }
    }else{
      layer._flDefs=defsSig;
      layer.textContent='';
      plan.forEach(function(x){
        var el=makeLink(x.d);
        el.style.left=x.left+'px';el.style.top=x.top+'px';el.style.zIndex=x.z;
        layer.appendChild(el);
      });
    }
  }
  renderGridOverlay(dash,g);
}
function scheduleRender(forceSize){
  if(forceSize)flSizeDirty=true;
  if(rafId)return;
  rafId=requestAnimationFrame(function(){rafId=0;renderFloatLinks()});
}

function onPointerDown(e){
  if(drag)return;
  if(e.pointerType==='mouse'&&e.button!==0)return;
  var el=e.target&&e.target.closest&&e.target.closest('.flink');
  if(!el||!layer||!layer.contains(el))return;
  var dash=$('v-dash');if(!dash)return;
  var left=parseFloat(el.style.left)||0,top=parseFloat(el.style.top)||0;
  drag={el:el,id:el.dataset.flid,pid:e.pointerId,pt:e.pointerType||'mouse',sx:e.clientX,sy:e.clientY,left:left,top:top,rawLeft:left,rawTop:top,scrollY:window.scrollY||0,moved:false,last:e,iw:el.offsetWidth||66,ih:el.offsetHeight||60,dash:dash,placed:placedFromDom(el)};
  try{el.setPointerCapture(e.pointerId)}catch(_){}
  document.addEventListener('pointermove',onPointerMove,{passive:false});
  document.addEventListener('pointerup',onPointerUp,true);
  document.addEventListener('pointercancel',onPointerUp,true);
  drag.timer=setInterval(autoScroll,16);
}
function snapDrag(d,rawLeft,rawTop){
  var g=gridFor(d.dash,d.iw,d.ih);
  var s=snapFromPx(g,clamp(rawLeft,0,g.maxLeft),clamp(rawTop,0,g.maxTop));
  s=findFreeCell(g,s.col,s.row,d.placed||[]);
  var left=Math.round(colX(g,s.col)),top=Math.round(rowY(g,s.row));
  d.el.style.left=left+'px';d.el.style.top=top+'px';
  d.cell={col:s.col,row:s.row};d.rawLeft=rawLeft;d.rawTop=rawTop;
  if(!gridEl)ensureGrid();
  if(gridEl){gridEl.dataset.activeCol=String(s.col);gridEl.dataset.activeRow=String(s.row);}
}
function updateDrag(e){
  if(!drag)return;
  var dx=e.clientX-drag.sx,dy=e.clientY-drag.sy;
  if(!drag.moved){
    var th=drag.pt==='touch'?9:5;
    if(Math.abs(dx)<th&&Math.abs(dy)<th)return;
    drag.moved=true;
    drag.el.classList.add('fl-drag');
    document.body.classList.add('fl-dragging');
    try{renderGridOverlay(drag.dash,gridFor(drag.dash,drag.iw,drag.ih))}catch(_){}
    var p=readPos()[drag.id];
    if(p){p.z=++zTop;drag.el.style.zIndex=String(p.z);var all=readPos();all[drag.id]=p;writePos(all)}
  }
  if(e.cancelable)e.preventDefault();
  var dash=drag.dash,W=dash.clientWidth;
  var maxLeft=Math.max(0,W-drag.iw),maxTop=Math.max(0,dash.scrollHeight-drag.ih);
  var scrollDelta=(window.scrollY||0)-drag.scrollY;
  var rawLeft=clamp(drag.left+dx,0,maxLeft),rawTop=clamp(drag.top+dy+scrollDelta,0,maxTop);
  snapDrag(drag,rawLeft,rawTop);
}
function autoScroll(){
  if(!drag||!drag.moved||!drag.last)return;
  var y=drag.last.clientY,H=window.innerHeight,speed=0;
  if(y<80)speed=-Math.max(4,Math.round((80-y)/5));
  else if(y>H-80)speed=Math.max(4,Math.round((y-(H-80))/5));
  if(!speed)return;
  var before=window.scrollY||0;
  try{window.scrollTo({top:before+speed,behavior:'instant'})}catch(e){window.scrollTo(0,before+speed)}
  if((window.scrollY||0)!==before)updateDrag(drag.last);
}
function saveDragged(d){
  var g=gridFor(d.dash,d.iw,d.ih);
  var left=clamp(parseFloat(d.el.style.left)||0,0,g.maxLeft),top=clamp(parseFloat(d.el.style.top)||0,0,g.maxTop);
  var s=snapFromPx(g,left,top);
  var pos=readPos();
  pos[d.id]={x:xForCol(g,s.col),y:rowY(g,s.row),z:parseInt(d.el.style.zIndex,10)||zTop};
  writePos(pos);
}
function onPointerMove(e){
  if(!drag||e.pointerId!==drag.pid)return;
  drag.last=e;updateDrag(e);
}
function onPointerUp(e){
  if(!drag||(e.pointerId!==undefined&&e.pointerId!==drag.pid))return;
  var d=drag;
  clearInterval(d.timer);
  d.el.classList.remove('fl-drag');
  document.body.classList.remove('fl-dragging');
  document.removeEventListener('pointermove',onPointerMove);
  document.removeEventListener('pointerup',onPointerUp,true);
  document.removeEventListener('pointercancel',onPointerUp,true);
  try{d.el.releasePointerCapture(d.pid)}catch(_){}
  if(e.type!=='pointercancel'&&(e.clientX||e.clientY))updateDrag(e);
  if(d.moved){
    suppress={id:d.id,until:Date.now()+700};
    saveDragged(d);
  }
  drag=null;
  if(d.moved)renderFloatLinks();
}
function onClick(e){
  var el=e.target&&e.target.closest&&e.target.closest('.flink');
  if(!el)return;
  if(suppress&&suppress.id===el.dataset.flid&&Date.now()<suppress.until){
    e.preventDefault();e.stopPropagation();suppress=null;return;
  }
  if(document.body.classList.contains('fl-grid-on')){
    e.preventDefault();e.stopPropagation();
    openFloatLinkEditor(el.dataset.flid);
    return;
  }
  var d=readDefs().filter(function(x){return x.id===el.dataset.flid})[0];
  if(!d)return;
  markVisit(d);
  if(d.freq)el.classList.add('visited');
  if(!d.url&&d.tab){
    e.preventDefault();e.stopPropagation();
    try{gotoTab(d.tab)}catch(_){}
  }
}
function onAuxClick(e){
  if(e.button!==1)return;
  var el=e.target&&e.target.closest&&e.target.closest('.flink');
  if(!el)return;
  var d=readDefs().filter(function(x){return x.id===el.dataset.flid})[0];
  if(d){markVisit(d);if(d.freq)el.classList.add('visited')}
}
function onGridClick(e){
  if(!document.body.classList.contains('fl-grid-on'))return;
  var dash=$('v-dash');if(!dash||!gridEl)return;
  if(e.target&&e.target.closest&&e.target.closest('.flink'))return;
  var cs=cellSize(),g=gridFor(dash,cs.iw,cs.ih);
  var old=gridEl._g;
  if(!old||old.W!==g.W||old.iw!==g.iw||old.ih!==g.ih||old.rows!==g.rows)renderGridOverlay(dash,g);
  var r=gridEl.getBoundingClientRect();
  var lx=(e.clientX||0)-r.left,ly=(e.clientY||0)-r.top;
  var col=clamp(Math.round(g.colStep?lx/g.colStep:0),0,g.cols-1);
  var row=clamp(Math.round((ly-g.top)/g.rowStep),0,g.rows-1);
  var cell=findFreeCell(g,col,row,placedFromDom(null));
  openFloatLinkEditor('',{x:xForCol(g,cell.col),y:rowY(g,cell.row),col:cell.col,row:cell.row});
}

function nextId(){return'fl'+Date.now().toString(36)+Math.random().toString(36).slice(2,6)}
function ensureEditor(){
  if($('flEditMo'))return;
  var ov=document.createElement('div');
  ov.className='ov';ov.id='flEditMo';
  ov.innerHTML='<div class="mo" style="max-width:400px">'+
    '<div class="mot" id="flEditTitle">Add Link Button</div>'+
    '<div style="font-size:11px;color:var(--m2);margin:-6px 0 12px">This becomes a bare icon on Home. Drag it anywhere — it snaps to the placement grid.</div>'+
    '<input type="hidden" id="flEditId">'+
    '<div style="margin-bottom:9px"><label style="font-size:11px;color:var(--m2)">Button name</label><input type="text" id="flEditLabel" class="inp" maxlength="80" style="margin-top:4px" placeholder="e.g. YouTube"></div>'+
    '<div style="margin-bottom:9px"><label style="font-size:11px;color:var(--m2)">Link</label><input type="text" id="flEditUrl" class="inp" style="margin-top:4px" placeholder="paste a link, e.g. youtube.com"></div>'+
    '<div style="margin-bottom:9px"><label style="font-size:11px;color:var(--m2)">…or jump to a section of this app</label><select id="flEditTab" class="inp" style="margin-top:4px"></select></div>'+
    '<div style="margin-bottom:14px"><label style="font-size:11px;color:var(--m2)">Do you visit this link?</label><select id="flEditFreq" class="inp" style="margin-top:4px"><option value="">Not tracked</option><option value="daily">Daily</option><option value="weekly">Weekly</option></select></div>'+
    '<div style="display:flex;gap:7px"><button type="button" class="btn b-ai" id="flEditSave">Save</button><button type="button" class="btn b-gh" onclick="closeMo(\'flEditMo\')">Cancel</button></div>'+
    '</div>';
  document.body.appendChild(ov);
  ov.addEventListener('click',function(e){if(e.target===ov)closeMo('flEditMo')});
  $('flEditSave').addEventListener('click',saveFloatLink);
  var src=$('cw-link-tab'),sel=$('flEditTab');
  if(src&&sel){
    sel.innerHTML=src.innerHTML;
    if(sel.options[0])sel.options[0].textContent='— or jump to a section —';
  }
  $('flEditUrl').addEventListener('keydown',function(e){if(e.key==='Enter'){e.preventDefault();saveFloatLink()}});
}
function openFloatLinkEditor(id,cell){
  ensureEditor();
  var d=null;
  if(id){d=readDefs().filter(function(x){return x.id===id})[0];if(!d)return}
  pendingCell=(!id&&cell&&typeof cell==='object'&&isFinite(cell.x)&&isFinite(cell.y))?{x:clamp(cell.x,0,1),y:Math.max(0,cell.y)}:null;
  $('flEditId').value=d?d.id:'';
  $('flEditTitle').textContent=d?'Edit Link Button':'Add Link Button';
  $('flEditLabel').value=d?d.label:'';
  $('flEditUrl').value=d&&d.url?d.url:'';
  $('flEditTab').value=d&&d.tab?d.tab:'';
  $('flEditFreq').value=d&&d.freq?d.freq:'';
  try{openMo('flEditMo')}catch(e){$('flEditMo').classList.add('op')}
  setTimeout(function(){try{$('flEditLabel').focus()}catch(e){}},80);
}
function saveFloatLink(){
  var id=$('flEditId').value||'';
  var label=$('flEditLabel').value.trim();
  var raw=$('flEditUrl').value.trim();
  var tab=$('flEditTab').value||'';
  var freq=$('flEditFreq').value||'';
  if(!label){banner('Give the button a name.');return}
  var url=raw?normUrl(raw):'';
  if(raw&&!url){banner('That is not a web address. Paste one starting with https://');return}
  if(!url&&!tab){banner('Paste a link, or pick a section to jump to.');return}
  var defs=readDefs(),idx=-1,i;
  for(i=0;i<defs.length;i++)if(defs[i].id===id){idx=i;break}
  var obj={id:id||nextId(),label:label};
  if(url)obj.url=url;else obj.tab=tab;
  if(freq==='daily'||freq==='weekly')obj.freq=freq;
  if(idx>=0)defs[idx]=obj;else defs.push(obj);
  saveDefs(defs);
  closeMo('flEditMo');
  if(idx<0){
    var cell=pendingCell;pendingCell=null;
    if(cell){
      var pos=readPos();
      pos[obj.id]={x:clamp(cell.x,0,1),y:Math.max(0,cell.y),z:++zTop};
      writePos(pos);
      if(document.body.classList.contains('fl-grid-on')){
        renderFloatLinks();renderFloatCfg();banner('Link button placed. Tap Done when finished.');
      }else{
        try{closeMo('dashCfgMo')}catch(e){}
        try{showV('dash')}catch(e){}
        renderFloatLinks();renderFloatCfg();
        setTimeout(function(){try{showWidgetPopup('Link button')}catch(e){banner('Link button added to Home.')}},250);
      }
    }else{
      try{closeMo('dashCfgMo')}catch(e){}
      try{showV('dash')}catch(e){}
      scheduleRender();setTimeout(renderFloatLinks,0);renderFloatCfg();
      setTimeout(function(){try{showWidgetPopup('Link button')}catch(e){banner('Link button added to Home.')}},250);
    }
  }else{
    renderFloatLinks();renderFloatCfg();banner('Link button updated.');
  }
}
function deleteFloatLink(id){
  saveDefs(readDefs().filter(function(d){return d.id!==id}));
  var pos=readPos();
  if(pos[id]){delete pos[id];writePos(pos)}
  renderFloatLinks();renderFloatCfg();banner('Link button removed.');
}
function askDeleteFloatLink(id,btn){
  try{tapToConfirm(btn,function(){deleteFloatLink(id)},'Delete?')}catch(e){deleteFloatLink(id)}
}
function renderFloatCfg(){
  var box=$('floatLinksCfgList');if(!box)return;
  box.textContent='';
  var defs=readDefs();
  if(!defs.length){
    var empty=document.createElement('div');
    empty.style.cssText='font-size:12px;color:var(--mt);padding:6px 0';
    empty.textContent='None yet — add one below.';
    box.appendChild(empty);return;
  }
  defs.forEach(function(d){
    var row=document.createElement('div');
    row.style.cssText='display:flex;align-items:center;gap:8px;padding:9px 0;border-bottom:1px solid var(--b)';
    var ic=document.createElement('span');
    ic.className='flink-ic flink-cfg-ic';
    ic.textContent=glyph(d.label);
    var main=document.createElement('div'),top=document.createElement('div'),dest=document.createElement('div');
    main.style.cssText='flex:1;min-width:0';
    top.style.cssText='font-size:13px;color:var(--tx);overflow:hidden;text-overflow:ellipsis;white-space:nowrap';
    top.textContent=d.label;
    dest.style.cssText='font-size:10px;color:var(--mt);margin-top:2px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap';
    dest.textContent=d.url?d.url.replace(/^https?:\/\//i,''):tabLabel(d.tab||'');
    main.appendChild(top);main.appendChild(dest);
    var ed=document.createElement('button'),del=document.createElement('button');
    ed.type='button';ed.textContent='✏️';ed.setAttribute('aria-label','Edit '+d.label);
    ed.style.cssText='background:var(--s2);border:1px solid var(--b);border-radius:7px;padding:5px 9px;font-size:12px;color:var(--m2);cursor:pointer;flex-shrink:0';
    ed.addEventListener('click',function(){openFloatLinkEditor(d.id)});
    del.type='button';del.textContent='🗑';del.setAttribute('aria-label','Delete '+d.label);
    del.style.cssText='background:var(--r2);border:1px solid rgba(232,96,96,.2);border-radius:7px;padding:5px 9px;font-size:12px;color:var(--rd);cursor:pointer;flex-shrink:0';
    del.addEventListener('click',function(){askDeleteFloatLink(d.id,del)});
    row.appendChild(ic);row.appendChild(main);row.appendChild(ed);row.appendChild(del);
    box.appendChild(row);
  });
}
function ensureCfgSection(){
  var after=$('dashCfgCustomList');
  if(!after||$('dashCfgFloatSection'))return;
  var sec=document.createElement('div');
  sec.id='dashCfgFloatSection';
  sec.style.cssText='padding-top:12px;border-top:1px solid var(--b);margin-bottom:14px';
  sec.innerHTML='<div style="display:flex;align-items:flex-start;justify-content:space-between;gap:10px">'+
    '<div><div style="font-size:13px;font-weight:600;color:var(--tx)">Floating Link Buttons</div>'+
    '<div style="font-size:11px;color:var(--m2);margin-top:4px">Bare icons on Home. Drag them anywhere — they snap to the placement grid.</div></div>'+
    '<div style="display:flex;gap:6px;flex-shrink:0">'+
      '<button type="button" class="btn b-gh sm" id="flGridOpenBtn" title="Show the placement grid on Home">⊞ Grid</button>'+
      '<button type="button" class="btn b-ai sm" id="flAddBtn">+ Add</button>'+
    '</div></div>'+
    '<div id="floatLinksCfgList" style="margin-top:7px"></div>';
  after.parentNode.insertBefore(sec,after.nextSibling);
  $('flAddBtn').addEventListener('click',function(){openFloatLinkEditor('')});
  $('flGridOpenBtn').addEventListener('click',function(){setFloatPlacement(true)});
}

function decorateAddWidgetLink(){
  var b=$('cwt-links');if(!b)return;
  b.setAttribute('onclick',"openFloatLinkEditor('')");
  b.setAttribute('title','Add a bare link icon to Home');
  var sp=b.querySelector('span:not(.eiw):not(.ei):not(.ec)');if(sp)sp.textContent='Link Button';
}
function layoutKey(){
  return DEV==='tablet'?'freeLayoutTablet':DEV==='phone'?'freeLayoutPhone':'freeLayout';
}
function readLayout(){
  try{var o=JSON.parse(localStorage.getItem('m_'+layoutKey())||'{}');return o&&typeof o==='object'?o:{}}catch(e){return{}}
}
function migrateLegacy(){
  var list;try{list=S.go('customWidgets',[])}catch(e){return false}
  if(!Array.isArray(list)||!list.length)return false;
  var old=list.filter(function(w){try{return cwType(w)==='links'}catch(e){return false}});
  if(!old.length)return false;
  var defs=readDefs(),seen={};defs.forEach(function(d){seen[d.id]=1});
  var pos=readPos(),posDirty=false,lay=readLayout();
  old.forEach(function(w){
    var rec=w&&w.id&&lay&&lay.dash&&lay.dash['cw:'+w.id];
    var links=Array.isArray(w.links)?w.links:[];
    links.forEach(function(l,idx){
      if(!l||!l.label)return;
      var label=String(l.label).trim();if(!label)return;
      var id='fl_'+String(w.id)+'_'+(l.id||idx);
      if(seen[id])return;
      var url=l.url?normUrl(String(l.url)):'',tab=l.tab?String(l.tab):'';
      if(!url&&!tab)return;
      var d={id:id,label:label};
      if(url)d.url=url;else d.tab=tab;
      if(l.freq==='daily'||l.freq==='weekly')d.freq=l.freq;
      defs.push(d);seen[id]=1;
      if(rec&&isFinite(rec.x)&&isFinite(rec.y)&&!pos[id]){
        pos[id]={x:clamp(+rec.x||0,0,1),y:Math.max(0,Math.round(+rec.y||0)+Math.floor(idx/2)*78)};
        if(idx%2)pos[id].x=clamp(pos[id].x+(DEV==='phone'?0.18:DEV==='tablet'?0.09:0.065),0,1);
        posDirty=true;
      }
    });
  });
  if(posDirty)writePos(pos);
  try{S.s(DEFS_KEY,defs)}catch(e){}
  var rest=list.filter(function(w){try{return cwType(w)!=='links'}catch(e){return true}});
  try{S.s('customWidgets',rest)}catch(e){}
  return true;
}

function wrap(name,after){
  var orig=window[name];if(typeof orig!=='function')return;
  window[name]=function(){
    var r=orig.apply(this,arguments);
    try{after.apply(this,arguments)}catch(e){}
    return r;
  };
}
function installHooks(){
  wrap('showV',function(v){
    if(v==='dash')scheduleRender();
    else if(document.body&&document.body.classList.contains('fl-grid-on'))leaveGridMode();
  });
  wrap('renderDash',function(){scheduleRender()});
  wrap('applyDashCfg',function(){decorateAddWidgetLink();scheduleRender()});
  wrap('openDashCfg',function(){ensureCfgSection();renderFloatCfg()});
  wrap('setCWType',function(t){if(t==='links'){openFloatLinkEditor('');}});
  var origAdd=window.addCustomWidget;
  if(typeof origAdd==='function'){
    window.addCustomWidget=function(){
      var t=null;try{t=_cwType}catch(e){}
      if(t!=='links')return origAdd.apply(this,arguments);
      var items=[];try{items=_cwLinkItems}catch(e){}
      items=(items||[]).filter(function(x){return x&&x.label&&(x.url||x.tab)});
      if(!items.length){banner('Add at least one button first.');return}
      var defs=readDefs(),pos=readPos(),cs=null,dash=$('v-dash');
      if(dash&&layer){cs=cellSize();}
      items.forEach(function(x){
        var url=x.url?normUrl(String(x.url)):'',tab=x.tab?String(x.tab):'';
        if(!url&&!tab)return;
        var o={id:nextId(),label:String(x.label)};
        if(url)o.url=url;else o.tab=tab;
        if(x.freq==='daily'||x.freq==='weekly')o.freq=x.freq;
        defs.push(o);
        if(dash&&cs){var g=gridFor(dash,cs.iw,cs.ih);var s=defaultPos(dash,g,[]);pos[o.id]={x:s.x,y:s.y,z:++zTop};}
      });
      saveDefs(defs);
      if(dash&&cs)writePos(pos);
      try{resetCWForm()}catch(e){}
      try{closeMo('dashCfgMo')}catch(e){}
      try{showV('dash')}catch(e){}
      scheduleRender();setTimeout(renderFloatLinks,0);
      setTimeout(function(){try{showWidgetPopup('Link buttons')}catch(e){banner('Link buttons added to Home.')}},250);
    };
  }
}
function boot(){
  if(booted)return;booted=true;
  ensureLayer();
  ensureGrid();
  ensureGridBar();
  ensureCfgSection();
  decorateAddWidgetLink();
  installHooks();
  if(layer){
    layer.addEventListener('pointerdown',onPointerDown);
    layer.addEventListener('click',onClick);
    layer.addEventListener('auxclick',onAuxClick);
  }
  var migrated=migrateLegacy();
  window.addEventListener('resize',scheduleRender);
  /* The Home page height changes after widgets mount, get hidden or collapse
     (Fit plan toggle, widget toggles, late renders). Re-fit the matrix overlay
     and re-snap buttons so rows never go stale and nothing sits below the page. */
  if(window.ResizeObserver){
    var rd=$('v-dash');
    if(rd)new ResizeObserver(function(entries){try{
      if(!rd.classList.contains('on'))return;
      if(!layer||!layer.children.length)return;
      var en=entries&&entries[0];if(!en)return;
      var bb=en.borderBoxSize&&en.borderBoxSize[0];
      var nw=Math.round(bb?bb.inlineSize:en.contentRect.width),nh=Math.round(bb?bb.blockSize:en.contentRect.height);
      if(nw<40)return;
      if(Math.abs(nw-flW)<=1&&Math.abs(nh-flH)<=1)return;
      flW=nw;flH=nh;flSizeAt=Date.now();flSizeDirty=false;scheduleRender();
    }catch(e){}}).observe(rd);
  }
  window.addEventListener('focus',function(){scheduleRender()});
  window.addEventListener('orientationchange',function(){setTimeout(function(){scheduleRender(true)},200)});
  window.addEventListener('storage',function(e){if(e.key&&/floatlink/i.test(e.key))scheduleRender()});
  window.addEventListener('load',function(){scheduleRender(true)},{once:true});
  document.addEventListener('keydown',function(e){
    if(e.key==='Escape'&&document.body.classList.contains('fl-grid-on')&&!document.querySelector('.ov.op'))setFloatPlacement(false);
  });
  if(migrated){try{applyDashCfg()}catch(e){}}
  scheduleRender();setTimeout(renderFloatCfg,80);
  setTimeout(function(){
    if(migrateLegacy()){try{applyDashCfg()}catch(e){}}
    scheduleRender();renderFloatCfg();
  },450);
}

window.openFloatLinkEditor=openFloatLinkEditor;
window.saveFloatLink=saveFloatLink;
window.deleteFloatLink=deleteFloatLink;
window.askDeleteFloatLink=askDeleteFloatLink;
window.renderFloatLinks=renderFloatLinks;
window.setFloatPlacement=setFloatPlacement;
window.m2028FloatLinks={read:readDefs,save:saveDefs,readPos:readPos,writePos:writePos,key:POS_KEY,dev:DEV,readLayout:readLayout,layoutKey:layoutKey,migrate:migrateLegacy,setPlacement:setFloatPlacement,gridOn:function(){return document.body.classList.contains('fl-grid-on')},grid:function(){var d=$('v-dash');if(!d)return null;var cs=cellSize();return gridFor(d,cs.iw,cs.ih)}};

if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot);else boot();
})();
