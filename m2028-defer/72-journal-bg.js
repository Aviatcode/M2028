
(function(){
  var JBG_OPTS=[
    {id:"plain",label:"Plain page",bg:"background:var(--bg)"},
    {id:"dots",label:"Dotted grid",bg:"background-image:radial-gradient(var(--b2) 1px,transparent 1.3px);background-size:9px 9px;background-color:var(--bg)"},
    {id:"grid",label:"Math squares",bg:"background-image:linear-gradient(var(--b2) 1px,transparent 1px),linear-gradient(90deg,var(--b2) 1px,transparent 1px);background-size:7px 7px;background-color:var(--bg)"},
    {id:"lines",label:"Single lines",bg:"background-image:repeating-linear-gradient(180deg,transparent 0 8px,var(--b2) 8px 9px);background-color:var(--bg)"},
    {id:"quote1",label:'"Fill your paper..." — Wordsworth',bg:"background:var(--bg)"},
    {id:"quote2",label:'"The pages are still blank..." — Anne Frank',bg:"background:var(--bg)"}
  ];
  var JQUOTES={
    quote1:"\u201CFill your paper with the breathings of your heart.\u201D \u2014 William Wordsworth",
    quote2:"\u201CThe pages are still blank, but there is a miraculous feeling of the words being there, just waiting to be written.\u201D \u2014 Anne Frank"
  };
  function current(){try{return localStorage.getItem("m_journalBg")||"plain"}catch(e){return"plain"}}
  function setCurrent(v){try{localStorage.setItem("m_journalBg",v)}catch(e){}}
  window.applyJournalBg=function(){
    var b=document.body;
    ["jbg-plain","jbg-dots","jbg-grid","jbg-lines","jbg-quote1","jbg-quote2"].forEach(function(c){b.classList.remove(c)});
    if(!b.classList.contains("journal"))return;
    var v=current();
    b.classList.add("jbg-"+v);
    if(v==="quote1"||v==="quote2")b.setAttribute("data-jquote",JQUOTES[v]);else b.removeAttribute("data-jquote");
  };
  window.pickJournalBg=function(id){setCurrent(id);window.applyJournalBg();renderJournalBgGrid()};
  function renderJournalBgGrid(){
    var g=document.getElementById("wpJournalGrid");if(!g)return;
    var cur=current();
    g.innerHTML=JBG_OPTS.map(function(o){
      return '<div class="wp-paper-sw'+(cur===o.id?' on':'')+'" onclick="pickJournalBg(\''+o.id+'\')">'+
        '<div class="wp-paper-prev" style="'+o.bg+'"></div><span>'+o.label+'</span></div>';
    }).join("");
  }
  window.renderJournalBgGrid=renderJournalBgGrid;
  var _owm=window.openWallpaperMo;
  window.openWallpaperMo=function(){
    if(document.body.classList.contains("pink")){try{banner("No wallpaper in Girl mode — try Stickers instead 🌸")}catch(e){}return}
    var isJournal=document.body.classList.contains("journal");
    var ph=document.getElementById("wpPhotoSection"),jr=document.getElementById("wpJournalSection");
    if(ph)ph.style.display=isJournal?"none":"block";
    if(jr)jr.style.display=isJournal?"block":"none";
    if(isJournal){renderJournalBgGrid();openMo("wallpaperMo")}
    else if(typeof _owm==="function")_owm();else openMo("wallpaperMo");
  };
  var _pt2=window.paintTheme;
  window.paintTheme=function(){var r=_pt2.apply(this,arguments);try{window.applyJournalBg()}catch(e){}return r};
  setTimeout(function(){try{window.applyJournalBg()}catch(e){}},500);
})();
