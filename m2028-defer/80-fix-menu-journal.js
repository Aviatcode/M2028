
(function(){
  /* ---------- Theme button ---------- */
  var SV={
    dark:"<path d='M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z'/>",
    light:"<circle cx='12' cy='12' r='4'/><path d='M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M5.6 18.4L7 17M17 7l1.4-1.4'/>",
    journal:"<path d='M6.5 3.5h10.5a1.5 1.5 0 0 1 1.5 1.5v14a1.5 1.5 0 0 1-1.5 1.5H6.5z'/><path d='M6.5 3.5v17M10 8h5M10 11.5h5'/>",
    pink:"<path d='M12 20s-7-4.35-9.25-8.5C1.3 8 2.7 4.5 6.2 4.5c2 0 3.4 1 3.8 2.5.4-1.5 1.8-2.5 3.8-2.5 3.5 0 4.9 3.5 3.45 7C19.7 15.65 12 20 12 20z'/>"
  };
  function svg(k){return "<svg class='tbico' viewBox='0 0 24 24' aria-hidden='true' focusable='false'>"+SV[k]+"</svg>"}
  function themeNow(){var t="dark";try{t=S.go("theme","dark")}catch(e){}return SV[t]?t:"dark"}
  function stickersOn(){try{return S.go("stickers",true)!==false}catch(e){return true}}
  function paintBtn(){
    var b=document.getElementById("themeBtn");if(!b)return;
    var t=themeNow(),key=t,html;
    if(t==="pink"&&stickersOn()&&typeof stickerIndexFor==="function"){
      key="pink-s";html='<span class="leafico sk'+stickerIndexFor("\uD83C\uDF38")+'" role="img" aria-label="Girl mode"></span>';
    }else html=svg(t);
    if(b.getAttribute("data-tb")!==key||!b.firstElementChild){b.innerHTML=html;b.setAttribute("data-tb",key)}
    var lf=b.querySelector(".leafico");
    /* sticker image not available -> heart icon instead of an empty button */
    if(lf&&getComputedStyle(lf).backgroundImage==="none"){b.innerHTML=svg("pink");b.setAttribute("data-tb","pink-h")}
  }
  window.setThemeBtnIcon=function(){paintBtn()};
  try{
    var tb=document.getElementById("themeBtn");
    if(tb)new MutationObserver(function(){if(!tb.querySelector(".tbico,.leafico"))paintBtn()}).observe(tb,{childList:true});
  }catch(e){}

  /* ---------- Theme switch: no page-wide fade while a menu is open (it washed out / flickered the menu) ---------- */
  window.toggleTheme=function(){
    var next=THEME_NEXT[S.go("theme","dark")]||"light";
    S.s("theme",next);
    var f=function(){paintTheme(next)};
    var menuOpen=!!document.querySelector(".ov.op");
    if(!menuOpen&&document.startViewTransition&&!matchMedia("(prefers-reduced-motion:reduce)").matches){
      try{document.startViewTransition(f);return}catch(_){}
    }
    f();
  };

  /* ---------- Journal: ignore any photo wallpaper (the Journal menu only offers paper) ---------- */
  var _aw=window.applyWallpaper;
  window.applyWallpaper=function(){
    var r=typeof _aw==="function"?_aw.apply(this,arguments):void 0;
    if(document.body.classList.contains("journal"))document.documentElement.classList.remove("haswp");
    return r;
  };

  /* ---------- Journal: is the page colour light? (stronger paper lines on light colours) ---------- */
  function isLight(){
    try{
      var d=document.createElement("div");
      d.style.cssText="position:fixed;left:-9px;top:0;width:1px;height:1px;background:var(--bg);pointer-events:none";
      document.body.appendChild(d);var c=getComputedStyle(d).backgroundColor;d.remove();
      var m=c.match(/[\d.]+/g);if(!m||m.length<3)return false;
      var f=function(v){v/=255;return v<=.03928?v/12.92:Math.pow((v+.055)/1.055,2.4)};
      return .2126*f(+m[0])+.7152*f(+m[1])+.0722*f(+m[2])>.4;
    }catch(e){return false}
  }
  var busy=false;
  function sync(){
    if(busy)return;busy=true;
    try{
      var b=document.body,want=b.classList.contains("journal")&&isLight();
      if(b.classList.contains("jlight")!==want)b.classList.toggle("jlight",want);
      if(b.classList.contains("journal"))window.applyWallpaper();
    }finally{busy=false}
  }
  var _pt=window.paintTheme;
  window.paintTheme=function(){var r=_pt.apply(this,arguments);try{sync();paintBtn()}catch(e){}return r};
  var _ca=window.ccApplyAll;
  if(typeof _ca==="function")window.ccApplyAll=function(){var r=_ca.apply(this,arguments);try{sync()}catch(e){}return r};
  try{
    new MutationObserver(function(ms){
      for(var i=0;i<ms.length;i++){
        var a=ms[i].addedNodes,r=ms[i].removedNodes,k;
        for(k=0;k<a.length;k++)if(a[k].id==="ccStyle"||a[k].id==="palOverride")return sync();
        for(k=0;k<r.length;k++)if(r[k].id==="ccStyle"||r[k].id==="palOverride")return sync();
      }
    }).observe(document.head,{childList:true});
    new MutationObserver(sync).observe(document.body,{attributes:true,attributeFilter:["class"]});
  }catch(e){}
  setTimeout(function(){sync();paintBtn()},0);
  setTimeout(function(){sync();paintBtn()},900);
})();
