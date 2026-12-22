
(function(){
  var VIEWS={
    pomo:'.pomo-timer,.pom-study,.ssr,#pomSubCard,.pom-logc',
    upsc:'#upscTierInfo,#upscCustomBooks>div,#upscSubs>div',
    ai:'#aiList>.ci,#v-ai>.card',
    sched:'#schedPanel-timetable,#schedPanel-calendar',
    road:'#roadInfo,#roadEl>.card',
    /* body is owned by the canvas layout engine (m_freeLayout); legacy flBox/flOrder must never reshape its cards */
    period:'.g2>div>.wc'
  };
  var GAP=16;
  function store(){try{return JSON.parse(localStorage.getItem('m_flBox'))||{}}catch(e){return {}}}
  function save(o){try{localStorage.setItem('m_flBox',JSON.stringify(o))}catch(e){}}
  function titleOf(el){
    var t=el.querySelector('.cna,.ct,.tag,.ph-t,.pom-k,.cal-m,.mot');
    var x=(t?t.textContent:el.className).replace(/\s+/g,' ').trim().slice(0,32);return x||'x';
  }
  function scan(name){
    var v=document.getElementById('v-'+name);if(!v)return;
    var seen={},st=store()[name]||{};
    v.querySelectorAll(VIEWS[name]).forEach(function(el){
      var k=el.id||titleOf(el);seen[k]=(seen[k]||0)+1;if(seen[k]>1)k+='#'+seen[k];
      el.dataset.flk=k;
      if(!el.classList.contains('fl-panel')){
        el.classList.add('fl-panel');
        var w=document.createElement('div');w.className='flr-wrap';
        var h=document.createElement('span');h.className='flr';h.title='Drag to resize · double-click to reset';
        h.addEventListener('pointerdown',function(e){down(e,name)});
        h.addEventListener('dblclick',function(e){reset(e,name)});
        var g=document.createElement('span');g.className='fld';g.textContent='⠿';g.title='Drag to move anywhere';
        g.addEventListener('pointerdown',function(e){dragDown(e,name)});
        w.appendChild(g);w.appendChild(h);el.insertBefore(w,el.firstChild);
      }
      paint(el,st[k]);
    });
    applyOrder(name);
  }
  function paint(el,b){
    var cw0=(b&&b.w)?((el.parentElement&&el.parentElement.clientWidth)||window.innerWidth||1):0;
    var sig=(b?JSON.stringify(b):'')+'|'+cw0;
    if(el.__flSig===sig)return;
    el.__flSig=sig;
    el.classList.remove('has-w','fl-sized');el.style.removeProperty('--ww');el.style.height='';
    if(!b)return;
    var L=window.M2028WidgetLimits;
    if(b.w){
      var cw=cw0||window.innerWidth||1,want=b.w*(cw+GAP)-GAP;
      var w=L?L.width(el,'panel',want,cw):want,f=Math.min(1,Math.max(0,(w+GAP)/(cw+GAP)));
      el.style.setProperty('--ww','calc('+f+' * (100% + '+GAP+'px) - '+GAP+'px)');el.classList.add('has-w')
    }
    if(b.h){var h=L?L.height(el,'panel',b.h):b.h;el.style.height=h+'px';el.classList.add('fl-sized')}
  }
  function scanAll(){Object.keys(VIEWS).forEach(scan)}
  function ostore(){try{return JSON.parse(localStorage.getItem('m_flOrder'))||{}}catch(e){return {}}}
  function osave(o){try{localStorage.setItem('m_flOrder',JSON.stringify(o))}catch(e){}}
  function panelsOf(name){var v=document.getElementById('v-'+name);return v?Array.prototype.slice.call(v.querySelectorAll('.fl-panel')):[]}
  function applyOrder(name){
    var list=ostore()[name];
    panelsOf(name).forEach(function(el,i){
      if(!list){el.style.order='';return}
      var ix=list.indexOf(el.dataset.flk);
      el.style.order=ix>=0?(10+ix):(10000+i);
    });
  }
  function sortedPanels(name){
    var ps=panelsOf(name).filter(function(x){return x.offsetParent!==null});
    return ps.map(function(el,i){return {el:el,o:parseInt(getComputedStyle(el).order)||0,i:i}})
      .sort(function(a,b){return a.o-b.o||a.i-b.i}).map(function(x){return x.el});
  }
  var D=null;
  function dragDown(e,name){
    if(!document.body.classList.contains('fl-edit'))return;
    var el=e.currentTarget.closest('.fl-panel');if(!el)return;
    e.preventDefault();e.stopPropagation();
    D={el:el,name:name,ev:null,raf:0,last:null};
    el.classList.add('fl-dragging');document.body.style.userSelect='none';
    try{e.currentTarget.setPointerCapture(e.pointerId)}catch(_){}
    document.addEventListener('pointermove',dmv);
    document.addEventListener('pointerup',dup,{once:true});
    document.addEventListener('pointercancel',dup,{once:true});
  }
  function dmv(e){if(!D)return;D.ev=e;if(!D.raf)D.raf=requestAnimationFrame(dframe)}
  function dframe(){
    if(!D)return;D.raf=0;var e=D.ev;if(!e)return;
    var seq=sortedPanels(D.name),others=seq.filter(function(x){return x!==D.el});
    if(!others.length)return;
    var x=e.clientX,y=e.clientY,best=null,bd=1/0,br=null;
    others.forEach(function(o){
      var r=o.getBoundingClientRect();
      var dx=Math.max(r.left-x,0,x-r.right),dy=Math.max(r.top-y,0,y-r.bottom),d=dx*dx+dy*dy;
      if(d<bd){bd=d;best=o;br=r}
    });
    var after=(br.width>br.height*1.8)?(y>br.top+br.height/2):(x>br.left+br.width/2);
    var arr=others.slice(),ti=arr.indexOf(best)+(after?1:0);
    arr.splice(ti,0,D.el);
    var key=arr.map(function(z){return z.dataset.flk}).join('|');
    if(key===D.last)return;D.last=key;
    var before=new Map();seq.forEach(function(z){before.set(z,z.getBoundingClientRect())});
    arr.forEach(function(z,i){z.style.order=10+i});
    arr.forEach(function(z){
      if(z===D.el)return;var a=before.get(z),b=z.getBoundingClientRect(),dx=a.left-b.left,dy=a.top-b.top;
      if((dx||dy)&&z.animate)z.animate([{transform:'translate('+dx+'px,'+dy+'px)'},{transform:'none'}],{duration:240,easing:'cubic-bezier(.16,1,.3,1)'});
    });
  }
  function dup(){
    document.removeEventListener('pointermove',dmv);document.body.style.userSelect='';
    if(!D)return;if(D.raf){cancelAnimationFrame(D.raf);dframe()}
    D.el.classList.remove('fl-dragging');
    var keys=sortedPanels(D.name).map(function(z){return z.dataset.flk});
    var o=ostore();o[D.name]=keys;osave(o);applyOrder(D.name);D=null;
  }

  /* ----- keep panels tagged after tabs re-render themselves ----- */
  var pend=0,pendAll=false,pendNames={};
  function later(name){
    if(name===undefined||name===null||name==='*')pendAll=true;
    else if(VIEWS[name])pendNames[name]=1;
    else if(!pendAll&&!Object.keys(pendNames).length)return;
    if(pend)return;
    pend=requestAnimationFrame(function(){
      pend=0;var all=pendAll,names=pendNames;pendAll=false;pendNames={};
      if(all){scanAll();return}
      Object.keys(names).forEach(scan);
    });
  }
  function watch(){
    Object.keys(VIEWS).forEach(function(n){
      var v=document.getElementById('v-'+n);if(!v)return;
      new MutationObserver(function(){later(n)}).observe(v,{childList:true,subtree:true});
    });
    scanAll();
  }

  /* ----- edit mode ----- */
  function setEdit(on){
    document.body.classList.toggle('fl-edit',on);
    var b=document.getElementById('reorderBtn');
    if(b){b.textContent=on?'✓ Done':'🎨 Customize';b.classList.toggle('b-ai',on);b.classList.toggle('b-gh',!on)}
    if(on)banner('Drag ⠿ (top-left) to move a card anywhere, ⤡ (top-right) to resize');
  }
  var _roc=window.reorderOrCustomize;
  window.reorderOrCustomize=function(){
    var d=document.getElementById('v-dash');
    if(d&&d.classList.contains('on'))return _roc.apply(this,arguments);
    if(document.getElementById('v-wall').classList.contains('on'))return;
    setEdit(!document.body.classList.contains('fl-edit'));
  };
  function keepBtn(v){
    var b=document.getElementById('reorderBtn');if(!b)return;
    if(v==='wall')b.style.setProperty('display','none','important');
    else if(v==='dash')b.style.removeProperty('display');
    else b.style.removeProperty('display');
  }
  var _sv=window.showV;
  window.showV=function(v){
    var r=_sv.apply(this,arguments);
    if((v==='dash'||v==='wall')&&document.body.classList.contains('fl-edit'))setEdit(false);
    keepBtn(v);later(v);return r;
  };
  setTimeout(function(){var on=document.querySelector('.vw.on');if(on)keepBtn(on.id.replace('v-',''))},300);

  /* ----- resize with edge detection ----- */
  var R=null,tip=null,gv=null,gh=null;
  function ui(){
    if(!tip){tip=document.createElement('div');tip.className='resize-tip';document.body.appendChild(tip)}
    if(!gv){gv=document.getElementById('snapGuideV');gh=document.getElementById('snapGuideH')}
    if(!gv){gv=document.createElement('div');gv.id='snapGuideV';gh=document.createElement('div');gh.id='snapGuideH';document.body.appendChild(gv);document.body.appendChild(gh)}
  }
  function down(e,name){
    if(!document.body.classList.contains('fl-edit'))return;
    var el=e.currentTarget.closest('.fl-panel'),v=document.getElementById('v-'+name);if(!el||!v)return;
    e.preventDefault();e.stopPropagation();ui();
    var r=el.getBoundingClientRect();
    R={el:el,v:v,name:name,x:e.clientX,y:e.clientY,w:r.width,h:r.height,cw:v.clientWidth||1,ev:null,raf:0};
    window.__m2028ResizeLock=!0;
    el.classList.add('resizing');document.body.style.userSelect='none';
    tip.style.left=e.clientX+'px';tip.style.top=e.clientY+'px';tip.classList.add('on');
    try{e.currentTarget.setPointerCapture(e.pointerId)}catch(_){}
    document.addEventListener('pointermove',mv);
    document.addEventListener('pointerup',up,{once:true});
    document.addEventListener('pointercancel',up,{once:true});
  }
  function mv(e){if(!R)return;R.ev=e;if(!R.raf)R.raf=requestAnimationFrame(frame)}
  function frame(){
    if(!R)return;R.raf=0;var e=R.ev;if(!e)return;
    var wr=R.v.getBoundingClientRect(),er=R.el.getBoundingClientRect(),T=10;
    var lim=M2028WidgetLimits.get(R.el,'panel'),minW=Math.min(lim.minW,R.cw),maxW=Math.min(lim.maxW,R.cw);
    var w=Math.max(minW,Math.min(maxW,R.w+(e.clientX-R.x)));
    var h=Math.max(lim.minH,Math.min(lim.maxH,R.h+(e.clientY-R.y)));
    var left=er.left,top=er.top,sx=null,sy=null;
    var xs=[wr.right,wr.left+R.cw/2],ys=[];
    R.v.querySelectorAll('.fl-panel').forEach(function(o){
      if(o===R.el||o.offsetParent===null)return;var r=o.getBoundingClientRect();xs.push(r.right,r.left);ys.push(r.bottom);
    });
    var best=T+1;xs.forEach(function(x){var d=Math.abs(left+w-x);if(d<best){best=d;sx=x}});
    if(sx!==null&&best<=T)w=sx-left;else sx=null;
    if(left+w>wr.right)w=wr.right-left;
    best=T+1;ys.forEach(function(y){var d=Math.abs(top+h-y);if(d<best){best=d;sy=y}});
    if(sy!==null&&best<=T)h=sy-top;else sy=null;
    w=Math.max(minW,Math.min(maxW,w));
    h=Math.max(lim.minH,Math.min(lim.maxH,h));
    R.el.style.height=h+'px';R.el.classList.add('fl-sized');
    R.el.style.setProperty('--ww',Math.round(w)+'px');R.el.classList.add('has-w');
    gv.style.left=(sx===null?-9:sx)+'px';gv.classList.toggle('on',sx!==null);
    gh.style.top=(sy===null?-9:sy)+'px';gh.classList.toggle('on',sy!==null);
    R.lw=w;R.lh=h;
    tip.style.left=e.clientX+'px';tip.style.top=e.clientY+'px';tip.innerHTML=Math.round(w)+' × '+Math.round(h);
  }
  function up(){
    document.removeEventListener('pointermove',mv);document.body.style.userSelect='';
    if(tip)tip.classList.remove('on');if(gv){gv.classList.remove('on');gh.classList.remove('on')}
    window.__m2028ResizeLock=!1;
    if(!R)return;if(R.raf){cancelAnimationFrame(R.raf);frame();if(gv){gv.classList.remove('on');gh.classList.remove('on')}}
    R.el.classList.remove('resizing');
    var all=store();all[R.name]=all[R.name]||{};
    var k=R.el.dataset.flk,b=all[R.name][k]||{},L=M2028WidgetLimits;
    if(R.lh)b.h=Math.round(L.height(R.el,'panel',R.lh));
    if(R.lw){var wpx=L.width(R.el,'panel',R.lw,R.cw);b.w=Math.min(1,+((wpx+GAP)/(R.cw+GAP)).toFixed(5));R.el.style.setProperty('--ww','calc('+b.w+' * (100% + '+GAP+'px) - '+GAP+'px)')}
    all[R.name][k]=b;save(all);R=null;
  }
  function reset(e,name){
    e.preventDefault();e.stopPropagation();
    var el=e.currentTarget.closest('.fl-panel');if(!el)return;
    var all=store();if(all[name])delete all[name][el.dataset.flk];save(all);paint(el,null);banner('Reset to default size');
  }
  if(document.readyState!=='loading')watch();else document.addEventListener('DOMContentLoaded',watch);
  setTimeout(scanAll,600);
})();
