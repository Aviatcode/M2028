
/* Theme <-> extension. Each time YOU change the theme on the website the time is recorded (m_themeAt), so the extension can tell
   whose choice is newer. A theme chosen in the extension arrives as THEME_UPDATE and is applied right away. */
(function(){
 function stamp(){try{localStorage.setItem("m_themeAt",String(Date.now()))}catch(e){}}
 var tt=window.toggleTheme;
 if(typeof tt==="function"&&!tt.__ext){var w=function(){stamp();return tt.apply(this,arguments)};w.__ext=1;window.toggleTheme=w}
 window.addEventListener("message",function(e){
  var d=e.data;if(!d||d.from!=="M2028_EXT"||d.type!=="THEME_UPDATE")return;
  var t=d.theme;
  try{
   if(typeof THEME_NEXT==="undefined"||!Object.prototype.hasOwnProperty.call(THEME_NEXT,t))return;   /* only themes this version knows */
   if(S.go("theme","dark")===t)return;
   S.s("theme",t);
   try{localStorage.setItem("m_themeAt",String(d.at||Date.now()))}catch(_){}
   if(typeof paintTheme==="function")paintTheme(t);
  }catch(err){}
 });
})();
