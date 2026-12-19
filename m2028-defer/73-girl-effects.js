
(function(){
  var STK=["🌸","🌺","🌷","🌻","💗","💕","💖","💝","🦋","🐰","✨","⭐","🎀","🍭","🌈","🦄","💐","🌼","🍓","🎵"];
  function ensureOv(){
    var ov=document.getElementById("stkSpreadOv");
    if(!ov){ov=document.createElement("div");ov.id="stkSpreadOv";document.body.appendChild(ov)}
    return ov;
  }
  function spreadStickers(){
    if(!document.body.classList.contains("pink")&&!document.body.classList.contains("journal"))return;
    var ov=ensureOv();ov.innerHTML="";
    var n=26;
    for(var i=0;i<n;i++){
      var s=document.createElement("span");
      s.textContent=STK[Math.floor(Math.random()*STK.length)];
      var x=4+Math.random()*92,y=6+Math.random()*88;
      s.style.left=x+"vw";s.style.top=y+"vh";
      s.style.setProperty("--r",(Math.random()*50-25)+"deg");
      s.style.fontSize=(22+Math.random()*26)+"px";
      s.style.transitionDelay=(Math.random()*.25)+"s";
      ov.appendChild(s);
    }
    requestAnimationFrame(function(){ov.classList.add("on")});
    setTimeout(function(){
      ov.classList.remove("on");
      setTimeout(function(){ov.innerHTML=""},450);
    },1700);
  }
  window.m2028StickerSpread=spreadStickers;
  /* Girl theme never shows a photo wallpaper, even one saved from another theme */
  var _awp=window.applyWallpaper;
  window.applyWallpaper=function(){
    var r=typeof _awp==="function"?_awp.apply(this,arguments):void 0;
    if(document.body.classList.contains("pink"))document.documentElement.classList.remove("haswp");
    return r;
  };
  var _pt3=window.paintTheme;
  window.paintTheme=function(){var r=_pt3.apply(this,arguments);try{window.applyWallpaper()}catch(e){}return r};
  var _ts=window.toggleStickers;
  window.toggleStickers=function(){
    var wasOn=(function(){try{return JSON.parse(localStorage.getItem("m_stickers"))!==false}catch(e){return true}})();
    if(typeof _ts==="function")_ts();else{try{localStorage.setItem("m_stickers",JSON.stringify(!wasOn))}catch(e){}}
    var nowOn=(function(){try{return JSON.parse(localStorage.getItem("m_stickers"))!==false}catch(e){return true}})();
    if(nowOn&&!wasOn)spreadStickers();
  };
})();
