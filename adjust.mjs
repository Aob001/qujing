// Screen-relative cues only. A lateral cue moves the person, never the
// photographer. No attempt to convert normalised distances into metres.
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
export function lateral(people,target){
 if(people?.length!==1||!target)return null;
 const p=people[0],dx=target.centerX-p.x;
 if(p.partial||![p.feet,p.height,p.x,dx].every(Number.isFinite)||Math.abs(dx)<=.05)return null;
 const start=clamp(p.x,.035,.965),end=clamp(target.centerX,.035,.965);
 const y=clamp(p.feet-.47*p.height,.3,.81);
 if(Math.abs(end-start)<.042)return null;
 return {start,end,y,dir:Math.sign(dx)};
}
export function arrowPath(cue){
 if(!cue)return '';
 const a=Math.round(cue.start*360),b=Math.round(cue.end*360),y=Math.round(cue.y*480);
 const base=b-8*cue.dir;
 return 'M'+a+' '+y+'H'+b+'M'+base+' '+(y-6)+'L'+b+' '+y+'L'+base+' '+(y+6);
}
export function adjustment(scene,target){
 if(!scene||!target)return '';
 if(scene.blocked)return '检查镜头是否被挡，换个角度试试';
 const p=scene.person;
 if(p){
  const dx=target.centerX-p.x;
  if(Math.abs(dx)>.05)return '人物向'+(dx>0?'右':'左')+'移约画面宽度的 '+Math.round(Math.abs(dx)*100)+'%';
  if(Math.abs(target.height-p.height)>.055)return '人物占画面高度 '+Math.round(p.height*100)+'% · 目标 '+Math.round(target.height*100)+'%';
  // Foot placement and pose coaching take precedence. A horizon adjustment
  // here could undo the headroom or feet that the person just aligned.
  return '';
 }
 if(scene.bodyInFrame||scene.poseUnavailable)return '';
 if(scene.tilt!=null&&Math.abs(scene.tilt)>=4)return scene.tilt>0?'横线右侧偏低，参考网格调平':'横线左侧偏低，参考网格调平';
 if(scene.waterline>=.68&&Math.abs(scene.center-.5)<.08){
  return scene.space>.45?'镜头稍上抬，让横线靠近下三分线':'镜头稍下压，让横线靠近上三分线';
 }
 if(scene.diagonal>.65)return '让斜线从画角进入，与人物头部错开';
 if(scene.night>.68)return '握稳手机，借侧面的光勾出轮廓';
 if(scene.space>.68)return '上方留白充足，保留天空和远景';
 if(Math.abs(scene.quietSide)>.5&&(target.centerX-.5)*scene.quietSide>0)return '人物这侧较简洁，留意头顶背景';
 return '';
}
