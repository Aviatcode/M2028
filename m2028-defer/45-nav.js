
(function(){
var back={},oc=window.closeMo,oo=window.openMo,nav=false;
window.__back=back;
window.openMo=function(id){if(!nav)delete back[id];var r=oo.apply(this,arguments);if(id==="profMo")tint();return r};
window.closeMo=function(id){var f=back[id];delete back[id];var r=oc.apply(this,arguments);
  if(f){nav=true;try{window.openMo(f)}finally{nav=false}}return r};
window.navTo=function(from,to,opener){
  oc.call(window,from);nav=true;
  try{typeof opener==="function"?opener():window.openMo(to)}finally{nav=false}
  back[to]=from};
function tint(){try{
  var t=document.createElement("i");t.style.color="var(--ai)";document.body.appendChild(t);
  var c=getComputedStyle(t).color;t.remove();var m=c.match(/[\d.]+/g);if(!m)return;
  var l=(0.299*m[0]+0.587*m[1]+0.114*m[2])/255;
  var b=document.getElementById("pvCust");if(b)b.style.setProperty("--cust-tx",l>.6?"#10141c":"#ffffff")}catch(e){}}
})();
