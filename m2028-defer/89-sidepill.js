
(function(){
  'use strict';
  var root=document.documentElement,pill,edge,handle,hIc,scrim,nav,timer=null,open=false,swipedAt=0;
  var IDLE_MS=4500,MOUSE_MS=450,ZONE=36,TRIG=26;
  function side(){var p=root.getAttribute('data-navpos');return(p==='left'||p==='right')?p:'';}
  function isSide(){return !!side();}
  function later(ms){clearTimeout(timer);timer=setTimeout(function(){setOpen(false);},ms);}
  function stop(){clearTimeout(timer);}
  function centerActive(){
    var a=pill&&pill.querySelector('.nb.on');
    if(!nav||!a)return;
    var b=nav.getBoundingClientRect(),r=a.getBoundingClientRect();
    nav.scrollTop+=(r.top-b.top)-(nav.clientHeight-a.offsetHeight)/2;
  }
  /* the dock always shows the page you are on */
  function syncDock(){
    if(!hIc||!pill)return;
    var a=pill.querySelector('.nb.on .ic'),h=a?a.innerHTML:'\u2630';
    if(hIc.getAttribute('data-h')!==h){hIc.innerHTML=h;hIc.setAttribute('data-h',h);}
  }
  function setOpen(v){
    if(v&&!isSide())v=false;
    if(open===v)return;
    open=v;
    root.classList.toggle('m2028-side-open',v);
    if(handle)handle.setAttribute('aria-expanded',v?'true':'false');
    if(v){syncDock();centerActive();later(IDLE_MS);}else stop();
  }
  function blocked(){
    var b=document.body;
    return !!(document.querySelector('.ov.op')||(b&&(b.classList.contains('jn-edit')||b.classList.contains('cv-edit')))||document.querySelector('#v-draw.on'));
  }
  function build(){
    pill=document.getElementById('sdbarWrap');if(!pill)return false;
    nav=document.getElementById('sdbarNav');
    edge=document.createElement('div');edge.id='sdEdge';edge.setAttribute('aria-hidden','true');document.body.appendChild(edge);
    scrim=document.createElement('div');scrim.id='sdScrim';scrim.setAttribute('aria-hidden','true');document.body.appendChild(scrim);
    handle=document.createElement('button');handle.id='sdHandle';handle.type='button';
    handle.setAttribute('aria-label','Open tabs');handle.setAttribute('aria-expanded','false');
    hIc=document.createElement('span');hIc.className='sdh-ic';handle.appendChild(hIc);
    document.body.appendChild(handle);
    return true;
  }
  function init(){
    if(!build())return;
    syncDock();
    if(nav)new MutationObserver(syncDock).observe(nav,{subtree:true,childList:true,attributes:true,attributeFilter:['class']});

    /* desktop: pointer at the edge (or on the dock) opens it, leaving closes it */
    function mouseish(e){return e.pointerType==='mouse'||e.pointerType==='pen';}
    edge.addEventListener('pointerenter',function(e){if(mouseish(e)){stop();setOpen(true);}});
    edge.addEventListener('pointerleave',function(e){if(open&&mouseish(e))later(MOUSE_MS);});
    handle.addEventListener('pointerenter',function(e){if(mouseish(e)){stop();setOpen(true);}});
    pill.addEventListener('pointerenter',function(e){if(mouseish(e))stop();});
    pill.addEventListener('pointerleave',function(e){if(open&&mouseish(e))later(MOUSE_MS);});

    /* tap the dock */
    handle.addEventListener('click',function(){
      if(Date.now()-swipedAt<450)return;          /* the swipe already opened it */
      setOpen(!open);
    });

    /* keep it open while you are using it, close it a moment after you pick a tab */
    pill.addEventListener('pointerdown',function(e){if(open&&!mouseish(e))later(IDLE_MS);});
    pill.addEventListener('scroll',function(){if(open)later(IDLE_MS);},true);
    pill.addEventListener('click',function(e){if(e.target.closest&&e.target.closest('.nb')){stop();setTimeout(function(){setOpen(false);},140);}});
    pill.addEventListener('focusin',function(){stop();setOpen(true);});
    pill.addEventListener('focusout',function(){if(open)later(700);});

    /* tap outside closes (the scrim takes the tap so nothing underneath is pressed) */
    scrim.addEventListener('pointerdown',function(e){e.preventDefault();setOpen(false);});
    document.addEventListener('pointerdown',function(e){
      if(!open)return;
      if(e.target.closest&&(e.target.closest('#sdbarWrap')||e.target.closest('#sdHandle')||e.target.closest('#sdScrim')))return;
      setOpen(false);
    },true);
    document.addEventListener('keydown',function(e){if(e.key==='Escape'&&open)setOpen(false);});

    /* swipe in from the chosen edge, anywhere along it, to open the tabs */
    var tr=null;
    document.addEventListener('touchstart',function(e){
      tr=null;
      if(!isSide()||open||blocked()||!e.touches||e.touches.length!==1)return;
      var t=e.touches[0],s=side(),w=window.innerWidth;
      if(!(s==='left'?t.clientX<=ZONE:t.clientX>=w-ZONE))return;
      var g=e.target;
      if(g&&g.closest&&g.closest('input[type=range],textarea,[contenteditable="true"]'))return;
      tr={x:t.clientX,y:t.clientY,s:s};
    },{passive:true});
    document.addEventListener('touchmove',function(e){
      if(!tr||!e.touches||!e.touches.length)return;
      var t=e.touches[0],dx=t.clientX-tr.x,dy=t.clientY-tr.y,inward=tr.s==='left'?dx:-dx;
      if(Math.abs(dy)>14&&Math.abs(dy)>Math.abs(dx)){tr=null;return;}   /* that was a scroll */
      if(inward>=TRIG){tr=null;swipedAt=Date.now();setOpen(true);}
    },{passive:true});
    document.addEventListener('touchend',function(){tr=null;},{passive:true});
    document.addEventListener('touchcancel',function(){tr=null;},{passive:true});

    /* swipe the open pill back toward its edge to close it */
    var pr=null;
    pill.addEventListener('touchstart',function(e){var t=e.touches&&e.touches[0];pr=t?{x:t.clientX,y:t.clientY}:null;},{passive:true});
    pill.addEventListener('touchmove',function(e){
      if(!pr||!open||!e.touches||!e.touches.length)return;
      var t=e.touches[0],dx=t.clientX-pr.x,dy=t.clientY-pr.y,outward=side()==='left'?-dx:dx;
      if(outward>=40&&Math.abs(dx)>Math.abs(dy)){pr=null;setOpen(false);}
    },{passive:true});

    new MutationObserver(function(){setOpen(false);syncDock();}).observe(root,{attributes:true,attributeFilter:['data-navpos']});
    window.addEventListener('resize',function(){setOpen(false);});
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
  window.M2028Side={open:function(){setOpen(true);},close:function(){setOpen(false);}};
})();
