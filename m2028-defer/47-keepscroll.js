
/* Keep every scroll position when something re-renders (opening "Completed", a cloud sync landing, a widget refresh),
   so the view never jumps back to the top of a list or the page. */
(function(){
  function key(el){var p=[],n=el;while(n&&!n.id&&n!==document.body&&n.parentNode){p.unshift(Array.prototype.indexOf.call(n.parentNode.children,n));n=n.parentNode}return(n&&n.id||'body')+'/'+p.join('.')}
  var scrolled=[],pageY=0,pageX=0;
  function syncPage(){try{pageY=window.scrollY||0;pageX=window.scrollX||0}catch(_){}}
  window.addEventListener('scroll',syncPage,{passive:true});
  document.addEventListener('scroll',function(e){
    var t=e.target;if(!t||t.nodeType!==1)return;
    try{if(t.scrollTop>0){if(scrolled.indexOf(t)<0)scrolled.push(t)}else{var i=scrolled.indexOf(t);if(i>=0)scrolled.splice(i,1)}}catch(_){}
  },true);
  if(window.requestIdleCallback)window.requestIdleCallback(syncPage,{timeout:1200});else setTimeout(syncPage,600);
  function snap(){
    var out={y:pageY,x:pageX,els:[]};
    if(!scrolled.length)return out;
    try{
      for(var i=scrolled.length-1;i>=0;i--){
        var e=scrolled[i];
        if(!e||!e.isConnected||e.scrollTop<=0){scrolled.splice(i,1);continue}
        var v=e.closest&&e.closest('.vw');if(v&&!v.classList.contains('on'))continue;
        if(e.scrollHeight>e.clientHeight)out.els.push([key(e),e.scrollTop]);
      }
    }catch(_){}
    return out;
  }
  function find(k){var i=k.indexOf('/'),id=k.slice(0,i),path=k.slice(i+1),n=id==='body'?document.body:document.getElementById(id);if(!n)return null;if(path){var a=path.split('.');for(var j=0;j<a.length;j++){n=n.children[+a[j]];if(!n)return null}}return n}
  function restore(s){
    try{s.els.forEach(function(p){var e=find(p[0]);if(e&&Math.abs(e.scrollTop-p[1])>1)e.scrollTop=p[1]});if(Math.abs(window.scrollY-s.y)>1)window.scrollTo(s.x,s.y)}catch(_){}
  }
  function keep(s){if(!s.els.length&&s.y<=1)return;restore(s);requestAnimationFrame(function(){restore(s)});setTimeout(function(){restore(s)},120)}
  function wrap(name){
    var f=window[name];if(typeof f!=='function'||f.__ks)return;
    var w=function(){var s=snap(),r=f.apply(this,arguments);keep(s);return r};
    w.__ks=1;window[name]=w;
  }
  setTimeout(function(){['applyDashCfg','toggleClDone','medToggleTaken','toggleTaskDone','renderTasks','renderHabits','renderDash','renderCal','_flushRefresh','toggleHabitsExpand'].forEach(wrap)},900);
  /* any other "Completed" style toggle */
  document.addEventListener('click',function(e){var t=e.target&&e.target.closest&&e.target.closest('.rdone-tog,[onclick*="Done"],[onclick*="Taken"]');if(!t)return;var s=snap();setTimeout(function(){keep(s)},0)},true);
})();
