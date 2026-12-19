
/* Streak reminder: the moment any habit is ticked or unticked today (on this device OR arriving from another one),
   hand the fresh reminder list to the service worker and push server so tonight's 9 PM job is removed or restored. */
(function(){
function pk(d){return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0")}
function sig(){try{var o=(S.go("hd",{})[pk(new Date())])||{};return Object.keys(o).filter(function(k){return o[k]===true}).sort().join(",")}catch(e){return ""}}
var last=sig();
setInterval(function(){var n=sig();if(n===last)return;last=n;
  try{window.m2028SyncReminders&&window.m2028SyncReminders()}catch(e){}
  try{window.m2028PushRegister&&window.m2028PushRegister()}catch(e){}},1500);
})();
