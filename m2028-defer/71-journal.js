
(function(){
  /* Journal theme glue: (1) load the handwriting fonts only when the theme is used,
     (2) drop stale inline accent values left by the colour engine so the journal accent shows. */
  var KEYS=["--ai","--ai-text","--ai-solid","--on-ai-solid","--on-ai"];
  function clearStale(){try{KEYS.forEach(function(k){document.body.style.removeProperty(k);document.documentElement.style.removeProperty(k)})}catch(e){}}
  var _p=window.paintTheme;
  if(typeof _p==="function"){
    window.paintTheme=function(e){
      try{
        /* keep <html data-theme> in sync: the guest "black doodles" look re-checks it every second */
        if(typeof e==="string")document.documentElement.setAttribute("data-theme",e);
        if(e==="journal"){window.m2028JournalFonts&&window.m2028JournalFonts();clearStale();document.documentElement.classList.remove("m2028-gl")}
        else if(document.body.classList.contains("journal"))clearStale();
      }catch(_){}
      return _p.apply(this,arguments);
    };
  }
  try{
    new MutationObserver(function(){if(document.body.classList.contains("journal")&&window.m2028JournalFonts)window.m2028JournalFonts()})
      .observe(document.body,{attributes:true,attributeFilter:["class"]});
  }catch(e){}
})();
