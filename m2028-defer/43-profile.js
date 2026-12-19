
(function(){
"use strict";
var KEY="profilePic",RAW=null,PIC=null,OUT=384;
function $(id){return document.getElementById(id)}
function say(m){try{banner(m)}catch(e){}}
/* The photo is stored as one unit {d:dataURL,u:timestamp}; {u} alone means "removed". Newest u wins on every device. */
function pic(){
  var raw;try{raw=localStorage.getItem("m_"+KEY)}catch(e){return null}
  if(raw!==RAW){RAW=raw;PIC=null;
    if(raw){try{var v=JSON.parse(raw);if(v&&typeof v.d==="string"&&v.d.indexOf("data:image/")===0)PIC=v}catch(e){}}}
  return PIC}
function email(){try{return(typeof _user!=="undefined"&&_user&&_user.email)||""}catch(e){return ""}}
function initial(m){return m?m.charAt(0).toUpperCase():"\uD83D\uDC64"}
function setAv(el,p,fallback){
  if(!el)return;el.textContent="";
  if(p){var im=new Image();im.alt="";im.draggable=false;im.decoding="async";im.src=p.d;el.appendChild(im)}
  else el.textContent=fallback}
var shown="~";
function render(force){
  var m=email(),p=pic(),bt=$("acctBtn"),sv=$("setAv");
  var mo=document.querySelector("#profMo .pv-mo");if(mo){mo.classList.toggle("pv-guest",!m);mo.classList.toggle("pv-nopic",!p)}
  var sig=(p?p.u:0)+"|"+m;
  if(!force&&sig===shown)return;shown=sig;
  var f=initial(m);
  setAv(bt,p,f);setAv($("dpBig"),p,f);setAv(sv,p,f);
  var rm=$("dpRm");if(rm)rm.style.display=p?"":"none";var ad=$("dpAdd");if(ad)ad.textContent=p?"Change photo":"Add photo";
  var pe=$("profEmail");if(pe)pe.textContent=m||"Guest (not signed in)";
  var ps=$("profSync");if(ps)ps.textContent=""}

window.dpPick=function(){var f=$("dpFile");if(f)f.click()};
window.dpRemove=function(){S.s(KEY,{u:Date.now()});render(true);say("Profile photo removed")};

/* ---------- decode (respects phone rotation) ---------- */
function viaImg(file){return new Promise(function(ok,no){var u=URL.createObjectURL(file),i=new Image();
  i.onload=function(){URL.revokeObjectURL(u);ok(i)};i.onerror=function(){URL.revokeObjectURL(u);no(new Error("decode"))};i.src=u})}
function decode(file){
  if(window.createImageBitmap)return createImageBitmap(file,{imageOrientation:"from-image"}).catch(function(){return createImageBitmap(file)}).catch(function(){return viaImg(file)});
  return viaImg(file)}

/* ---------- cropper: drag to move, pinch / wheel / slider to zoom ---------- */
var cr=null;
function iw(){return cr.img.naturalWidth||cr.img.width}
function ih(){return cr.img.naturalHeight||cr.img.height}
function clamp(){
  var w=iw()*cr.scale,h=ih()*cr.scale,mx=Math.max(0,(w-cr.S)/2),my=Math.max(0,(h-cr.S)/2);
  cr.ox=Math.min(mx,Math.max(-mx,cr.ox));cr.oy=Math.min(my,Math.max(-my,cr.oy))}
function draw(){
  if(!cr)return;clamp();var x=cr.cv.getContext("2d"),d=cr.dpr,S=cr.S;
  x.setTransform(d,0,0,d,0,0);x.fillStyle="#000";x.fillRect(0,0,S,S);x.imageSmoothingQuality="high";
  var w=iw()*cr.scale,h=ih()*cr.scale;x.drawImage(cr.img,S/2+cr.ox-w/2,S/2+cr.oy-h/2,w,h)}
function setZoom(z,fx,fy){
  z=Math.min(4,Math.max(1,z));var ns=cr.min*z,k=ns/cr.scale;
  fx=fx||0;fy=fy||0;
  cr.ox=fx-(fx-cr.ox)*k;cr.oy=fy-(fy-cr.oy)*k;cr.scale=ns;cr.z=z;
  var sl=$("cropZoom");if(sl)sl.value=Math.round(z*100);draw()}
function closeCrop(reopen){
  if(cr&&cr.img&&cr.img.close)try{cr.img.close()}catch(e){}
  cr=null;closeMo("dpCropMo");if(reopen)openMo("profMo")}
function startCrop(img){
  var vw=Math.max(240,Math.min(innerWidth,innerHeight*.62));
  var S=Math.floor(Math.min(300,vw-48)),dpr=Math.min(2,window.devicePixelRatio||1),stage=$("cropStage"),cv=$("cropCv");
  stage.style.width=stage.style.height=S+"px";cv.width=cv.height=Math.round(S*dpr);
  var w=img.naturalWidth||img.width,h=img.naturalHeight||img.height;
  cr={img:img,S:S,dpr:dpr,cv:cv,min:Math.max(S/w,S/h),scale:0,ox:0,oy:0,z:1,pts:{}};
  cr.scale=cr.min;$("cropZoom").value=100;draw();
  closeMo("profMo");openMo("dpCropMo")}
function dist(a,b){var dx=a.x-b.x,dy=a.y-b.y;return Math.sqrt(dx*dx+dy*dy)}
function stagePt(e){var r=$("cropStage").getBoundingClientRect();return{x:e.clientX-r.left,y:e.clientY-r.top}}
(function(){
  var st=$("cropStage");if(!st)return;var last=null,pd=0;
  st.addEventListener("pointerdown",function(e){if(!cr)return;try{st.setPointerCapture(e.pointerId)}catch(x){}
    cr.pts[e.pointerId]=stagePt(e);var k=Object.keys(cr.pts);
    if(k.length===2)pd=dist(cr.pts[k[0]],cr.pts[k[1]]);last=null;e.preventDefault()});
  st.addEventListener("pointermove",function(e){
    if(!cr||!cr.pts[e.pointerId])return;var p=stagePt(e),k=Object.keys(cr.pts),prev=cr.pts[e.pointerId];
    if(k.length>=2){cr.pts[e.pointerId]=p;var a=cr.pts[k[0]],b=cr.pts[k[1]],d=dist(a,b);
      if(pd>0){var mx=(a.x+b.x)/2-cr.S/2,my=(a.y+b.y)/2-cr.S/2;setZoom(cr.z*d/pd,mx,my)}pd=d}
    else{cr.ox+=p.x-prev.x;cr.oy+=p.y-prev.y;cr.pts[e.pointerId]=p;draw()}
    e.preventDefault()});
  function up(e){if(cr){delete cr.pts[e.pointerId];pd=0}}
  st.addEventListener("pointerup",up);st.addEventListener("pointercancel",up);
  st.addEventListener("wheel",function(e){if(!cr)return;e.preventDefault();var p=stagePt(e);
    setZoom(cr.z*(e.deltaY<0?1.08:1/1.08),p.x-cr.S/2,p.y-cr.S/2)},{passive:false});
  var sl=$("cropZoom");if(sl)sl.addEventListener("input",function(){if(cr)setZoom(sl.value/100,0,0)});
  var c=$("cropCancel");if(c)c.addEventListener("click",function(){closeCrop(true)});
  var dn=$("cropDone");if(dn)dn.addEventListener("click",function(){
    if(!cr)return;
    try{
      var k=OUT/cr.S,c2=document.createElement("canvas");c2.width=c2.height=OUT;
      var x=c2.getContext("2d");x.fillStyle="#fff";x.fillRect(0,0,OUT,OUT);x.imageSmoothingQuality="high";
      var w=iw()*cr.scale*k,h=ih()*cr.scale*k;x.drawImage(cr.img,OUT/2+cr.ox*k-w/2,OUT/2+cr.oy*k-h/2,w,h);
      var d=c2.toDataURL("image/jpeg",.82);
      S.s(KEY,{d:d,u:Date.now()});render(true);closeCrop(true);say("Profile photo updated")
    }catch(err){say("Could not use that image");closeCrop(true)}})
})();

var f=$("dpFile");
if(f)f.addEventListener("change",function(){
  var file=f.files&&f.files[0];f.value="";if(!file)return;
  decode(file).then(startCrop,function(){say("Could not read that image. Try a JPG or PNG.")})});

var om=window.openMo;
window.openMo=function(id){if(id==="profMo"){render(true);var mo=document.querySelector("#profMo .pv-mo");if(mo)mo.classList.remove("pv-big")}return om.apply(this,arguments)};
window.dpExpand=function(){if(!pic())return;var mo=document.querySelector("#profMo .pv-mo");if(mo)mo.classList.toggle("pv-big")};
document.addEventListener("keydown",function(e){
  if(e.key!=="Escape")return;
  if(cr){closeCrop(true);return}
  var p=$("profMo");if(p&&p.classList.contains("op"))closeMo("profMo")});
/* Customize is reachable from every tab and opens one hub with wallpaper, colours, theme and layout */
window.reorderOrCustomize=function(){
  if(document.body.classList.contains("cv-edit")){try{window.__cv.exit()}catch(e){}return}
  var on=document.querySelector(".vw.on"),v=on?on.id.replace("v-",""):"dash";
  if(v==="wall")return;
  if(v!=="dash"&&window.__cv){try{window.__cv.enter(v);return}catch(e){}}
  if(typeof _reorderMode!=="undefined"&&_reorderMode)toggleReorderMode();else openMo("profMo")};
render(true);
/* a photo changed on another device lands in local storage via sync; this cheap check picks it up */
setInterval(function(){if(!document.hidden)render(false)},2000);
addEventListener("storage",function(e){if(e.key==="m_"+KEY)render(false)});
document.addEventListener("visibilitychange",function(){if(!document.hidden)render(false)});
})();
