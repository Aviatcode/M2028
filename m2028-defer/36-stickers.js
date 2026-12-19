
(function(){
  function on(){return bgOn()}  /* leaf icons, floating leaves and sparkles follow the sticker switch */
  function bgOn(){return S.go("stickers",true)!==false}
  var SVG_HOME=null;
  /* effects: stickers replacing emojis, falling leaves, cursor sparkles */
  var sp=window.startPinkEffects;
  window.startPinkEffects=function(){if(!on())return;return sp.apply(this,arguments)};

  /* nav icons that are sticker images in girl theme */
  try{
    var home=NAV_TABS.filter(function(t){return t.id==="dash"})[0],hd=Object.getOwnPropertyDescriptor(home,"icon");
    if(hd&&hd.get){Object.defineProperty(home,"icon",{configurable:true,get:function(){
      if(document.body&&document.body.classList.contains("pink")&&!on()){
        return "<svg viewBox='0 0 24 24' width='1.1em' height='1.1em' fill='none' stroke='currentColor' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round' aria-hidden='true' style='display:inline-block;vertical-align:-.2em'><rect x='3.5' y='3.5' width='7.5' height='9' rx='2'/><rect x='13' y='3.5' width='7.5' height='5' rx='2'/><rect x='13' y='11' width='7.5' height='9.5' rx='2'/><rect x='3.5' y='15' width='7.5' height='5.5' rx='2'/></svg>"}
      return hd.get.call(home)}})}
    var per=NAV_TABS.filter(function(t){return t.id==="period"})[0],pi=per.icon;
    var PERIOD_SVG="<svg viewBox='0 0 24 24' width='1.1em' height='1.1em' fill='none' stroke='currentColor' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round' aria-hidden='true' style='display:inline-block;vertical-align:-.2em'><path d='M12 3C12 3 6 10.2 6 14.6C6 18.1 8.7 21 12 21C15.3 21 18 18.1 18 14.6C18 10.2 12 3 12 3Z'/></svg>";
    Object.defineProperty(per,"icon",{configurable:true,get:function(){return on()?pi:PERIOD_SVG}});

    /* other tabs that show a plain emoji in girl theme — fall back to the normal outline icon when stickers are off */
    ["upsc","ai","block","wall","body"].forEach(function(id){
      var tab=NAV_TABS.filter(function(t){return t.id===id})[0];
      if(!tab)return;
      var desc=Object.getOwnPropertyDescriptor(tab,"icon");
      if(!desc||!desc.get)return;
      Object.defineProperty(tab,"icon",{configurable:true,get:function(){
        if(document.body&&document.body.classList.contains("pink")&&!on()){
          var was=document.body.classList.contains("pink");
          document.body.classList.remove("pink");
          var svg=desc.get.call(tab);
          if(was)document.body.classList.add("pink");
          return svg;
        }
        return desc.get.call(tab)}})
    });
  }catch(e){}

  var st=window.setThemeBtnIcon;
  var PINK_BTN_SVG="<svg viewBox='0 0 24 24' width='1.1em' height='1.1em' fill='none' stroke='currentColor' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round' aria-hidden='true' style='display:inline-block;vertical-align:-.2em'><path d='M12 20s-7-4.35-9.25-8.5C1.3 8 2.7 4.5 6.2 4.5c2 0 3.4 1 3.8 2.5.4-1.5 1.8-2.5 3.8-2.5 3.5 0 4.9 3.5 3.45 7C19.7 15.65 12 20 12 20z'/></svg>";
  window.setThemeBtnIcon=function(e,t){
    if(e==="pink"&&!on()){var n=document.getElementById("themeBtn");if(n){n.innerHTML=PINK_BTN_SVG;return}}
    return st.apply(this,arguments)};

  function label(){var b=document.getElementById("stickerBtn");if(b)b.textContent="🌸 Stickers "+(bgOn()?"On":"Off")}
  function apply(){
    document.body.classList.toggle("no-stickers",!bgOn());
    var pink=document.body.classList.contains("pink");
    if(pink){try{bgOn()?startPinkEffects():stopPinkEffects()}catch(e){}}
    try{renderNavAll()}catch(e){}
    try{setThemeBtnIcon(pink?"pink":S.go("theme","dark"),THEME_ICON)}catch(e){}
    label();
  }
  window.toggleStickers=function(){S.s("stickers",!bgOn());apply();banner(bgOn()?"Background stickers on":"Background stickers off")};
  var pt=window.paintTheme;
  window.paintTheme=function(){var r=pt.apply(this,arguments);document.body.classList.toggle("no-stickers",!bgOn());label();return r};
  setTimeout(apply,400);
})();
