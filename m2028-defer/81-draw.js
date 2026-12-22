
/* =====================================================================
   M2028 · Draw  —  an Excalidraw-style whiteboard for the Journal theme
   Elements use Excalidraw's field names, so .excalidraw files open/save.
   ===================================================================== */
(function(){
'use strict';
var D=document,W=window;
if(W.__m2028Draw)return;W.__m2028Draw=true;

var LS_SCENE='m2028_draw_v1',LS_FILES='m2028_draw_files_v1',LS_LIB='m2028_draw_lib_v1';
var GRID=20,HIT=9,LH=1.25,PI=Math.PI;
var FONTS={hand:"Caveat,'Segoe Print','Bradley Hand','Comic Sans MS',cursive",sans:"system-ui,-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif",code:"ui-monospace,Menlo,Consolas,'Courier New',monospace"};
var STROKES=['#1e1e1e','#e03131','#2f9e44','#1971c2','#f08c00'];
var BGS=['transparent','#ffc9c9','#b2f2bb','#a5d8ff','#ffec99'];
var NOTE_BGS=['#ffec99','#ffc9c9','#b2f2bb','#a5d8ff','#ffd8a8'];
var CANVAS_BG={light:['#ffffff','#f8f9fa','#f5faff','#fffce8','#fdf8f6'],dark:['#121212','#161718','#13171c','#181804','#1b1615']};

function $(s,r){return (r||D).querySelector(s)}
function $$(s,r){return Array.prototype.slice.call((r||D).querySelectorAll(s))}
function uid(){return Math.random().toString(36).slice(2,10)+Date.now().toString(36).slice(-4)}
function rnd(){return Math.floor(Math.random()*2147483647)}
function clamp(v,a,b){return Math.max(a,Math.min(b,v))}
function dist(a,b){return Math.hypot(a[0]-b[0],a[1]-b[1])}
function esc(s){return String(s==null?'':s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;')}
function jclone(o){return JSON.parse(JSON.stringify(o))}
function mulberry(a){return function(){a|=0;a=a+0x6D2B79F5|0;var t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
function jit(rng,amt){return (rng()-.5)*2*amt}
function banner2(m){try{if(typeof banner==='function')banner(m)}catch(e){}}

/* ---------------------------- colours ---------------------------- */
function parseColor(c){
  c=String(c||'').trim();var m;
  if((m=/^#([0-9a-f]{3})$/i.exec(c)))return m[1].split('').map(function(x){return parseInt(x+x,16)});
  if((m=/^#([0-9a-f]{6})/i.exec(c)))return [parseInt(m[1].substr(0,2),16),parseInt(m[1].substr(2,2),16),parseInt(m[1].substr(4,2),16)];
  if((m=/rgba?\(([^)]+)\)/i.exec(c))){var p=m[1].split(',').map(parseFloat);return [p[0]|0,p[1]|0,p[2]|0]}
  return [0,0,0];
}
function hex2(v){v=Math.round(clamp(v,0,255));return (v<16?'0':'')+v.toString(16)}
var dmCache={};
/* same maths as CSS  invert(93%) hue-rotate(180deg)  — what excalidraw.com does for dark mode */
function dm(c){
  if(!c||c==='transparent')return c;
  if(dmCache[c])return dmCache[c];
  var p=parseColor(c),f=function(v){return .93-.86*(v/255)},R=f(p[0]),G=f(p[1]),B=f(p[2]);
  var r=-.574*R+1.43*G+.144*B,g=.426*R+.43*G+.144*B,b=.426*R+1.43*G-.856*B;
  return dmCache[c]='#'+hex2(r*255)+hex2(g*255)+hex2(b*255);
}
function lum(c){var p=parseColor(c).map(function(v){v/=255;return v<=.03928?v/12.92:Math.pow((v+.055)/1.055,2.4)});return .2126*p[0]+.7152*p[1]+.0722*p[2]}

/* ---------------------------- state ---------------------------- */
var S={
  els:[],files:{},sel:new Set(),tool:'select',lock:false,sx:0,sy:0,z:1,
  bgPick:null,grid:false,snap:false,theme:'auto',zen:false,
  cur:{stroke:'#1e1e1e',bg:'transparent',fill:'solid',sw:2,ss:'solid',rough:1,round:true,roundLine:false,opacity:100,
       fontSize:20,font:'hand',align:'left',aStart:null,aEnd:'arrow',aType:'sharp',noteBg:'#ffec99',noteColor:'#1e1e1e'},
  hist:[],hi:-1,editing:null,editKind:'text',editNew:false,multi:null,A:null,dark:true,accent:'#6965db',
  lib:[],libOpen:false,libTab:'lib',find:'',findHits:[],findIdx:0,full:false,present:null,
  penSeen:false,fingerDraw:true,lastWorld:[0,0],space:false,clip:null,bindHint:null,laser:[],lasso:null,marquee:null,lastTap:{t:0,x:0,y:0},pointerType:'mouse'
};
var imgCache={};
var root,stage,cv,ctx,ta,DPR=1,rafPending=false,rafId=0,saveT=0,filesDirty=false,cssW=0,cssH=0;

/* ---------------------------- geometry ---------------------------- */
function isLinear(e){return e.type==='line'||e.type==='arrow'}
function hasPts(e){return !!e.points}
function ptBounds(e){var a=1e9,b=1e9,c=-1e9,d=-1e9,p=e.points;for(var i=0;i<p.length;i++){if(p[i][0]<a)a=p[i][0];if(p[i][0]>c)c=p[i][0];if(p[i][1]<b)b=p[i][1];if(p[i][1]>d)d=p[i][1]}return [a,b,c,d]}
function bounds(e){
  if(e.points){var q=ptBounds(e);return {x:e.x+q[0],y:e.y+q[1],w:q[2]-q[0],h:q[3]-q[1]}}
  var x=e.x,y=e.y,w=e.width,h=e.height;if(w<0){x+=w;w=-w}if(h<0){y+=h;h=-h}return {x:x,y:y,w:w,h:h};
}
function center(e){var b=bounds(e);return [b.x+b.w/2,b.y+b.h/2]}
function rotPt(x,y,cx,cy,a){var c=Math.cos(a),s=Math.sin(a),dx=x-cx,dy=y-cy;return [cx+dx*c-dy*s,cy+dx*s+dy*c]}
function aabb(e){
  var b=bounds(e);if(!e.angle)return b;
  var cx=b.x+b.w/2,cy=b.y+b.h/2,c=[[b.x,b.y],[b.x+b.w,b.y],[b.x+b.w,b.y+b.h],[b.x,b.y+b.h]].map(function(p){return rotPt(p[0],p[1],cx,cy,e.angle)});
  var xs=c.map(function(p){return p[0]}),ys=c.map(function(p){return p[1]});
  var x1=Math.min.apply(0,xs),y1=Math.min.apply(0,ys);return {x:x1,y:y1,w:Math.max.apply(0,xs)-x1,h:Math.max.apply(0,ys)-y1};
}
function unionBox(list){
  if(!list.length)return null;var x1=1e9,y1=1e9,x2=-1e9,y2=-1e9;
  list.forEach(function(e){var b=aabb(e);x1=Math.min(x1,b.x);y1=Math.min(y1,b.y);x2=Math.max(x2,b.x+b.w);y2=Math.max(y2,b.y+b.h)});
  return {x:x1,y:y1,w:x2-x1,h:y2-y1};
}
function absPts(e){return e.points.map(function(p){return [e.x+p[0],e.y+p[1]]})}
function renorm(e){ /* make points start at the bbox min without moving anything */
  var q=ptBounds(e);if(!q[0]&&!q[1])return;
  e.x+=q[0];e.y+=q[1];e.points=e.points.map(function(p){return [p[0]-q[0],p[1]-q[1]]});
}
function segDist(px,py,ax,ay,bx,by){
  var dx=bx-ax,dy=by-ay,l=dx*dx+dy*dy,t=l?clamp(((px-ax)*dx+(py-ay)*dy)/l,0,1):0;
  return Math.hypot(px-(ax+t*dx),py-(ay+t*dy));
}
function inPoly(x,y,poly){
  var c=false;for(var i=0,j=poly.length-1;i<poly.length;j=i++){
    var xi=poly[i][0],yi=poly[i][1],xj=poly[j][0],yj=poly[j][1];
    if(((yi>y)!==(yj>y))&&(x<(xj-xi)*(y-yi)/(yj-yi)+xi))c=!c}
  return c;
}
function diamondVerts(b){return [[b.x+b.w/2,b.y],[b.x+b.w,b.y+b.h/2],[b.x+b.w/2,b.y+b.h],[b.x,b.y+b.h/2]]}
function filled(e){return e.backgroundColor&&e.backgroundColor!=='transparent'}

/* ---------------------------- text measuring ---------------------------- */
var mctx=D.createElement('canvas').getContext('2d');
function fontStr(size,fam){return size+'px '+(FONTS[fam]||FONTS.hand)}
function wrapText(text,font,maxW){
  mctx.font=font;var out=[];
  String(text).split('\n').forEach(function(par){
    if(maxW==null||maxW<=0){out.push(par);return}
    var words=par.split(' '),line='';
    words.forEach(function(w){
      var t=line?line+' '+w:w;
      if(mctx.measureText(t).width<=maxW||!line){
        if(mctx.measureText(t).width>maxW&&!line){ /* break a very long word */
          var cur='';for(var i=0;i<w.length;i++){if(mctx.measureText(cur+w[i]).width>maxW&&cur){out.push(cur);cur=''}cur+=w[i]}line=cur}
        else line=t;
      }else{out.push(line);line=w}
    });
    out.push(line);
  });
  return out;
}
function fitText(e){
  var font=fontStr(e.fontSize,e.fontFamily);mctx.font=font;
  var lines;
  if(e.autoResize!==false){lines=String(e.text).split('\n');var w=0;lines.forEach(function(l){w=Math.max(w,mctx.measureText(l).width)});e.width=Math.max(w,6)}
  else lines=wrapText(e.text,font,e.width);
  e.height=Math.max(1,lines.length)*e.fontSize*LH;e.__lines=lines;e.__fk=font+'|'+e.text+'|'+e.width;
}
function textLines(e){var k=fontStr(e.fontSize,e.fontFamily)+'|'+e.text+'|'+e.width;if(!e.__lines||e.__fk!==k)fitText(e);return e.__lines}

/* ---------------------------- element factory ---------------------------- */
function mkEl(type,x,y){
  var c=S.cur;
  var e={id:uid(),type:type,x:x,y:y,width:0,height:0,angle:0,strokeColor:c.stroke,backgroundColor:c.bg,fillStyle:c.fill,strokeWidth:c.sw,strokeStyle:c.ss,
         roughness:c.rough,opacity:c.opacity,roundness:c.round,seed:rnd(),groupIds:[],link:null};
  if(type==='line'||type==='arrow'||type==='freedraw'){e.points=[[0,0]];e.roundness=type==='freedraw'?false:c.roundLine}
  if(type==='arrow'){e.startArrowhead=c.aStart;e.endArrowhead=c.aEnd;e.arrowType=c.aType;e.startBinding=null;e.endBinding=null}
  if(type==='text'){e.text='';e.fontSize=c.fontSize;e.fontFamily=c.font;e.textAlign=c.align;e.autoResize=true;e.backgroundColor='transparent'}
  if(type==='note'){e.backgroundColor=c.noteBg;e.strokeColor=c.noteColor;e.fillStyle='solid';e.roundness=true;e.text='';e.fontSize=c.fontSize;e.fontFamily=c.font;e.textAlign='left';e.width=200;e.height=200}
  if(type==='frame'){e.name='';e.backgroundColor='transparent'}
  if(type==='filecard'){e.name='';e.size=0;e.mime='';e.fileId=null;e.width=320;e.height=96;e.roughness=0}
  if(type==='rectangle'||type==='diamond'||type==='ellipse'){e.label='';e.fontSize=c.fontSize;e.fontFamily=c.font;e.textAlign='center'}
  return e;
}
function byId(id){for(var i=0;i<S.els.length;i++)if(S.els[i].id===id)return S.els[i];return null}
function selEls(){return S.els.filter(function(e){return S.sel.has(e.id)})}

/* ---------------------------- hand-drawn rendering ---------------------------- */
var ctxDark=false;
function C(c){return ctxDark?dm(c):c}
function dashFor(e){var s=e.strokeWidth;return e.strokeStyle==='dashed'?[s*2+6,s*2+6]:e.strokeStyle==='dotted'?[.1,s*2+4]:[]}
function applyStroke(g,e){g.strokeStyle=C(e.strokeColor);g.lineWidth=e.strokeWidth;g.lineCap='round';g.lineJoin='round';g.setLineDash(dashFor(e))}
function pathRounded(g,x,y,w,h,r){
  r=Math.max(0,Math.min(r,w/2,h/2));g.beginPath();
  if(r<=0){g.rect(x,y,w,h);return}
  g.moveTo(x+r,y);g.arcTo(x+w,y,x+w,y+h,r);g.arcTo(x+w,y+h,x,y+h,r);g.arcTo(x,y+h,x,y,r);g.arcTo(x,y,x+w,y,r);g.closePath();
}
function radiusFor(e,w,h){return e.roundness?Math.min(Math.min(w,h)*.25,32):0}
function pathPoly(g,v){g.beginPath();g.moveTo(v[0][0],v[0][1]);for(var i=1;i<v.length;i++)g.lineTo(v[i][0],v[i][1]);g.closePath()}
function spline(g,pts,closed,begin){
  var n=pts.length;if(n<2)return;if(begin)g.moveTo(pts[0][0],pts[0][1]);
  function get(i){return closed?pts[(i%n+n)%n]:pts[Math.max(0,Math.min(n-1,i))]}
  var last=closed?n:n-1;
  for(var i=0;i<last;i++){var p0=get(i-1),p1=get(i),p2=get(i+1),p3=get(i+2);
    g.bezierCurveTo(p1[0]+(p2[0]-p0[0])/6,p1[1]+(p2[1]-p0[1])/6,p2[0]-(p3[0]-p1[0])/6,p2[1]-(p3[1]-p1[1])/6,p2[0],p2[1])}
}
function wobble(a,b,rng,amt,endAmt){
  var L=Math.hypot(b[0]-a[0],b[1]-a[1]),n=Math.max(1,Math.round(L/48)),nx=-(b[1]-a[1])/(L||1),ny=(b[0]-a[0])/(L||1),out=[];
  for(var i=0;i<=n;i++){var t=i/n,x=a[0]+(b[0]-a[0])*t,y=a[1]+(b[1]-a[1])*t;
    if(i===0||i===n){x+=jit(rng,endAmt);y+=jit(rng,endAmt)}else{var o=jit(rng,amt);x+=nx*o;y+=ny*o}
    out.push([x,y])}
  return out;
}
function scaleOf(b){return clamp(Math.max(b.w,b.h)/220,.35,1.5)}
function passes(e){return e.roughness>=1?2:1}
function roughPoly(g,v,closed,e,rng,sc){
  var r=e.roughness,amt=r*1.15*sc,endAmt=r*1.5*sc,np=passes(e);
  for(var p=0;p<np;p++){g.beginPath();var m=closed?v.length:v.length-1;
    for(var i=0;i<m;i++)spline(g,wobble(v[i],v[(i+1)%v.length],rng,amt,endAmt),false,true);g.stroke()}
}
function roundedOutline(v,rad){
  var n=v.length,out=[];
  for(var i=0;i<n;i++){
    var p=v[(i+n-1)%n],c=v[i],nx=v[(i+1)%n],d1=dist(p,c)||1,d2=dist(c,nx)||1,r=Math.min(rad,d1/2,d2/2);
    var a=[c[0]+(p[0]-c[0])*r/d1,c[1]+(p[1]-c[1])*r/d1],b=[c[0]+(nx[0]-c[0])*r/d2,c[1]+(nx[1]-c[1])*r/d2];
    for(var k=0;k<=4;k++){var t=k/4,u=1-t;out.push([u*u*a[0]+2*u*t*c[0]+t*t*b[0],u*u*a[1]+2*u*t*c[1]+t*t*b[1]])}
  }
  return out;
}
function densify(pts,closed,maxGap){
  var out=[],n=pts.length;
  for(var i=0;i<n;i++){var a=pts[i],b=pts[(i+1)%n];out.push(a);if(!closed&&i===n-1)break;
    var d=dist(a,b),k=Math.floor(d/maxGap);for(var j=1;j<=k;j++){var t=j/(k+1);out.push([a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t])}}
  return out;
}
function roughSmoothClosed(g,pts,e,rng,sc){
  var r=e.roughness,amt=r*1.1*sc,np=passes(e),n=pts.length;
  for(var p=0;p<np;p++){
    var k=Math.floor(rng()*n),pp=[];
    for(var i=0;i<n+(np>1?3:0);i++){var q=pts[(i+k)%n];pp.push([q[0]+jit(rng,amt),q[1]+jit(rng,amt)])}
    g.beginPath();
    if(np>1)spline(g,pp,false,true);else spline(g,pp,true,true);
    g.stroke();
  }
}
function ellipsePts(b){
  var rx=b.w/2,ry=b.h/2,n=clamp(Math.round(Math.PI*(rx+ry)/22),14,72),out=[];
  for(var i=0;i<n;i++){var a=i/n*PI*2;out.push([b.x+rx+Math.cos(a)*rx,b.y+ry+Math.sin(a)*ry])}
  return out;
}
function hatch(g,b,e,col){
  var gap=Math.max(5,e.strokeWidth*4+3),rng=mulberry(e.seed+7),diag=Math.hypot(b.w,b.h),cx=b.x+b.w/2,cy=b.y+b.h/2;
  g.strokeStyle=col;g.lineWidth=Math.max(1,e.strokeWidth*.55);g.lineCap='round';g.setLineDash([]);
  (e.fillStyle==='cross-hatch'?[-.72,.72]:[-.72]).forEach(function(a){
    g.save();g.translate(cx,cy);g.rotate(a);g.beginPath();
    for(var y=-diag/2;y<=diag/2;y+=gap){var j=e.roughness?jit(rng,.7*e.roughness):0;g.moveTo(-diag/2,y+j);g.lineTo(diag/2,y+j+(e.roughness?jit(rng,1.2):0))}
    g.stroke();g.restore();
  });
}
function fillClean(g,e,b,pathFn){
  if(!filled(e))return;var col=C(e.backgroundColor);pathFn();
  if(e.fillStyle==='solid'){g.fillStyle=col;g.fill();return}
  g.save();g.clip();hatch(g,b,e,col);g.restore();
}
function drawLabel(g,e,b,maxW){
  if(!e.label||(S.editing===e&&S.editKind==='label'))return;
  var font=fontStr(e.fontSize,e.fontFamily),lines=wrapText(e.label,font,maxW),lh=e.fontSize*LH;
  g.fillStyle=C(e.strokeColor);g.font=font;g.textAlign='center';g.textBaseline='top';g.setLineDash([]);
  var y0=b.y+b.h/2-lines.length*lh/2;
  lines.forEach(function(l,i){g.fillText(l,b.x+b.w/2,y0+i*lh+(lh-e.fontSize)/2)});
}
function drawShape(g,e){
  var b=bounds(e),r=e.roughness,rng=mulberry(e.seed),sc=scaleOf(b);
  if(e.type==='rectangle'){
    var rad=radiusFor(e,b.w,b.h);
    fillClean(g,e,b,function(){pathRounded(g,b.x,b.y,b.w,b.h,rad)});
    applyStroke(g,e);
    if(!r){pathRounded(g,b.x,b.y,b.w,b.h,rad);g.stroke()}
    else{var v=[[b.x,b.y],[b.x+b.w,b.y],[b.x+b.w,b.y+b.h],[b.x,b.y+b.h]];
      if(rad>0)roughSmoothClosed(g,densify(roundedOutline(v,rad),true,56),e,rng,sc);else roughPoly(g,v,true,e,rng,sc)}
    drawLabel(g,e,b,b.w-18);
  }else if(e.type==='diamond'){
    var dv=diamondVerts(b),drad=e.roundness?Math.min(Math.min(b.w,b.h)*.2,28):0;
    fillClean(g,e,b,function(){if(drad>0){var o=roundedOutline(dv,drad);g.beginPath();g.moveTo(o[0][0],o[0][1]);for(var i=1;i<o.length;i++)g.lineTo(o[i][0],o[i][1]);g.closePath()}else pathPoly(g,dv)});
    applyStroke(g,e);
    if(!r){if(drad>0){var o2=roundedOutline(dv,drad);g.beginPath();g.moveTo(o2[0][0],o2[0][1]);for(var j=1;j<o2.length;j++)g.lineTo(o2[j][0],o2[j][1]);g.closePath();g.stroke()}else{pathPoly(g,dv);g.stroke()}}
    else{if(drad>0)roughSmoothClosed(g,densify(roundedOutline(dv,drad),true,56),e,rng,sc);else roughPoly(g,dv,true,e,rng,sc)}
    drawLabel(g,e,b,b.w*.55);
  }else{ /* ellipse */
    fillClean(g,e,b,function(){g.beginPath();g.ellipse(b.x+b.w/2,b.y+b.h/2,Math.max(.1,b.w/2),Math.max(.1,b.h/2),0,0,PI*2)});
    applyStroke(g,e);
    if(!r){g.beginPath();g.ellipse(b.x+b.w/2,b.y+b.h/2,Math.max(.1,b.w/2),Math.max(.1,b.h/2),0,0,PI*2);g.stroke()}
    else roughSmoothClosed(g,ellipsePts(b),e,rng,sc);
    drawLabel(g,e,b,b.w*.7);
  }
}
function arrowheadPath(g,e,tip,from,kind){
  var dx=tip[0]-from[0],dy=tip[1]-from[1],L=Math.hypot(dx,dy)||1,ux=dx/L,uy=dy/L,sw=e.strokeWidth,len=Math.min(L*.6,12+sw*4.5),ang=PI/9;
  g.save();g.setLineDash([]);g.lineJoin='round';
  var col=C(e.strokeColor);g.strokeStyle=col;g.fillStyle=col;
  var c1=Math.cos(ang),s1=Math.sin(ang);
  function side(sgn){return [tip[0]-len*(ux*c1-sgn*uy*s1),tip[1]-len*(uy*c1+sgn*ux*s1)]}
  if(kind==='arrow'){var p1=side(1),p2=side(-1);g.beginPath();g.moveTo(p1[0],p1[1]);g.lineTo(tip[0],tip[1]);g.lineTo(p2[0],p2[1]);g.stroke()}
  else if(kind==='triangle'){var q1=side(1),q2=side(-1);g.beginPath();g.moveTo(tip[0],tip[1]);g.lineTo(q1[0],q1[1]);g.lineTo(q2[0],q2[1]);g.closePath();g.fill();g.stroke()}
  else if(kind==='bar'){var h2=len*.5;g.beginPath();g.moveTo(tip[0]-uy*h2,tip[1]+ux*h2);g.lineTo(tip[0]+uy*h2,tip[1]-ux*h2);g.stroke()}
  else if(kind==='dot'||kind==='circle'){var r=len*.32+sw*.4;g.beginPath();g.arc(tip[0]-ux*r,tip[1]-uy*r,r,0,PI*2);if(kind==='dot')g.fill();else{g.save();g.fillStyle=ctxDark?'#121212':'#ffffff';g.fill();g.restore();g.stroke()}}
  g.restore();
}
function linearPath(e){ /* absolute control points actually drawn */
  var p=absPts(e);
  if(e.type==='arrow'&&e.arrowType==='elbow'&&p.length===2){
    var a=p[0],b=p[1];
    if(Math.abs(b[0]-a[0])>=Math.abs(b[1]-a[1])){var mx=(a[0]+b[0])/2;return [a,[mx,a[1]],[mx,b[1]],b]}
    var my=(a[1]+b[1])/2;return [a,[a[0],my],[b[0],my],b];
  }
  return p;
}
function drawLinear(g,e){
  var p=linearPath(e);if(p.length<2)return;
  var rng=mulberry(e.seed),b=bounds(e),sc=scaleOf(b),r=e.roughness;
  if(e.type==='line'&&p.length>2&&filled(e)&&dist(p[0],p[p.length-1])<Math.max(8,e.strokeWidth*3)){
    g.beginPath();g.moveTo(p[0][0],p[0][1]);for(var i=1;i<p.length;i++)g.lineTo(p[i][0],p[i][1]);g.closePath();
    var bb=bounds(e);fillClean(g,e,bb,function(){g.beginPath();g.moveTo(p[0][0],p[0][1]);for(var k=1;k<p.length;k++)g.lineTo(p[k][0],p[k][1]);g.closePath()});
  }
  applyStroke(g,e);
  var curved=e.roundness&&p.length>2&&e.arrowType!=='elbow';
  if(!r){g.beginPath();if(curved)spline(g,p,false,true);else{g.moveTo(p[0][0],p[0][1]);for(var j=1;j<p.length;j++)g.lineTo(p[j][0],p[j][1])}g.stroke()}
  else{
    var amt=r*1.0*sc,endAmt=r*1.3*sc,np=passes(e);
    for(var ps=0;ps<np;ps++){g.beginPath();
      if(curved){var d=densify(p,false,60).map(function(q,ix,arr){return (ix===0||ix===arr.length-1)?[q[0]+jit(rng,endAmt),q[1]+jit(rng,endAmt)]:[q[0]+jit(rng,amt*.6),q[1]+jit(rng,amt*.6)]});spline(g,d,false,true)}
      else for(var s=0;s<p.length-1;s++)spline(g,wobble(p[s],p[s+1],rng,amt,endAmt),false,true);
      g.stroke()}
  }
  if(e.type==='arrow'){
    var n=p.length,endFrom=p[n-2],startFrom=p[1];
    if(e.endArrowhead)arrowheadPath(g,e,p[n-1],endFrom,e.endArrowhead);
    if(e.startArrowhead)arrowheadPath(g,e,p[0],startFrom,e.startArrowhead);
  }
}
function drawFree(g,e){
  var pts=e.points,n=pts.length;if(!n)return;
  g.fillStyle=C(e.strokeColor);g.setLineDash([]);
  if(n<3){g.beginPath();g.arc(e.x+pts[0][0]+(n>1?(pts[1][0]-pts[0][0])/2:0),e.y+pts[0][1]+(n>1?(pts[1][1]-pts[0][1])/2:0),e.strokeWidth*1.1+.4,0,PI*2);g.fill();return}
  var base=(e.strokeWidth*2.1+.7)/2,L=[],R=[],prs=e.pressures;
  for(var i=0;i<n;i++){
    var a=pts[Math.max(0,i-1)],b=pts[Math.min(n-1,i+1)],dx=b[0]-a[0],dy=b[1]-a[1],l=Math.hypot(dx,dy)||1,nx=-dy/l,ny=dx/l;
    var seg=Math.hypot(pts[i][0]-pts[Math.max(0,i-1)][0],pts[i][1]-pts[Math.max(0,i-1)][1]);
    var f=prs&&prs.length===n&&prs[i]?clamp(.35+prs[i]*1.1,.4,1.5):clamp(1.2-seg/16,.5,1.15);
    var tp=Math.min(1,(i+1)/6,(n-i)/9);f*=.3+.7*tp;
    var r=base*f,x=e.x+pts[i][0],y=e.y+pts[i][1];
    L.push([x+nx*r,y+ny*r]);R.push([x-nx*r,y-ny*r]);
  }
  var poly=L.concat(R.reverse());
  g.beginPath();g.moveTo((poly[0][0]+poly[1][0])/2,(poly[0][1]+poly[1][1])/2);
  for(var k=1;k<poly.length-1;k++)g.quadraticCurveTo(poly[k][0],poly[k][1],(poly[k][0]+poly[k+1][0])/2,(poly[k][1]+poly[k+1][1])/2);
  g.closePath();g.fill();
}
function drawText(g,e){
  var lines=textLines(e),lh=e.fontSize*LH;
  g.fillStyle=C(e.strokeColor);g.font=fontStr(e.fontSize,e.fontFamily);g.textBaseline='top';g.textAlign=e.textAlign||'left';g.setLineDash([]);
  var x=e.textAlign==='center'?e.x+e.width/2:e.textAlign==='right'?e.x+e.width:e.x;
  lines.forEach(function(l,i){g.fillText(l,x,e.y+i*lh+(lh-e.fontSize)/2)});
}
function drawNote(g,e){
  var b=bounds(e),rad=Math.min(14,b.w/6);
  g.save();g.shadowColor=ctxDark?'rgba(0,0,0,.55)':'rgba(0,0,0,.28)';g.shadowBlur=14;g.shadowOffsetY=5;
  pathRounded(g,b.x,b.y,b.w,b.h,rad);g.fillStyle=C(e.backgroundColor);g.fill();g.restore();
  if(!e.text||S.editing===e)return;
  var size=e.fontSize,lines,pad=14,lh;
  for(;;){var font=fontStr(size,e.fontFamily);lines=wrapText(e.text,font,b.w-pad*2);lh=size*LH;if(lines.length*lh<=b.h-pad*2||size<=11)break;size-=1}
  g.fillStyle=C(e.strokeColor);g.font=fontStr(size,e.fontFamily);g.textBaseline='top';g.textAlign='left';
  lines.forEach(function(l,i){g.fillText(l,b.x+pad,b.y+pad+i*lh+(lh-size)/2)});
}
function drawFrame(g,e){
  var b=bounds(e);g.save();
  g.strokeStyle=ctxDark?'#8a8a95':'#868e96';g.lineWidth=1.2/S.z;g.setLineDash([]);
  pathRounded(g,b.x,b.y,b.w,b.h,4/S.z);g.stroke();
  var fs=clamp(14/S.z,10,48);g.font=fontStr(fs,'sans');g.fillStyle=ctxDark?'#a0a0ab':'#868e96';g.textAlign='left';g.textBaseline='bottom';
  g.fillText(e.name||'Frame',b.x,b.y-4/S.z);g.restore();
}
function drawEmbed(g,e){
  var b=bounds(e);pathRounded(g,b.x,b.y,b.w,b.h,10);g.fillStyle=ctxDark?'#232329':'#f4f4f6';g.fill();
  g.strokeStyle=ctxDark?'#4a4a55':'#ced4da';g.lineWidth=1.5;g.setLineDash([]);g.stroke();
  var host=e.link||'';try{host=new URL(e.link).host}catch(_){}
  g.textAlign='center';g.textBaseline='middle';g.fillStyle=ctxDark?'#e6e6ea':'#343a40';g.font=fontStr(Math.min(22,b.h/4),'sans');
  g.fillText('\u2197  '+host,b.x+b.w/2,b.y+b.h/2-8);
  g.font=fontStr(Math.min(14,b.h/6),'sans');g.fillStyle=ctxDark?'#9a9aa6':'#868e96';g.fillText('double-click to open',b.x+b.w/2,b.y+b.h/2+16);
}
function getImg(id){
  var c=imgCache[id];if(c)return c;
  var src=S.files[id];if(!src)return null;
  var im=new Image();c=imgCache[id]={img:im,ok:false};im.onload=function(){c.ok=true;dirty()};im.src=src;return c;
}
function drawImageEl(g,e){
  var b=bounds(e),c=getImg(e.fileId);
  if(c&&c.ok)g.drawImage(c.img,b.x,b.y,b.w,b.h);
  else{g.strokeStyle='#888';g.lineWidth=1;g.setLineDash([4,4]);g.strokeRect(b.x,b.y,b.w,b.h)}
}
function drawElement(g,e){
  if(e.__gone)return;
  g.save();g.globalAlpha=clamp(e.opacity/100,0,1)*(e.__erasing?.2:1);
  if(e.angle){var c=center(e);g.translate(c[0],c[1]);g.rotate(e.angle);g.translate(-c[0],-c[1])}
  switch(e.type){
    case 'rectangle':case 'diamond':case 'ellipse':drawShape(g,e);break;
    case 'line':case 'arrow':drawLinear(g,e);break;
    case 'freedraw':drawFree(g,e);break;
    case 'text':if(S.editing!==e)drawText(g,e);break;
    case 'note':drawNote(g,e);break;
    case 'frame':drawFrame(g,e);break;
    case 'embed':drawEmbed(g,e);break;
    case 'image':drawImageEl(g,e);break;
    case 'filecard':drawFileCard(g,e);break;
  }
  g.restore();
}

/* ---------------------------- hit testing ---------------------------- */
function hitEl(e,x,y,tol){
  if(e.__gone)return false;
  var b=bounds(e),c=[b.x+b.w/2,b.y+b.h/2];
  if(e.angle){var q=rotPt(x,y,c[0],c[1],-e.angle);x=q[0];y=q[1]}
  var t=tol+e.strokeWidth/2;
  switch(e.type){
    case 'text':case 'image':case 'note':case 'embed':case 'filecard':return x>=b.x-tol&&x<=b.x+b.w+tol&&y>=b.y-tol&&y<=b.y+b.h+tol;
    case 'frame':{var inside=x>=b.x&&x<=b.x+b.w&&y>=b.y&&y<=b.y+b.h,ex=x>=b.x-t&&x<=b.x+b.w+t&&y>=b.y-t&&y<=b.y+b.h+t;
      var nearEdge=ex&&(Math.abs(x-b.x)<=t||Math.abs(x-b.x-b.w)<=t||Math.abs(y-b.y)<=t||Math.abs(y-b.y-b.h)<=t);
      var title=x>=b.x&&x<=b.x+120/S.z&&y>=b.y-22/S.z&&y<=b.y;return nearEdge||title||(inside&&false)}
    case 'rectangle':{
      var fx=x>=b.x-t&&x<=b.x+b.w+t&&y>=b.y-t&&y<=b.y+b.h+t;if(!fx)return false;
      if(filled(e)||e.label)return true;
      return Math.abs(x-b.x)<=t||Math.abs(x-b.x-b.w)<=t||Math.abs(y-b.y)<=t||Math.abs(y-b.y-b.h)<=t}
    case 'diamond':{
      var v=diamondVerts(b);if(filled(e)||e.label){if(inPoly(x,y,v))return true}
      for(var i=0;i<4;i++){var a=v[i],d=v[(i+1)%4];if(segDist(x,y,a[0],a[1],d[0],d[1])<=t)return true}return false}
    case 'ellipse':{
      var rx=Math.max(1,b.w/2),ry=Math.max(1,b.h/2),nx=(x-c[0])/rx,ny=(y-c[1])/ry,k=Math.hypot(nx,ny);
      if(filled(e)||e.label)return k<=1+t/Math.min(rx,ry);
      return Math.abs(k-1)*Math.min(rx,ry)<=t+1}
    case 'line':case 'arrow':case 'freedraw':{
      var p=e.type==='freedraw'?absPts(e):linearPath(e),tt=e.type==='freedraw'?tol+e.strokeWidth:t;
      if(p.length===1)return Math.hypot(x-p[0][0],y-p[0][1])<=tt+2;
      for(var j=0;j<p.length-1;j++)if(segDist(x,y,p[j][0],p[j][1],p[j+1][0],p[j+1][1])<=tt)return true;
      if(e.type==='line'&&filled(e)&&p.length>2&&inPoly(x,y,p))return true;
      return false}
  }
  return false;
}
function hitTest(x,y,tol,skip){
  for(var i=S.els.length-1;i>=0;i--){var e=S.els[i];if(skip&&skip(e))continue;if(hitEl(e,x,y,tol))return e}
  return null;
}
function pointInside(e,x,y,pad){ /* for arrow binding: is the point inside the (padded) shape? */
  var b=bounds(e);if(e.angle){var c=center(e),q=rotPt(x,y,c[0],c[1],-e.angle);x=q[0];y=q[1]}
  if(x<b.x-pad||x>b.x+b.w+pad||y<b.y-pad||y>b.y+b.h+pad)return false;
  if(e.type==='ellipse'){var rx=b.w/2+pad,ry=b.h/2+pad;return Math.pow((x-b.x-b.w/2)/rx,2)+Math.pow((y-b.y-b.h/2)/ry,2)<=1}
  if(e.type==='diamond'){var dx=Math.abs(x-b.x-b.w/2)/(b.w/2+pad),dy=Math.abs(y-b.y-b.h/2)/(b.h/2+pad);return dx+dy<=1}
  return true;
}
var BINDABLE={rectangle:1,diamond:1,ellipse:1,text:1,image:1,note:1,embed:1};
function edgePoint(s,toward){ /* where a ray from the shape centre towards a point leaves the shape (plus a small gap) */
  var b=bounds(s),c=[b.x+b.w/2,b.y+b.h/2];
  var tw=s.angle?rotPt(toward[0],toward[1],c[0],c[1],-s.angle):toward;
  var dx=tw[0]-c[0],dy=tw[1]-c[1],L=Math.hypot(dx,dy);
  if(L<1e-6)return [c[0],b.y];
  var ux=dx/L,uy=dy/L,gap=5,k;
  if(s.type==='ellipse'){var rx=b.w/2+gap,ry=b.h/2+gap;k=1/Math.sqrt(ux*ux/(rx*rx)+uy*uy/(ry*ry))}
  else if(s.type==='diamond'){var hx=b.w/2+gap,hy=b.h/2+gap;k=1/(Math.abs(ux)/hx+Math.abs(uy)/hy)}
  else{var hw=b.w/2+gap,hh=b.h/2+gap,kx=ux?hw/Math.abs(ux):1e9,ky=uy?hh/Math.abs(uy):1e9;k=Math.min(kx,ky)}
  var p=[c[0]+ux*k,c[1]+uy*k];
  return s.angle?rotPt(p[0],p[1],c[0],c[1],s.angle):p;
}
function dirtyFlag(){}


/* ---------------------------- view (zoom / scroll, bounded) ---------------------------- */
var LIM=12000;                 /* the canvas is "almost infinite": 24,000 x 24,000 units */
var ZMAX=8;
function zMin(){return clamp(Math.max(cssW,cssH,300)/(LIM*2),.04,.5)}
function clampView(){
  S.z=clamp(S.z,zMin(),ZMAX);
  var vw=cssW/S.z,vh=cssH/S.z;
  S.sx=vw>=LIM*2?-vw/2+0:clamp(S.sx,-LIM,LIM-vw);
  S.sy=vh>=LIM*2?-vh/2+0:clamp(S.sy,-LIM,LIM-vh);
}
function w2s(x,y){return [(x-S.sx)*S.z,(y-S.sy)*S.z]}
function s2w(px,py){return [S.sx+px/S.z,S.sy+py/S.z]}
function inWorld(v){return clamp(v,-LIM,LIM)}
function setView(sx,sy,z){S.sx=sx;S.sy=sy;if(z)S.z=z;clampView();dirty();saveSoon();updateZoomLabel()}
function zoomAt(px,py,nz){
  nz=clamp(nz,zMin(),ZMAX);var w=s2w(px,py);S.z=nz;S.sx=w[0]-px/nz;S.sy=w[1]-py/nz;clampView();dirty();saveSoon();updateZoomLabel();positionTa();
}
function zoomBy(f){zoomAt(cssW/2,cssH/2,S.z*f)}
function fitBox(box,pad,maxZ){
  if(!box)return;pad=pad==null?60:pad;
  var z=clamp(Math.min((cssW-pad*2)/Math.max(box.w,20),(cssH-pad*2)/Math.max(box.h,20)),zMin(),maxZ||2);
  S.z=z;S.sx=box.x+box.w/2-cssW/z/2;S.sy=box.y+box.h/2-cssH/z/2;clampView();dirty();saveSoon();updateZoomLabel();
}
function fitAll(){var v=S.els.filter(function(e){return !e.__gone});if(!v.length){setView(-cssW/2,-cssH/2,1);return}fitBox(unionBox(v),70,1.5)}

/* ---------------------------- theme ---------------------------- */
function computeDark(){
  if(S.theme==='dark')return true;if(S.theme==='light')return false;
  var b=D.body,v='';
  try{v=getComputedStyle(b).getPropertyValue('--bg').trim()}catch(e){}
  if(v&&/^(#|rgb)/i.test(v))return lum(v)<.3;
  return !(b.classList.contains('light')||b.classList.contains('jlight'));
}
function readAccent(){
  var a='';try{a=getComputedStyle(D.body).getPropertyValue('--ai').trim()}catch(e){}
  S.accent=/^(#|rgb)/i.test(a)?a:'#6965db';
  try{root&&root.style.setProperty('--dr-acfg',lum(S.accent)>.42?'#111':'#fff')}catch(e){}
}
function canvasBgColor(){
  if(S.bgPick==null)return S.theme==='auto'?null:CANVAS_BG[S.theme][0];
  return typeof S.bgPick==='number'?CANVAS_BG[S.dark?'dark':'light'][S.bgPick]:S.bgPick;
}
function updateStage(){
  var st=stage.style,z=S.z,col=canvasBgColor(),dark=S.dark;
  var gsz=GRID*z;while(gsz<10)gsz*=2;
  var ox=-((S.sx*z)%gsz),oy=-((S.sy*z)%gsz);
  var imgs=[],sizes=[],poss=[];
  if(col){st.backgroundColor=col}else{st.backgroundColor='var(--bg,'+(dark?'#121212':'#fff')+')'}
  if(S.grid){
    var gc=dark?'rgba(255,255,255,.075)':'rgba(0,0,0,.085)';
    imgs.push('linear-gradient(to right,'+gc+' 1px,transparent 1px)','linear-gradient(to bottom,'+gc+' 1px,transparent 1px)');
    sizes.push(gsz+'px '+gsz+'px',gsz+'px '+gsz+'px');poss.push(ox+'px '+oy+'px',ox+'px '+oy+'px');
  }else if(!col){ /* theme paper dots */
    var dc=dark?'rgba(255,255,255,.12)':'rgba(0,0,0,.13)';
    imgs.push('radial-gradient('+dc+' 1.1px,transparent 1.5px)');sizes.push(gsz+'px '+gsz+'px');poss.push(ox+'px '+oy+'px');
  }
  st.backgroundImage=imgs.join(',')||'none';st.backgroundSize=sizes.join(',');st.backgroundPosition=poss.join(',');
  root.classList.toggle('dr-dark',dark);root.classList.toggle('dr-light',!dark);
}

/* ---------------------------- render ---------------------------- */
function dirty(){if(!rafPending){rafPending=true;rafId=requestAnimationFrame(render)}}
function paintNow(){if(rafId){cancelAnimationFrame(rafId);rafId=0}rafPending=false;render()}
function sizeCanvas(){
  var r=stage.getBoundingClientRect(),nw=Math.max(1,Math.round(r.width)),nh=Math.max(1,Math.round(r.height)),ndpr=Math.min(W.devicePixelRatio||1,2);
  if(nw===cssW&&nh===cssH&&ndpr===DPR){clampView();dirty();return}
  cssW=nw;cssH=nh;DPR=ndpr;
  cv.width=Math.round(cssW*DPR);cv.height=Math.round(cssH*DPR);cv.style.width=cssW+'px';cv.style.height=cssH+'px';
  clampView();dirty();
}
function visibleIn(e,vp){var b=aabb(e),m=40/S.z+(e.strokeWidth||0);return !(b.x>vp.x+vp.w+m||b.x+b.w<vp.x-m||b.y>vp.y+vp.h+m||b.y+b.h<vp.y-m)}
function render(){
  rafPending=false;rafId=0;if(!cv||!root||!root.isConnected)return;
  var g=ctx;S.dark=computeDark();ctxDark=S.dark;
  g.setTransform(1,0,0,1,0,0);g.clearRect(0,0,cv.width,cv.height);
  g.setTransform(DPR*S.z,0,0,DPR*S.z,-DPR*S.z*S.sx,-DPR*S.z*S.sy);
  var vp={x:S.sx,y:S.sy,w:cssW/S.z,h:cssH/S.z};
  drawWorldEdge(g);
  for(var i=0;i<S.els.length;i++){var e=S.els[i];if(visibleIn(e,vp))drawElement(g,e)}
  drawOverlay(g);
  g.setTransform(DPR,0,0,DPR,0,0);drawScrollbars(g);
  updateStage();updateWelcome();
  if(S.laser.length)dirty();
}
function drawWorldEdge(g){
  /* The red dashed border + "Edge of the canvas" label were removed on purpose. The pan limit itself still applies. */
}
function drawScrollbars(g){
  if(S.present)return;
  var vw=cssW/S.z,vh=cssH/S.z,tw=LIM*2;
  g.save();g.fillStyle=S.dark?'rgba(255,255,255,.28)':'rgba(0,0,0,.28)';
  var pad=6,hl=Math.max(30,cssW*Math.min(1,vw/tw)),hx=((S.sx+LIM)/tw)*(cssW-hl);
  if(vw<tw){g.beginPath();g.roundRect?g.roundRect(hx,cssH-pad-4,hl,4,2):g.rect(hx,cssH-pad-4,hl,4);g.fill()}
  var vl=Math.max(30,cssH*Math.min(1,vh/tw)),vy=((S.sy+LIM)/tw)*(cssH-vl);
  if(vh<tw){g.beginPath();g.roundRect?g.roundRect(cssW-pad-4,vy,4,vl,2):g.rect(cssW-pad-4,vy,4,vl);g.fill()}
  g.restore();
}
/* selection frame + handles */
function selFrame(){
  var sel=selEls();if(!sel.length)return null;
  if(sel.length===1){var e=sel[0];if(isLinear(e))return {linear:e};var b=bounds(e);return {x:b.x,y:b.y,w:b.w,h:b.h,angle:e.angle||0,el:e}}
  var u=unionBox(sel);return {x:u.x,y:u.y,w:u.w,h:u.h,angle:0,multi:true};
}
function handleList(fr){
  if(!fr||fr.linear)return [];
  var pad=7/S.z,x=fr.x-pad,y=fr.y-pad,w=fr.w+pad*2,h=fr.h+pad*2,cx=fr.x+fr.w/2,cy=fr.y+fr.h/2,a=fr.angle||0;
  var tiny=w*S.z<56||h*S.z<56;
  var def=[['nw',x,y],['ne',x+w,y],['se',x+w,y+h],['sw',x,y+h]];
  if(!tiny)def.push(['n',x+w/2,y],['e',x+w,y+h/2],['s',x+w/2,y+h],['w',x,y+h/2]);
  if(!fr.multi)def.push(['rot',x+w/2,y-26/S.z]);
  return def.map(function(d){var p=a?rotPt(d[1],d[2],cx,cy,a):[d[1],d[2]];return {name:d[0],x:p[0],y:p[1]}});
}
function linearHandles(e){
  var p=linearPath(e),out=[];if(e.type==='arrow'&&e.arrowType==='elbow'&&p.length>2&&e.points.length===2){return [{k:'pt',i:0,x:p[0][0],y:p[0][1]},{k:'pt',i:1,x:p[p.length-1][0],y:p[p.length-1][1]}]}
  for(var i=0;i<p.length;i++)out.push({k:'pt',i:i,x:p[i][0],y:p[i][1]});
  for(var j=0;j<p.length-1;j++)out.push({k:'mid',i:j,x:(p[j][0]+p[j+1][0])/2,y:(p[j][1]+p[j+1][1])/2});
  return out;
}
function drawOverlay(g){
  var z=S.z,acc=S.accent;g.save();g.setLineDash([]);
  S.findHits.forEach(function(e){var b=aabb(e);g.strokeStyle='#f59f00';g.lineWidth=3/z;g.strokeRect(b.x-4/z,b.y-4/z,b.w+8/z,b.h+8/z)});
  if(S.bindHint){var s=byId(S.bindHint);if(s){var sb=aabb(s);g.strokeStyle=acc;g.lineWidth=3/z;g.globalAlpha=.55;g.strokeRect(sb.x-5/z,sb.y-5/z,sb.w+10/z,sb.h+10/z);g.globalAlpha=1}}
  var sel=selEls(),hideSel=S.A&&(S.A.type==='draw'||S.A.type==='create'&&!S.A.keepSel);
  if(sel.length&&!hideSel&&!S.present){
    var fr=selFrame();
    g.lineWidth=1.4/z;g.strokeStyle=acc;
    if(fr&&fr.linear){
      var le=fr.linear;g.setLineDash([]);
      linearHandles(le).forEach(function(h){
        g.beginPath();g.arc(h.x,h.y,(h.k==='pt'?5:3.6)/z,0,PI*2);
        if(h.k==='pt'){g.fillStyle=S.dark?'#1b1b1f':'#fff';g.fill();g.stroke()}else{g.fillStyle=acc;g.globalAlpha=.55;g.fill();g.globalAlpha=1}});
    }else if(fr){
      sel.forEach(function(e){ /* per-element dashed outline when several */
        if(sel.length>1){var b=bounds(e),c=center(e);g.save();g.translate(c[0],c[1]);g.rotate(e.angle||0);g.translate(-c[0],-c[1]);g.setLineDash([5/z,4/z]);g.strokeRect(b.x-3/z,b.y-3/z,b.w+6/z,b.h+6/z);g.restore()}});
      var pad=7/z,cx=fr.x+fr.w/2,cy=fr.y+fr.h/2;
      g.save();g.translate(cx,cy);g.rotate(fr.angle||0);g.translate(-cx,-cy);
      g.setLineDash([]);g.strokeRect(fr.x-pad,fr.y-pad,fr.w+pad*2,fr.h+pad*2);g.restore();
      handleList(fr).forEach(function(h){
        g.beginPath();
        if(h.name==='rot')g.arc(h.x,h.y,5.2/z,0,PI*2);else{var s=4.5/z;g.save();g.translate(h.x,h.y);g.rotate(fr.angle||0);g.rect(-s,-s,s*2,s*2);g.restore()}
        g.fillStyle=S.dark?'#1b1b1f':'#fff';g.fill();g.stroke()});
    }
  }
  var m=S.marquee;if(m){g.fillStyle=acc;g.globalAlpha=.12;g.fillRect(m.x,m.y,m.w,m.h);g.globalAlpha=1;g.strokeStyle=acc;g.lineWidth=1/z;g.strokeRect(m.x,m.y,m.w,m.h)}
  if(S.lasso&&S.lasso.length>1){g.beginPath();g.moveTo(S.lasso[0][0],S.lasso[0][1]);S.lasso.forEach(function(p){g.lineTo(p[0],p[1])});g.fillStyle=acc;g.globalAlpha=.1;g.fill();g.globalAlpha=1;g.setLineDash([6/z,5/z]);g.strokeStyle=acc;g.lineWidth=1.5/z;g.stroke()}
  if(S.laser.length){
    var now=Date.now();S.laser=S.laser.filter(function(p){return now-p.t<900});
    if(S.laser.length>1){for(var i=1;i<S.laser.length;i++){var a=S.laser[i-1],b=S.laser[i],age=(now-b.t)/900;g.beginPath();g.moveTo(a.x,a.y);g.lineTo(b.x,b.y);g.strokeStyle='rgba(255,40,40,'+(1-age).toFixed(2)+')';g.lineWidth=(6-age*4)/z;g.lineCap='round';g.stroke()}}
  }
  drawLinks(g);
  g.restore();
}

/* ---------------------------- history ---------------------------- */
function repl(k,v){return k.indexOf('__')===0?undefined:v}
function snapshot(){return JSON.stringify(S.els,repl)}
function commit(){
  var s=snapshot();if(S.hist[S.hi]&&S.hist[S.hi].s===s){saveSoon();return}
  S.hist=S.hist.slice(0,S.hi+1);S.hist.push({s:s,sel:Array.from(S.sel)});
  if(S.hist.length>150)S.hist.shift();S.hi=S.hist.length-1;saveSoon();updateUndoUi();
}
function initEl(e){
  if(e.groupIds==null)e.groupIds=[];if(e.opacity==null)e.opacity=100;if(e.angle==null)e.angle=0;if(!e.seed)e.seed=rnd();
  if(e.strokeWidth==null)e.strokeWidth=2;if(e.roughness==null)e.roughness=1;if(!e.strokeStyle)e.strokeStyle='solid';if(!e.fillStyle)e.fillStyle='solid';
  if(!e.backgroundColor)e.backgroundColor='transparent';if(!e.strokeColor)e.strokeColor='#1e1e1e';
  if(e.type==='text'||e.type==='note'){if(e.text==null)e.text='';if(!e.fontSize)e.fontSize=20;if(!FONTS[e.fontFamily])e.fontFamily='hand';if(e.type==='text')fitText(e)}
  if(e.points&&!e.points.length)e.points=[[0,0]];
  return e;
}
function restoreHist(i){
  var h=S.hist[i];S.els=JSON.parse(h.s);S.els.forEach(initEl);S.sel=new Set(h.sel.filter(byId));S.multi=null;
  dirty();rebuildPanel();updateUndoUi();saveSoon();updateHint();
}
function undo(){finishEdit();if(S.hi>0){S.hi--;restoreHist(S.hi)}}
function redo(){finishEdit();if(S.hi<S.hist.length-1){S.hi++;restoreHist(S.hi)}}

/* ---------------------------- selection ---------------------------- */
function topGroup(e){return e.groupIds.length?e.groupIds[e.groupIds.length-1]:null}
function expandGroups(){
  var gs={};S.els.forEach(function(e){if(S.sel.has(e.id)){var g=topGroup(e);if(g)gs[g]=1}});
  S.els.forEach(function(e){var g=topGroup(e);if(g&&gs[g])S.sel.add(e.id)});
}
function select(ids,add){if(!add)S.sel=new Set();ids.forEach(function(id){S.sel.add(id)});expandGroups();onSel()}
function clearSel(){if(S.sel.size){S.sel=new Set();onSel()}}
function onSel(){rebuildPanel();updateHint();dirty()}

/* ---------------------------- mutations ---------------------------- */
function removeEls(ids){
  var set=new Set(ids);
  S.els=S.els.filter(function(e){return !set.has(e.id)});
  S.els.forEach(function(e){if(e.type==='arrow'){if(e.startBinding&&set.has(e.startBinding.id))e.startBinding=null;if(e.endBinding&&set.has(e.endBinding.id))e.endBinding=null}});
  ids.forEach(function(id){S.sel.delete(id)});
}
function deleteSel(){
  finishEdit();var ids=Array.from(S.sel);if(!ids.length)return;
  /* deleting frames keeps their content */
  removeEls(ids);commit();onSel();
}
function reroute(a){
  var s0=a.startBinding&&byId(a.startBinding.id),e0=a.endBinding&&byId(a.endBinding.id);
  var abs=absPts(a),n=abs.length,first=abs[0],last=abs[n-1];
  var toS=n>2?abs[1]:(e0?center(e0):last),toE=n>2?abs[n-2]:(s0?center(s0):first);
  var ns=s0?edgePoint(s0,toS):first,ne=e0?edgePoint(e0,toE):last;
  abs[0]=ns;abs[n-1]=ne;a.angle=0;a.x=ns[0];a.y=ns[1];
  a.points=abs.map(function(p){return [p[0]-ns[0],p[1]-ns[1]]});
}
function updateBound(ids){
  var set=ids instanceof Set?ids:new Set(ids);
  S.els.forEach(function(a){
    if(a.type!=='arrow')return;
    var sb=a.startBinding&&a.startBinding.id,eb=a.endBinding&&a.endBinding.id;
    if((sb&&set.has(sb))||(eb&&set.has(eb)))reroute(a);
  });
}
function bindTarget(x,y,skipId){
  var pad=10/S.z;
  for(var i=S.els.length-1;i>=0;i--){var s=S.els[i];if(s.id===skipId||!BINDABLE[s.type])continue;if(pointInside(s,x,y,pad))return s}
  return null;
}
function bindArrowEnds(a,which){
  var abs=absPts(a),n=abs.length;
  ['start','end'].forEach(function(w){
    if(which&&which!==w)return;
    var pt=w==='start'?abs[0]:abs[n-1],t=bindTarget(pt[0],pt[1],null);
    a[w==='start'?'startBinding':'endBinding']=t?{id:t.id}:null;
  });
  if(a.startBinding||a.endBinding)reroute(a);
}
function cloneEls(list,dx,dy){
  var idMap={},gMap={};list.forEach(function(e){idMap[e.id]=uid()});
  return list.map(function(e){
    var c=JSON.parse(JSON.stringify(e,repl));c.id=idMap[e.id];c.seed=rnd();c.x+=dx;c.y+=dy;
    c.groupIds=c.groupIds.map(function(g){return gMap[g]||(gMap[g]=uid())});
    if(c.startBinding)c.startBinding=idMap[c.startBinding.id]?{id:idMap[c.startBinding.id]}:null;
    if(c.endBinding)c.endBinding=idMap[c.endBinding.id]?{id:idMap[c.endBinding.id]}:null;
    return initEl(c);
  });
}
function duplicateSel(dx,dy){
  var list=selEls();if(!list.length)return;
  var c=cloneEls(list,dx==null?18:dx,dy==null?18:dy);c.forEach(function(e){S.els.push(e)});
  S.sel=new Set(c.map(function(e){return e.id}));commit();onSel();
}
function moveLayer(dir){
  var ids=S.sel;if(!ids.size)return;var arr=S.els.slice(),picked=arr.filter(function(e){return ids.has(e.id)}),rest=arr.filter(function(e){return !ids.has(e.id)});
  if(dir==='front')arr=rest.concat(picked);
  else if(dir==='back')arr=picked.concat(rest);
  else{
    arr=S.els.slice();
    if(dir==='forward'){for(var i=arr.length-2;i>=0;i--)if(ids.has(arr[i].id)&&!ids.has(arr[i+1].id)){var t=arr[i];arr[i]=arr[i+1];arr[i+1]=t}}
    else{for(var j=1;j<arr.length;j++)if(ids.has(arr[j].id)&&!ids.has(arr[j-1].id)){var u=arr[j];arr[j]=arr[j-1];arr[j-1]=u}}
  }
  S.els=arr;commit();dirty();
}
function groupSel(){
  var l=selEls();if(l.length<2)return;var g=uid();l.forEach(function(e){e.groupIds.push(g)});commit();dirty();
}
function ungroupSel(){
  selEls().forEach(function(e){e.groupIds.pop()});commit();dirty();
}
function copySel(cut){
  var l=selEls();if(!l.length)return;
  S.clip=JSON.stringify({t:'m2028-draw',els:l.map(function(e){return JSON.parse(JSON.stringify(e,repl))}),files:filesFor(l)});
  try{navigator.clipboard&&navigator.clipboard.writeText(S.clip)}catch(e){}
  if(cut)deleteSel();
}
function filesFor(l){var f={};l.forEach(function(e){if(e.type==='image'&&S.files[e.fileId])f[e.fileId]=S.files[e.fileId]});return f}
function pasteData(txt,at){
  var j;try{j=JSON.parse(txt)}catch(e){return false}
  if(!j||(j.t!=='m2028-draw'&&j.type!=='excalidraw/clipboard'))return false;
  var els=(j.els||j.elements||[]).map(function(e){return normalizeImported(e)}).filter(Boolean);if(!els.length)return false;
  Object.keys(j.files||{}).forEach(function(k){var f=j.files[k];S.files[k]=typeof f==='string'?f:f.dataURL;filesDirty=true});
  var u=unionBox(els),c=at||s2w(cssW/2,cssH/2),dx=c[0]-(u.x+u.w/2),dy=c[1]-(u.y+u.h/2);
  var cl=cloneEls(els,dx,dy);cl.forEach(function(e){S.els.push(e)});S.sel=new Set(cl.map(function(e){return e.id}));
  commit();onSel();return true;
}
function snapv(v){return S.snap&&S.grid?Math.round(v/GRID)*GRID:v}

/* ---------------------------- persistence ---------------------------- */
function saveSoon(){clearTimeout(saveT);saveT=setTimeout(saveNow,500)}
function saveNow(){
  try{
    localStorage.setItem(LS_SCENE,JSON.stringify({v:1,els:S.els,sx:S.sx,sy:S.sy,z:S.z,bgPick:S.bgPick,grid:S.grid,snap:S.snap,theme:S.theme,cur:S.cur,lock:S.lock,noteId:S.noteId||null,pen:S.penSeen,finger:S.fingerDraw},repl));
  }catch(e){banner2('Drawing could not be saved on this device (storage full). Export it to keep it.')}
  if(filesDirty){try{localStorage.setItem(LS_FILES,JSON.stringify(S.files));filesDirty=false}catch(e){banner2('Images are too large to keep between visits. Save the drawing to Notes or export it.')}}
}
function loadScene(){
  try{
    var j=JSON.parse(localStorage.getItem(LS_SCENE)||'null');
    S.files=JSON.parse(localStorage.getItem(LS_FILES)||'{}')||{};
    if(j){S.els=(j.els||[]).map(initEl);S.sx=j.sx||0;S.sy=j.sy||0;S.z=j.z||1;S.bgPick=j.bgPick==null?null:j.bgPick;S.grid=!!j.grid;S.snap=!!j.snap;S.theme=j.theme||'auto';S.lock=!!j.lock;S.noteId=j.noteId||null;S.penSeen=!!j.pen;S.fingerDraw=j.finger!==false;
      if(j.cur)Object.keys(j.cur).forEach(function(k){S.cur[k]=j.cur[k]})}
    else{S.sx=-400;S.sy=-300}
  }catch(e){S.els=[];S.sx=-400;S.sy=-300}
  try{S.lib=JSON.parse(localStorage.getItem(LS_LIB)||'[]')||[]}catch(e){S.lib=[]}
  S.hist=[{s:snapshot(),sel:[]}];S.hi=0;
}
function saveLib(){try{localStorage.setItem(LS_LIB,JSON.stringify(S.lib))}catch(e){banner2('Library is full — remove some items.')}}

/* ---------------------------- text editing ---------------------------- */
function editText(e,isNew,kind){
  finishEdit();
  S.editing=e;S.editKind=kind||(e.type==='text'?'text':e.type==='note'?'note':'label');S.editNew=!!isNew;
  ta.value=S.editKind==='label'?(e.label||''):(e.text||'');ta.style.display='block';
  S.sel=new Set([e.id]);rebuildPanel();positionTa();dirty();
  setTimeout(function(){try{ta.focus();ta.setSelectionRange(ta.value.length,ta.value.length)}catch(_){}},0);
}
function positionTa(){
  var e=S.editing;if(!e||!ta)return;var z=S.z,b=bounds(e),k=S.editKind,st=ta.style;
  var col=C2(e.strokeColor);st.color=col;st.caretColor=col;st.fontFamily=FONTS[e.fontFamily]||FONTS.hand;st.transform=e.angle?'rotate('+e.angle+'rad)':'none';
  st.transformOrigin='center center';
  var fs=e.fontSize*z;st.fontSize=fs+'px';st.lineHeight=LH;
  if(k==='text'){
    var fixed=e.autoResize===false,wpx=(fixed?e.width:Math.max(e.width,30))*z;
    mctx.font=fontStr(e.fontSize,e.fontFamily);var mw=0;ta.value.split('\n').forEach(function(l){mw=Math.max(mw,mctx.measureText(l).width)});
    if(!fixed)wpx=Math.max(wpx,(mw+e.fontSize*.8)*z);
    st.left=(e.x-S.sx)*z+'px';st.top=(e.y-S.sy)*z+'px';st.width=wpx+'px';st.textAlign=e.textAlign||'left';st.whiteSpace=fixed?'pre-wrap':'pre';
    st.height='auto';st.height=Math.max(ta.scrollHeight,fs*LH)+'px';
  }else if(k==='note'){
    st.left=(b.x-S.sx+14)*z+'px';st.top=(b.y-S.sy+14)*z+'px';st.width=(b.w-28)*z+'px';st.height=(b.h-28)*z+'px';st.textAlign='left';st.whiteSpace='pre-wrap';
  }else{
    var mwid=Math.max(60,(b.w-18)*(e.type==='ellipse'?.7:e.type==='diamond'?.55:1))*z;
    st.width=mwid+'px';st.left=(b.x+b.w/2-S.sx)*z-mwid/2+'px';st.textAlign='center';st.whiteSpace='pre-wrap';
    st.height='auto';var hh=Math.max(ta.scrollHeight,fs*LH);st.height=hh+'px';st.top=(b.y+b.h/2-S.sy)*z-hh/2+'px';
  }
}
function C2(c){return S.dark?dm(c):c}
function finishEdit(){
  var e=S.editing;if(!e)return;var v=ta.value,k=S.editKind;
  S.editing=null;ta.style.display='none';try{ta.blur()}catch(_){}
  if(k==='text'&&e.type==='text'){
    if(!v.trim())removeEls([e.id]);else{e.text=v;fitText(e)}
  }else if(k==='note'){e.text=v}
  else{e.label=v.trim()?v:''}
  commit();dirty();rebuildPanel();updateHint();
}


/* ---------------------------- input ---------------------------- */
var ptrs={};
function viewOn(){var v=D.getElementById('v-draw');return !!(v&&v.classList.contains('on'))}
function evScreen(e){var r=cv.getBoundingClientRect();return [e.clientX-r.left,e.clientY-r.top]}
function evWorld(e){var s=evScreen(e),w=s2w(s[0],s[1]);return [inWorld(w[0]),inWorld(w[1])]}
function touchy(e){return e&&e.pointerType==='touch'}
function setCursor(){
  if(!cv)return;var t=S.tool,c='default';
  if(S.space||t==='hand')c='grab';else if(t==='select')c='default';else if(t==='eraser')c='cell';else if(t==='text')c='text';else c='crosshair';
  cv.style.cursor=c;
}
function setTool(t,keepLock){
  finishEdit();if(S.multi)finishMulti();
  if(t==='image'){pickImage();return}
  if(t==='embed'){S.tool='embed'}
  S.tool=t;if(t!=='select')S.sel=new Set();
  S.marquee=null;S.lasso=null;
  rebuildToolbar();rebuildPanel();updateHint();setCursor();dirty();closePopovers();
}
function afterCreate(el){
  S.sel=new Set([el.id]);commit();
  if(!S.lock&&!keepToolAfter(el))S.tool='select';
  rebuildToolbar();onSel();setCursor();
}
function keepToolAfter(el){return false}
function normalizeEl(e){
  if(e.points)return;
  if(e.width<0){e.x+=e.width;e.width=-e.width}
  if(e.height<0){e.y+=e.height;e.height=-e.height}
}
function snapEl(e){var cp=function(a){return a};return e}

/* ---- hit helpers ---- */
function hitHandle(fr,sp){
  var r=(S.pointerType==='touch'?20:11),hs=handleList(fr);
  for(var i=0;i<hs.length;i++){var p=w2s(hs[i].x,hs[i].y);if(Math.hypot(p[0]-sp[0],p[1]-sp[1])<=r)return hs[i]}
  return null;
}
function hitLinearHandle(e,sp){
  var r=(S.pointerType==='touch'?20:11),hs=linearHandles(e),best=null;
  for(var i=0;i<hs.length;i++){var p=w2s(hs[i].x,hs[i].y),d=Math.hypot(p[0]-sp[0],p[1]-sp[1]);if(d<=r&&(!best||(hs[i].k==='pt'&&best.k!=='pt')))best=hs[i]}
  return best;
}
function shapeAt(x,y){
  for(var i=S.els.length-1;i>=0;i--){var e=S.els[i];if((e.type==='rectangle'||e.type==='diamond'||e.type==='ellipse')&&pointInside(e,x,y,0))return e}
  return null;
}
function linkAt(wp){
  for(var i=S.els.length-1;i>=0;i--){var e=S.els[i];if(!e.link)continue;var b=aabb(e),cx=b.x+b.w+12/S.z,cy=b.y-12/S.z;if(Math.hypot(wp[0]-cx,wp[1]-cy)<=12/S.z)return e}
  return null;
}
function drawLinks(g){
  var z=S.z;S.els.forEach(function(e){
    if(!e.link||e.__gone)return;var b=aabb(e),cx=b.x+b.w+12/z,cy=b.y-12/z;
    g.save();g.beginPath();g.arc(cx,cy,9/z,0,PI*2);g.fillStyle=S.dark?'#2a2a32':'#fff';g.fill();g.strokeStyle=S.accent;g.lineWidth=1.3/z;g.stroke();
    g.fillStyle=S.accent;g.font=(11/z)+'px system-ui,sans-serif';g.textAlign='center';g.textBaseline='middle';g.fillText('\u2197',cx,cy+.5/z);g.restore();
  });
}

/* ---- pinch ---- */
function cancelAction(){
  var A=S.A;if(!A)return;
  if((A.type==='create'||A.type==='draw'||A.type==='createLine')&&A.el&&!A.done)removeEls([A.el.id]);
  if(A.type==='erase')unmarkErase(A);
  S.marquee=null;S.lasso=null;S.A=null;S.bindHint=null;dirty();
}
function startPinch(){
  var ks=Object.keys(ptrs),a=ptrs[ks[0]],b=ptrs[ks[1]];
  if(S.A&&S.A.type==='move'&&S.A.moved){S.A=null}else cancelAction();
  var cx=(a.x+b.x)/2,cy=(a.y+b.y)/2;
  S.A={type:'pinch',d:Math.hypot(a.x-b.x,a.y-b.y)||1,cx:cx,cy:cy,z:S.z,wx:S.sx+cx/S.z,wy:S.sy+cy/S.z};
}
function pinchMove(){
  var ks=Object.keys(ptrs);if(ks.length<2)return;var a=ptrs[ks[0]],b=ptrs[ks[1]],A=S.A;
  var d=Math.hypot(a.x-b.x,a.y-b.y)||1,cx=(a.x+b.x)/2,cy=(a.y+b.y)/2;
  S.z=clamp(A.z*d/A.d,zMin(),ZMAX);S.sx=A.wx-cx/S.z;S.sy=A.wy-cy/S.z;clampView();dirty();saveSoon();updateZoomLabel();
}

/* ---- stylus + palm rejection ---- */
var penDown={},penUpAt=0;
function penBusy(){return Object.keys(penDown).length>0||Date.now()-penUpAt<700}
function palmish(e){return e.pointerType==='touch'&&((e.width>40&&e.height>40)||e.width>70||e.height>70)}
/* ---- pointer down ---- */
function onDown(e){
  var r=onDown0(e);
  if(S.A&&S.A.type!=='pinch'&&S.A.pid==null)S.A.pid=e.pointerId;
  return r;
}
function onDown0(e){
  if(S.present){presentTap(e);return}
  if(e.pointerType==='pen'){
    penDown[e.pointerId]=1;
    if(!S.penSeen){S.penSeen=true;S.fingerDraw=false;saveSoon();updateHint();toast('Pencil detected \u2014 it draws, one finger scrolls, two fingers zoom, and a resting palm is ignored. Change this in the menu \u2192 Finger drawing.')}
  }else if(e.pointerType==='touch'&&(penBusy()||palmish(e))){return}   /* palm rejection: ignore touches while the pen is down / just lifted / big contact */
  S.pointerType=e.pointerType;
  var sp=evScreen(e);ptrs[e.pointerId]={x:sp[0],y:sp[1],type:e.pointerType};
  try{cv.setPointerCapture(e.pointerId)}catch(_){}
  closePopovers();
  var n=Object.keys(ptrs).length;
  if(e.pointerType==='touch'&&n===2){startPinch();return}
  if(n>1)return;
  finishEdit();
  var wp=evWorld(e);S.lastWorld=wp;
  if(e.button===2)return;
  if(e.pointerType==='pen'&&((e.buttons&32)||e.button===5)){S.A={type:'erase',marked:[],last:wp,temp:true};eraseAt(wp);return}   /* pen's eraser end */
  if(e.pointerType==='touch'&&S.penSeen&&!S.fingerDraw){S.A={type:'pan',sx:sp[0],sy:sp[1],ox:S.sx,oy:S.sy};return}   /* with a pencil in use, a finger only scrolls */
  if(S.multi){multiDown(wp,sp);return}
  if(e.button===1||S.space||S.tool==='hand'){S.A={type:'pan',sx:sp[0],sy:sp[1],ox:S.sx,oy:S.sy};cv.style.cursor='grabbing';return}
  var t=S.tool;
  if(t==='select')return selectDown(e,wp,sp);
  if(t==='rectangle'||t==='diamond'||t==='ellipse'||t==='frame'||t==='note'){
    var el=mkEl(t==='frame'?'frame':t,snapv(wp[0]),snapv(wp[1]));S.els.push(el);S.sel=new Set();
    S.A={type:'create',el:el,s:wp,sp:sp,tool:t};onSel();return;
  }
  if(t==='arrow'||t==='line'){
    var l=mkEl(t,wp[0],wp[1]);l.points=[[0,0],[0,0]];S.els.push(l);S.sel=new Set();
    S.A={type:'createLine',el:l,s:wp,sp:sp};onSel();return;
  }
  if(t==='freedraw'||t==='shapify'){
    var f=mkEl('freedraw',wp[0],wp[1]);if(e.pointerType==='pen')f.pressures=[e.pressure||.5];S.els.push(f);S.sel=new Set();
    S.A={type:'draw',el:f,last:wp,shapify:t==='shapify'};dirty();return;
  }
  if(t==='text'){
    var hit=hitTest(wp[0],wp[1],HIT/S.z,function(x){return x.type==='text'})||shapeAt(wp[0],wp[1]);
    S.A={type:'text',wp:wp,sp:sp,hit:hit};return;
  }
  if(t==='eraser'){S.A={type:'erase',marked:[],last:wp};eraseAt(wp);return}
  if(t==='lasso'){S.lasso=[wp];S.A={type:'lasso'};return}
  if(t==='laser'){S.laser=[{x:wp[0],y:wp[1],t:Date.now()}];S.A={type:'laser'};dirty();return}
  if(t==='bucket'){
    var b=hitTest(wp[0],wp[1],HIT/S.z);
    if(b&&b.type!=='text'&&b.type!=='image'&&b.type!=='frame'&&b.type!=='embed'){
      b.backgroundColor=S.cur.bg!=='transparent'?S.cur.bg:'#ffc9c9';if(b.type!=='note')b.fillStyle=S.cur.fill;commit();dirty()}
    return;
  }
  if(t==='embed'){
    askModal('Web embed','https://…','Add a link as a card on the canvas',function(v){
      if(!v)return;if(!/^https?:\/\//i.test(v))v='https://'+v;
      var em=mkEl('embed',wp[0]-200,wp[1]-130);em.width=400;em.height=260;em.link=v;em.roughness=0;S.els.push(em);afterCreate(em);
    });return;
  }
}
function selectDown(e,wp,sp){
  var tol=(touchy(e)?14:HIT)/S.z,fr=selFrame();
  if(fr&&fr.linear){
    var lh=hitLinearHandle(fr.linear,sp);
    if(lh){
      var le=fr.linear;
      if(lh.k==='mid'){var p=le.points.slice();p.splice(lh.i+1,0,[lh.x-le.x,lh.y-le.y]);le.points=p;lh={k:'pt',i:lh.i+1}}
      S.A={type:'ptdrag',el:le,i:lh.i,sp:sp,moved:false,tap:{t:Date.now()}};return;
    }
  }else if(fr){
    var hd=hitHandle(fr,sp);if(hd){startTransform(hd,fr,wp);return}
  }
  var lk=linkAt(wp);if(lk){try{window.open(lk.link,'_blank','noopener')}catch(_){}return}
  var el=hitTest(wp[0],wp[1],tol);
  if(el){
    if(e.shiftKey){
      if(S.sel.has(el.id)){var g=topGroup(el);S.els.forEach(function(x){if(x.id===el.id||(g&&topGroup(x)===g))S.sel.delete(x.id)});onSel();return}
      select([el.id],true);
    }else if(!S.sel.has(el.id))select([el.id]);
    if(e.altKey&&!e.shiftKey){var c=cloneEls(selEls(),0,0);c.forEach(function(x){S.els.push(x)});S.sel=new Set(c.map(function(x){return x.id}));onSel()}
    startMove(wp,sp,el);
  }else{
    if(!e.shiftKey)clearSel();
    S.A={type:'marquee',s:wp,sp:sp,base:new Set(S.sel),moved:false};
  }
}
function startMove(wp,sp,hit){
  var ids=new Set(S.sel);
  selEls().forEach(function(f){ /* a moved frame carries what sits fully inside it */
    if(f.type!=='frame')return;var fb=bounds(f);
    S.els.forEach(function(x){if(x.type==='frame')return;var b=aabb(x);if(b.x>=fb.x&&b.y>=fb.y&&b.x+b.w<=fb.x+fb.w&&b.y+b.h<=fb.y+fb.h)ids.add(x.id)})});
  var orig={};
  ids.forEach(function(id){var e=byId(id);if(e)orig[id]=[e.x,e.y]});
  ids.forEach(function(id){var e=byId(id);if(e&&e.type==='arrow'){
    if(e.startBinding&&!ids.has(e.startBinding.id))e.startBinding=null;if(e.endBinding&&!ids.has(e.endBinding.id))e.endBinding=null}});
  S.A={type:'move',ids:ids,orig:orig,s:wp,sp:sp,moved:false,hit:hit};
}
function snapEl2(e){return {x:e.x,y:e.y,width:e.width,height:e.height,angle:e.angle||0,fontSize:e.fontSize,pts:e.points?jclone(e.points):null,b:bounds(e)}}
function startTransform(hd,fr,wp){
  var sel=selEls();
  if(hd.name==='rot'){var c=center(fr.el);S.A={type:'rotate',el:fr.el,c:c,a0:fr.el.angle||0,st:Math.atan2(wp[1]-c[1],wp[0]-c[0])};return}
  S.A={type:'resize',h:hd.name,multi:!!fr.multi,els:sel,o:sel.map(snapEl2),b0:fr.multi?{x:fr.x,y:fr.y,w:fr.w,h:fr.h}:bounds(fr.el),sp:null};
}
function doResize(A,wp,e){
  var b0=A.b0,h=A.h,W0=Math.max(b0.w,1e-3),H0=Math.max(b0.h,1e-3),MIN=6;
  var a=A.multi?0:(A.o[0].angle||0),c0=[b0.x+b0.w/2,b0.y+b0.h/2];
  var q=a?rotPt(wp[0],wp[1],c0[0],c0[1],-a):wp;
  var x1=b0.x,y1=b0.y,x2=b0.x+b0.w,y2=b0.y+b0.h,west=h.indexOf('w')>=0,east=h.indexOf('e')>=0,north=h.indexOf('n')>=0,south=h.indexOf('s')>=0;
  if(west)x1=Math.min(q[0],x2-MIN);if(east)x2=Math.max(q[0],x1+MIN);if(north)y1=Math.min(q[1],y2-MIN);if(south)y2=Math.max(q[1],y1+MIN);
  var nw=x2-x1,nh=y2-y1,corner=h.length===2,only=A.o.length===1?A.els[0]:null;
  var keep=corner&&(e.shiftKey||(only&&(only.type==='text'||only.type==='image'))||A.multi&&false);
  if(keep){var s=Math.max(nw/W0,nh/H0);nw=W0*s;nh=H0*s;if(west)x1=x2-nw;else x2=x1+nw;if(north)y1=y2-nh;else y2=y1+nh}
  if(A.multi){
    var sx=nw/W0,sy=nh/H0;
    A.els.forEach(function(el,i){
      var o=A.o[i],ob=o.b;
      if(el.points){var q0=ptBounds({points:o.pts});el.points=o.pts.map(function(p){return [(p[0]-q0[0])*sx,(p[1]-q0[1])*sy]});el.x=x1+(ob.x-b0.x)*sx;el.y=y1+(ob.y-b0.y)*sy}
      else{el.x=x1+(ob.x-b0.x)*sx;el.y=y1+(ob.y-b0.y)*sy;el.width=ob.w*sx;el.height=ob.h*sy;if(el.type==='text'){el.fontSize=clamp(o.fontSize*Math.max(sx,sy),8,300);fitText(el)}}
    });
    updateBound(A.els.map(function(x){return x.id}));return;
  }
  var el=A.els[0],o=A.o[0],c1=[(x1+x2)/2,(y1+y2)/2],cw=a?rotPt(c1[0],c1[1],c0[0],c0[1],a):c1;
  if(el.points){
    var q1=ptBounds({points:o.pts}),sx2=nw/W0,sy2=nh/H0;
    el.points=o.pts.map(function(p){return [(p[0]-q1[0])*sx2,(p[1]-q1[1])*sy2]});el.x=cw[0]-nw/2;el.y=cw[1]-nh/2;
  }else if(el.type==='text'){
    el.fontSize=clamp(o.fontSize*(nh/H0),8,300);el.autoResize=true;fitText(el);el.x=cw[0]-el.width/2;el.y=cw[1]-el.height/2;
  }else{el.width=nw;el.height=nh;el.x=cw[0]-nw/2;el.y=cw[1]-nh/2}
  updateBound([el.id]);
}

/* ---- pointer move ---- */
function onMove(e){
  if(e.pointerType==='touch'&&!ptrs[e.pointerId])return;   /* ignored palm */
  var sp=evScreen(e);
  if(ptrs[e.pointerId]){ptrs[e.pointerId].x=sp[0];ptrs[e.pointerId].y=sp[1]}
  var A=S.A,wp=evWorld(e);S.lastWorld=wp;
  if(!A){
    if(S.multi)multiMove(wp,e);
    return;
  }
  if(A.type==='pinch'){pinchMove();return}
  if(A.pid!=null&&e.pointerId!==A.pid)return;
  switch(A.type){
    case 'pan':setView(A.ox-(sp[0]-A.sx)/S.z,A.oy-(sp[1]-A.sy)/S.z);positionTa();break;
    case 'move':{
      if(!A.moved){if(Math.hypot(sp[0]-A.sp[0],sp[1]-A.sp[1])<(touchy(e)?7:4))break;A.moved=true}
      var dx=wp[0]-A.s[0],dy=wp[1]-A.s[1];
      if(e.shiftKey){if(Math.abs(dx)>Math.abs(dy))dy=0;else dx=0}
      A.ids.forEach(function(id){var el=byId(id),o=A.orig[id];if(!el||!o)return;el.x=snapv(o[0]+dx);el.y=snapv(o[1]+dy);
        el.x=clamp(el.x,-LIM,LIM);el.y=clamp(el.y,-LIM,LIM)});
      updateBound(A.ids);dirty();break}
    case 'marquee':{
      if(!A.moved&&Math.hypot(sp[0]-A.sp[0],sp[1]-A.sp[1])<4)break;A.moved=true;
      var x=Math.min(A.s[0],wp[0]),y=Math.min(A.s[1],wp[1]),w=Math.abs(wp[0]-A.s[0]),h=Math.abs(wp[1]-A.s[1]);S.marquee={x:x,y:y,w:w,h:h};
      var ids=new Set(A.base);S.els.forEach(function(el){var b=aabb(el);if(b.x>=x&&b.y>=y&&b.x+b.w<=x+w&&b.y+b.h<=y+h)ids.add(el.id)});
      S.sel=ids;expandGroups();dirty();break}
    case 'resize':doResize(A,wp,e);dirty();break;
    case 'rotate':{
      var ang=Math.atan2(wp[1]-A.c[1],wp[0]-A.c[0])-A.st+A.a0;if(e.shiftKey)ang=Math.round(ang/(PI/12))*(PI/12);
      A.el.angle=ang;updateBound([A.el.id]);dirty();break}
    case 'ptdrag':{
      if(!A.moved&&Math.hypot(sp[0]-A.sp[0],sp[1]-A.sp[1])<3)break;A.moved=true;
      var el2=A.el,abs=absPts(el2),n=abs.length,i=A.i,pt=wp.slice();
      if(e.shiftKey&&n>1){var ref=abs[i===0?1:i-1],ddx=pt[0]-ref[0],ddy=pt[1]-ref[1],L=Math.hypot(ddx,ddy),an=Math.round(Math.atan2(ddy,ddx)/(PI/12))*(PI/12);pt=[ref[0]+Math.cos(an)*L,ref[1]+Math.sin(an)*L]}
      abs[i]=pt;el2.x=abs[0][0];el2.y=abs[0][1];el2.angle=0;el2.points=abs.map(function(p){return [p[0]-el2.x,p[1]-el2.y]});
      if(el2.type==='arrow'&&(i===0||i===n-1)){var t=bindTarget(pt[0],pt[1],null);S.bindHint=t?t.id:null}
      dirty();break}
    case 'create':{
      var el3=A.el,dx3=wp[0]-A.s[0],dy3=wp[1]-A.s[1];
      if(A.tool==='note'&&Math.hypot(sp[0]-A.sp[0],sp[1]-A.sp[1])<6){break}
      if(A.tool==='note'&&!A.dragged){A.dragged=true;el3.width=0;el3.height=0}
      if(e.shiftKey){var m=Math.max(Math.abs(dx3),Math.abs(dy3));dx3=Math.sign(dx3||1)*m;dy3=Math.sign(dy3||1)*m}
      if(e.altKey){el3.x=A.s[0]-Math.abs(dx3);el3.y=A.s[1]-Math.abs(dy3);el3.width=Math.abs(dx3)*2;el3.height=Math.abs(dy3)*2}
      else{el3.x=snapv(A.s[0]);el3.y=snapv(A.s[1]);el3.width=snapv(dx3);el3.height=snapv(dy3)}
      dirty();break}
    case 'createLine':{
      var l=A.el,dx4=wp[0]-A.s[0],dy4=wp[1]-A.s[1];
      if(e.shiftKey){var L2=Math.hypot(dx4,dy4),an2=Math.round(Math.atan2(dy4,dx4)/(PI/12))*(PI/12);dx4=Math.cos(an2)*L2;dy4=Math.sin(an2)*L2}
      l.points=[[0,0],[dx4,dy4]];
      if(l.type==='arrow'){var t2=bindTarget(A.s[0]+dx4,A.s[1]+dy4,null);S.bindHint=t2?t2.id:null}
      dirty();break}
    case 'draw':{
      var f=A.el,evs=(e.getCoalescedEvents&&e.getCoalescedEvents())||[];if(!evs.length)evs=[e];   /* Apple Pencil reports ~240 samples/s */
      evs.forEach(function(ce){
        var w2=evWorld(ce);if(Math.hypot(w2[0]-A.last[0],w2[1]-A.last[1])*S.z<1.2)return;
        f.points.push([w2[0]-f.x,w2[1]-f.y]);if(f.pressures)f.pressures.push(ce.pressure||e.pressure||.5);A.last=w2});
      dirty();break}
    case 'erase':{
      var d=Math.hypot(wp[0]-A.last[0],wp[1]-A.last[1]),steps=Math.max(1,Math.ceil(d*S.z/5));
      for(var k=1;k<=steps;k++)eraseAt([A.last[0]+(wp[0]-A.last[0])*k/steps,A.last[1]+(wp[1]-A.last[1])*k/steps]);
      A.last=wp;break}
    case 'lasso':S.lasso.push(wp);dirty();break;
    case 'laser':S.laser.push({x:wp[0],y:wp[1],t:Date.now()});dirty();break;
  }
}
function eraseAt(wp){
  var A=S.A,el=hitTest(wp[0],wp[1],8/S.z,function(x){return x.__erasing});
  if(el){
    var g=topGroup(el);S.els.forEach(function(x){if(x.id===el.id||(g&&topGroup(x)===g)){x.__erasing=true;if(A.marked.indexOf(x)<0)A.marked.push(x)}});dirty();
  }
}
function unmarkErase(A){A.marked.forEach(function(x){x.__erasing=false})}

/* ---- pointer up ---- */
function onUp(e){
  if(e.pointerType==='pen'){delete penDown[e.pointerId];penUpAt=Date.now()}
  if(e.pointerType==='touch'&&!ptrs[e.pointerId])return;   /* ignored palm */
  var sp=evScreen(e),A=S.A;delete ptrs[e.pointerId];
  try{cv.releasePointerCapture(e.pointerId)}catch(_){}
  if(!A){return}
  if(A.type!=='pinch'&&A.pid!=null&&e.pointerId!==A.pid)return;
  if(A.type==='pinch'){if(Object.keys(ptrs).length<2)S.A=null;return}
  var wp=evWorld(e),moved=A.sp?Math.hypot(sp[0]-A.sp[0],sp[1]-A.sp[1]):0;
  S.A=null;S.bindHint=null;setCursor();
  switch(A.type){
    case 'pan':break;
    case 'move':
      if(A.moved){commit()}
      else tapSelect(A,wp,sp,e);
      dirty();break;
    case 'marquee':S.marquee=null;if(!A.moved){tapEmpty(wp,sp,e)}else{onSel();}dirty();break;
    case 'resize':commit();dirty();break;
    case 'rotate':commit();dirty();break;
    case 'ptdrag':{
      var el=A.el;
      if(A.moved){
        if(el.type==='arrow'){var n=el.points.length;
          if(A.i===0)bindArrowEnds(el,'start');else if(A.i===n-1)bindArrowEnds(el,'end');}
        commit();
      }else{ /* tap on a point: double-tap removes it */
        var now=Date.now();
        if(S.lastTap.pt===el.id+':'+A.i&&now-S.lastTap.t<400&&el.points.length>2){var p=el.points.slice();p.splice(A.i,1);el.points=p;
          var ab=absPts(el);el.x=ab[0][0];el.y=ab[0][1];el.points=ab.map(function(q){return [q[0]-el.x,q[1]-el.y]});commit()}
        S.lastTap={t:now,x:sp[0],y:sp[1],pt:el.id+':'+A.i};
      }
      dirty();break}
    case 'create':{
      var c=A.el;A.done=true;
      if(A.tool==='note'){
        if(!A.dragged||(Math.abs(c.width)<30&&Math.abs(c.height)<30)){c.width=200;c.height=200;c.x=wp[0]-100;c.y=wp[1]-100}
        normalizeEl(c);S.sel=new Set([c.id]);if(!S.lock)S.tool='select';rebuildToolbar();setCursor();editText(c,true,'note');onSel();break}
      if(Math.abs(c.width)<4&&Math.abs(c.height)<4){removeEls([c.id]);dirty();break}
      normalizeEl(c);
      if(c.type==='frame'){var nn=S.els.filter(function(x){return x.type==='frame'}).length;c.name='Frame '+nn}
      afterCreate(c);break}
    case 'createLine':{
      var l=A.el;
      if(Math.hypot(l.points[1][0],l.points[1][1])*S.z<5){ /* a click → multi-point mode */
        S.multi={el:l};l.points=[[0,0],[0,0]];A.done=true;updateHint();dirty();break}
      A.done=true;if(l.type==='arrow')bindArrowEnds(l);afterCreate(l);break}
    case 'draw':{
      var f=A.el;A.done=true;
      if(f.points.length<2)f.points.push([.01,.01]);
      if(A.shapify){var sh=recognizeShape(f);if(sh){var i=S.els.indexOf(f);S.els[i]=sh;f=sh}}
      else if(f.points.length>5)smoothFree(f);
      if(f.points)renorm(f);S.sel=new Set([f.id]);commit();
      /* pen/pencil stays active after lifting; only the draw-to-shape tool returns to Select */
      if(A.shapify){if(!S.lock)S.tool='select'}else{S.sel=new Set()}
      rebuildToolbar();onSel();setCursor();break}
    case 'text':{
      if(moved>8)break;
      if(A.hit&&(A.hit.type==='rectangle'||A.hit.type==='diamond'||A.hit.type==='ellipse')){editText(A.hit,false,'label');break}
      var tx=hitTest(A.wp[0],A.wp[1],HIT/S.z,function(x){return x.type!=='text'});
      if(tx){editText(tx,false,'text');break}
      var t=mkEl('text',A.wp[0],A.wp[1]);t.y-=t.fontSize*LH/2;S.els.push(t);if(!S.lock)S.tool='select';rebuildToolbar();editText(t,true,'text');setCursor();break}
    case 'erase':{
      var ids=A.marked.map(function(x){return x.id});if(ids.length){removeEls(ids);commit();onSel()}dirty();break}
    case 'lasso':{
      var poly=S.lasso;S.lasso=null;var hit=[];
      if(poly&&poly.length>3)S.els.forEach(function(x){var c2=center(x);if(inPoly(c2[0],c2[1],poly))hit.push(x.id)});
      S.tool='select';rebuildToolbar();select(hit);setCursor();dirty();break}
    case 'laser':dirty();break;
  }
}
function tapSelect(A,wp,sp,e){
  var now=Date.now(),L=S.lastTap,dbl=now-L.t<380&&Math.hypot(sp[0]-L.x,sp[1]-L.y)<18&&!L.pt;
  S.lastTap={t:now,x:sp[0],y:sp[1]};
  var el=A.hit;
  if(dbl&&el){S.lastTap={t:0,x:0,y:0};dblOn(el,wp)}
}
function tapEmpty(wp,sp,e){
  var now=Date.now(),L=S.lastTap,dbl=now-L.t<380&&Math.hypot(sp[0]-L.x,sp[1]-L.y)<18;
  S.lastTap={t:now,x:sp[0],y:sp[1]};onSel();
  if(dbl){S.lastTap={t:0,x:0,y:0};var sh=shapeAt(wp[0],wp[1]);if(sh){S.sel=new Set([sh.id]);editText(sh,false,'label');return}var t=mkEl('text',wp[0],wp[1]);t.y-=t.fontSize*LH/2;S.els.push(t);editText(t,true,'text')}
}
function dblOn(el,wp){
  if(el.type==='text')editText(el,false,'text');
  else if(el.type==='note')editText(el,false,'note');
  else if(el.type==='rectangle'||el.type==='diamond'||el.type==='ellipse')editText(el,false,'label');
  else if(el.type==='embed'){try{window.open(el.link,'_blank','noopener')}catch(_){}}
  else if(el.type==='filecard')openFileCard(el);
  else if(el.type==='frame')askModal('Rename frame','Frame name','',function(v){if(v!=null){el.name=v;commit();dirty()}},el.name);
}

/* ---- multi-point lines ---- */
function multiMove(wp,e){
  var l=S.multi.el,n=l.points.length,rel=[wp[0]-l.x,wp[1]-l.y];
  if(e&&e.shiftKey&&n>1){var prev=[l.points[n-2][0]+l.x,l.points[n-2][1]+l.y],dx=wp[0]-prev[0],dy=wp[1]-prev[1],L=Math.hypot(dx,dy),an=Math.round(Math.atan2(dy,dx)/(PI/12))*(PI/12);rel=[prev[0]+Math.cos(an)*L-l.x,prev[1]+Math.sin(an)*L-l.y]}
  l.points[n-1]=rel;
  if(l.type==='arrow'){var t=bindTarget(wp[0],wp[1],null);S.bindHint=t?t.id:null}
  dirty();
}
function multiDown(wp,sp){
  var l=S.multi.el,n=l.points.length,prevAbs=[l.x+l.points[n-2][0],l.y+l.points[n-2][1]];
  var ps=w2s(prevAbs[0],prevAbs[1]);
  l.points[n-1]=[wp[0]-l.x,wp[1]-l.y];
  if(Math.hypot(ps[0]-sp[0],ps[1]-sp[1])<10&&n>2){finishMulti();return}
  if(Math.hypot(ps[0]-sp[0],ps[1]-sp[1])<10&&n===2){return}
  l.points.push([wp[0]-l.x,wp[1]-l.y]);dirty();
}
function finishMulti(){
  var m=S.multi;if(!m)return;var l=m.el;S.multi=null;S.bindHint=null;
  if(l.points.length>2)l.points.pop();
  if(l.points.length<2||(l.points.length===2&&Math.hypot(l.points[1][0],l.points[1][1])<2)){removeEls([l.id]);dirty();updateHint();return}
  if(l.type==='arrow')bindArrowEnds(l);
  afterCreate(l);updateHint();
}

/* ---- freehand → smoother, and "draw to shape" ---- */
function smoothFree(f){
  var p=f.points,out=[p[0]];
  for(var i=1;i<p.length-1;i++)out.push([(p[i-1][0]+2*p[i][0]+p[i+1][0])/4,(p[i-1][1]+2*p[i][1]+p[i+1][1])/4]);
  out.push(p[p.length-1]);
  if(f.pressures&&f.pressures.length===p.length){var q=f.pressures,np=[q[0]];for(var j=1;j<q.length-1;j++)np.push((q[j-1]+2*q[j]+q[j+1])/4);np.push(q[q.length-1]);f.pressures=np}
  f.points=out;
}
function recognizeShape(f){
  var pts=absPts(f),n=pts.length;if(n<6)return null;
  var len=0;for(var i=1;i<n;i++)len+=dist(pts[i-1],pts[i]);
  var b=bounds(f);if(len<24)return null;
  var chord=dist(pts[0],pts[n-1]);
  var base=function(t){var e=mkEl(t,b.x,b.y);e.width=b.w;e.height=b.h;return e};
  if(chord/len>.9){ /* straight */
    var l=mkEl('line',pts[0][0],pts[0][1]);l.points=[[0,0],[pts[n-1][0]-pts[0][0],pts[n-1][1]-pts[0][1]]];
    var dx=Math.abs(l.points[1][0]),dy=Math.abs(l.points[1][1]);if(dy<dx*.12)l.points[1][1]=0;else if(dx<dy*.12)l.points[1][0]=0;
    return l;
  }
  if(chord>len*.28)return null;  /* not closed */
  var cx=b.x+b.w/2,cy=b.y+b.h/2,rx=Math.max(b.w/2,1),ry=Math.max(b.h/2,1),eE=0,eR=0,eD=0;
  pts.forEach(function(p){
    var nx=(p[0]-cx)/rx,ny=(p[1]-cy)/ry;eE+=Math.abs(Math.hypot(nx,ny)-1);
    eR+=Math.min(Math.abs(Math.abs(nx)-1),Math.abs(Math.abs(ny)-1));
    eD+=Math.abs(Math.abs(nx)+Math.abs(ny)-1);
  });
  var m=Math.min(eE,eR,eD)/n;if(m>.3)return null;
  var type=m===eE/n?'ellipse':m===eR/n?'rectangle':'diamond';
  return base(type);
}

/* ---- wheel / keys / files ---- */
function onWheel(e){
  e.preventDefault();if(S.present)return;var sp=evScreen(e),k=e.deltaMode===1?16:1;
  if(e.ctrlKey||e.metaKey){zoomAt(sp[0],sp[1],S.z*Math.exp(-e.deltaY*k*.0022))}
  else{var dx=e.deltaX*k,dy=e.deltaY*k;if(e.shiftKey&&!dx){dx=dy;dy=0}S.sx+=dx/S.z;S.sy+=dy/S.z;clampView();dirty();saveSoon();positionTa()}
}
var TOOLKEYS={v:'select',1:'select',h:'hand',r:'rectangle',2:'rectangle',d:'diamond',3:'diamond',o:'ellipse',4:'ellipse',a:'arrow',5:'arrow',l:'line',6:'line',p:'freedraw',7:'freedraw',x:'freedraw',t:'text',8:'text',9:'image',e:'eraser',0:'eraser',n:'note',f:'frame',k:'laser',b:'bucket'};
function onKey(e){
  if(!viewOn())return;
  var t=e.target,tag=t&&t.tagName;
  if(t===ta&&S.editing){
    if(e.key==='Escape'||(e.key==='Enter'&&(e.ctrlKey||e.metaKey))){finishEdit();e.preventDefault();e.stopPropagation()}
    return;
  }
  if(tag==='INPUT'||tag==='TEXTAREA'||tag==='SELECT'||(t&&t.isContentEditable))return;
  if(D.querySelector('.dr-modal')){if(e.key==='Escape'){closeTopModal();e.preventDefault();e.stopPropagation()}return}
  var k=e.key,lk=k.toLowerCase(),ctrl=e.ctrlKey||e.metaKey,sh=e.shiftKey,al=e.altKey,h=true;
  if(S.present){
    if(k==='Escape')endPresent();else if(k==='ArrowRight'||k==='ArrowDown'||k===' ')presentStep(1);else if(k==='ArrowLeft'||k==='ArrowUp')presentStep(-1);else h=false;
    if(h){e.preventDefault();e.stopPropagation()}return;
  }
  if(k===' '&&!ctrl){if(!S.space){S.space=true;setCursor()}e.preventDefault();e.stopPropagation();return}
  if(ctrl){
    if(lk==='z'){sh?redo():undo()}else if(lk==='y')redo();
    else if(lk==='a'){select(S.els.map(function(x){return x.id}))}
    else if(lk==='c')copySel(false);else if(lk==='x')copySel(true);
    else if(lk==='v'){return} /* handled by the paste event */
    else if(lk==='d')duplicateSel();
    else if(lk==='g'){sh?ungroupSel():groupSel()}
    else if(lk==='s'){openSaveMenu()}
    else if(lk==='o'){openFilePicker()}
    else if(lk==='e'&&sh){openExport()}
    else if(lk==='f'){openFind()}
    else if(k==='/'){openPalette()}
    else if(k==="'"){toggleGrid()}
    else if(k==='='||k==='+'){zoomBy(1.2)}else if(k==='-'){zoomBy(1/1.2)}else if(k==='0'){zoomAt(cssW/2,cssH/2,1)}
    else if(k===']'){moveLayer(sh?'front':'forward')}else if(k==='['){moveLayer(sh?'back':'backward')}
    else h=false;
  }else if(k==='Escape'){
    if(S.multi)finishMulti();else if(S.A)cancelAction();else if(S.tool!=='select')setTool('select');else clearSel();
  }else if(k==='Enter'){if(S.multi)finishMulti();else h=false}
  else if(k==='Delete'||k==='Backspace'){deleteSel()}
  else if(k.indexOf('Arrow')===0&&S.sel.size){
    var st=(sh?10:1)*(S.grid&&S.snap?GRID:1),dx=k==='ArrowLeft'?-st:k==='ArrowRight'?st:0,dy=k==='ArrowUp'?-st:k==='ArrowDown'?st:0;
    selEls().forEach(function(x){x.x+=dx;x.y+=dy});updateBound(S.sel);commit();dirty();
  }
  else if(al&&lk==='z'){toggleZen()}
  else if(sh&&lk==='x'){setTool('shapify')}
  else if(k==='?'||(sh&&k==='/')){openHelp()}
  else if(sh&&k==='1'){fitAll()}
  else if(sh&&k==='2'){var s=selEls();if(s.length)fitBox(unionBox(s),80,2)}
  else if(lk==='q'&&!sh){S.lock=!S.lock;rebuildToolbar();saveSoon()}
  else if(!al&&TOOLKEYS[lk]!=null&&!sh){setTool(TOOLKEYS[lk])}
  else h=false;
  if(h){e.preventDefault();e.stopPropagation()}
}
function onKeyUp(e){if(e.key===' '&&S.space){S.space=false;setCursor()}}
function onPaste(e){
  if(!viewOn())return;var t=e.target;
  if(t&&(t.tagName==='INPUT'||t.tagName==='TEXTAREA'||t.tagName==='SELECT'||t.isContentEditable))return;
  var cd=e.clipboardData;if(!cd)return;
  e.preventDefault();
  var parts=readDT(cd);   /* clipboard data is only readable right now, inside the event */
  if(!parts.files.length&&!parts.text&&!parts.html&&!parts.uri){if(S.clip)pasteData(S.clip,S.lastWorld);return}
  ingest(parts,S.lastWorld,true);
}
function bindInput(){
  cv.addEventListener('pointerdown',onDown);cv.addEventListener('pointermove',onMove);
  cv.addEventListener('pointerup',onUp);cv.addEventListener('pointercancel',function(e){delete ptrs[e.pointerId];delete penDown[e.pointerId];cancelAction()});
  cv.addEventListener('wheel',onWheel,{passive:false});
  cv.addEventListener('contextmenu',function(e){e.preventDefault();if(S.present)return;var wp=evWorld(e),el=hitTest(wp[0],wp[1],HIT/S.z);if(el&&!S.sel.has(el.id))select([el.id]);var sp=evScreen(e);showContext(sp[0],sp[1])});
  W.addEventListener('keydown',onKey,true);W.addEventListener('keyup',onKeyUp,true);D.addEventListener('paste',onPaste);
  bindDrop();
  ta.addEventListener('input',function(){positionTa()});
  ta.addEventListener('blur',function(){setTimeout(finishEdit,0)});
  ta.addEventListener('pointerdown',function(e){e.stopPropagation()});
}


/* ---------------------------- icons ---------------------------- */
function ic(n,sz){
  var P={
    lock:'<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 7.6-1.7"/>',
    locked:'<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
    hand:'<path d="M9 12V5.5a1.5 1.5 0 0 1 3 0V11M12 10.5V4.5a1.5 1.5 0 0 1 3 0V11M15 11V6.5a1.5 1.5 0 0 1 3 0V14a6 6 0 0 1-6 6h-.5a5 5 0 0 1-4-2L4.6 13.4a1.5 1.5 0 0 1 2.4-1.8L9 14"/>',
    select:'<path d="M6 3l12 8-5.2 1.4L10.3 18z"/>',
    rectangle:'<rect x="4" y="6" width="16" height="12" rx="2.2"/>',
    diamond:'<path d="M12 3.5l8.5 8.5-8.5 8.5L3.5 12z"/>',
    ellipse:'<circle cx="12" cy="12" r="8"/>',
    arrow:'<path d="M4 12h16M14 6l6 6-6 6"/>',
    line:'<path d="M5 12h14"/>',
    freedraw:'<path d="M4 20l1-4.2L16.5 4.3a1.8 1.8 0 0 1 2.6 0l.6.6a1.8 1.8 0 0 1 0 2.6L8.2 19z"/><path d="M14.5 6.3l3.2 3.2"/>',
    text:'<path d="M5 19L12 5l7 14M8.2 14h7.6"/>',
    note:'<path d="M5 4.5h14v10l-5.5 5.5H5z"/><path d="M13.5 20v-5.5H19"/>',
    eraser:'<path d="M20 20H9L4.3 15.3a1.5 1.5 0 0 1 0-2.1l8.9-8.9a1.5 1.5 0 0 1 2.1 0l4.4 4.4a1.5 1.5 0 0 1 0 2.1L12.5 18"/>',
    more:'<circle cx="12" cy="5.5" r="1.4"/><circle cx="12" cy="12" r="1.4"/><circle cx="12" cy="18.5" r="1.4"/>',
    menu:'<path d="M4 7h16M4 12h16M4 17h16"/>',
    image:'<rect x="4" y="5" width="16" height="14" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="M4 17l5-4.5 4 3.5 3-2.5 4 3.5"/>',
    frame:'<path d="M7 3v18M17 3v18M3 7h18M3 17h18"/>',
    embed:'<path d="M9 7l-5 5 5 5M15 7l5 5-5 5"/>',
    shapify:'<circle cx="8" cy="9" r="4"/><rect x="11" y="11" width="9" height="9" rx="1.5"/>',
    laser:'<path d="M4 20l9-9M13 11l-1-4 4 1M15.5 4.5l1 2M19.5 8.5l-2-.5M18 4l-1 1"/>',
    bucket:'<path d="M5 12l7-7 7 7-6 6a2 2 0 0 1-2.8 0z"/><path d="M12 5L9.5 2.5M20 17c0 1.2-.9 2.2-1.5 2.2S17 18.2 17 17c0-1 1.5-2.8 1.5-2.8S20 16 20 17z"/>',
    lasso:'<path d="M12 4c4.4 0 8 2 8 4.7S16.4 13 12 13 4 11.3 4 8.7 7.6 4 12 4z"/><path d="M8 13c-1 1.5-1 3.5 1 4.5s3-.5 2-2"/>',
    mermaid:'<path d="M4 6h6v4H4zM14 14h6v4h-6zM10 8h2a2 2 0 0 1 2 2v4"/>',
    search:'<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>',
    book:'<path d="M12 6.5C10 5 7 4.5 4 5v13c3-.5 6 0 8 1.5 2-1.5 5-2 8-1.5V5c-3-.5-6 0-8 1.5zM12 6.5V19.5"/>',
    present:'<rect x="3.5" y="4.5" width="17" height="11" rx="1.5"/><path d="M12 15.5V20M8 20h8M9.5 9l4 2-4 2z"/>',
    undo:'<path d="M9 8L4.5 12.5 9 17M5 12.5h9a5 5 0 0 1 0 10"/>',
    redo:'<path d="M15 8l4.5 4.5L15 17M19 12.5h-9a5 5 0 0 0 0 10"/>',
    plus:'<path d="M12 5v14M5 12h14"/>',minus:'<path d="M5 12h14"/>',
    help:'<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.4-1 .9-1 1.7M12 17h.01"/>',
    dup:'<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>',
    trash:'<path d="M5 7h14M10 7V4.5h4V7M7 7l1 13h8l1-13M10 11v6M14 11v6"/>',
    link:'<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
    toback:'<path d="M12 4v13M7 12.5l5 5 5-5M5 20.5h14"/>',back:'<path d="M12 5v12M7 12.5l5 5 5-5"/>',fwd:'<path d="M12 19V7M7 11.5l5-5 5 5"/>',tofront:'<path d="M12 20V7M7 11.5l5-5 5 5M5 3.5h14"/>',
    full:'<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',unfull:'<path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"/>',
    style:'<circle cx="12" cy="12" r="8"/><circle cx="8.5" cy="10.5" r="1" fill="currentColor"/><circle cx="12" cy="7.8" r="1" fill="currentColor"/><circle cx="15.5" cy="10.5" r="1" fill="currentColor"/><path d="M12 20c-1.5 0-2-1.5-1-2.5 1-1 .5-2.5-1-2.5"/>',
    close:'<path d="M6 6l12 12M18 6L6 18"/>',
    save:'<path d="M5 4h11l3 3v13H5zM8 4v5h7V4M8 20v-6h8v6"/>',
    open:'<path d="M3.5 7.5V6a1.5 1.5 0 0 1 1.5-1.5h4l2 2.5H18a1.5 1.5 0 0 1 1.5 1.5V9M3.5 8.5h17L19 19H5z"/>',
    export:'<path d="M12 4v11M7.5 10.5L12 15l4.5-4.5M5 20h14"/>',
    notes:'<path d="M6 3.5h12v17H6zM9 8h6M9 12h6M9 16h3"/>',
    cmd:'<path d="M13 3L5 14h6l-1 7 8-11h-6z"/>',
    reset:'<path d="M5 7h14M10 7V4.5h4V7M7 7l1 13h8l1-13"/>',
    sun:'<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6L7 7M17 17l1.4 1.4M5.6 18.4L7 17M17 7l1.4-1.4"/>',
    moon:'<path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z"/>',
    auto:'<rect x="3.5" y="5" width="17" height="11" rx="1.5"/><path d="M8 20h8M12 16v4"/>',
    group:'<rect x="4" y="4" width="9" height="9" rx="1.5"/><rect x="11" y="11" width="9" height="9" rx="1.5"/>',
    zen:'<path d="M5 12h14M12 5v14" opacity=".0"/><circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2"/>',
    grid:'<path d="M4 4h16v16H4zM4 9.3h16M4 14.7h16M9.3 4v16M14.7 4v16"/>'
  };
  var s=sz||20;
  return '<svg viewBox="0 0 24 24" width="'+s+'" height="'+s+'" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">'+(P[n]||'')+'</svg>';
}
function iconLine(w,dash){return '<svg viewBox="0 0 24 24" width="22" height="22"><path d="M3 12h18" stroke="currentColor" stroke-width="'+w+'" stroke-linecap="round" '+(dash||'')+' fill="none"/></svg>'}
function iconSlop(k){var d=['M3 13h18','M3 13c3-3 5 3 8 0s6 2 10-1','M3 13c2-5 3 5 5 0s3-5 5 1 3-5 5 0 2-3 3 0'][k];return '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="'+d+'"/></svg>'}
function iconEdge(r){return '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.6"><path d="'+(r?'M4 20V11a7 7 0 0 1 7-7h9':'M4 20V4h16')+'" stroke-dasharray="0"/></svg>'}
function iconHead(k,side){
  var d={null:'',arrow:'M10 6l-5 6 5 6',triangle:'M11 7l-6 5 6 5z',bar:'M5 7v10',dot:'',circle:''}[k];
  var extra=k==='dot'?'<circle cx="6.5" cy="12" r="2.4" fill="currentColor"/>':k==='circle'?'<circle cx="6.5" cy="12" r="2.4"/>':'';
  var fill=k==='triangle'?' fill="currentColor"':'';
  var inner='<path d="M5 12h15" />'+'<path d="'+(d||'')+'"'+fill+'/>'+extra;
  return '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"'+(side==='end'?' style="transform:scaleX(-1)"':'')+'>'+inner+'</svg>';
}
function iconFill(k){
  if(k==='solid')return '<svg viewBox="0 0 24 24" width="22" height="22"><rect x="4" y="4" width="16" height="16" rx="2" fill="currentColor"/></svg>';
  var lines='<path d="M8 20L20 8M4 16L16 4M12 20L20 12M4 10L10 4M16 20l4-4M4 20L20 4" />';
  var cross=k==='cross-hatch'?'<path d="M4 6l12 14M4 12l8 8M8 4l12 14M14 4l6 7"/>':'';
  return '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"><rect x="4" y="4" width="16" height="16" rx="2"/>'+lines+cross+'</svg>';
}

/* ---------------------------- build DOM ---------------------------- */
var TOOLS=[['hand','Hand','H'],['select','Selection','V'],['rectangle','Rectangle','R'],['diamond','Diamond','D'],['ellipse','Ellipse','O'],['arrow','Arrow','A'],['line','Line','L'],['freedraw','Pen','P'],['text','Text','T'],['note','Sticky note','N'],['eraser','Eraser','E']];
function build(host){
  root=D.createElement('div');root.id='dr-root';root.className='dr';
  root.innerHTML=
  '<div class="dr-stage" id="dr-stage"><canvas id="dr-cv"></canvas><textarea id="dr-ta" spellcheck="false" autocapitalize="off" autocomplete="off" autocorrect="off"></textarea>'+
    '<div class="dr-welcome" id="dr-welcome">'+
      '<svg class="dr-arrow a1" viewBox="0 0 80 90"><path d="M70 80C30 78 18 55 20 12M20 12l-9 14M20 12l12 10"/></svg><div class="dr-hintx h1">Export, save to Notes, preferences, …</div>'+
      '<svg class="dr-arrow a2" viewBox="0 0 70 90"><path d="M10 82C48 70 52 40 40 10M40 10l-12 14M40 10l14 12"/></svg><div class="dr-hintx h2">Pick a tool &amp;<br>Start drawing!</div>'+
      '<div class="dr-logo">'+ic('freedraw',46)+'<span>DRAW</span></div>'+
      '<p class="dr-wtext">Your drawing is saved on this device automatically.<br>Save it to <b>Notes</b> to keep a copy, or export it as JPG / PDF / PNG.</p>'+
      '<div class="dr-wmenu"><button data-w="open">'+ic('open',18)+'<span>Open</span><i>Ctrl+O</i></button><button data-w="notes">'+ic('notes',18)+'<span>Open from Notes</span></button><button data-w="help">'+ic('help',18)+'<span>Help</span><i>?</i></button></div>'+
      '<svg class="dr-arrow a3" viewBox="0 0 80 90"><path d="M10 10C50 12 62 35 60 78M60 78l-10-13M60 78l12-11"/></svg><div class="dr-hintx h3">Shortcuts &amp;<br>help</div>'+
    '</div></div>'+
  '<div class="dr-top"><button class="dr-btn" id="dr-menu" title="Menu">'+ic('menu')+'</button><button class="dr-btn dr-narrow" id="dr-style" title="Style">'+ic('style')+'</button><div class="dr-tb" id="dr-tb"></div>'+
    '<div class="dr-tr"><button class="dr-btn dr-tablock" id="dr-tablock" title="Lock into Draw (pause tab swipe)" aria-label="Lock into Draw" aria-pressed="false">'+ic('lock')+'</button><button class="dr-btn" id="dr-full" title="Full screen">'+ic('full')+'</button><button class="dr-btn" id="dr-libbtn" title="Library & search">'+ic('book')+'</button></div></div>'+
  '<div class="dr-hint" id="dr-hint"></div>'+
  '<div class="dr-props" id="dr-props"></div>'+
  '<div class="dr-bl"><div class="dr-grp"><button data-z="out" title="Zoom out">'+ic('minus',16)+'</button><button data-z="reset" id="dr-zl" title="Reset zoom">100%</button><button data-z="in" title="Zoom in">'+ic('plus',16)+'</button></div>'+
    '<div class="dr-grp"><button id="dr-undo" title="Undo (Ctrl+Z)">'+ic('undo',18)+'</button><button id="dr-redo" title="Redo (Ctrl+Shift+Z)">'+ic('redo',18)+'</button></div></div>'+
  '<div class="dr-br"><button class="dr-btn" id="dr-help" title="Help">'+ic('help')+'</button></div>'+
  '<div class="dr-side" id="dr-side"></div><div class="dr-pbar" id="dr-pbar"></div><div class="dr-drop"><span>Drop it here to add it to the canvas</span></div>';
  window.m2028SyncDrawLock=function(locked){var b=$('#dr-tablock',root);if(!b)return;b.classList.toggle('on',!!locked);b.setAttribute('aria-pressed',locked?'true':'false');b.title=locked?'Unlock tab swipe (allow swiping over Draw)':'Lock into Draw (pause tab swipe)';b.setAttribute('aria-label',locked?'Unlock tab swipe':'Lock into Draw');b.innerHTML=ic(locked?'locked':'lock')};
  host.appendChild(root);
  stage=$('#dr-stage',root);cv=$('#dr-cv',root);ta=$('#dr-ta',root);ctx=cv.getContext('2d');
  root.addEventListener('click',onUiClick);
  $('#dr-props',root).addEventListener('input',onPropsInput);
  rebuildToolbar();rebuildPanel();updateHint();updateUndoUi();updateZoomLabel();bindInput();
}
function onUiClick(e){
  var t=e.target.closest('button,[data-k],[data-act]');if(!t)return;
  var id=t.id;
  if(id==='dr-menu')return toggleMenu(t);
  if(id==='dr-style'){root.classList.toggle('dr-props-open');return}
  if(id==='dr-tablock'){try{window.M2028TabSwipe&&window.M2028TabSwipe.toggleDrawLock&&window.M2028TabSwipe.toggleDrawLock()}catch(e){}return}
  if(id==='dr-full'){S.full=!S.full;root.classList.toggle('dr-full',S.full);t.innerHTML=ic(S.full?'unfull':'full');layout();return}
  if(id==='dr-libbtn'){toggleSide();return}
  if(id==='dr-help')return openHelp();
  if(id==='dr-undo')return undo();if(id==='dr-redo')return redo();
  if(t.dataset.z){if(t.dataset.z==='in')zoomBy(1.25);else if(t.dataset.z==='out')zoomBy(.8);else zoomAt(cssW/2,cssH/2,1);return}
  if(t.dataset.w){var w=t.dataset.w;if(w==='open')openFilePicker();else if(w==='notes')openFromNotes();else if(w==='help')openHelp();return}
  if(t.dataset.tool){var tl=t.dataset.tool;if(tl==='more')return toggleMore(t);setTool(tl);return}
  if(t.dataset.lock){S.lock=!S.lock;rebuildToolbar();saveSoon();return}
  if(t.dataset.k){var v=t.dataset.v;if(v==='true')v=true;else if(v==='false')v=false;else if(v==='null')v=null;else if(v!==''&&!isNaN(+v)&&t.dataset.k!=='font'&&t.dataset.k!=='stroke'&&t.dataset.k!=='bg')v=+v;setProp(t.dataset.k,v);return}
  if(t.dataset.act)return doAct(t.dataset.act);
}

/* ---------------------------- toolbar & hint ---------------------------- */
function rebuildToolbar(){
  var tb=$('#dr-tb',root);if(!tb)return;
  var extra=['frame','laser','bucket','lasso','embed'].indexOf(S.tool)>=0||S.tool==='shapify';
  var sig=(S.lock?1:0)+'|'+S.tool+'|'+(extra?1:0);
  if(tb.__sig===sig)return;
  tb.__sig=sig;
  var h='<button class="dr-tbtn dr-lockb'+(S.lock?' on':'')+'" data-lock="1" title="Keep selected tool active after drawing (Q)">'+ic(S.lock?'locked':'lock',19)+'</button><i class="dr-sep"></i>';
  TOOLS.forEach(function(t){h+='<button class="dr-tbtn'+(S.tool===t[0]||(t[0]==='freedraw'&&S.tool==='shapify')?' on':'')+'" data-tool="'+t[0]+'" title="'+t[1]+' — '+t[2]+'">'+ic(t[0],19)+'<sub>'+t[2]+'</sub></button>'});
  h+='<button class="dr-tbtn'+(extra?' on':'')+'" data-tool="more" title="More tools">'+ic('more',19)+'</button>';
  tb.innerHTML=h;
  var on=tb.querySelector('.on:not(.dr-lockb)');
  if(on)requestAnimationFrame(function(){
    if(!tb.isConnected||!on.isConnected)return;
    try{if(tb.scrollWidth>tb.clientWidth)tb.scrollLeft=on.offsetLeft-tb.clientWidth/2}catch(_){}
  });
}
var pops=[];
function closePopovers(){pops.forEach(function(p){p.remove()});pops=[]}
function pop(anchor,html,cls,place){
  closePopovers();var p=D.createElement('div');p.className='dr-pop '+(cls||'');p.innerHTML=html;root.appendChild(p);pops.push(p);
  var r=anchor.getBoundingClientRect(),rr=root.getBoundingClientRect();
  var left=r.left-rr.left,top=r.bottom-rr.top+6;
  if(place==='center')left=r.left-rr.left+r.width/2-p.offsetWidth/2;
  left=clamp(left,6,rr.width-p.offsetWidth-6);top=clamp(top,6,Math.max(6,rr.height-p.offsetHeight-6));
  p.style.left=left+'px';p.style.top=top+'px';
  p.addEventListener('click',function(e){var b=e.target.closest('[data-pa]');if(b){var a=b.dataset.pa;closePopovers();popAction(a,b)}});
  return p;
}
function toggleMore(anchor){
  if(pops.length){closePopovers();return}
  var items=[['image','Insert image','9'],['frame','Frame tool','F'],['embed','Web embed',''],['shapify','Draw to shape','Shift+X'],['laser','Laser pointer','K'],['bucket','Bucket fill','B'],['lasso','Lasso selection','']];
  var h=items.map(function(i){return '<button data-pa="tool:'+i[0]+'">'+ic(i[0]==='shapify'?'shapify':i[0],17)+'<span>'+i[1]+'</span><i>'+i[2]+'</i></button>'}).join('')+
    '<div class="dr-ph">Generate</div><button data-pa="mermaid">'+ic('mermaid',17)+'<span>Mermaid to diagram</span></button>';
  pop(anchor,h,'dr-morepop','center');
}
function popAction(a){
  if(a.indexOf('tool:')===0)return setTool(a.slice(5));
  var m={mermaid:openMermaid,open:openFilePicker,notesopen:openFromNotes,savenotes:saveToNotes,savefile:saveToFile,export:openExport,palette:openPalette,find:openFind,help:openHelp,reset:resetCanvas,
         grid:toggleGrid,snap:function(){S.snap=!S.snap;if(S.snap&&!S.grid)S.grid=true;saveSoon();dirty()},zen:toggleZen,finger:toggleFinger};
  if(m[a])m[a]();
}
function hintText(){
  var coarse=S.pointerType==='touch'||(W.matchMedia&&matchMedia('(pointer:coarse)').matches);
  if(S.multi)return coarse?'Tap to add points. Double-tap the last point to finish.':'Click to add points, Enter or double-click to finish, Esc to cancel';
  var sel=selEls();
  if(sel.length===1&&isLinear(sel[0]))return 'Drag the dots to reshape. Drag a middle dot to add a point. Double-click a dot to remove it.';
  switch(S.tool){
    case 'hand':return 'Drag to move around the canvas \u00b7 swipe from the edge to change tabs';
    case 'rectangle':case 'diamond':case 'ellipse':return 'Click and drag. Hold Shift to keep proportions, Alt to draw from the centre.';
    case 'arrow':case 'line':return 'Drag for a straight line, or click to start a multi-point line.';
    case 'freedraw':return 'Click and drag, release when you\u2019re finished';
    case 'shapify':return 'Draw a shape roughly — it will be tidied into a clean one';
    case 'text':return 'Click anywhere to add text, or click a shape to label it';
    case 'note':return 'Click to place a note, or drag to size it';
    case 'eraser':return 'Click and drag over things to erase them';
    case 'frame':return 'Drag to draw a frame. Frames become slides in Present mode.';
    case 'laser':return 'Draw to point things out — the trail fades away';
    case 'bucket':return 'Click a shape to fill it with the current background colour';
    case 'lasso':return 'Draw a loop around the things you want to select';
    case 'embed':return 'Click where the link card should go';
  }
  if(S.penSeen&&!S.fingerDraw&&(S.tool==='select'||S.tool==='hand'))return 'Pencil draws and selects \u00b7 one finger scrolls \u00b7 two fingers zoom \u00b7 swipe from the edge to change tabs';
  return coarse?'Drag to select \u00b7 two fingers to move around and pinch to zoom \u00b7 two-finger swipe changes tabs':'To move canvas, hold Scroll wheel or Space while dragging, or use the hand tool \u00b7 two-finger swipe sideways changes tabs (Shift + scroll pans sideways)';
}
function updateHint(){var h=$('#dr-hint',root);if(h)h.textContent=hintText()}
function updateZoomLabel(){var z=$('#dr-zl',root);if(z)z.textContent=Math.round(S.z*100)+'%'}
function updateUndoUi(){
  var u=$('#dr-undo',root),r=$('#dr-redo',root);if(u)u.disabled=S.hi<=0;if(r)r.disabled=S.hi>=S.hist.length-1;
}
function updateWelcome(){
  var w=$('#dr-welcome',root);if(!w)return;
  var show=!S.els.length&&!S.editing&&!S.A&&!S.multi&&(S.tool==='select'||S.tool==='hand')&&!S.present;
  if(w._s!==show){w._s=show;w.style.display=show?'flex':'none'}
}

/* ---------------------------- style panel ---------------------------- */
var PROPMAP={stroke:'strokeColor',bg:'backgroundColor',fill:'fillStyle',sw:'strokeWidth',ss:'strokeStyle',rough:'roughness',round:'roundness',opacity:'opacity',fontSize:'fontSize',font:'fontFamily',align:'textAlign',aStart:'startArrowhead',aEnd:'endArrowhead',aType:'arrowType'};
var SHAPES={rectangle:1,diamond:1,ellipse:1},LINES={line:1,arrow:1};
var APPLIES={stroke:null,bg:{rectangle:1,diamond:1,ellipse:1,line:1,note:1},fill:{rectangle:1,diamond:1,ellipse:1,line:1},sw:{rectangle:1,diamond:1,ellipse:1,line:1,arrow:1,freedraw:1},
  ss:{rectangle:1,diamond:1,ellipse:1,line:1,arrow:1},rough:{rectangle:1,diamond:1,ellipse:1,line:1,arrow:1,note:1},round:{rectangle:1,diamond:1,line:1,note:1,arrow:1},
  opacity:null,fontSize:{text:1,note:1,rectangle:1,diamond:1,ellipse:1},font:{text:1,note:1,rectangle:1,diamond:1,ellipse:1},align:{text:1},aStart:{arrow:1},aEnd:{arrow:1},aType:{arrow:1}};
function applies(key,types){var a=APPLIES[key];if(!a)return true;var ok=false;types.forEach(function(t){if(a[t])ok=true});return ok}
function panelCtx(){
  var sel=S.editing?[S.editing]:selEls(),types;
  if(sel.length)types=new Set(sel.map(function(e){return e.type}));
  else{var m={rectangle:'rectangle',diamond:'diamond',ellipse:'ellipse',arrow:'arrow',line:'line',freedraw:'freedraw',shapify:'freedraw',text:'text',note:'note'};if(!m[S.tool])return null;types=new Set([m[S.tool]])}
  return {sel:sel,types:types,note:types.size===1&&types.has('note')};
}
function pval(key,ctx){
  if(ctx.sel.length){var e=ctx.sel[0];if(key==='stroke'&&e.type==='note')return e.strokeColor;return e[PROPMAP[key]]}
  var c=S.cur;if(ctx.note){if(key==='stroke')return c.noteColor;if(key==='bg')return c.noteBg}
  return c[key];
}
function swatch(key,col,cur,isBg){
  var shown=col==='transparent'?'':C2(col),on=(col===cur)?' on':'';
  return '<button class="dr-sw'+on+(col==='transparent'?' tr':'')+'" data-k="'+key+'" data-v="'+col+'" style="background:'+(shown||'transparent')+'" title="'+col+'"></button>';
}
function colorRow(key,label,pal,cur,isBg){
  var hexv=cur&&cur!=='transparent'?('#'+parseColor(cur).map(hex2).join('')):'#ffffff';
  var custom=pal.indexOf(cur)<0&&cur&&cur!=='transparent';
  return '<div class="dr-sec"><label>'+label+'</label><div class="dr-colors">'+pal.map(function(c){return swatch(key,c,cur,isBg)}).join('')+'<i class="dr-sep"></i>'+
    '<label class="dr-sw custom'+(custom?' on':'')+'" style="background:'+(cur&&cur!=='transparent'?C2(cur):'conic-gradient(red,yellow,lime,aqua,blue,magenta,red)')+'"><input type="color" data-kc="'+key+'" value="'+hexv+'"></label></div></div>';
}
function optRow(key,label,opts,cur){
  return '<div class="dr-sec"><label>'+label+'</label><div class="dr-opts">'+opts.map(function(o){
    return '<button class="'+(String(o[0])===String(cur)?'on':'')+'" data-k="'+key+'" data-v="'+o[0]+'" title="'+(o[2]||'')+'">'+o[1]+'</button>'}).join('')+'</div></div>';
}
function rebuildPanel(){
  var p=$('#dr-props',root);if(!p)return;
  var ctx=panelCtx();
  if(!ctx){p.__sig='';p.classList.add('empty');p.innerHTML='';return}
  var T=ctx.types,note=ctx.note,sig=(note?'1|':'0|')+Array.from(T).sort().join(',')+'|'+ctx.sel.map(function(e){return e.id}).join(',')+'|';
  for(var k in PROPMAP){if(Object.prototype.hasOwnProperty.call(PROPMAP,k)&&applies(k,T)){var v=pval(k,ctx);sig+=k+'='+(v==null?'':String(v))+';'}}
  if(p.__sig===sig&&p.firstChild)return;
  p.__sig=sig;
  p.classList.remove('empty');var h='',bgPal=note?NOTE_BGS:BGS;
  if(applies('stroke',T)&&!(T.size===1&&(T.has('image')||T.has('frame')||T.has('embed')||T.has('filecard'))))h+=colorRow('stroke',note||(T.size===1&&T.has('text'))?'Text color':'Stroke',STROKES,pval('stroke',ctx));
  if(applies('bg',T))h+=colorRow('bg','Background',bgPal,pval('bg',ctx),true);
  var bgv=pval('bg',ctx);
  if(applies('fill',T)&&!note&&bgv&&bgv!=='transparent')h+=optRow('fill','Fill',[['hachure',iconFill('hachure'),'Hachure'],['cross-hatch',iconFill('cross-hatch'),'Cross-hatch'],['solid',iconFill('solid'),'Solid']].map(function(o){return o}),pval('fill',ctx));
  if(applies('sw',T))h+=optRow('sw','Stroke width',[[1,iconLine(1.5),'Thin'],[2,iconLine(3),'Bold'],[4,iconLine(5.5),'Extra bold']],pval('sw',ctx));
  if(applies('ss',T))h+=optRow('ss','Stroke style',[['solid',iconLine(2.2)],['dashed',iconLine(2.2,'stroke-dasharray="4 3.5"')],['dotted',iconLine(2.6,'stroke-dasharray="0.1 4.5"')]],pval('ss',ctx));
  if(applies('rough',T))h+=optRow('rough','Sloppiness',[[0,iconSlop(0),'Architect'],[1,iconSlop(1),'Artist'],[2,iconSlop(2),'Cartoonist']],pval('rough',ctx));
  if(applies('round',T)&&!T.has('arrow')||(T.size>1&&applies('round',T)))h+=optRow('round','Edges',[[false,iconEdge(false),'Sharp'],[true,iconEdge(true),'Round']],!!pval('round',ctx));
  if(T.has('arrow')){
    h+=optRow('aType','Arrow type',[['sharp',iconLine(2.2),'Sharp'],['round',iconSlop(1),'Round (add a middle point to curve)'],['elbow','<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M4 18V8h10v10h6"/></svg>','Elbow']],pval('aType',ctx));
    var heads=[['null',iconHead(null,'start')],['arrow',iconHead('arrow','start')],['triangle',iconHead('triangle','start')],['bar',iconHead('bar','start')],['dot',iconHead('dot','start')]];
    h+=optRow('aStart','Arrow start',heads,String(pval('aStart',ctx)));
    h+=optRow('aEnd','Arrow end',heads.map(function(x,i){var k=['null','arrow','triangle','bar','dot'][i];return [x[0],iconHead(k==='null'?null:k,'end')]}),String(pval('aEnd',ctx)));
  }
  if(applies('font',T)&&(T.has('text')||T.has('note')||ctx.sel.length)){
    h+=optRow('font','Font family',[['hand','<span style="font-family:Caveat,cursive;font-size:19px">Aa</span>','Hand-drawn'],['sans','<span style="font-family:system-ui;font-size:15px">Aa</span>','Normal'],['code','<span style="font-family:monospace;font-size:14px">&lt;/&gt;</span>','Code']],pval('font',ctx));
    h+=optRow('fontSize','Font size',[[16,'S'],[20,'M'],[28,'L'],[36,'XL']],pval('fontSize',ctx));
  }
  if(T.has('text'))h+=optRow('align','Text align',[['left','<svg viewBox="0 0 24 24" width="20" height="20" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M4 6h16M4 11h10M4 16h14"/></svg>'],['center','<svg viewBox="0 0 24 24" width="20" height="20" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M4 6h16M7 11h10M5 16h14"/></svg>'],['right','<svg viewBox="0 0 24 24" width="20" height="20" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M4 6h16M10 11h10M6 16h14"/></svg>']],pval('align',ctx));
  var op=pval('opacity',ctx);
  h+='<div class="dr-sec"><label>Opacity</label><input type="range" min="0" max="100" step="10" value="'+(op==null?100:op)+'" data-kr="opacity"><div class="dr-ends"><span>0</span><span>100</span></div></div>';
  if(ctx.sel.length&&!S.editing){
    h+='<div class="dr-sec"><label>Layers</label><div class="dr-opts"><button data-act="back" title="Send to back (Ctrl+Shift+[)">'+ic('toback',18)+'</button><button data-act="backward" title="Send backward">'+ic('back',18)+'</button><button data-act="forward" title="Bring forward">'+ic('fwd',18)+'</button><button data-act="front" title="Bring to front">'+ic('tofront',18)+'</button></div></div>';
    h+='<div class="dr-sec"><label>Actions</label><div class="dr-opts"><button data-act="dup" title="Duplicate (Ctrl+D)">'+ic('dup',18)+'</button><button data-act="del" title="Delete">'+ic('trash',18)+'</button><button data-act="link" title="Link">'+ic('link',18)+'</button>'+(ctx.sel.length>1?'<button data-act="group" title="Group (Ctrl+G)">'+ic('group',18)+'</button>':'')+'</div></div>';
  }
  p.innerHTML=h;
}
function onPropsInput(e){
  var t=e.target;
  if(t.dataset.kc){setProp(t.dataset.kc,t.value,true);return}
  if(t.dataset.kr){setProp(t.dataset.kr,+t.value,true)}
}
function setProp(key,val,live){
  var ctx=panelCtx(),c=S.cur,noteOnly=ctx&&ctx.note;
  if(key==='round'){c.round=val;c.roundLine=val}
  else if(noteOnly&&key==='bg')c.noteBg=val;else if(noteOnly&&key==='stroke')c.noteColor=val;else c[key]=val;
  var targets=ctx?ctx.sel:[],prop=PROPMAP[key],changed=false;
  targets.forEach(function(e){
    var a=APPLIES[key];if(a&&!a[e.type])return;
    if(key==='bg'&&e.type==='freedraw')return;
    e[prop]=val;changed=true;
    if(key==='fontSize'||key==='font'||key==='align'){if(e.type==='text')fitText(e)}
    if(key==='aType'&&e.type==='arrow'){e.roundness=val==='round';if(e.startBinding||e.endBinding)reroute(e)}
  });
  if(changed){updateBound(new Set(targets.map(function(e){return e.id})));if(live)commitSoon();else commit()}
  saveSoon();dirty();if(S.editing)positionTa();
  if(!live)rebuildPanel();
}
var commitT=0;function commitSoon(){clearTimeout(commitT);commitT=setTimeout(commit,350)}
function doAct(a){
  if(a==='del')deleteSel();else if(a==='dup')duplicateSel();else if(a==='group')groupSel();
  else if(a==='link'){var e=selEls()[0];if(!e)return;askModal('Link','https://…','Opens when you tap the \u2197 badge',function(v){if(v==null)return;e.link=v.trim()?(/^https?:\/\//i.test(v)?v.trim():'https://'+v.trim()):null;commit();dirty()},e.link||'')}
  else moveLayer(a);
}

/* ---------------------------- modals ---------------------------- */
var modals=[];
function modal(html,cls){
  var m=D.createElement('div');m.className='dr-modal';m.innerHTML='<div class="dr-card '+(cls||'')+'">'+html+'</div>';
  root.appendChild(m);modals.push(m);
  var api={el:m.firstChild,close:function(){var i=modals.indexOf(m);if(i>=0)modals.splice(i,1);m.remove()}};
  m.addEventListener('pointerdown',function(e){if(e.target===m)api.close()});
  m.addEventListener('click',function(e){if(e.target.closest('[data-x]'))api.close()});
  return api;
}
function closeTopModal(){var m=modals.pop();if(m)m.remove()}
function askModal(title,ph,desc,cb,init){
  var m=modal('<h3>'+esc(title)+'</h3>'+(desc?'<p>'+esc(desc)+'</p>':'')+'<input class="dr-in" placeholder="'+esc(ph)+'" value="'+esc(init||'')+'"><div class="dr-row"><button data-x="1" class="dr-ghost">Cancel</button><button class="dr-pri" data-ok="1">OK</button></div>');
  var inp=$('input',m.el);setTimeout(function(){inp.focus();inp.select()},30);
  function ok(){var v=inp.value;m.close();cb(v)}
  $('[data-ok]',m.el).onclick=ok;inp.addEventListener('keydown',function(e){if(e.key==='Enter')ok();if(e.key==='Escape')m.close()});
}
function toast(msg){
  var o=$('.dr-toast',root);if(o)o.remove();var t=D.createElement('div');t.className='dr-toast';t.textContent=msg;root.appendChild(t);setTimeout(function(){t.remove()},3200);
}
function confirmModal(title,desc,okLabel,cb){
  var m=modal('<h3>'+esc(title)+'</h3><p>'+esc(desc)+'</p><div class="dr-row"><button data-x="1" class="dr-ghost">Cancel</button><button class="dr-pri danger" data-ok="1">'+esc(okLabel)+'</button></div>');
  $('[data-ok]',m.el).onclick=function(){m.close();cb()};
}

/* ---------------------------- main menu ---------------------------- */
function toggleMenu(anchor){
  if(pops.length){closePopovers();return}
  var dk=S.dark,pal=CANVAS_BG[dk?'dark':'light'];
  var h='<button data-pa="open">'+ic('open',17)+'<span>Open…</span><i>Ctrl+O</i></button>'+
   '<button data-pa="notesopen">'+ic('notes',17)+'<span>Open from Notes…</span></button>'+
   '<button data-pa="savenotes">'+ic('save',17)+'<span>'+(S.noteId?'Update in Notes':'Save to Notes')+'</span><i>Ctrl+S</i></button>'+
   '<button data-pa="savefile">'+ic('export',17)+'<span>Save to file (.excalidraw)</span></button>'+
   '<button data-pa="export">'+ic('image',17)+'<span>Export as JPG / PDF / PNG…</span><i>Ctrl+Shift+E</i></button>'+
   '<hr><button data-pa="palette">'+ic('cmd',17)+'<span>Command palette</span><i>Ctrl+/</i></button>'+
   '<button data-pa="find">'+ic('search',17)+'<span>Find on canvas</span><i>Ctrl+F</i></button>'+
   '<button data-pa="mermaid">'+ic('mermaid',17)+'<span>Mermaid to diagram</span></button>'+
   '<button data-pa="help">'+ic('help',17)+'<span>Help</span><i>?</i></button>'+
   '<button data-pa="reset">'+ic('reset',17)+'<span>Reset the canvas</span></button><hr>'+
   '<button data-pa="grid">'+ic('grid',17)+'<span>Grid</span><i>'+(S.grid?'on':'off')+'</i></button>'+
   '<button data-pa="snap"><span style="width:17px"></span><span>Snap to grid</span><i>'+(S.snap?'on':'off')+'</i></button>'+
   '<button data-pa="zen">'+ic('zen',17)+'<span>Zen mode</span><i>Alt+Z</i></button>'+
   '<button data-pa="finger">'+ic('hand',17)+'<span>Finger drawing</span><i>'+(S.fingerDraw?'on':'off')+'</i></button><hr>'+
   '<div class="dr-ph">Theme</div><div class="dr-opts dr-thm">'+['light','dark','auto'].map(function(t){return '<button class="'+(S.theme===t?'on':'')+'" data-th="'+t+'" title="'+t+'">'+ic(t==='light'?'sun':t==='dark'?'moon':'auto',17)+'</button>'}).join('')+'</div>'+
   '<div class="dr-ph">Canvas background</div><div class="dr-colors"><button class="dr-sw paper'+(S.bgPick==null?' on':'')+'" data-bgp="paper" title="Match theme"></button>'+pal.map(function(c,i){return '<button class="dr-sw'+(S.bgPick===i?' on':'')+'" data-bgp="'+i+'" style="background:'+c+'"></button>'}).join('')+'</div>';
  var p=pop(anchor,h,'dr-mainmenu');
  p.addEventListener('click',function(e){
    var b=e.target.closest('[data-th],[data-bgp]');if(!b)return;
    if(b.dataset.th){S.theme=b.dataset.th;S.bgPick=S.bgPick;saveSoon();dirty();closePopovers()}
    else{S.bgPick=b.dataset.bgp==='paper'?null:+b.dataset.bgp;saveSoon();dirty();closePopovers()}
  });
}
function toggleFinger(){S.fingerDraw=!S.fingerDraw;saveSoon();updateHint();toast(S.fingerDraw?'Finger drawing on \u2014 fingers draw as well as the pencil':'Finger drawing off \u2014 one finger scrolls, the pencil draws')}
function toggleGrid(){S.grid=!S.grid;saveSoon();dirty()}
function toggleZen(){S.zen=!S.zen;root.classList.toggle('dr-zen',S.zen);if(S.zen)toast('Zen mode — press Alt+Z to bring the tools back');layout()}
function resetCanvas(){confirmModal('Reset the canvas?','This clears the whole drawing on this device. Anything you saved to Notes stays there.','Reset',function(){S.els=[];S.sel=new Set();S.noteId=null;S.sx=-400;S.sy=-300;S.z=1;commit();onSel();dirty();updateZoomLabel()})}

/* ---------------------------- context menu ---------------------------- */
function showContext(x,y){
  var has=S.sel.size>0,h='';
  var it=function(a,ico,label,k){return '<button data-pa="ctx:'+a+'">'+ic(ico,16)+'<span>'+label+'</span><i>'+(k||'')+'</i></button>'};
  if(has){h+=it('cut','trash','Cut','Ctrl+X')+it('copy','dup','Copy','Ctrl+C')+it('copyimg','image','Copy as image','')}
  h+=it('paste','dup','Paste','Ctrl+V');
  if(has){h+=it('dup','dup','Duplicate','Ctrl+D')+'<hr>'+it('front','tofront','Bring to front','')+it('back','toback','Send to back','');
    if(S.sel.size>1)h+=it('group','group','Group','Ctrl+G');
    if(selEls().some(function(e){return e.groupIds.length}))h+=it('ungroup','group','Ungroup','');
    h+=it('link','link','Add link…','')+it('lib','book','Add to library','')+'<hr>'+it('del','trash','Delete','Del')}
  else h+=it('all','select','Select all','Ctrl+A')+it('fit','full','Zoom to fit everything','Shift+1');
  var anchor=D.createElement('span');anchor.style.cssText='position:absolute;left:'+x+'px;top:'+(y-6)+'px;width:1px;height:1px';stage.appendChild(anchor);
  var p=pop(anchor,h,'dr-ctx');anchor.remove();
  p.addEventListener('click',function(e){
    var b=e.target.closest('[data-pa]');if(!b||b.dataset.pa.indexOf('ctx:')!==0)return;var a=b.dataset.pa.slice(4);
    if(a==='cut')copySel(true);else if(a==='copy')copySel(false);else if(a==='paste'){pasteFromClipboardAPI(S.lastWorld)}else if(a==='copyimg'){copyAsImage()}
    else if(a==='dup')duplicateSel();else if(a==='del')deleteSel();else if(a==='front'||a==='back')moveLayer(a);else if(a==='group')groupSel();else if(a==='ungroup')ungroupSel();
    else if(a==='link')doAct('link');else if(a==='lib')addToLibrary();else if(a==='all')select(S.els.map(function(x){return x.id}));else if(a==='fit')fitAll();
  },true);
}

/* ---------------------------- help & command palette ---------------------------- */
function openHelp(){
  var rows=[['Tools','V select · H hand · R rectangle · D diamond · O ellipse · A arrow · L line · P pen · T text · N note · E eraser · F frame · K laser · B bucket · 9 image'],
   ['Edit','Ctrl+Z undo · Ctrl+Shift+Z redo · Ctrl+C/X/V · Ctrl+D duplicate · Ctrl+A select all · Delete · Ctrl+G group · Ctrl+[ / ] layers'],
   ['View','Wheel = scroll · Ctrl+wheel / pinch = zoom · Space+drag = pan · Shift+1 fit all · Shift+2 zoom to selection · Ctrl+\' grid · Alt+Z zen'],
   ['Draw','Hold Shift for squares, circles and 15° lines · Alt+drag duplicates · Double-click a shape to type inside it · Double-click empty space for text'],
   ['Files','Ctrl+S save to Notes · Ctrl+O open · Ctrl+Shift+E export (JPG, PDF, PNG) · Ctrl+/ command palette · Ctrl+F find'],
   ['Touch','One finger draws or selects · two fingers move & pinch-zoom · swipe from the edge or two-finger swipe to change tabs · long canvas: drag the scroll bars\u2019 area with two fingers']];
  modal('<h3>Help &amp; shortcuts</h3><div class="dr-help">'+rows.map(function(r){return '<div><b>'+r[0]+'</b><span>'+esc(r[1])+'</span></div>'}).join('')+'</div><p class="dr-note">The canvas is huge but not endless: it is 24,000 \u00d7 24,000 units, and the scroll bars show where you are.</p><div class="dr-row"><button class="dr-pri" data-x="1">Done</button></div>','wide');
}
function commandList(){
  var c=[];function add(n,k,f){c.push({n:n,k:k||'',f:f})}
  TOOLS.forEach(function(t){add(t[1]+' tool',t[2],function(){setTool(t[0])})});
  add('Insert image','9',function(){setTool('image')});add('Frame tool','F',function(){setTool('frame')});add('Laser pointer','K',function(){setTool('laser')});add('Bucket fill','B',function(){setTool('bucket')});add('Lasso selection','',function(){setTool('lasso')});add('Draw to shape','Shift+X',function(){setTool('shapify')});add('Web embed','',function(){setTool('embed')});
  add('Undo','Ctrl+Z',undo);add('Redo','Ctrl+Shift+Z',redo);add('Select all','Ctrl+A',function(){select(S.els.map(function(x){return x.id}))});add('Delete selection','Del',deleteSel);add('Duplicate','Ctrl+D',function(){duplicateSel()});
  add('Group','Ctrl+G',groupSel);add('Ungroup','Ctrl+Shift+G',ungroupSel);add('Bring to front','Ctrl+Shift+]',function(){moveLayer('front')});add('Send to back','Ctrl+Shift+[',function(){moveLayer('back')});
  add('Zoom in','Ctrl++',function(){zoomBy(1.25)});add('Zoom out','Ctrl+-',function(){zoomBy(.8)});add('Reset zoom','Ctrl+0',function(){zoomAt(cssW/2,cssH/2,1)});add('Zoom to fit everything','Shift+1',fitAll);
  add('Toggle grid',"Ctrl+'",toggleGrid);add('Finger drawing on / off','',toggleFinger);add('Toggle zen mode','Alt+Z',toggleZen);add('Light canvas','',function(){S.theme='light';saveSoon();dirty()});add('Dark canvas','',function(){S.theme='dark';saveSoon();dirty()});add('Canvas follows app theme','',function(){S.theme='auto';saveSoon();dirty()});
  add('Save to Notes','Ctrl+S',saveToNotes);add('Open from Notes','',openFromNotes);add('Save to file (.excalidraw)','',saveToFile);add('Open file…','Ctrl+O',openFilePicker);
  add('Export as JPG / PDF / PNG','Ctrl+Shift+E',openExport);add('Find on canvas','Ctrl+F',openFind);add('Mermaid to diagram','',openMermaid);add('Present frames','',startPresent);add('Reset the canvas','',resetCanvas);add('Help','?',openHelp);
  return c;
}
function openPalette(){
  var all=commandList(),m=modal('<input class="dr-in" placeholder="Search commands…"><div class="dr-list"></div>','pal'),inp=$('input',m.el),list=$('.dr-list',m.el),idx=0,cur=all;
  function paint(){list.innerHTML=cur.map(function(c,i){return '<button class="'+(i===idx?'on':'')+'" data-i="'+i+'"><span>'+esc(c.n)+'</span><i>'+esc(c.k)+'</i></button>'}).join('')||'<p class="dr-note">No matching command</p>';var on=$('.on',list);if(on&&on.scrollIntoView)on.scrollIntoView({block:'nearest'})}
  function run(i){var c=cur[i];if(c){m.close();setTimeout(c.f,0)}}
  inp.addEventListener('input',function(){var q=inp.value.toLowerCase();cur=all.filter(function(c){return c.n.toLowerCase().indexOf(q)>=0});idx=0;paint()});
  inp.addEventListener('keydown',function(e){if(e.key==='ArrowDown'){idx=Math.min(cur.length-1,idx+1);paint();e.preventDefault()}else if(e.key==='ArrowUp'){idx=Math.max(0,idx-1);paint();e.preventDefault()}else if(e.key==='Enter')run(idx);else if(e.key==='Escape')m.close()});
  list.addEventListener('click',function(e){var b=e.target.closest('[data-i]');if(b)run(+b.dataset.i)});
  paint();setTimeout(function(){inp.focus()},30);
}

/* ---------------------------- sidebar: search · library · present ---------------------------- */
function toggleSide(tab){
  if(tab)S.libTab=tab;
  S.libOpen=tab?true:!S.libOpen;root.classList.toggle('dr-side-open',S.libOpen);if(S.libOpen)paintSide();else{S.findHits=[];dirty()}
}
function paintSide(){
  var side=$('#dr-side',root),t=S.libTab;
  var head='<div class="dr-sh"><div class="dr-tabs">'+[['search','search'],['lib','book'],['present','present']].map(function(x){return '<button class="'+(t===x[0]?'on':'')+'" data-st="'+x[0]+'" title="'+({search:'Search',lib:'Library',present:'Present'})[x[0]]+'">'+ic(x[1],18)+'</button>'}).join('')+'</div><button data-sclose="1" class="dr-btn">'+ic('close',18)+'</button></div>';
  var body='';
  if(t==='search')body='<div class="dr-sb"><input class="dr-in" id="dr-fin" placeholder="Find on canvas…" value="'+esc(S.find)+'"><div class="dr-list" id="dr-fres"></div></div>';
  else if(t==='lib'){
    body='<div class="dr-sb"><div class="dr-row l"><button class="dr-pri" data-lib="add"'+(S.sel.size?'':' disabled')+'>Add selection</button><button class="dr-ghost" data-lib="imp">Import…</button></div>'+
      (S.lib.length?'<div class="dr-libgrid">'+S.lib.map(function(it,i){return '<div class="dr-lit" data-li="'+i+'"><canvas width="120" height="90"></canvas><button class="x" data-ld="'+i+'" title="Remove">\u00d7</button></div>'}).join('')+'</div>'
        :'<div class="dr-empty"><b>No items added yet…</b><p>Select shapes on the canvas and press <i>Add selection</i> to keep them here for re-use.</p></div>')+'</div>';
  }else{
    var fr=frames();
    body='<div class="dr-sb"><div class="dr-row l"><button class="dr-pri" data-pr="go"'+(fr.length?'':' disabled')+'>Present</button></div>'+
      (fr.length?'<div class="dr-list">'+fr.map(function(f,i){return '<button data-fr="'+f.id+'"><span>'+(i+1)+'. '+esc(f.name||'Frame')+'</span></button>'}).join('')+'</div>':'<div class="dr-empty"><b>No frames yet</b><p>Draw frames with the Frame tool (F). Each frame becomes a slide you can present full-screen.</p></div>')+'</div>';
  }
  side.innerHTML=head+body;
  if(t==='search'){var fi=$('#dr-fin',side);fi.addEventListener('input',function(){S.find=fi.value;runFind()});fi.addEventListener('keydown',function(e){if(e.key==='Enter')findStep(e.shiftKey?-1:1)});runFind(true);if(!touchy({pointerType:S.pointerType}))setTimeout(function(){fi.focus()},30)}
  if(t==='lib')$$('.dr-lit canvas',side).forEach(function(c,i){renderThumb(c,S.lib[i].els)});
}
function frames(){return S.els.filter(function(e){return e.type==='frame'}).sort(function(a,b){return a.y-b.y||a.x-b.x})}
function elText(e){return (e.text||e.label||e.name||'')}
function runFind(keepSel){
  var q=S.find.trim().toLowerCase(),res=$('#dr-fres',root);
  S.findHits=q?S.els.filter(function(e){return elText(e).toLowerCase().indexOf(q)>=0}):[];
  if(res)res.innerHTML=S.findHits.length?S.findHits.map(function(e,i){return '<button data-fh="'+i+'"><span>'+esc(elText(e).replace(/\s+/g,' ').slice(0,60))+'</span><i>'+e.type+'</i></button>'}).join(''):(q?'<p class="dr-note">No matches</p>':'');
  S.findIdx=0;dirty();
}
function findStep(d){
  if(!S.findHits.length)return;S.findIdx=(S.findIdx+d+S.findHits.length)%S.findHits.length;gotoEl(S.findHits[S.findIdx]);
}
function gotoEl(e){var b=aabb(e);var z=clamp(Math.min(S.z<1?1:S.z,cssW/(b.w+200),cssH/(b.h+200)),zMin(),2);S.z=z;S.sx=b.x+b.w/2-cssW/z/2;S.sy=b.y+b.h/2-cssH/z/2;clampView();dirty();updateZoomLabel();saveSoon()}
function openFind(){toggleSide('search')}
function addToLibrary(){
  var l=selEls();if(!l.length)return toast('Select something first');
  var u=unionBox(l),cl=cloneEls(l,-u.x,-u.y).map(function(e){return JSON.parse(JSON.stringify(e,repl))});
  S.lib.unshift({id:uid(),els:cl,files:filesFor(l)});saveLib();toast('Added to library');if(S.libOpen)paintSide();
}
function renderThumb(c,els){
  var g=c.getContext('2d'),u=unionBox(els);if(!u)return;g.clearRect(0,0,c.width,c.height);
  var s=Math.min((c.width-10)/Math.max(u.w,1),(c.height-10)/Math.max(u.h,1),1.5),pz=S.z,pd=ctxDark;S.z=s;ctxDark=S.dark;
  g.save();g.translate((c.width-u.w*s)/2,(c.height-u.h*s)/2);g.scale(s,s);g.translate(-u.x,-u.y);els.forEach(function(e){initEl(e);drawElement(g,e)});g.restore();S.z=pz;ctxDark=pd;
}
function insertLib(i){
  var it=S.lib[i];if(!it)return;Object.keys(it.files||{}).forEach(function(k){S.files[k]=it.files[k];filesDirty=true});
  var c=s2w(cssW/2,cssH/2),els=it.els.map(function(e){return JSON.parse(JSON.stringify(e))}),u=unionBox(els.map(function(e){return initEl(e)}));
  var cl=cloneEls(els,c[0]-(u.x+u.w/2),c[1]-(u.y+u.h/2));cl.forEach(function(e){S.els.push(e)});S.sel=new Set(cl.map(function(e){return e.id}));commit();onSel();
}
function importLibFile(f){
  var r=new FileReader();r.onload=function(){try{
    var j=JSON.parse(r.result),items=j.libraryItems||j.library||[],n=0;
    items.forEach(function(it){var els=(it.elements||it).map(normalizeImported).filter(Boolean);if(els.length){S.lib.push({id:uid(),els:els});n++}});
    saveLib();toast(n+' item'+(n===1?'':'s')+' imported');paintSide();
  }catch(e){toast('That is not a library file')}};r.readAsText(f);
}
D.addEventListener('click',function(e){
  if(!root||!root.contains(e.target))return;
  var side=e.target.closest('#dr-side');
  if(!side){if(pops.length&&!e.target.closest('.dr-pop')&&!e.target.closest('#dr-menu,[data-tool=more]'))closePopovers();return}
  var b=e.target.closest('button,[data-li]');if(!b)return;
  if(b.dataset.sclose){toggleSide();return}
  if(b.dataset.st){S.libTab=b.dataset.st;paintSide();return}
  if(b.dataset.lib==='add'){addToLibrary();return}
  if(b.dataset.lib==='imp'){var inp=D.createElement('input');inp.type='file';inp.accept='.excalidrawlib,.json';inp.onchange=function(){if(inp.files[0])importLibFile(inp.files[0])};inp.click();return}
  if(b.dataset.ld!=null){S.lib.splice(+b.dataset.ld,1);saveLib();paintSide();e.stopPropagation();return}
  var li=e.target.closest('[data-li]');if(li&&!b.dataset.ld){insertLib(+li.dataset.li);return}
  if(b.dataset.fh!=null){S.findIdx=+b.dataset.fh;var el=S.findHits[S.findIdx];if(el){S.sel=new Set([el.id]);onSel();gotoEl(el)}return}
  if(b.dataset.fr){var f=byId(b.dataset.fr);if(f){S.sel=new Set([f.id]);onSel();fitBox(bounds(f),50,3)}return}
  if(b.dataset.pr==='go'){startPresent();return}
});

/* ---------------------------- presentation ---------------------------- */
function startPresent(){
  var fr=frames();if(!fr.length){toast('Add a frame first (F) — each frame is a slide');return}
  S.present={f:fr,i:0};root.classList.add('dr-present');S.sel=new Set();closePopovers();rebuildPanelHide();layout();presentGo(0);
}
function rebuildPanelHide(){}
function presentGo(i){
  var P=S.present;if(!P)return;P.i=clamp(i,0,P.f.length-1);var f=P.f[P.i];
  var b=bounds(f);S.z=clamp(Math.min(cssW/(b.w+24),cssH/(b.h+24)),zMin(),6);S.sx=b.x+b.w/2-cssW/S.z/2;S.sy=b.y+b.h/2-cssH/S.z/2;clampView();dirty();
  $('#dr-pbar',root).innerHTML='<button data-pp="-1">\u2039</button><span>'+(P.i+1)+' / '+P.f.length+'</span><button data-pp="1">\u203a</button><button data-pp="x">\u00d7</button>';
}
function presentStep(d){if(S.present)presentGo(S.present.i+d)}
function endPresent(){S.present=null;root.classList.remove('dr-present');layout();dirty();updateZoomLabel()}
function presentTap(e){
  var r=cv.getBoundingClientRect();if(e.clientX-r.left>r.width/2)presentStep(1);else presentStep(-1);
}
D.addEventListener('click',function(e){var b=e.target.closest&&e.target.closest('[data-pp]');if(!b||!S.present)return;var v=b.dataset.pp;if(v==='x')endPresent();else presentStep(+v)});


/* ---------------------------- import / export of scenes ---------------------------- */
var FAMNUM={1:'hand',5:'hand',8:'hand',2:'sans',6:'sans',7:'sans',9:'sans',3:'code',4:'code'};
function normalizeImported(x){
  if(!x||x.isDeleted)return null;
  var map={rectangle:'rectangle',diamond:'diamond',ellipse:'ellipse',line:'line',arrow:'arrow',freedraw:'freedraw',text:'text',image:'image',frame:'frame',magicframe:'frame',embeddable:'embed',iframe:'embed',note:'note',embed:'embed'};
  var t=map[x.type];if(!t)return null;
  if(t==='rectangle'&&x.customData&&x.customData.m2028==='note')t='note';
  var e={id:x.id||uid(),type:t,x:+x.x||0,y:+x.y||0,width:+x.width||0,height:+x.height||0,angle:+x.angle||0,strokeColor:x.strokeColor||'#1e1e1e',
    backgroundColor:x.backgroundColor||'transparent',fillStyle:x.fillStyle==='cross-hatch'?'cross-hatch':x.fillStyle==='solid'?'solid':'hachure',strokeWidth:x.strokeWidth==null?2:x.strokeWidth,
    strokeStyle:x.strokeStyle||'solid',roughness:x.roughness==null?1:x.roughness,opacity:x.opacity==null?100:x.opacity,roundness:!!x.roundness,seed:x.seed||rnd(),
    groupIds:(x.groupIds||[]).slice(),link:x.link||null};
  if(t==='line'||t==='arrow'||t==='freedraw'){
    e.points=(x.points&&x.points.length?x.points:[[0,0]]).map(function(p){return [p[0],p[1]]});
    if(t==='freedraw'){e.roundness=false;if(x.pressures&&x.pressures.length===e.points.length&&!x.simulatePressure)e.pressures=x.pressures}
    if(t==='arrow'){
      var heads={arrow:1,triangle:1,bar:1,dot:1,circle:1};
      e.startArrowhead=heads[x.startArrowhead]?x.startArrowhead:null;e.endArrowhead=heads[x.endArrowhead]?x.endArrowhead:null;
      e.arrowType=x.elbowed?'elbow':(x.roundness?'round':'sharp');
      e.startBinding=x.startBinding&&(x.startBinding.elementId||x.startBinding.id)?{id:x.startBinding.elementId||x.startBinding.id}:null;
      e.endBinding=x.endBinding&&(x.endBinding.elementId||x.endBinding.id)?{id:x.endBinding.elementId||x.endBinding.id}:null;
    }
  }
  if(t==='text'||t==='note'){e.text=x.text||'';e.fontSize=x.fontSize||20;e.fontFamily=FONTS[x.fontFamily]?x.fontFamily:(FAMNUM[x.fontFamily]||'hand');e.textAlign=x.textAlign||'left';e.autoResize=x.autoResize!==false;if(t==='note'){e.fillStyle='solid';e.roundness=true}}
  if(t==='image')e.fileId=x.fileId;
  if(t==='frame')e.name=x.name||'';
  if(t==='embed'){e.link=x.link||'';e.roughness=0}
  if(t==='rectangle'||t==='diamond'||t==='ellipse'){e.label='';e.fontSize=20;e.fontFamily='hand';e.textAlign='center'}
  if(x.containerId)e.__container=x.containerId;
  return initEl(e);
}
function importElements(list){
  var els=list.map(normalizeImported).filter(Boolean),byid={};els.forEach(function(e){byid[e.id]=e});
  return els.filter(function(e){
    if(e.type==='text'&&e.__container&&byid[e.__container]){
      var c=byid[e.__container];if(c.type==='note')c.text=e.text;else if(c.type!=='arrow'&&c.type!=='line'){c.label=e.text;c.fontSize=e.fontSize;c.fontFamily=e.fontFamily}
      return false}
    delete e.__container;return true;
  });
}
function applyScene(j,noteId){
  var els=importElements(j.elements||[]);
  Object.keys(j.files||{}).forEach(function(k){var f=j.files[k];S.files[k]=typeof f==='string'?f:f.dataURL;filesDirty=true});
  S.els=els;S.sel=new Set();S.noteId=noteId||null;S.multi=null;
  S.hist=[{s:snapshot(),sel:[]}];S.hi=0;
  if(els.length)fitAll();else setView(-cssW/2,-cssH/2,1);
  updateUndoUi();rebuildPanel();updateHint();dirty();saveSoon();
}
function sceneObject(){
  var els=[],files={};
  S.els.forEach(function(e){
    var b=bounds(e),isNote=e.type==='note',isFile=e.type==='filecard',shape=e.type==='rectangle'||e.type==='diamond'||e.type==='ellipse';
    var o={id:e.id,type:(isNote||isFile)?'rectangle':e.type==='embed'?'embeddable':e.type,x:e.x,y:e.y,width:e.points?b.w:e.width,height:e.points?b.h:e.height,angle:e.angle||0,
      strokeColor:e.strokeColor,backgroundColor:e.backgroundColor,fillStyle:e.fillStyle,strokeWidth:e.strokeWidth,strokeStyle:e.strokeStyle,roughness:e.roughness,opacity:e.opacity,
      groupIds:e.groupIds||[],frameId:null,roundness:e.roundness&&e.type!=='freedraw'?{type:(e.type==='arrow'||e.type==='line')?2:3}:null,seed:e.seed,version:1,versionNonce:e.seed,
      isDeleted:false,boundElements:null,updated:Date.now(),link:e.link||null,locked:false};
    if(e.points){o.points=e.points;o.lastCommittedPoint=null;
      if(e.type==='freedraw'){o.pressures=e.pressures||[];o.simulatePressure=!e.pressures}
      else{o.startBinding=e.startBinding?{elementId:e.startBinding.id,focus:0,gap:5}:null;o.endBinding=e.endBinding?{elementId:e.endBinding.id,focus:0,gap:5}:null;
        o.startArrowhead=e.startArrowhead||null;o.endArrowhead=e.type==='arrow'?(e.endArrowhead||null):null;if(e.type==='arrow'&&e.arrowType==='elbow')o.elbowed=true}}
    if(e.type==='text'){o.text=e.text;o.originalText=e.text;o.fontSize=e.fontSize;o.fontFamily={hand:5,sans:2,code:3}[e.fontFamily]||5;o.textAlign=e.textAlign||'left';o.verticalAlign='top';o.containerId=null;o.autoResize=e.autoResize!==false;o.lineHeight=LH}
    if(e.type==='image'){o.fileId=e.fileId;o.status='saved';o.scale=[1,1]}
    if(e.type==='frame'){o.name=e.name||''}
    if(isNote)o.customData={m2028:'note'};
    els.push(o);
    var lbl=isNote?e.text:(shape?e.label:(isFile?(e.name||'file')+'  ('+fmtSize(e.size)+')':''));
    if(lbl){
      var tid=uid(),fs=e.fontSize||20,lines=lbl.split('\n').length,hh=fs*LH*lines;
      o.boundElements=[{id:tid,type:'text'}];
      els.push({id:tid,type:'text',x:isNote?b.x+14:b.x+10,y:isNote?b.y+14:b.y+b.h/2-hh/2,width:b.w-(isNote?28:20),height:hh,angle:o.angle,strokeColor:e.strokeColor,backgroundColor:'transparent',fillStyle:'solid',strokeWidth:1,strokeStyle:'solid',roughness:1,opacity:100,
        groupIds:e.groupIds||[],frameId:null,roundness:null,seed:rnd(),version:1,versionNonce:1,isDeleted:false,boundElements:null,updated:Date.now(),link:null,locked:false,
        text:lbl,originalText:lbl,fontSize:fs,fontFamily:{hand:5,sans:2,code:3}[e.fontFamily]||5,textAlign:isNote?'left':'center',verticalAlign:isNote?'top':'middle',containerId:e.id,autoResize:true,lineHeight:LH});
    }
    if(e.type==='image'&&S.files[e.fileId]&&!files[e.fileId]){var d=S.files[e.fileId];files[e.fileId]={mimeType:(/^data:([^;]+)/.exec(d)||[])[1]||'image/png',id:e.fileId,dataURL:d,created:Date.now()}}
  });
  return {type:'excalidraw',version:2,source:'m2028-draw',elements:els,appState:{viewBackgroundColor:'#ffffff',gridSize:S.grid?GRID:null},files:files};
}

/* ---------------------------- images & files ---------------------------- */
function pickImage(){
  var i=D.createElement('input');i.type='file';i.accept='image/*';i.multiple=true;
  i.onchange=function(){Array.prototype.forEach.call(i.files,function(f){addImageFile(f,s2w(cssW/2,cssH/2))})};i.click();
}
function openFilePicker(){
  var i=D.createElement('input');i.type='file';i.accept='.excalidraw,.json,.excalidrawlib,application/json';i.onchange=function(){if(i.files[0])openFile(i.files[0])};i.click();
}
function openFile(f){
  var r=new FileReader();
  r.onload=function(){
    var j;try{j=JSON.parse(r.result)}catch(e){toast('That file could not be read');return}
    if(j&&(j.type==='excalidrawlib'||j.libraryItems)){importLibFile(f);return}
    if(!j||!(j.elements)){toast('That is not a drawing file');return}
    var go=function(){applyScene(j,null);commit()};
    if(S.els.length)confirmModal('Replace the current drawing?','Opening a file replaces what is on the canvas. Save it to Notes first if you want to keep it.','Replace',go);else go();
  };
  r.readAsText(f);
}
function stamp(){var d=new Date(),p=function(n){return (n<10?'0':'')+n};return d.getFullYear()+p(d.getMonth()+1)+p(d.getDate())+'-'+p(d.getHours())+p(d.getMinutes())}
function saveBlob(blob,name){
  var ios=/iPad|iPhone|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
  try{
    var file=new File([blob],name,{type:blob.type});
    if(ios&&navigator.canShare&&navigator.canShare({files:[file]})){navigator.share({files:[file],title:name}).catch(function(){});return}
  }catch(_){}
  var u=URL.createObjectURL(blob),a=D.createElement('a');a.href=u;a.download=name;D.body.appendChild(a);a.click();a.remove();setTimeout(function(){URL.revokeObjectURL(u)},4000);
}
function saveToFile(){saveBlob(new Blob([JSON.stringify(sceneObject())],{type:'application/json'}),'drawing-'+stamp()+'.excalidraw')}

/* ---------------------------- export: JPG · PDF · PNG ---------------------------- */
function renderExport(o){
  var list=(o.scope==='sel'&&S.sel.size?selEls():S.els).filter(function(e){return !e.__gone});
  if(!list.length)return null;
  var u=unionBox(list),pad=o.pad==null?28:o.pad,w=Math.ceil(u.w+pad*2),h=Math.ceil(u.h+pad*2),sc=o.scale||2;
  sc=Math.min(sc,Math.sqrt(14e6/(w*h)),8000/Math.max(w,h));if(sc<.05)sc=.05;
  var c=D.createElement('canvas');c.width=Math.max(1,Math.round(w*sc));c.height=Math.max(1,Math.round(h*sc));
  var g=c.getContext('2d'),pd=ctxDark,pz=S.z;ctxDark=!!o.dark;S.z=1;
  if(o.bg){var bc=canvasBgColor();g.fillStyle=bc||(o.dark?'#121212':'#ffffff');g.fillRect(0,0,c.width,c.height)}
  g.scale(sc,sc);g.translate(-u.x+pad,-u.y+pad);
  list.forEach(function(e){drawElement(g,e)});
  ctxDark=pd;S.z=pz;return c;
}
function canvasBlob(c,type,q){return new Promise(function(res){c.toBlob(function(b){res(b)},type,q)})}
function exportBlob(fmt,o){
  o=Object.assign({scale:2,bg:true,dark:S.dark,scope:'all'},o||{});
  if(fmt==='jpeg'||fmt==='pdf')o.bg=true;
  var c=renderExport(o);if(!c)return Promise.resolve(null);
  if(fmt==='png')return canvasBlob(c,'image/png');
  return canvasBlob(c,'image/jpeg',.92).then(function(b){
    if(fmt==='jpeg')return b;
    return b.arrayBuffer().then(function(buf){return makePdf(new Uint8Array(buf),c.width,c.height,o.page||'auto')});
  });
}
function makePdf(jpg,iw,ih,page){
  var pw,ph,dw,dh,x,y;
  if(page==='a4'){var land=iw>ih;pw=land?841.89:595.28;ph=land?595.28:841.89;var m=28,s=Math.min((pw-2*m)/iw,(ph-2*m)/ih);dw=iw*s;dh=ih*s;x=(pw-dw)/2;y=(ph-dh)/2}
  else{pw=iw*.75;ph=ih*.75;var k=Math.min(1,14400/Math.max(pw,ph));pw*=k;ph*=k;dw=pw;dh=ph;x=0;y=0}
  var enc=new TextEncoder(),parts=[],off=0,xr=[];
  function push(u){parts.push(u);off+=u.length}function str(s){push(enc.encode(s))}
  function obj(n,body){xr[n]=off;str(n+' 0 obj\n'+body+'\nendobj\n')}
  function f(n){return (Math.round(n*100)/100).toString()}
  str('%PDF-1.4\n');
  obj(1,'<</Type/Catalog/Pages 2 0 R>>');obj(2,'<</Type/Pages/Kids[3 0 R]/Count 1>>');
  obj(3,'<</Type/Page/Parent 2 0 R/MediaBox[0 0 '+f(pw)+' '+f(ph)+']/Resources<</XObject<</Im0 5 0 R>>>>/Contents 4 0 R>>');
  var cs='q '+f(dw)+' 0 0 '+f(dh)+' '+f(x)+' '+f(y)+' cm /Im0 Do Q';
  obj(4,'<</Length '+cs.length+'>>\nstream\n'+cs+'\nendstream');
  xr[5]=off;str('5 0 obj\n<</Type/XObject/Subtype/Image/Width '+iw+'/Height '+ih+'/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length '+jpg.length+'>>\nstream\n');push(jpg);str('\nendstream\nendobj\n');
  var xo=off,x2='xref\n0 6\n0000000000 65535 f \n';
  for(var i=1;i<=5;i++)x2+=('0000000000'+xr[i]).slice(-10)+' 00000 n \n';
  str(x2+'trailer\n<</Size 6/Root 1 0 R>>\nstartxref\n'+xo+'\n%%EOF');
  return new Blob(parts,{type:'application/pdf'});
}
var X={scope:'all',bg:true,dark:null,scale:2,page:'auto'};
function openExport(){
  finishEdit();if(!S.els.length){toast('Draw something first');return}
  if(X.dark==null)X.dark=S.dark;if(!S.sel.size)X.scope='all';
  var m=modal('<h3>Export</h3><div class="dr-prev"><canvas width="520" height="300"></canvas></div><div class="dr-xo"></div>'+
    '<div class="dr-row wrap"><button class="dr-pri" data-ex="jpeg">JPG</button><button class="dr-pri" data-ex="pdf">PDF</button><button class="dr-pri" data-ex="png">PNG</button><button class="dr-ghost" data-ex="copy">Copy PNG</button></div>'+
    '<div class="dr-row wrap"><button class="dr-ghost" data-ex="notes">'+ic('notes',16)+' Save to Notes</button><button class="dr-ghost" data-ex="file">'+ic('export',16)+' .excalidraw file</button><button class="dr-ghost" data-x="1">Close</button></div>','wide');
  var prev=$('canvas',m.el),xo=$('.dr-xo',m.el);
  function chip(k,v,label,on){return '<button class="'+(on?'on':'')+'" data-xo="'+k+'" data-v="'+v+'">'+label+'</button>'}
  function paint(){
    xo.innerHTML='<div><label>Include</label>'+(S.sel.size?chip('scope','all','Everything',X.scope==='all')+chip('scope','sel','Selection ('+S.sel.size+')',X.scope==='sel'):chip('scope','all','Everything',true))+'</div>'+
      '<div><label>Background</label>'+chip('bg','1','On',X.bg)+chip('bg','0','Transparent (PNG)',!X.bg)+'</div>'+
      '<div><label>Look</label>'+chip('dark','0','Light',!X.dark)+chip('dark','1','Dark',X.dark)+'</div>'+
      '<div><label>Scale</label>'+[1,2,3].map(function(s){return chip('scale',s,s+'\u00d7',X.scale===s)}).join('')+'</div>'+
      '<div><label>PDF page</label>'+chip('page','auto','Fit drawing',X.page==='auto')+chip('page','a4','A4',X.page==='a4')+'</div>';
    var c=renderExport({scope:X.scope,bg:X.bg||true,dark:X.dark,scale:1});
    var g=prev.getContext('2d');g.clearRect(0,0,prev.width,prev.height);
    if(!X.bg){g.fillStyle='rgba(128,128,128,.18)';g.fillRect(0,0,prev.width,prev.height)}
    if(c){var cb=X.bg?c:renderExport({scope:X.scope,bg:false,dark:X.dark,scale:1}),s=Math.min(prev.width/cb.width,prev.height/cb.height,1),w=cb.width*s,h=cb.height*s;g.drawImage(cb,(prev.width-w)/2,(prev.height-h)/2,w,h)}
  }
  m.el.addEventListener('click',function(e){
    var o=e.target.closest('[data-xo]');
    if(o){var k=o.dataset.xo,v=o.dataset.v;X[k]=k==='bg'||k==='dark'?v==='1':k==='scale'?+v:v;paint();return}
    var b=e.target.closest('[data-ex]');if(!b)return;var a=b.dataset.ex,opt={scope:X.scope,bg:X.bg,dark:X.dark,scale:X.scale,page:X.page};
    if(a==='notes'){m.close();saveToNotes();return}
    if(a==='file'){saveToFile();return}
    if(a==='copy'){
      exportBlob('png',opt).then(function(bl){
        try{navigator.clipboard.write([new ClipboardItem({'image/png':bl})]).then(function(){toast('Copied to clipboard')},function(){toast('Copy is not allowed here — use PNG instead')})}catch(_){toast('Copy is not supported here — use PNG instead')}
      });return}
    toast('Preparing '+a.toUpperCase()+'…');
    exportBlob(a,opt).then(function(bl){if(!bl)return;saveBlob(bl,'drawing-'+stamp()+'.'+(a==='jpeg'?'jpg':a));toast(a.toUpperCase()+' ready')});
  });
  paint();
}
function openSaveMenu(){saveToNotes()}

/* ---------------------------- Notes integration ---------------------------- */
function nOpen(){return new Promise(function(res,rej){var r=indexedDB.open('m2028_notes',1);
  r.onupgradeneeded=function(){var d=r.result;['notes','folders','labels','blobs'].forEach(function(s){if(!d.objectStoreNames.contains(s))d.createObjectStore(s,{keyPath:'id'})});if(!d.objectStoreNames.contains('meta'))d.createObjectStore('meta',{keyPath:'k'})};
  r.onsuccess=function(){res(r.result)};r.onerror=function(){rej(r.error)}})}
function nTx(store,mode,fn){return nOpen().then(function(d){return new Promise(function(res,rej){var t=d.transaction(store,mode),q=fn(t.objectStore(store));t.oncomplete=function(){res(q&&q.result);d.close()};t.onerror=function(){rej(t.error);d.close()};t.onabort=function(){rej(t.error);d.close()}})})}
function isSceneAtt(a){return /\.excalidraw$/i.test(a.name||'')}
function saveToNotes(){
  var N=W.M2028Notes;if(!N||!N.ingest||!N.state){toast('Notes is not available right now');return Promise.resolve()}
  finishEdit();if(!S.els.length){toast('Draw something first');return Promise.resolve()}
  toast('Saving to Notes…');
  var d=new Date(),title='Drawing \u00b7 '+d.toLocaleDateString([],{day:'numeric',month:'short'})+', '+d.toLocaleTimeString([],{hour:'numeric',minute:'2-digit'});
  var note=S.noteId?N.state.notes.find(function(n){return n.id===S.noteId&&!n.trashed}):null,wasUpdate=!!note;
  return exportBlob('jpeg',{scale:1.5,bg:true,dark:S.dark}).then(function(jpg){
    var sceneBlob=new Blob([JSON.stringify(sceneObject())],{type:'application/json'}),fname='drawing-'+stamp()+'.jpg';
    var aS={id:'dr'+uid(),name:'drawing-'+stamp()+'.excalidraw',mime:'application/json',size:sceneBlob.size,local:true,remote:false,state:'local',err:''};
    var chain=Promise.resolve();
    if(!note){
      chain=N.ingest([{title:title,file:new File([jpg],fname,{type:'image/jpeg'})}]).then(function(made){
        note=made&&made[0];if(!note)throw new Error('Notes refused the file (too large?)');
        S.noteId=note.id;note.m2028draw={img:note.attachments[0]&&note.attachments[0].id};
      });
    }else{
      var aI={id:'dr'+uid(),name:fname,mime:'image/jpeg',size:jpg.size,local:true,remote:false,state:'local',err:''},olds=note.attachments.filter(function(a){var m=note.m2028draw||{};return a.id===m.img||a.id===m.scene});
      chain=Promise.all(olds.map(function(a){return nTx('blobs','readwrite',function(s){return s.delete(a.id)})})).then(function(){
        return nTx('blobs','readwrite',function(s){return s.put({id:aI.id,blob:jpg})})}).then(function(){
        note.attachments=note.attachments.filter(function(a){return olds.indexOf(a)<0});note.attachments.unshift(aI);note.m2028draw={img:aI.id}});
    }
    return chain.then(function(){return nTx('blobs','readwrite',function(s){return s.put({id:aS.id,blob:sceneBlob})})}).then(function(){
      note.attachments.splice(1,0,aS);note.m2028draw=note.m2028draw||{};note.m2028draw.scene=aS.id;note.updated=Date.now();if(note.dest==='cloud')note.sync='dirty';
      return nTx('notes','readwrite',function(s){return s.put(note)});
    }).then(function(){return N.ingest([])}).then(function(){
      if(note.dest==='cloud'){try{N.sync()}catch(_){}}
      saveSoon();toast(wasUpdate?'Updated in Notes':'Saved to Notes \u2014 open the Notes tab to see it');
    });
  }).catch(function(e){console.warn('Draw → Notes',e);toast('Could not save to Notes: '+(e&&e.message||'storage error'))});
}
function loadAttScene(att){
  return nTx('blobs','readonly',function(s){return s.get(att.id)}).then(function(rec){
    if(!rec||!rec.blob){toast('That drawing is not on this device yet \u2014 open it in Notes and tap Download first.');return null}
    return rec.blob.text().then(function(t){return JSON.parse(t)});
  }).catch(function(){toast('That drawing file could not be read');return null});
}
function openFromNotes(){
  var N=W.M2028Notes;if(!N||!N.state){toast('Notes is not available right now');return}
  var list=N.state.notes.filter(function(n){return !n.trashed&&n.attachments.some(isSceneAtt)}).sort(function(a,b){return (b.updated||0)-(a.updated||0)});
  if(!list.length){toast('No saved drawings in Notes yet \u2014 use \u201cSave to Notes\u201d first');return}
  var m=modal('<h3>Open from Notes</h3><div class="dr-list">'+list.map(function(n,i){return '<button data-n="'+i+'"><span>'+esc(n.title||'Drawing')+'</span><i>'+esc(new Date(n.updated||n.created||0).toLocaleDateString([],{day:'numeric',month:'short'}))+'</i></button>'}).join('')+'</div><div class="dr-row"><button data-x="1" class="dr-ghost">Cancel</button></div>');
  m.el.addEventListener('click',function(e){
    var b=e.target.closest('[data-n]');if(!b)return;var n=list[+b.dataset.n],att=n.attachments.filter(isSceneAtt).pop();
    m.close();
    var go=function(){loadAttScene(att).then(function(j){if(j)applyScene(j,n.id)})};
    if(S.els.length&&S.noteId!==n.id)confirmModal('Replace the current drawing?','The canvas will be replaced by the saved drawing. Save the current one to Notes first if you want to keep it.','Replace',go);else go();
  });
}
function hookNotes(){
  var busy=false;
  new MutationObserver(function(){
    if(busy||!D.querySelector('.nt-ov'))return;busy=true;
    requestAnimationFrame(function(){busy=false;
      $$('.nt-ov .nt-file[data-a]').forEach(function(row){
        if(row.querySelector('[data-k="m2028draw"]'))return;var nm=row.querySelector('.nm');if(!nm||!/\.excalidraw/i.test(nm.textContent))return;
        var b=D.createElement('button');b.className='nt-btn';b.dataset.k='m2028draw';b.textContent='Edit in Draw';
        row.insertBefore(b,row.querySelector('[data-k="open"],[data-k="dl"]')||row.querySelector('[data-k="rmatt"]'));
      });
    });
  }).observe(D.body,{childList:true,subtree:true});
  D.addEventListener('click',function(e){
    var b=e.target.closest&&e.target.closest('[data-k="m2028draw"]');if(!b)return;e.stopPropagation();e.preventDefault();
    var N=W.M2028Notes,id=b.closest('[data-a]').dataset.a,note=N.state.notes.find(function(n){return n.attachments.some(function(a){return a.id===id})}),att=note&&note.attachments.find(function(a){return a.id===id});
    if(!att)return;
    loadAttScene(att).then(function(j){
      if(!j)return;var ov=b.closest('.nt-ov');if(ov&&ov.close)ov.close();
      if(typeof showV==='function')showV('draw');
      setTimeout(function(){applyScene(j,note.id);commit();toast('Opened from Notes \u2014 Ctrl+S updates the same note')},80);
    });
  },true);
}

/* ---------------------------- Mermaid → diagram (flowcharts) ---------------------------- */
function openMermaid(){
  var m=modal('<h3>Mermaid to diagram</h3><p>Paste a flowchart. Example:</p><textarea class="dr-in dr-code" rows="9" spellcheck="false">graph TD\n  A[Start] --> B{Ready?}\n  B -->|yes| C[Do it]\n  B -->|no| D[Wait]\n  D --> B\n  C --> E((Done))</textarea><div class="dr-row"><button data-x="1" class="dr-ghost">Cancel</button><button class="dr-pri" data-ok="1">Insert</button></div>','wide');
  $('[data-ok]',m.el).onclick=function(){var src=$('textarea',m.el).value;m.close();mermaidInsert(src)};
}
function mermaidParse(src){
  var lines=src.split(/\r?\n|;/).map(function(l){return l.trim()}).filter(function(l){return l&&l.indexOf('%%')!==0});
  var head=/^(graph|flowchart)\s*(TD|TB|LR|RL|BT)?/i.exec(lines[0]||'');if(!head)return null;
  var dir=(head[2]||'TD').toUpperCase(),nodes={},order=[],edges=[];
  var nodeRe=/([A-Za-z0-9_\u00C0-\uFFFF]+)\s*(\(\[[^\]]*\]\)|\(\([^)]*\)\)|\[\[[^\]]*\]\]|\[[^\]]*\]|\([^)]*\)|\{[^}]*\}|>[^\]]*\])?/y;
  var edgeRe=/\s*(<?-{2,}>?|-\.+->?|={2,}>?|--[xo])(?:\s*\|([^|]*)\|)?\s*/y,edgeLbl=/\s*--\s+([^-<>|=]+?)\s+-->\s*/y;
  function node(id,raw){
    var n=nodes[id];if(!n){n=nodes[id]={id:id,label:id,shape:'rectangle',round:false};order.push(id)}
    if(raw){var inner,s=raw;
      if(/^\(\[/.test(s)){inner=s.slice(2,-2);n.round=true}else if(/^\(\(/.test(s)){inner=s.slice(2,-2);n.shape='ellipse'}else if(/^\[\[/.test(s)){inner=s.slice(2,-2)}
      else if(s[0]==='['){inner=s.slice(1,-1)}else if(s[0]==='('){inner=s.slice(1,-1);n.round=true}else if(s[0]==='{'){inner=s.slice(1,-1);n.shape='diamond'}else{inner=s.slice(1,-1)}
      n.label=inner.replace(/^["']|["']$/g,'').replace(/<br\s*\/?>/gi,'\n')}
    return n;
  }
  lines.slice(1).forEach(function(line){
    if(/^(subgraph|end|style|classDef|class|linkStyle|click|direction)\b/i.test(line))return;
    var pos=0,prev=null;
    while(pos<line.length){
      nodeRe.lastIndex=pos;var m=nodeRe.exec(line);if(!m)break;
      var cur=node(m[1],m[2]);pos=nodeRe.lastIndex;
      if(prev)edges.push({a:prev.id,b:cur.id,op:prev._op,label:prev._lbl});
      var em,lbl='';edgeLbl.lastIndex=pos;em=edgeLbl.exec(line);
      if(em&&em.index===pos){prev={id:cur.id,_op:'-->',_lbl:em[1].trim()};pos=edgeLbl.lastIndex;continue}
      edgeRe.lastIndex=pos;em=edgeRe.exec(line);
      if(!em||em.index!==pos){prev=null;if(line[pos]===' '||line[pos]==='&'){pos++;}else break;continue}
      prev={id:cur.id,_op:em[1],_lbl:(em[2]||'').trim()};pos=edgeRe.lastIndex;
    }
  });
  return {dir:dir,nodes:nodes,order:order,edges:edges};
}
function mermaidInsert(src){
  var g=mermaidParse(src);if(!g||!g.order.length){toast('Only flowcharts are supported (start with  graph TD  or  flowchart LR)');return}
  var rank={};g.order.forEach(function(id){rank[id]=0});
  for(var it=0;it<g.order.length;it++)g.edges.forEach(function(e){if(e.a!==e.b&&rank[e.b]<rank[e.a]+1&&rank[e.a]+1<g.order.length)rank[e.b]=rank[e.a]+1});
  var rows={};g.order.forEach(function(id){(rows[rank[id]]=rows[rank[id]]||[]).push(id)});
  var horiz=g.dir==='LR'||g.dir==='RL',pos={},sizes={},fs=20;
  g.order.forEach(function(id){var n=g.nodes[id];mctx.font=fontStr(fs,'hand');var tw=0;n.label.split('\n').forEach(function(l){tw=Math.max(tw,mctx.measureText(l).width)});
    var w=Math.max(120,tw+44),h=n.shape==='diamond'?96:n.shape==='ellipse'?80:64;if(n.shape==='diamond')w=Math.max(150,tw*1.6+30);sizes[id]=[w,h]});
  var gapMain=horiz?110:90,gapCross=horiz?40:50,main=0;
  Object.keys(rows).map(Number).sort(function(a,b){return a-b}).forEach(function(r){
    var ids=rows[r],cross=0,rowMain=0,total=0;
    ids.forEach(function(id){var s=sizes[id];total+=(horiz?s[1]:s[0])+gapCross;rowMain=Math.max(rowMain,horiz?s[0]:s[1])});total-=gapCross;
    var c=-total/2;
    ids.forEach(function(id){var s=sizes[id];if(horiz){pos[id]=[main,c];c+=s[1]+gapCross}else{pos[id]=[c,main];c+=s[0]+gapCross}});
    main+=rowMain+gapMain;
  });
  var ctr=s2w(cssW/2,cssH/2),made=[],els={};
  g.order.forEach(function(id){var n=g.nodes[id],s=sizes[id],p=pos[id];
    var e=mkEl(n.shape,ctr[0]+p[0],ctr[1]+p[1]);e.width=s[0];e.height=s[1];e.label=n.label;e.fontSize=fs;e.roundness=n.shape==='rectangle'?true:n.shape==='diamond'?false:e.roundness;
    if(n.round)e.roundness=true;els[id]=e;made.push(e)});
  g.edges.forEach(function(ed){
    var a=els[ed.a],b=els[ed.b];if(!a||!b)return;var ca=center(a),cb=center(b);
    var ar=mkEl('arrow',ca[0],ca[1]);ar.points=[[0,0],[cb[0]-ca[0],cb[1]-ca[1]]];ar.startBinding={id:a.id};ar.endBinding={id:b.id};
    ar.endArrowhead=/-->|==>|--[xo]/.test(ed.op||'')||ed.op==='-.->'?'arrow':null;if(/^-\./.test(ed.op||''))ar.strokeStyle='dashed';if(/^=/.test(ed.op||''))ar.strokeWidth=4;
    ar.startArrowhead=/^</.test(ed.op||'')?'arrow':null;S.els.push(ar);reroute(ar);made.push(ar);
    if(ed.label){var t=mkEl('text',0,0);t.text=ed.label;t.fontSize=18;fitText(t);var p0=absPts(ar),mx=(p0[0][0]+p0[p0.length-1][0])/2,my=(p0[0][1]+p0[p0.length-1][1])/2;t.x=mx-t.width/2;t.y=my-t.height/2-12;t.backgroundColor='transparent';S.els.push(t);made.push(t)}
  });
  made.forEach(function(e){if(S.els.indexOf(e)<0)S.els.push(e)});
  S.els.forEach(function(e){if(e.type==='arrow'&&made.indexOf(e)>=0&&(e.startBinding||e.endBinding))reroute(e)});
  S.sel=new Set(made.map(function(e){return e.id}));commit();onSel();fitBox(unionBox(made),80,1.2);
}

/* ---------------------------- layout & lifecycle ---------------------------- */
var built=false,layT=0,geoW=0,geoH=0,geoInit=false,geoKey='',accKey='';
function readVp(){var w=0,h=0;try{w=W.innerWidth||0;h=W.innerHeight||0}catch(_){}if(w!==geoW||h!==geoH){geoW=w;geoH=h;geoKey=''}}
function geoKeyNow(){var h=D.documentElement,b=D.body;return geoW+'x'+geoH+'|'+(S.full?'F':'')+'|'+(h?h.className:'')+'|'+(h&&h.getAttribute('data-navpos')||'')+'|'+(b?b.className:'');}
function accentKeyNow(){var h=D.documentElement,b=D.body;var hc=h?(h.className||'').replace(/\bm2028-(dashon|draw-on|sidetab)\b/g,''):'';var bc=b?(b.className||'').replace(/\bm2028-(dashon|draw-on|sidetab)\b/g,''):'';return bc+'|'+hc+'|'+(h&&h.getAttribute('data-theme')||'')+'|'+(h&&h.getAttribute('data-glass')||'')+'|'+(h&&h.getAttribute('style')||'');}
function ensureAccent(){var k=accentKeyNow();if(k===accKey)return;accKey=k;readAccent();}
function ensureGeom(){var k=geoKeyNow();if(k===geoKey&&geoInit)return;geoKey=k;geoInit=true;layout();sizeCanvas();}
function layout(){
  if(!root)return;
  if(S.full){root.style.left=root.style.top=root.style.right=root.style.bottom='';return}
  var mn=$('.mn'),r=mn?mn.getBoundingClientRect():{left:0,top:0,right:W.innerWidth},bh=0,bn=$('.bnb');
  if(bn){var cs=getComputedStyle(bn);if(cs.display!=='none'&&cs.position==='fixed'){var br=bn.getBoundingClientRect();if(br.top>W.innerHeight*.4)bh=Math.max(0,W.innerHeight-br.top)}}
  var top=Math.max(0,r.top);root.style.left=Math.max(0,r.left)+'px';root.style.top=top+'px';root.style.right=Math.max(0,W.innerWidth-r.right)+'px';root.style.bottom=bh+'px';
  var nw=stage.clientWidth,nh=stage.clientHeight;if(nw&&nh&&(Math.abs(nw-cssW)>1||Math.abs(nh-cssH)>1)){sizeCanvas();positionTa()}
}
function ensureFont(){
  try{if(D.querySelector('link[href*="family=Caveat"],style#m2028-draw-font'))return;
    var l=D.createElement('link');l.rel='stylesheet';l.href='https://fonts.googleapis.com/css2?family=Caveat:wght@500;700&display=swap';D.head.appendChild(l)}catch(_){}
}
var showGeomRaf=0;
function afterShow(){
  showGeomRaf=0;if(!viewOn())return;
  /* Stay off forced style/layout inside the click task: let the frame batch every mutation, then size + draw. */
  try{ensureGeom();ensureAccent()}catch(e){}
  try{if(W.scrollY>0||D.body.scrollTop>0){D.scrollingElement.scrollTop=0;D.body.scrollTop=0}}catch(_){}
  try{paintNow()}catch(e){}
}
function queueShowGeom(){if(!showGeomRaf)showGeomRaf=W.requestAnimationFrame(afterShow)}
function onShow(){
  ensureFont();if(!built)ensureBuilt();
  rebuildToolbar();rebuildPanel();updateHint();updateZoomLabel();updateUndoUi();
  clearInterval(layT);layT=setInterval(function(){if(!viewOn()){clearInterval(layT);return}ensureGeom();ensureAccent()},700);
  try{if(D.fonts&&D.fonts.load){D.fonts.load('20px Caveat').then(function(){S.els.forEach(function(e){if(e.type==='text')fitText(e)});dirty()})}}catch(_){}
}
function onHide(){clearInterval(layT);if(!root)return;closePopovers();finishEdit();if(S.multi)finishMulti();if(S.present)endPresent();saveNow()}
function ensureBuilt(){
  if(built)return;built=true;
  var host=D.getElementById('v-draw');loadScene();build(host);
  try{if(W.ResizeObserver)new ResizeObserver(function(){layout()}).observe(stage)}catch(_){}
  W.addEventListener('resize',function(){readVp();if(viewOn()){ensureGeom();dirty()}else geoKey=''});
  W.addEventListener('orientationchange',function(){setTimeout(function(){readVp();if(viewOn()){ensureGeom();dirty()}else geoKey=''},300)});
  D.addEventListener('visibilitychange',function(){if(D.hidden&&built)saveNow()});W.addEventListener('pagehide',function(){if(built)saveNow()});
  try{new MutationObserver(function(){if(viewOn())dirty()}).observe(D.body,{attributes:true,attributeFilter:['class','style']})}catch(_){}
  S.hist=[{s:snapshot(),sel:[]}];S.hi=0;
}
function integrate(){
  if(!D.getElementById('v-draw')){
    var anchor=D.getElementById('v-wall')||D.getElementById('v-pomo');if(!anchor)return false;
    var v=D.createElement('div');v.id='v-draw';v.className='vw';anchor.parentNode.appendChild(v);
  }
  try{
    if(typeof NAV_TABS!=='undefined'&&!NAV_TABS.some(function(t){return t.id==='draw'})){
      var at=NAV_TABS.findIndex(function(t){return t.id==='notes'});at=at<0?2:at+1;
      NAV_TABS.splice(at,0,{id:'draw',label:'Draw',get icon(){var pink=D.body&&D.body.classList.contains('pink');return pink?'\u270f\ufe0f':"<svg viewBox='0 0 24 24' width='1.1em' height='1.1em' fill='none' stroke='currentColor' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round' aria-hidden='true' style='display:inline-block;vertical-align:-.2em'><path d='M4 20l1-4.2L16.5 4.3a1.8 1.8 0 0 1 2.6 0l.6.6a1.8 1.8 0 0 1 0 2.6L8.2 19z'/><path d='M14.5 6.3l3.2 3.2'/></svg>"},group:'Today',primary:true,shortLabel:'Draw'});
    }
    /* One-time repair: earlier builds stored navHidden.draw=true or left Draw after the bottom-bar slots.
       window.m2028EnsureDrawTab (defined in m2028-tabs-early) repairs navHidden + navOrder once per device. */
    try{
      if(typeof window.m2028EnsureDrawTab==='function'&&window.m2028EnsureDrawTab()){
        try{typeof renderNavCfgList==='function'&&renderNavCfgList()}catch(_e){}
      }
    }catch(_e){}
    var sv=W.showV;
    if(typeof sv==='function'&&!sv.__dr){
      var w=function(id){if(id==='draw')queueShowGeom();var r=sv.apply(this,arguments);try{if(id==='draw')onShow();else if(built)onHide()}catch(e){console.warn('Draw view',e)}return r};
      w.__dr=1;w.__nt=sv.__nt;W.showV=w;
    }
    if(typeof renderNavAll==='function')try{renderNavAll()}catch(_){}
  }catch(e){console.warn('Draw nav',e)}
  return true;
}
function boot(){
  if(!integrate())return;
  hookNotes();
  W.M2028Draw={open:function(){if(typeof showV==='function')showV('draw')},state:S,openScene:function(j,id){ensureBuilt();applyScene(j,id)},
    cancel:function(){try{cancelAction();return true}catch(e){return false}}};
  function prewarm(){try{readVp()}catch(_){}try{ensureFont()}catch(_){}try{if(!built)ensureBuilt()}catch(_){}try{ensureAccent();rebuildToolbar();rebuildPanel();updateHint();updateZoomLabel();updateUndoUi()}catch(_){}}
  function schedulePrewarm(){
    if(window.__m2028PostPaint)setTimeout(function(){try{if(W.requestIdleCallback)W.requestIdleCallback(prewarm,{timeout:900});else prewarm()}catch(_){}},400);
    else W.addEventListener('m2028-postpaint',schedulePrewarm,{once:true});
  }
  schedulePrewarm();
  setTimeout(readVp,0);
}
try{boot()}catch(e){console.warn('Draw boot',e)}


/* ---------------------------- paste & drag-and-drop: anything ---------------------------- */
var TEXTEXT=/\.(txt|md|markdown|csv|tsv|log|json|xml|ya?ml|ini|toml|js|ts|jsx|tsx|py|java|c|cc|cpp|h|hpp|cs|go|rs|rb|php|sh|bat|ps1|html?|css|scss|sql|tex|r|kt|swift|lua)$/i;
var IMGEXT=/\.(png|jpe?g|gif|webp|bmp|svg|avif|ico)$/i;
function fmtSize(n){n=+n||0;return n<1024?n+' B':n<1048576?(n/1024).toFixed(n<10240?1:0)+' KB':(n/1048576).toFixed(1)+' MB'}
function fileKind(f){
  var n=f.name||'',t=f.type||'';
  if(/^image\//.test(t)||IMGEXT.test(n))return 'image';
  if(/\.excalidrawlib$/i.test(n))return 'lib';
  if(/\.(excalidraw|json)$/i.test(n))return 'json';
  if(/^text\//.test(t)||TEXTEXT.test(n))return 'text';
  return 'file';
}
function readDT(dt){
  var files=[];try{files=Array.prototype.slice.call(dt.files||[])}catch(e){}
  var g=function(t){try{return dt.getData(t)||''}catch(e){return ''}};
  return {files:files.slice(0,40),html:g('text/html'),text:g('text/plain'),uri:g('text/uri-list')};
}
function unHtml(h){var d=D.createElement('div');d.innerHTML=String(h).replace(/<(br|\/p|\/div|\/li|\/tr|\/h\d)\s*\/?>/gi,'\n');return (d.textContent||'').replace(/\n{3,}/g,'\n\n').trim()}
function isUrl(s){return /^https?:\/\/\S+$/i.test(String(s).trim())}
function newText(str,font){
  str=String(str).replace(/\r\n?/g,'\n').slice(0,20000);
  var t=mkEl('text',0,0);t.text=str;if(font)t.fontFamily=font;
  var longest=str.split('\n').reduce(function(m,l){return Math.max(m,l.length)},0);
  if(str.indexOf('\n')<0&&longest<=48){t.autoResize=true}else{t.autoResize=false;t.width=540}
  fitText(t);return t;
}
function newLinkCard(url){var e=mkEl('embed',0,0);e.width=380;e.height=118;e.link=url;e.roughness=0;return e}
function newFileCard(f,dataUrl){
  var e=mkEl('filecard',0,0);e.name=f.name||'file';e.size=f.size||0;e.mime=f.type||'';e.roughness=0;
  if(dataUrl){var id=uid();S.files[id]=dataUrl;filesDirty=true;e.fileId=id}
  return e;
}
/* one image element (not yet placed); large images are scaled down so they fit in the browser's storage */
function makeImageEl(file){
  return new Promise(function(res,rej){
    var r=new FileReader();
    r.onerror=rej;
    r.onload=function(){
      var im=new Image();
      im.onerror=function(){rej(new Error('image'))};
      im.onload=function(){
        var max=1600,s=Math.min(1,max/Math.max(im.width,im.height)),c=D.createElement('canvas');
        c.width=Math.max(1,Math.round(im.width*s));c.height=Math.max(1,Math.round(im.height*s));
        c.getContext('2d').drawImage(im,0,0,c.width,c.height);
        var png=/png|gif|webp|svg/.test(file.type||'')||/\.(png|gif|webp|svg)$/i.test(file.name||''),data;
        try{data=c.toDataURL(png?'image/png':'image/jpeg',.86)}catch(_){data=r.result}
        var id=uid();S.files[id]=data;filesDirty=true;
        var w=Math.min(c.width,420),h=w*c.height/c.width,e=mkEl('image',0,0);e.width=w;e.height=h;e.fileId=id;e.roughness=0;res(e);
      };
      im.src=r.result;
    };
    r.readAsDataURL(file);
  });
}
function fetchImageEl(u){
  return fetch(u,{mode:'cors'}).then(function(r){if(!r.ok)throw new Error('http');return r.blob()}).then(function(b){
    if(!/^image\//.test(b.type))throw new Error('not an image');return makeImageEl(new File([b],'image',{type:b.type}))
  }).catch(function(){ /* some sites refuse fetch(); an <img crossorigin> sometimes still works */
    return new Promise(function(res,rej){
      var im=new Image();im.crossOrigin='anonymous';
      im.onerror=function(){rej(new Error('blocked'))};
      im.onload=function(){try{var c=D.createElement('canvas');c.width=im.naturalWidth;c.height=im.naturalHeight;c.getContext('2d').drawImage(im,0,0);
        c.toBlob(function(b){b?makeImageEl(new File([b],'image.png',{type:'image/png'})).then(res,rej):rej(new Error('blocked'))},'image/png')}catch(e){rej(e)}};
      im.src=u;
    });
  });
}
function urlToEl(u){
  u=String(u).trim();
  if(!/^(https?:|data:image)/i.test(u))return Promise.resolve(newText(u));
  var img=/^data:image/i.test(u)||IMGEXT.test(u.split(/[?#]/)[0]);
  if(img)return fetchImageEl(u).catch(function(){return newLinkCard(u)});
  return Promise.resolve(newLinkCard(u));
}
function readAsText(f){return new Promise(function(res,rej){var r=new FileReader();r.onload=function(){res(String(r.result))};r.onerror=rej;r.readAsText(f)})}
function readAsDataUrl(f){return new Promise(function(res,rej){var r=new FileReader();r.onload=function(){res(String(r.result))};r.onerror=rej;r.readAsDataURL(f)})}
function fileToEl(f){
  var k=fileKind(f);
  if(k==='image')return makeImageEl(f).catch(function(){return newFileCard(f,null)});
  if(k==='lib'){importLibFile(f);return Promise.resolve(null)}
  if(k==='json'){
    return readAsText(f).then(function(t){
      var j=null;try{j=JSON.parse(t)}catch(e){}
      if(j&&(j.type==='excalidrawlib'||j.libraryItems)){importLibFile(f);return null}
      if(j&&j.elements)return {__scene:j,name:f.name};
      return newText(t,'code');
    });
  }
  if(k==='text')return readAsText(f).then(function(t){return newText(t,/\.(md|markdown|txt|rtf|tex)$/i.test(f.name||'')?'hand':'code')});
  if(f.size&&f.size<=400*1024)return readAsDataUrl(f).then(function(d){return newFileCard(f,d)}).catch(function(){return newFileCard(f,null)});
  return Promise.resolve(newFileCard(f,null));
}
/* every kind of payload goes through here: files, images, web images, links, rich text, plain text, our own copies */
function ingest(parts,at,cascade){
  var c=s2w(cssW/2,cssH/2);
  if(!at||at[0]<S.sx||at[0]>S.sx+cssW/S.z||at[1]<S.sy||at[1]>S.sy+cssH/S.z)at=c;
  if(cascade){ /* pasting again in the same place staggers the copies instead of stacking them */
    var L=S._pasteAt;S._pasteN=(L&&Math.hypot(L[0]-at[0],L[1]-at[1])<8)?((S._pasteN||0)+1)%8:0;S._pasteAt=at.slice();
    at=[at[0]+S._pasteN*26,at[1]+S._pasteN*26];
  }
  var files=parts.files||[],tasks=[],text=(parts.text||'').trim(),html=parts.html||'',uri=(parts.uri||'').trim();
  if(files.length){files.forEach(function(f){tasks.push(fileToEl(f))})}
  else{
    if(text&&pasteData(text,at))return Promise.resolve();                      /* our own / Excalidraw clipboard data */
    var m=/<img[^>]+\ssrc=["']([^"']+)["']/i.exec(html);
    if(m){tasks.push(urlToEl(m[1].replace(/&amp;/g,'&')))}
    else if(/^<svg[\s>]/i.test(text)){tasks.push(makeImageEl(new File([text],'drawing.svg',{type:'image/svg+xml'})))}
    else if(uri||isUrl(text)){(uri||text).split(/\r?\n/).filter(function(l){return l&&l[0]!=='#'}).slice(0,20).forEach(function(u){tasks.push(urlToEl(u))})}
    else if(text||html){tasks.push(Promise.resolve(newText(text||unHtml(html))))}
  }
  if(!tasks.length){toast('There was nothing there to add');return Promise.resolve()}
  if(tasks.length>1||files.length)toast('Adding to the canvas…');
  return Promise.all(tasks.map(function(t){return Promise.resolve(t).catch(function(){return null})})).then(function(list){
    list=list.filter(Boolean);
    var sc=list.filter(function(x){return x.__scene})[0];
    var els=list.filter(function(x){return !x.__scene});
    if(els.length)placeBatch(els,at);
    if(sc)askScene(sc,at,els.length>0);
    if(!els.length&&!sc)toast('That could not be added');
  });
}
function placeBatch(els,at){
  var gap=26,maxW=1500,x=0,y=0,rowH=0,w=0;
  els.forEach(function(e){
    var b=bounds(e);if(x>0&&x+b.w>maxW){x=0;y+=rowH+gap;rowH=0}
    e.__lx=x;e.__ly=y;x+=b.w+gap;rowH=Math.max(rowH,b.h);w=Math.max(w,x-gap);
  });
  var totalH=y+rowH,ox=at[0]-w/2,oy=at[1]-totalH/2;
  els.forEach(function(e){e.x=clamp(ox+e.__lx,-LIM,LIM);e.y=clamp(oy+e.__ly,-LIM,LIM);delete e.__lx;delete e.__ly;S.els.push(e)});
  S.sel=new Set(els.map(function(e){return e.id}));if(S.tool!=='select'){S.tool='select';rebuildToolbar()}
  commit();onSel();
  if(els.length===1&&S.z<.3)fitBox(unionBox(els),120,1);
}
function askScene(sc,at,quiet){
  var j=sc.__scene;
  var m=modal('<h3>Open \u201c'+esc(sc.name||'drawing')+'\u201d</h3><p>This is a drawing file. Add it to what is on the canvas, or replace the canvas with it?</p><div class="dr-row wrap"><button class="dr-ghost" data-x="1">Cancel</button><button class="dr-ghost" data-sc="add">Add to this canvas</button><button class="dr-pri danger" data-sc="replace">Replace canvas</button></div>');
  m.el.addEventListener('click',function(e){
    var b=e.target.closest('[data-sc]');if(!b)return;m.close();
    if(b.dataset.sc==='replace'){applyScene(j,null);commit();return}
    var els=importElements(j.elements||[]);Object.keys(j.files||{}).forEach(function(k){var f=j.files[k];S.files[k]=typeof f==='string'?f:f.dataURL;filesDirty=true});
    if(!els.length)return;var u=unionBox(els),cl=cloneEls(els,at[0]-(u.x+u.w/2),at[1]-(u.y+u.h/2));
    cl.forEach(function(x){S.els.push(x)});S.sel=new Set(cl.map(function(x){return x.id}));commit();onSel();
  });
}
function addImageFile(file,at){return makeImageEl(file).then(function(e){placeBatch([e],at||s2w(cssW/2,cssH/2))}).catch(function(){toast('That image could not be read')})}
function openFileCard(e){
  if(!e.fileId||!S.files[e.fileId]){toast('Only the card is kept \u2014 this file was too big to store inside the drawing');return}
  fetch(S.files[e.fileId]).then(function(r){return r.blob()}).then(function(b){saveBlob(new Blob([b],{type:e.mime||b.type}),e.name||'file')});
}
/* ---- the clipboard API (used by the right-click menu, where there is no paste event) ---- */
function pasteFromClipboardAPI(at){
  var done=function(parts){ingest(parts,at,true)};
  if(navigator.clipboard&&navigator.clipboard.read){
    navigator.clipboard.read().then(function(items){
      var parts={files:[],html:'',text:'',uri:''},jobs=[];
      items.forEach(function(it){it.types.forEach(function(ty){
        jobs.push(it.getType(ty).then(function(b){
          if(/^image\//.test(ty))parts.files.push(new File([b],'pasted.'+(ty.split('/')[1]||'png'),{type:ty}));
          else if(ty==='text/html')return b.text().then(function(t){parts.html=t});
          else if(ty==='text/plain')return b.text().then(function(t){parts.text=t});
        }).catch(function(){}))})});
      return Promise.all(jobs).then(function(){if(!parts.files.length&&!parts.text&&!parts.html&&S.clip)parts.text=S.clip;done(parts)});
    }).catch(function(){
      try{navigator.clipboard.readText().then(function(t){done({files:[],html:'',text:t||S.clip||'',uri:''})},function(){if(S.clip)pasteData(S.clip,at);else toast('Press Ctrl+V to paste')})}catch(e){if(S.clip)pasteData(S.clip,at);else toast('Press Ctrl+V to paste')}
    });
  }else if(S.clip)pasteData(S.clip,at);else toast('Press Ctrl+V to paste');
}
function copyAsImage(){
  exportBlob('png',{scope:S.sel.size?'sel':'all',bg:false,dark:S.dark,scale:2}).then(function(b){
    if(!b){toast('Nothing to copy');return}
    try{navigator.clipboard.write([new ClipboardItem({'image/png':b})]).then(function(){toast('Copied as an image')},function(){toast('Copying images is not allowed here \u2014 use Export')})}catch(e){toast('Copying images is not supported here \u2014 use Export')}
  });
}
/* ---- drag & drop from other apps (files, browser images, links, selected text) ---- */
function dropHas(e){
  var t=e.dataTransfer&&e.dataTransfer.types;if(!t)return false;
  for(var i=0;i<t.length;i++){if(t[i]==='Files'||t[i]==='text/plain'||t[i]==='text/uri-list'||t[i]==='text/html')return true}
  return false;
}
function dropPoint(e){
  var r=cv.getBoundingClientRect(),x=clamp(e.clientX-r.left,0,cssW),y=clamp(e.clientY-r.top,0,cssH);
  return s2w(x,y);
}
function bindDrop(){
  var n=0;
  root.addEventListener('dragenter',function(e){if(S.present||!dropHas(e))return;e.preventDefault();n++;root.classList.add('dr-dropping')});
  root.addEventListener('dragover',function(e){if(!dropHas(e))return;e.preventDefault();try{e.dataTransfer.dropEffect='copy'}catch(_){}});
  root.addEventListener('dragleave',function(e){n=Math.max(0,n-1);if(!n)root.classList.remove('dr-dropping')});
  root.addEventListener('drop',function(e){
    n=0;root.classList.remove('dr-dropping');if(S.present)return;
    e.preventDefault();e.stopPropagation();
    if(e.target&&e.target.closest&&e.target.closest('.dr-modal'))return;
    ingest(readDT(e.dataTransfer),dropPoint(e));
  });
  /* never let the browser navigate away to a dropped file while the Draw tab is open */
  W.addEventListener('dragover',function(e){if(viewOn()&&dropHas(e))e.preventDefault()});
  W.addEventListener('drop',function(e){if(viewOn()&&dropHas(e)&&!root.contains(e.target))e.preventDefault()});
}
function drawFileCard(g,e){
  var b=bounds(e),dk=ctxDark;
  pathRounded(g,b.x,b.y,b.w,b.h,12);g.fillStyle=dk?'#25252c':'#f6f6f8';g.fill();
  g.strokeStyle=dk?'#4a4a55':'#ced4da';g.lineWidth=1.5;g.setLineDash([]);g.stroke();
  var ext=((e.name||'').split('.').pop()||'file').slice(0,4).toUpperCase(),hue=0;for(var i=0;i<ext.length;i++)hue=(hue*31+ext.charCodeAt(i))%360;
  var s=b.h-24;pathRounded(g,b.x+12,b.y+12,s,s,9);g.fillStyle='hsl('+hue+',55%,'+(dk?'38%':'62%')+')';g.fill();
  g.fillStyle='#fff';g.textAlign='center';g.textBaseline='middle';g.font='700 '+Math.min(18,s/3.2)+'px '+FONTS.sans;g.fillText(ext,b.x+12+s/2,b.y+12+s/2);
  var tx=b.x+12+s+14,tw=b.w-(tx-b.x)-12;
  g.textAlign='left';g.textBaseline='alphabetic';g.fillStyle=dk?'#ececf0':'#2b2d31';g.font='600 16px '+FONTS.sans;
  var nm=String(e.name||'file');while(nm.length>4&&g.measureText(nm).width>tw)nm=nm.slice(0,-2);if(nm!==e.name)nm=nm.slice(0,-1)+'\u2026';
  g.fillText(nm,tx,b.y+b.h/2-3);
  g.fillStyle=dk?'#9a9aa6':'#868e96';g.font='13px '+FONTS.sans;g.fillText(fmtSize(e.size)+(e.fileId?'  \u00b7  double-click to save':'  \u00b7  not stored'),tx,b.y+b.h/2+18);
}

})();

