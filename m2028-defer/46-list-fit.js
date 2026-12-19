
(function(){
  function grow(t){t.style.height='auto';t.style.height=t.scrollHeight+'px'}
  function conv(root){
    (root||document).querySelectorAll('input.rtext[type="text"]').forEach(function(i){
      var t=document.createElement('textarea');
      for(var k=0;k<i.attributes.length;k++){var a=i.attributes[k];if(a.name==='type'||a.name==='value')continue;t.setAttribute(a.name,a.value)}
      t.rows=1;t.value=i.value;t.spellcheck=false;
      t.addEventListener('keydown',function(e){if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();t.blur()}});
      t.addEventListener('input',function(){grow(t)});
      i.replaceWith(t);requestAnimationFrame(function(){grow(t)});
    });
  }
  function fit(forceGrow){
    var nodes=document.querySelectorAll('.dash-w,.cv-item,.fl-panel');
    var rects=[];
    for(var i=0;i<nodes.length;i++){
      var w=nodes[i],x=w.getBoundingClientRect().width;
      if(x)rects.push([w,x]);
    }
    for(var j=0;j<rects.length;j++){
      var el=rects[j][0],rw=Math.round(rects[j][1]);
      if(el.__lastW===rw&&!forceGrow)continue;
      el.__lastW=rw;
      el.classList.toggle('fit-narrow',rw<250);el.classList.toggle('fit-tiny',rw<190);
      el.querySelectorAll('textarea.rtext').forEach(grow);
    }
  }
  var pend=false,needFit=false;
  var booted=!!window.__m2028PostPaint;
  if(!booted)window.addEventListener("m2028-postpaint",function(){booted=true;needFit=true;setTimeout(function(){sched()},0)},{once:true});
  function sched(muts){
    if(!booted||(document.documentElement.classList.contains("m2028-fastapp")&&!document.documentElement.classList.contains("m2028-fastready"))){needFit=true;return}
    if(muts&&Array.isArray(muts)){
      var relevant=false;
      for(var i=0;i<muts.length;i++){
        var an=muts[i].addedNodes;
        if(!an||!an.length)continue;
        for(var j=0;j<an.length;j++){
          var n=an[j];
          if(n.nodeType===1&&(n.matches&&n.matches('.dash-w,.cv-item,.fl-panel,input.rtext,textarea.rtext')||(n.firstElementChild&&n.querySelector&&n.querySelector('input.rtext,textarea.rtext,.dash-w,.cv-item,.fl-panel')))){relevant=true;break}
        }
        if(relevant)break;
      }
      if(!relevant)return;
    }else{needFit=true}
    if(pend)return;pend=true;
    requestAnimationFrame(function(){var fg=needFit;needFit=false;pend=false;conv();fit(fg)});
  }
  new MutationObserver(sched).observe(document.body,{childList:true,subtree:true});
  window.addEventListener('resize',function(){sched()});
  if(window.ResizeObserver){var ro=new ResizeObserver(function(){sched()});document.querySelectorAll('.dash-w').forEach(function(w){ro.observe(w)})}
  setTimeout(function(){sched()},300);
})();
