
(function(){
var DEF={t:"2-Year Roadmap",s:"May 2026 \u2192 Jan 2028 \u00b7 tap any phase to edit",i:"AI courses and UPSC run in parallel every phase. Exam months = no new course starts, only revision. UPSC reading never stops. Workout 3×/week always. By Jan 2028: 2 Harvard certs + 3 Azure certs, all 36 books, 15% body fat, 2 live projects."},
map={t:"roadT",s:"roadS",i:"roadInfoTxt"},
pt=(function(){var d=document.createElement("div");try{d.contentEditable="plaintext-only"}catch(e){}return d.contentEditable==="plaintext-only"?"plaintext-only":"true"})();
function get(){return S.go("roadHead",{})||{}}
window.applyRoadHead=function(){var h=get();Object.keys(map).forEach(function(k){var el=document.getElementById(map[k]);if(el&&document.activeElement!==el)el.textContent=(h[k]&&String(h[k]).trim())||DEF[k]})};
function save(k,el){var v=el.textContent.replace(/\s+/g," ").trim(),h=get();if(!v){delete h[k];el.textContent=DEF[k]}else if(v===DEF[k])delete h[k];else h[k]=v;S.s("roadHead",h)}
Object.keys(map).forEach(function(k){var el=document.getElementById(map[k]);if(!el)return;
el.setAttribute("contenteditable",pt);el.spellcheck=false;
el.addEventListener("blur",function(){save(k,el)});
el.addEventListener("keydown",function(e){if(e.key==="Enter"){e.preventDefault();el.blur()}});
el.addEventListener("paste",function(e){if(pt==="true"){e.preventDefault();document.execCommand("insertText",false,(e.clipboardData||window.clipboardData).getData("text"))}})});
if(typeof renderRoad==="function"){var _r=renderRoad;renderRoad=function(){var r=_r.apply(this,arguments);try{applyRoadHead()}catch(e){}return r}}
applyRoadHead();
})();
