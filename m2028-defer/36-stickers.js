
(function(){
  function bgOn(){return S.go("stickers",true)!==false}
  function on(){return bgOn()}  /* background stickers follow the sticker switch; icons always stay minimal line SVGs */
  /* effects: falling background leaves / cursor sparkles; never replaces UI icons or emojis */
  var sp=window.startPinkEffects;
  window.startPinkEffects=function(){if(!on())return;return sp.apply(this,arguments)};

  function label(){var b=document.getElementById("stickerBtn");if(b)b.textContent="Stickers "+(bgOn()?"On":"Off")}
  function apply(){
    document.body.classList.toggle("no-stickers",!bgOn());
    var pink=document.body.classList.contains("pink");
    if(pink){try{bgOn()?startPinkEffects():stopPinkEffects()}catch(e){}}
    label();
  }
  window.toggleStickers=function(){S.s("stickers",!bgOn());apply();banner(bgOn()?"Background stickers on":"Background stickers off")};
  var pt=window.paintTheme;
  window.paintTheme=function(){var r=pt.apply(this,arguments);document.body.classList.toggle("no-stickers",!bgOn());label();return r};
  setTimeout(apply,400);
})();
