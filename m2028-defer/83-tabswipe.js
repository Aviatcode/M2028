
/* ============================================================================
   M2028 tab swipe engine 3.2
   ----------------------------------------------------------------------------
   Touch screen:
     • Two fingers, anywhere in the active app  -> always changes exactly one tab.
       Pointer/target/cursor checks never decide this. Works on Draw, over sheets,
       widgets, popups, edit mode, the wallpaper page and the install card.
     • One finger, normal pages                  -> follows the page and changes tab.
     • One finger, Draw page                     -> draws after the first tap; a
       two-finger swipe (or an edge swipe while drawing is on) always changes tab.
   Trackpad:
     • A horizontal two-finger swipe changes one tab at a time, again regardless
       of what is under the cursor.
   Visuals:
     • Only .vw.on is translated. body/html/wallpaper never move.
     • One gesture = at most one tab. Inertia/coasting is swallowed until quiet.
   ========================================================================== */
(function(){
'use strict';
var D=document,W=window,root=D.documentElement;
var VERSION='3.2.0';
if(W.M2028TabSwipe&&W.M2028TabSwipe.__engine===VERSION)return;

var EDGE_SYSTEM=18;              /* keep the OS back-swipe edge free on normal pages */
var EDGE_DRAW_MIN=18,EDGE_DRAW_MAX=48; /* one-finger edge swipe while Draw is drawing */
var TWO_THRESHOLD=36,ONE_THRESHOLD=44;
/* Trackpad. One wheel burst (events closer than WHEEL_IDLE) switches at most one tab. */
var WHEEL_START=12;              /* horizontal travel before we call it a swipe */
var WHEEL_COMMIT=34;             /* total travel that changes the tab */
var WHEEL_RATIO=1.7;             /* horizontal must beat vertical by this much */
var WHEEL_VERT=0.72;             /* later vertical drift that hands the gesture to the page */
var WHEEL_IDLE=140;              /* quiet time before an unfinished preview springs back */
var WHEEL_NEW=420;               /* even a same-direction stroke this late is a new gesture */
var WHEEL_LOCK=90;               /* ignore a second switch this soon after the first */
var WHEEL_REARM=18;              /* a reversed stroke needs at least this much */
var CLICK_BLOCK_MS=420;
var SWIPE_BUSY_MS=55;            /* a fresh gesture may start this soon after a commit */

var DEBUG=false;
try{DEBUG=localStorage.getItem('m2028_swipe_debug')==='1'}catch(e){}
function debug(msg){if(!DEBUG)return;try{console.log('[M2028 swipe] '+msg);if(W.__swipeDebug)W.__swipeDebug.push(Math.round(now())+' '+msg)}catch(e){}}
function now(){return (W.performance&&W.performance.now)?W.performance.now():Date.now()}
function reduced(){try{return !!(W.matchMedia&&W.matchMedia('(prefers-reduced-motion: reduce)').matches)}catch(e){return false}}
function width(){return Math.max(320,W.innerWidth||320)}
function viewEl(id){return D.getElementById('v-'+id)}
function currentView(){return D.querySelector('.vw.on')}
function currentId(){var v=currentView();return v&&v.id?v.id.slice(2):'dash'}
function isDrawOpen(){var v=viewEl('draw');return !!(v&&v.classList.contains('on'))}
function drawState(){try{return W.M2028Draw&&W.M2028Draw.state||null}catch(e){return null}}
function drawPresent(){var s=drawState();return !!(s&&s.present)}
function cancelDraw(){try{if(W.M2028Draw&&typeof W.M2028Draw.cancel==='function')W.M2028Draw.cancel()}catch(e){}}
function vibrate(){try{if(navigator.vibrate)navigator.vibrate(6)}catch(e){}}
/* Customizing pauses tab swipes: Customize modal open, or grid placement on Home.
   Closing the modal / leaving placement restores swiping immediately. */
function swipeLocked(){
  if(W.__m2028SwipeLock||W.__m2028ResizeLock)return true;
  try{
    if(D.querySelector('#dashCfgMo.op,#flEditMo.op,#dashWidgets.reorder-on'))return true;
    var b=D.body;
    if(b&&(b.classList.contains('fl-grid-on')||b.classList.contains('fl-dragging')||b.classList.contains('fl-edit')||b.classList.contains('cv-edit')||b.classList.contains('jn-edit')))return true;
  }catch(e){}
  return false;
}

function appActive(){
  if(D.hidden)return false;
  var a=D.getElementById('appShell');
  if(!a)return false;
  var cs=W.getComputedStyle(a);
  return cs.display!=='none'&&cs.visibility!=='hidden'&&cs.opacity!=='0';
}

function allViewIds(){
  var out=[],vs=D.querySelectorAll('.vw'),i,id;
  for(i=0;i<vs.length;i++){
    id=vs[i].id?vs[i].id.slice(2):'';
    if(id&&id!=='login'&&viewEl(id))out.push(id);
  }
  return out;
}

/* The visible tab order (the same order the user swiped the nav into). Hidden tabs are skipped,
   but Draw is just another visible tab and is always included when it is shown. */
function visibleIds(){
  var out=[],seen={},i,id,list=[],hidden={};
  try{if(typeof getNavHidden==='function')hidden=getNavHidden()||{}}catch(e){}
  try{if(typeof orderedNavTabs==='function')list=orderedNavTabs()||[]}catch(e){}
  for(i=0;i<list.length;i++){
    id=list[i]&&list[i].id;
    if(!id||seen[id]||hidden[id]||!viewEl(id))continue;
    if(id==='block'&&typeof isLaptopVersion==='function'&&!isLaptopVersion())continue;
    seen[id]=1;out.push(id);
  }
  if(out.length)return out;
  var all=allViewIds();
  for(i=0;i<all.length;i++)if(!seen[all[i]]){seen[all[i]]=1;out.push(all[i])}
  return out;
}

function targetId(dir){
  var ids=visibleIds(),cur=currentId(),i=ids.indexOf(cur);
  if(i>=0){
    var j=i+dir;
    return j>=0&&j<ids.length?ids[j]:null;
  }
  var all=allViewIds(),k=all.indexOf(cur);
  if(k<0)return dir>0?(ids[0]||null):(ids[ids.length-1]||null);
  for(var n=k+dir;n>=0&&n<all.length;n+=dir){
    if(ids.indexOf(all[n])>=0)return all[n];
  }
  return dir>0?(ids[0]||null):(ids[ids.length-1]||null);
}

function sideDockEdge(x){
  var p=root.getAttribute('data-navpos');
  if(p!=='left'&&p!=='right')return false;
  return p==='left'?x<=24:x>=W.innerWidth-24;
}

function inHorizontalScroller(el,dir){
  for(var n=el;n&&n.nodeType===1&&n!==D.body;n=n.parentElement){
    var cs=W.getComputedStyle(n),ox=cs.overflowX;
    if((ox==='auto'||ox==='scroll'||ox==='overlay')&&n.scrollWidth>n.clientWidth+8){
      if(n.clientWidth>=W.innerWidth*0.85&&n.clientHeight>=W.innerHeight*0.5)continue;
      if(dir===0)return true;
      var max=n.scrollWidth-n.clientWidth;
      if(dir<0?n.scrollLeft<max-1:n.scrollLeft>1)return true;
    }
  }
  return false;
}

/* Only a control that is actively being edited owns the gesture (text cursor /
   selection, a slider thumb, an opt-out area). Unfocused fields, selects and
   checkboxes let a swipe pass, so form-heavy pages such as Body follow the
   finger instead of swallowing swipes. */
function typingHere(el){
  var t=el&&el.closest?el.closest('input,textarea,[contenteditable="true"],[contenteditable=""]'):null;
  if(t&&t.tagName==='INPUT'){
    var ty=(t.getAttribute('type')||'text').toLowerCase();
    if(/^(checkbox|radio|button|submit|reset|image|file|color|range|hidden)$/.test(ty))t=null;
  }
  var f=D.activeElement;
  return !!(t&&f&&(f===t||t.contains(f)));
}
function formOwnsGesture(el){
  if(!el||el.nodeType!==1||!el.closest)return false;
  if(el.closest('textarea,[contenteditable="true"],[contenteditable=""],input[type="range"],[data-tab-swipe="off"],audio,video'))return true;
  return typingHere(el);
}

function drawArmCandidate(el,x){
  if(!isDrawOpen()||drawLocked)return false;
  if(!el||!el.closest||!el.closest('#dr-stage'))return false;
  if(el.closest('button,a,input,textarea,select,[contenteditable="true"],[contenteditable=""],.dr-top,.dr-props,.dr-side,.dr-bl,.dr-br,.dr-pbar,.dr-drop,[data-tab-swipe="off"]'))return false;
  var p=root.getAttribute('data-navpos');
  if((p==='left'&&x<=24)||(p==='right'&&x>=W.innerWidth-24))return false;
  return true;
}

/* A finger swipe may start anywhere except where a sideways gesture belongs to a control
   (text fields, a range thumb, a sideways scroller, an opt-out area) or where the OS owns the edge. */
function swipedControl(el,dx,sx){
  if(window.__m2028ResizeLock)return true;
  if(!el||el.nodeType!==1)return true;
  if(formOwnsGesture(el))return true;
  if(sideDockEdge(sx))return true;
  if(inHorizontalScroller(el,dx))return true;
  return false;
}
function twoFingerBlocked(el,dx,sx){
  if(isDrawOpen()&&drawLocked&&el&&el.closest&&el.closest('#dr-stage'))return true;
  return swipedControl(el,dx,sx);
}
function oneFingerBlocked(el,dx,sx){
  if(swipedControl(el,dx,sx))return true;
  if(isDrawOpen()){
    var inStage=!!(el.closest&&el.closest('#dr-stage'));
    if(inStage){
      if(!drawLocked)return false;                      /* unlocked: swipe freely even over notes/drawings */
      return true;                                      /* locked in Draw: let canvas own all gestures */
    }
    if(el.closest&&el.closest('.dr-top,.dr-props,.dr-side,.dr-bl,.dr-br,.dr-pbar,.dr-drop'))return true;
  }
  return false;
}

/* ------------------------------------------------------------------ */
/* visual: follow the finger on .vw.on only - never body or html       */
/* ------------------------------------------------------------------ */
var S={el:null,x:0,tx:0,raf:0,busyUntil:0,anim:null};
function busy(){return now()<S.busyUntil}
function cancelAnim(){if(S.anim){try{S.anim.cancel()}catch(e){}S.anim=null}}
function resetEl(el){
  if(!el)return;
  el.style.transition='';
  el.style.transform='';
  el.style.willChange='';
  el.style.animation='';
  try{el.style.removeProperty('transform')}catch(e){}
}
function killEntry(el){
  if(!el||!el.getAnimations)return;
  try{el.getAnimations().forEach(function(a){
    try{
      var target=a.effect&&a.effect.target;
      if(!target||target===el)a.cancel();
    }catch(e){}
  })}catch(e){}
}
function finishClass(){root.classList.remove('m2028-swiping')}
function clearVisual(){
  if(S.raf){cancelAnimationFrame(S.raf);S.raf=0}
  cancelAnim();
  if(S.el)resetEl(S.el);
  S.el=null;S.x=0;S.tx=0;
  finishClass();
}
function paint(){
  S.raf=0;
  if(!S.el)return;
  /* 1:1 finger tracking for zero-lag 90/120Hz swipe feel */
  S.x=S.tx;
  S.el.style.transform=S.x?'translate3d('+S.x.toFixed(2)+'px,0,0)':'';
}
function beginVisual(){
  var el=currentView();
  if(!el)return;
  if(isDrawOpen())cancelDraw();          /* a sideways tab gesture owns this touch, not the canvas */
  try{if(el.getAnimations)el.getAnimations().forEach(function(a){if(!(W.CSSAnimation&&a instanceof W.CSSAnimation))a.cancel()})}catch(e){}
  if(S.el&&S.el!==el)resetEl(S.el);
  cancelAnim();
  S.el=el;S.x=0;S.tx=0;
  el.style.transition='none';
  el.style.willChange='transform';
  root.classList.add('m2028-swiping');
}
function rubber(px,maxPull){
  var a=Math.abs(px);
  if(a<0.1)return 0;
  return (px<0?-1:1)*maxPull*(1-1/(a/(maxPull*1.9)+1));
}
function dragVisual(px,atEdge){
  if(!S.el)beginVisual();
  if(!S.el)return;
  var dir=px<0?1:-1;
  var has=atEdge?false:!!targetId(dir);
  if(has){
    var lim=width()*0.62;
    S.tx=Math.max(-lim,Math.min(lim,px));
  }else{
    var maxPull=Math.min(36,Math.max(18,width()*0.075));
    S.tx=rubber(px,maxPull);
  }
  if(!S.raf)S.raf=requestAnimationFrame(paint);
}
function springBack(){
  var el=S.el;
  if(!el){clearVisual();return}
  if(S.raf){cancelAnimationFrame(S.raf);S.raf=0}
  var from=S.x||S.tx;
  cancelAnim();
  S.el=null;S.x=0;S.tx=0;
  if(Math.abs(from)<0.5||reduced()||!el.animate){resetEl(el);finishClass();S.busyUntil=now()+100;return}
  S.busyUntil=now()+120;
  el.style.transition='none';
  el.style.willChange='transform';
  var dur=Math.min(280,Math.max(190,Math.round(170+Math.abs(from)*2.4)));
  var anim=el.animate(
    [{transform:'translate3d('+from.toFixed(2)+'px,0,0)'},{transform:'translate3d(0,0,0)'}],
    {duration:dur,easing:'cubic-bezier(.16,1,.3,1)'}
  );
  S.anim=anim;
  el.style.transform='';
  var done=function(){
    if(S.anim===anim)S.anim=null;
    resetEl(el);
    finishClass();
  };
  anim.onfinish=done;
  anim.oncancel=done;
}

function blockClickAt(x,y,sx,sy){
  var until=now()+CLICK_BLOCK_MS;
  var fn=function(ev){
    if(now()>until){D.removeEventListener('click',fn,true);return}
    var ex=ev.clientX||0,ey=ev.clientY||0;
    var nearEnd=Math.abs(ex-x)<=80&&Math.abs(ey-y)<=80;
    var nearStart=sx!=null&&Math.abs(ex-sx)<=80&&Math.abs(ey-sy)<=80;
    if(!nearEnd&&!nearStart)return;
    try{ev.preventDefault();ev.stopPropagation()}catch(e){}
    D.removeEventListener('click',fn,true);
  };
  D.addEventListener('click',fn,true);
  setTimeout(function(){try{D.removeEventListener('click',fn,true)}catch(e){}},CLICK_BLOCK_MS+80);
}

function dismissKeyboard(){
  try{
    var a=D.activeElement;
    if(a&&a.blur&&a.closest&&a.closest('input,textarea,[contenteditable="true"],[contenteditable=""]'))a.blur();
  }catch(e){}
}

function switchTo(id,dir){
  var old=S.el;
  if(S.raf){cancelAnimationFrame(S.raf);S.raf=0}
  cancelAnim();
  if(old)resetEl(old);
  S.el=null;S.x=0;S.tx=0;
  dismissKeyboard();
  W.__m2028SwipeSwitch=true;
  try{if(typeof W.showV==='function')W.showV(id)}catch(e){debug('showV failed: '+e)}
  finally{W.__m2028SwipeSwitch=false}
  var nv=currentView();
  try{W.scrollTo({top:0,left:0,behavior:'auto'})}catch(e){try{W.scrollTo(0,0)}catch(_){}}
  if(nv&&!reduced()&&nv.animate){
    killEntry(nv);
    var startX=(dir||1)*20;
    nv.style.willChange='transform';
    var anim=nv.animate(
      [{transform:'translate3d('+startX+'px,0,0)'},{transform:'translate3d(0,0,0)'}],
      {duration:110,easing:'cubic-bezier(.22,1,.36,1)'}
    );
    S.anim=anim;
    var done=function(){if(S.anim===anim)S.anim=null;nv.style.willChange='';if(!S.el&&!S.anim)finishClass()};
    anim.onfinish=done;anim.oncancel=done;
  }else{
    if(nv)try{nv.style.animation='none'}catch(e){}
    requestAnimationFrame(function(){if(!S.el&&!S.anim)finishClass()});
  }
}

function commit(dir){
  var nb=targetId(dir),el=S.el||currentView();
  if(!nb||!el){springBack();return false}
  if(isDrawOpen()&&nb!=='draw')cancelDraw();
  if(S.raf){cancelAnimationFrame(S.raf);S.raf=0}
  cancelAnim();
  root.classList.add('m2028-swiping');
  resetEl(el);
  S.el=null;S.x=0;S.tx=0;
  S.busyUntil=now()+SWIPE_BUSY_MS;
  switchTo(nb,dir);             /* crisp compositor handoff into next page at 90/120Hz */
  return true;
}

/* ------------------------------------------------------------------ */
/* Draw: unlocked by default so you can swipe freely over notes/art.  */
/* Double-tap (or top-right Lock button) locks into Draw interaction. */
/* ------------------------------------------------------------------ */
var drawLocked=false,lastDrawTapAt=0,lastDrawTapX=0,lastDrawTapY=0;
function syncDrawLockBtn(){
  try{if(typeof W.m2028SyncDrawLock==='function')W.m2028SyncDrawLock(drawLocked)}catch(e){}
  try{
    var r=D.getElementById('dr-root');
    if(r)r.classList.toggle('dr-swipe-locked',!!drawLocked);
  }catch(e){}
}
function drawToast(msg){
  var r=D.getElementById('dr-root');if(!r)return;
  var old=r.querySelector('.dr-swipe-toast');if(old)old.remove();
  var t=D.createElement('div');t.className='dr-toast dr-swipe-toast';t.style.zIndex='30';t.textContent=msg;r.appendChild(t);
  setTimeout(function(){if(t.parentNode)t.parentNode.removeChild(t)},3200);
}
function setDrawLocked(on,quiet){
  drawLocked=!!on;
  if(!drawLocked)cancelDraw();
  syncDrawLockBtn();
  if(!quiet){
    drawToast(drawLocked
      ?'Locked in Draw — tap top-right Unlock to swipe tabs'
      :'Unlocked — swipe freely over Draw · double-tap to draw');
  }
  return drawLocked;
}
function drawAnnounce(){
  setTimeout(function(){
    syncDrawLockBtn();
    if(isDrawOpen()&&!drawLocked)drawToast('Swipe freely to switch tabs · double-tap to draw · top-right Lock stays here');
  },360);
}
/* Every visit to Draw starts unlocked so you can always swipe freely past it. */
try{
  var _vwCache=null;
  var sv=W.showV;
  if(typeof sv==='function'&&!sv.__swipeArm){
    var armWrap=function(id){
      try{
        if(!_vwCache)_vwCache=D.querySelectorAll('.vw');
        for(var i=0;i<_vwCache.length;i++)if(_vwCache[i].style&&_vwCache[i].style.animation)_vwCache[i].style.animation='';
      }catch(e){}
      var r=sv.apply(this,arguments);
      try{drawLocked=false;lastDrawTapAt=0;syncDrawLockBtn();if(id==='draw')drawAnnounce()}catch(e){}
      return r;
    };
    armWrap.__swipeArm=1;
    for(var mk in sv)if(mk.indexOf('__')===0)try{armWrap[mk]=sv[mk]}catch(e){}
    W.showV=armWrap;
  }
}catch(e){}

/* While unlocked, block canvas drawing strokes on #dr-stage so swiping works cleanly over notes/drawings.
   Double-click on desktop locks into Draw immediately; double-tap on touch locks into Draw below. */
D.addEventListener('pointerdown',function(e){
  if(!appActive()||!isDrawOpen()||drawLocked)return;
  if(!drawArmCandidate(e.target,e.clientX))return;
  try{e.stopPropagation()}catch(_){}
},true);
D.addEventListener('dblclick',function(e){
  if(!appActive()||!isDrawOpen()||drawLocked)return;
  if(!drawArmCandidate(e.target,e.clientX))return;
  try{e.preventDefault();e.stopPropagation()}catch(_){}
  setDrawLocked(true);
},true);

/* ------------------------------------------------------------------ */
/* Touch gesture state                                                */
/* ------------------------------------------------------------------ */
var G={active:false,two:false,locked:false,horiz:false,fired:false,invalid:false,
       sx:0,sy:0,lx:0,ly:0,d0:1,t0:0,idA:null,idB:null,startTarget:null,drawArm:false};

function findTouch(list,id){
  if(!list)return null;
  for(var i=0;i<list.length;i++)if(list[i].identifier===id)return list[i];
  return null;
}
function resetGesture(){
  G.active=false;G.two=false;G.locked=false;G.horiz=false;G.fired=false;G.invalid=false;
  G.idA=null;G.idB=null;G.startTarget=null;G.drawArm=false;
}
function lockGesture(){
  G.locked=true;G.active=false;G.two=false;G.fired=true;
}

function startOne(t){
  if(busy()||G.locked)return;
  if(!t)return;
  if(t.clientX<EDGE_SYSTEM||t.clientX>W.innerWidth-EDGE_SYSTEM)return;
  G.active=true;G.two=false;G.horiz=false;G.fired=false;G.invalid=false;
  G.sx=t.clientX;G.sy=t.clientY;G.lx=t.clientX;G.ly=t.clientY;
  G.t0=now();G.idA=t.identifier;G.idB=null;
  G.startTarget=t.target;
  G.drawArm=drawArmCandidate(t.target,t.clientX);
}

function startTwo(e){
  if(busy()||G.locked)return;
  var a=e.touches[0],b=e.touches[1];
  if(!a||!b)return;
  if(G.horiz||S.el)clearVisual();
  G.active=true;G.two=true;G.horiz=false;G.fired=false;G.invalid=false;
  G.sx=(a.clientX+b.clientX)/2;G.sy=(a.clientY+b.clientY)/2;
  G.lx=G.sx;G.ly=G.sy;G.t0=now();
  G.d0=Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY)||1;
  G.idA=a.identifier;G.idB=b.identifier;
  G.startTarget=a.target;G.drawArm=false;
}

function pastThreshold(dx,dy,dt,two){
  var adx=Math.abs(dx),ady=Math.abs(dy);
  /* A tab swipe is a horizontal gesture. A diagonal two-finger scroll must never
     be mistaken for one, so the horizontal travel has to clearly dominate. */
  if(two){
    if(adx<=ady*1.5)return false;
    if(adx>=TWO_THRESHOLD)return true;
    return dt<=420&&adx>=28&&adx>ady*1.7;
  }
  if(adx<=ady*1.35)return false;
  var base=Math.max(ONE_THRESHOLD,Math.min(64,width()*0.12));
  if(adx>=base)return true;
  return dt<=400&&adx>=26&&adx>ady*1.5;
}

function maybeCommit(dx,dy,dt,x,y,startX,startY){
  var dir=dx<0?1:-1;
  if(!targetId(dir))return false;
  if(!pastThreshold(dx,dy,dt,G.two))return false;
  if(isDrawOpen())cancelDraw();
  vibrate();
  blockClickAt(x,y,startX,startY);
  commit(dir);
  return true;
}

function onTouchStart(e){
  if(!appActive()){G.locked=false;resetGesture();return}
  if(window.__m2028ResizeLock){G.locked=false;resetGesture();return}
  if(swipeLocked()){
    if(G.horiz&&!G.fired)springBack();
    G.locked=false;resetGesture();
    return;
  }
  if(e.touches.length>=2){
    if(e.touches.length>2){if(G.active){G.invalid=true;G.locked=true}return}
    if(G.locked)return;
    startTwo(e);
    return;
  }
  if(e.touches.length===1){
    if(G.locked||G.active)return;
    startOne(e.touches[0]);
  }
}

function handleTwo(e){
  if(e.touches.length!==2){G.invalid=true;if(G.horiz&&!G.fired)springBack();return}
  var a=findTouch(e.touches,G.idA),b=findTouch(e.touches,G.idB);
  if(!a||!b){G.invalid=true;if(G.horiz&&!G.fired)springBack();return}
  var cx=(a.clientX+b.clientX)/2,cy=(a.clientY+b.clientY)/2;
  var dx=cx-G.sx,dy=cy-G.sy,adx=Math.abs(dx),ady=Math.abs(dy);
  var dt=now()-G.t0,dist=Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY);
  var ratio=Math.abs(dist-G.d0)/G.d0;
  G.lx=cx;G.ly=cy;

  if(!G.horiz){
    if(adx<5&&ady<5)return;
    if(ady>=20&&ady>adx*1.1){G.invalid=true;return}               /* vertical pan / scroll */
    if(ratio>0.42&&adx<30){G.invalid=true;return}                 /* pinch zoom */
    if(adx>=8&&adx>ady*1.5){
      if(twoFingerBlocked(G.startTarget,dx,G.sx)){G.invalid=true;return}
      G.horiz=true;beginVisual();
    }else return;
  }
  if(G.invalid||!G.horiz)return;
  /* If the fingers drift clearly vertical after a horizontal start, it is a
     diagonal scroll, not a tab swipe. Hand the rest of the gesture to the page. */
  if(ady>=26&&ady>adx*0.7){G.invalid=true;springBack();return}
  if(e.cancelable)e.preventDefault();
  try{e.stopPropagation()}catch(_){}
  if(G.fired)return;
  var has2=!!targetId(dx<0?1:-1);
  dragVisual(has2?dx*0.82:dx,!has2);
  if(maybeCommit(dx,dy,dt,cx,cy,G.sx,G.sy)){
    G.fired=true;G.locked=true;
  }
}

function handleOne(e){
  if(e.touches.length!==1){G.invalid=true;if(G.horiz)springBack();return}
  var t=e.touches[0];
  if(!t||t.identifier!==G.idA){G.invalid=true;return}
  var dx=t.clientX-G.sx,dy=t.clientY-G.sy,adx=Math.abs(dx),ady=Math.abs(dy);
  G.lx=t.clientX;G.ly=t.clientY;
  if(!G.horiz){
    if(adx<7&&ady<7)return;
    if(ady>=18&&ady>adx*1.15){G.invalid=true;return}               /* vertical scroll */
    if(oneFingerBlocked(G.startTarget,dx,G.sx)){G.invalid=true;return}
    if(adx>=9&&adx>ady*1.35){G.horiz=true;beginVisual()}
    else return;
  }
  if(G.invalid||!G.horiz)return;
  if(ady>=26&&ady>adx*0.75){G.invalid=true;springBack();return}
  if(e.cancelable)e.preventDefault();
  try{e.stopPropagation()}catch(_){}
  if(G.fired)return;
  var has1=!!targetId(dx<0?1:-1);
  dragVisual(has1?dx*0.85:dx,!has1);
  if(maybeCommit(dx,dy,now()-G.t0,t.clientX,t.clientY,G.sx,G.sy)){
    G.fired=true;G.locked=true;   /* switch at the threshold, not after the finger is lifted */
  }
}

function onTouchMove(e){
  if(swipeLocked()){
    if(G.horiz&&!G.fired)springBack();
    resetGesture();
    return;
  }
  if(!G.active||G.invalid)return;
  if(G.two)handleTwo(e);else handleOne(e);
}

function onTouchEnd(e){
  var touches=e.touches?e.touches.length:0;
  if(G.two){
    if(!G.fired&&G.horiz&&!G.invalid){
      var dx=G.lx-G.sx,dy=G.ly-G.sy,dt=now()-G.t0;
      if(maybeCommit(dx,dy,dt,G.lx,G.ly,G.sx,G.sy)){G.fired=true}
      else springBack();
    }else if(!G.horiz&&!G.fired){
      springBack();
    }
    lockGesture();
  }else if(G.active){
    if(G.horiz&&!G.fired&&!G.invalid){
      var dx1=G.lx-G.sx,dy1=G.ly-G.sy,dt1=now()-G.t0;
      if(!maybeCommit(dx1,dy1,dt1,G.lx,G.ly,G.sx,G.sy))springBack();
    }else if(G.horiz){
      if(!G.fired)springBack();
    }else if(!G.invalid&&G.drawArm){
      var moved=Math.hypot(G.lx-G.sx,G.ly-G.sy);
      var tNow=now();
      if(moved<14&&tNow-G.t0<450){
        if(lastDrawTapAt&&(tNow-lastDrawTapAt<=340)&&Math.hypot(G.lx-lastDrawTapX,G.ly-lastDrawTapY)<=30){
          lastDrawTapAt=0;
          setDrawLocked(true);
          blockClickAt(G.lx,G.ly,G.sx,G.sy);
        }else{
          lastDrawTapAt=tNow;lastDrawTapX=G.lx;lastDrawTapY=G.ly;
        }
      }
    }
    lockGesture();
  }
  if(touches===0){
    resetGesture();
    if(!S.el)finishClass();
  }
}

function onTouchCancel(e){
  if(G.horiz&&!G.fired)springBack();
  lockGesture();
  if(!e.touches||!e.touches.length)resetGesture();
}

D.addEventListener('touchstart',onTouchStart,{capture:true,passive:true});
D.addEventListener('touchmove',onTouchMove,{capture:true,passive:false});
D.addEventListener('touchend',onTouchEnd,{capture:true,passive:true});
D.addEventListener('touchcancel',onTouchCancel,{capture:true,passive:true});

/* ------------------------------------------------------------------ */
/* Trackpad: horizontal two-finger swipe. Cursor position is ignored.  */
/* One physical swipe changes at most one tab. The rest of its burst,  */
/* including momentum, is swallowed until a new stroke is detected.    */
/* ------------------------------------------------------------------ */
function sign(){try{return localStorage.getItem('m2028_swdir')==='-1'?-1:1}catch(e){return 1}}
/* Horizontal scrolling inside a real scroller (calendar strips, code panes,
   carousels) keeps its native behaviour until it reaches the edge. */
function wheelScrollerRoom(el,dx){
  for(var n=el;n&&n.nodeType===1&&n!==D.body;n=n.parentElement){
    var cs=W.getComputedStyle(n),ox=cs.overflowX;
    if((ox==='auto'||ox==='scroll'||ox==='overlay')&&n.scrollWidth>n.clientWidth+8){
      if(n.clientWidth>=W.innerWidth*0.85&&n.clientHeight>=W.innerHeight*0.5)continue;
      var max=n.scrollWidth-n.clientWidth;
      if(dx>0?n.scrollLeft<max-1:n.scrollLeft>1)return true;
    }
  }
  return false;
}
function wheelBlocked(el,dx){
  if(!el||el.nodeType!==1)return false;
  if(isDrawOpen()&&drawLocked&&el.closest&&el.closest('#dr-stage'))return true;
  if(formOwnsGesture(el))return true;
  return wheelScrollerRoom(el,dx);
}
var Wg={phase:'idle',accX:0,accY:0,dir:0,timer:0,lastAt:0,lastSign:0,tail:0,
        locked:false,commitAt:0,startTarget:null};
function stopWheelTimer(){if(Wg.timer){clearTimeout(Wg.timer);Wg.timer=0}}
function wheelRest(){
  Wg.phase='idle';Wg.accX=0;Wg.accY=0;Wg.dir=0;Wg.locked=false;Wg.startTarget=null;
  Wg.lastAt=0;Wg.lastSign=0;Wg.tail=0;
}
function wheelSettle(){
  stopWheelTimer();
  if(Wg.phase==='horizontal'&&S.el)springBack();
  /* Do not clear `locked` here: a busy main thread can delay this timer past
     the next event of the same physical swipe. The next event expires the
     guard itself, using its own timestamp gap. */
  Wg.phase='idle';Wg.accX=0;Wg.accY=0;Wg.dir=0;Wg.startTarget=null;
}
function wheelArm(){stopWheelTimer();Wg.timer=setTimeout(wheelSettle,WHEEL_IDLE)}
function onWheel(e){
  if(e.ctrlKey||e.metaKey||e.altKey||e.shiftKey)return;   /* Shift+wheel still belongs to the page / Draw */
  if(!appActive())return;
  if(window.__m2028ResizeLock)return;
  if(swipeLocked()){
    if(Wg.phase!=='idle'||Wg.locked){stopWheelTimer();wheelRest();}
    if(S.el)springBack();
    return;
  }
  var dx=e.deltaX,dy=e.deltaY;
  if(e.deltaMode===1){dx*=18;dy*=18}else if(e.deltaMode===2){dx*=W.innerWidth;dy*=W.innerHeight}
  if(!dx&&!dy)return;
  var t=now(),et=e.timeStamp;
  if(typeof et!=='number'||!isFinite(et)||et<=0||Math.abs(et-t)>60000)et=t;
  var adx=Math.abs(dx),ady=Math.abs(dy);
  var gap=Wg.lastAt?et-Wg.lastAt:1e9;

  if(Wg.locked){
    /* Momentum after a switch keeps the same direction and decays. A new
       stroke is either a reversal, a clear rise above the decaying tail, or a
       genuinely long pause. A short pause alone is not enough: a busy main
       thread can stretch the gap between two events of one physical stroke. */
    var canFlip=et-Wg.commitAt>=45;
    var canRearm=et-Wg.commitAt>=WHEEL_LOCK;
    var reversal=adx>=WHEEL_REARM&&Wg.lastSign&&((dx>0)!==(Wg.lastSign>0));
    var jump=adx>=Math.max(22,Wg.tail*1.35);
    var far=gap>=WHEEL_NEW;
    if((reversal&&canFlip)||(canRearm&&(jump||far))){
      var oldTail=Wg.tail;
      wheelRest();
      debug('new burst '+(reversal?'reversal':jump?'jump':'gap')+' dx='+Math.round(dx)+' tail='+Math.round(oldTail)+' gap='+Math.round(gap));
    }else{
      Wg.lastAt=et;Wg.tail=adx;if(dx)Wg.lastSign=dx>0?1:-1;
      /* Still let a real scroller, input or opt-out area keep its native
         sideways behaviour during the short post-switch guard. */
      if(adx>ady&&!wheelBlocked(e.target,dx)&&e.cancelable)e.preventDefault();
      wheelArm();
      return;
    }
  }

  if(Wg.phase==='idle'){
    Wg.phase='deciding';Wg.accX=0;Wg.accY=0;Wg.dir=0;
    Wg.startTarget=e.target;
  }
  Wg.accX+=dx*sign();
  Wg.accY+=dy;
  Wg.lastAt=et;Wg.tail=adx;if(dx)Wg.lastSign=dx>0?1:-1;
  wheelArm();

  if(Wg.phase==='ignored')return;

  var ax=Math.abs(Wg.accX),ay=Math.abs(Wg.accY);
  if(Wg.phase==='deciding'){
    if(ay>=10&&ay>ax*0.9){Wg.phase='ignored';debug('ignore vertical');return}
    if(!(ax>=WHEEL_START&&ax>=ay*WHEEL_RATIO))return;
    if(wheelBlocked(Wg.startTarget,dx)){Wg.phase='ignored';debug('ignore blocked');return}
    Wg.phase='horizontal';
    beginVisual();
  }
  if(Wg.phase!=='horizontal')return;
  /* A sideways gesture that turns into a vertical scroll is the page's. */
  if(ay>=14&&ay>ax*WHEEL_VERT){
    Wg.phase='ignored';
    if(S.el)springBack();
    debug('ignore drift');
    return;
  }
  if(e.cancelable)e.preventDefault();
  try{e.stopPropagation()}catch(_){}
  Wg.dir=Wg.accX>0?1:-1;
  var has=!!targetId(Wg.dir);
  if(!has){
    if(Math.abs(Wg.accX)>180)Wg.accX=(Wg.accX>0?1:-1)*180;
    dragVisual(-Wg.accX,true);
  }else{
    dragVisual(-Wg.accX*0.55,false);
  }
  if(has&&!busy()&&ax>=WHEEL_COMMIT){
    Wg.locked=true;Wg.commitAt=et;
    Wg.phase='idle';Wg.accX=0;Wg.accY=0;
    stopWheelTimer();wheelArm();
    vibrate();
    if(isDrawOpen())cancelDraw();
    debug('commit dir='+Wg.dir);
    commit(Wg.dir);
  }
}
D.addEventListener('wheel',onWheel,{capture:true,passive:false});

/* ------------------------------------------------------------------ */
/* Public handle (debug + manual QA)                                  */
/* ------------------------------------------------------------------ */
W.M2028TabSwipe={
  __engine:VERSION,
  version:VERSION,
  armed:function(){return drawLocked},
  isDrawLocked:function(){return drawLocked},
  setDrawLocked:function(on,quiet){return setDrawLocked(on,quiet)},
  toggleDrawLock:function(){return setDrawLocked(!drawLocked)},
  locked:function(){return swipeLocked()},
  debug:function(on){
    DEBUG=!!on;
    try{localStorage.setItem('m2028_swipe_debug',on?'1':'0')}catch(e){}
    return DEBUG;
  },
  state:function(){
    return {
      busy:busy(),busyIn:Math.max(0,Math.round(S.busyUntil-now())),
      resizeLock:!!window.__m2028ResizeLock,locked:swipeLocked(),
      el:S.el&&S.el.id,x:Math.round(S.x),tx:Math.round(S.tx),anim:!!S.anim,
      wheel:{phase:Wg.phase,locked:Wg.locked,acc:Math.round(Wg.accX),accY:Math.round(Wg.accY),
             dir:Wg.dir,tail:Math.round(Wg.tail)}
    };
  },
  next:function(){return commit(1)},
  prev:function(){return commit(-1)}
};
})();
