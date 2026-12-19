
(function(){
var ring=document.getElementById("pomRing");if(!ring)return;
var cx=150,cy=150,A0=-135,SW=270;
function P(r,d){var a=d*Math.PI/180;return[cx+r*Math.sin(a),cy-r*Math.cos(a)]}
function f(n){return n.toFixed(2)}
var h='<svg class="gz" viewBox="0 0 300 300" aria-hidden="true" focusable="false"><defs>'+
'<linearGradient id="gzBez" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3a3a3e"/><stop offset=".5" stop-color="#121214"/><stop offset="1" stop-color="#2a2a2d"/></linearGradient>'+
'<radialGradient id="gzFace" cx="50%" cy="50%" r="50%"><stop offset="0" style="stop-color:var(--g);stop-opacity:.16"/><stop offset=".45" stop-color="#140a04"/><stop offset="1" stop-color="#050302"/></radialGradient>'+
'<radialGradient id="gzHub" cx="40%" cy="35%" r="70%"><stop offset="0" stop-color="#2a2a2e"/><stop offset="1" stop-color="#050505"/></radialGradient></defs>'+
'<circle cx="150" cy="150" r="149" fill="url(#gzBez)"/><circle cx="150" cy="150" r="143" fill="#040302"/><circle cx="150" cy="150" r="139" fill="url(#gzFace)"/>';
var s0=P(135,A0),s1=P(135,A0+SW);
h+='<path class="gtrail" d="M'+f(s0[0])+' '+f(s0[1])+' A135 135 0 1 1 '+f(s1[0])+' '+f(s1[1])+'" pathLength="1"/>';
for(var i=0;i<=10;i++){var d=A0+i*27,a=P(112,d),b=P(128,d),l=P(90,d),red=i>=9?" red":"";
h+='<line class="gt'+red+'" x1="'+f(a[0])+'" y1="'+f(a[1])+'" x2="'+f(b[0])+'" y2="'+f(b[1])+'"/>';
h+='<text class="gn'+red+'" x="'+f(l[0])+'" y="'+f(l[1])+'">'+(i*5)+'</text>';
if(i<10){var m=P(120,d+13.5);h+='<circle class="gd" cx="'+f(m[0])+'" cy="'+f(m[1])+'" r="1.9"/>'}}
h+='<g class="gneedle"><polygon points="150,36 154,150 152,178 148,178 146,150" fill="var(--g2)"/><polygon points="150,36 151,150 149,150" fill="#fff" opacity=".55"/></g>'+
'<circle cx="150" cy="150" r="26" fill="url(#gzHub)" stroke="#2c2c30" stroke-width="2"/><circle cx="150" cy="150" r="8" fill="#0a0605" stroke="var(--g2)" stroke-width="1.5"/>'+
'<text class="gunit" x="150" y="252">MIN</text></svg>';
ring.insertAdjacentHTML("afterbegin",h);
var needle=ring.querySelector(".gneedle"),trail=ring.querySelector(".gtrail"),labs=ring.querySelectorAll(".gn"),key=null,last=null;
var lastRun=null,sweeping=false;
function sweep(){
sweeping=true;
needle.style.transition="transform .8s cubic-bezier(.25,.1,.2,1)";trail.style.transition="stroke-dasharray .8s cubic-bezier(.25,.1,.2,1)";
needle.style.transform="rotate("+(A0+SW)+"deg)";trail.style.strokeDasharray="1 2";
setTimeout(function(){needle.style.transition="transform .9s cubic-bezier(.5,0,.3,1)";trail.style.transition="stroke-dasharray .9s cubic-bezier(.5,0,.3,1)";needle.style.transform="rotate("+A0+"deg)";trail.style.strokeDasharray="0 2"},850);
setTimeout(function(){sweeping=false;needle.style.transition="";trail.style.transition="";last=A0;try{paint()}catch(e){}},1800);
}
function paint(){
if(sweeping)return;
var run=!!pomRun,go=lastRun===false&&run;lastRun=run;
if(go&&!document.body.classList.contains("pink")&&!document.body.classList.contains("journal")&&!(window.matchMedia&&matchMedia("(prefers-reduced-motion: reduce)").matches)){sweep();return}
var a=pomPhaseLen||(pomMode==="focus"?PF:PB),rem=Math.max(0,Math.min(a,pomRem)),t=a>0?(a-rem)/a:0,deg=A0+SW*t;
if(key!==a){key=a;var st=a/60/10;for(var i=0;i<labs.length;i++)labs[i].textContent=String(Math.round(st*i*10)/10)}
var big=last!==null&&Math.abs(deg-last)>12;
needle.style.transition=big?"transform 1.1s cubic-bezier(.2,.8,.2,1)":"";
needle.style.transform="rotate("+deg+"deg)";
trail.style.strokeDasharray=t.toFixed(4)+" 2";
last=deg;ring.dataset.mode=pomMode;
}
var _u=window.updatePomUI;
if(typeof _u==="function")window.updatePomUI=function(){var r=_u.apply(this,arguments);try{paint()}catch(e){}return r};
var _f=window.pomFlash;
window.pomFlash=function(c){if((document.body.classList.contains("pink")||document.body.classList.contains("journal"))&&typeof _f==="function")return _f.apply(this,arguments);
ring.style.setProperty("--fl",c);ring.classList.add("flash");setTimeout(function(){ring.classList.remove("flash")},500)};
try{paint()}catch(e){}
})();
