
(function(){
 function isOn(){try{return localStorage.getItem("thalaivar_enabled")!=="0"}catch(e){return true}}
 function paint(){var b=document.getElementById("cfgThalaivarSwitch");if(!b)return;var on=isOn();b.classList.toggle("on",on);b.setAttribute("aria-checked",on?"true":"false");b.setAttribute("aria-label",on?"Turn THALAIVAR off":"Turn THALAIVAR on")}
 function set(on){var api=window.M2028Assistant;if(api&&typeof api.setEnabled==="function")api.setEnabled(on);else try{localStorage.setItem("thalaivar_enabled",on?"1":"0")}catch(e){}paint()}
 window.toggleThalaivarCfg=function(){set(!isOn())};
 window.addEventListener("m2028-thalaivar-enabled",paint);
 if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",paint,{once:true});else paint();
})();
