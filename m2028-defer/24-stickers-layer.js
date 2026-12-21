
(function(){
var L=document.createElement("div");L.id="stkLayer";L.setAttribute("aria-hidden","true");document.body.appendChild(L);
var imgs=null,key="",tm=null;
function rng(a){return function(){a|=0;a=a+0x6D2B79F5|0;var t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
function load(){if(imgs)return imgs;var d=window.__STK||[];
imgs=d.map(function(x){var i=new Image();i.src=x[0];i.alt="";i.decoding="async";i.draggable=false;i._a=x[1];return i});return imgs}
var asked=0;
var isNative=!!(window.Capacitor&&typeof window.Capacitor.isNativePlatform==="function"&&window.Capacitor.isNativePlatform());
var isFast=isNative||(window.matchMedia&&matchMedia("(display-mode: standalone)").matches)||navigator.standalone===true;
function need(){if(asked)return;asked=1;function go(){var x=document.createElement("script");x.src="stickers.js";x.async=true;x.onload=sched;document.head.appendChild(x)}
function idle(){if(isFast||document.readyState==="complete"){go();return}window.requestIdleCallback?requestIdleCallback(go,{timeout:1200}):setTimeout(go,150)}
(document.readyState==="complete"||isFast)?go():addEventListener("load",idle,{once:true})}
function build(){
var pink=document.body.classList.contains("pink")||document.body.classList.contains("journal");
if(!pink){if(key!==""){key="";L.textContent=""}return}
var wp=document.documentElement.classList.contains("haswp"),W=innerWidth,H=innerHeight,k=(wp?"w":"d")+W+"x"+Math.round(H/120);
if(k===key)return;if(!window.__STK){need();return}key=k;L.textContent="";
var I=load();if(!I.length)return;
var R=rng(2028),N=Math.max(22,Math.min(80,Math.round(W*H/25000)));
var cell=Math.sqrt(W*H/N),cols=Math.ceil(W/cell)+1,rows=Math.ceil(H/cell)+1,deck=[],items=[],f=document.createDocumentFragment();
function next(){if(!deck.length){deck=I.slice();for(var i=deck.length-1;i>0;i--){var j=Math.floor(R()*(i+1)),t=deck[i];deck[i]=deck[j];deck[j]=t}}return deck.pop()}
for(var r=0;r<rows;r++)for(var c=0;c<cols;c++){
var cx=c*cell+(R()-.5)*cell*.7,cy=r*cell+(R()-.5)*cell*.7;

var im=next(),a=im._a,m=Math.min(cell*.96*(.8+R()*.4),168),w=a>=1?m:m*a,h=w/a,el=im.cloneNode();
el.style.cssText="left:"+(cx-w/2).toFixed(1)+"px;top:"+(cy-h/2).toFixed(1)+"px;width:"+w.toFixed(1)+"px;--r:"+((R()-.5)*32).toFixed(1)+"deg";
items.push([Math.hypot(cx-W/2,cy-H/2),el])}
if(wp)items.sort(function(a,b){return a[0]-b[0]}).splice(0,5);items.forEach(function(x){f.appendChild(x[1])});L.appendChild(f)}
function sched(){cancelAnimationFrame(tm);tm=requestAnimationFrame(build)}
var mo=new MutationObserver(sched);
mo.observe(document.body,{attributes:true,attributeFilter:["class"]});
mo.observe(document.documentElement,{attributes:true,attributeFilter:["class"]});
var rt=null;addEventListener("resize",function(){clearTimeout(rt);rt=setTimeout(sched,250)});
sched();
})();
