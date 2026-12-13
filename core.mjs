import {armFeatures} from './pose.mjs';
export {silhouette} from './pose.mjs';
// Normalized coordinates always refer to the visible 3:4 crop, never the raw sensor.
export const locations = [
 {key:'SH',name:'上海 · 外滩',points:[[31.239,121.491,1600]],focus:'东方明珠',left:'20%'},
 {key:'BJ',name:'北京 · 天坛',points:[[39.8837,116.4066,1550]],focus:'祈年殿',left:'52%'},
 {key:'HZ',name:'杭州 · 西湖',points:[[30.232,120.156,1550],[30.254,120.159,1700]],focus:'雷峰塔',left:'96%'},
 {key:'CQ',name:'重庆 · 洪崖洞',points:[[29.565,106.577,1600]],focus:'吊脚楼',left:'29%'},
 {key:'XA',name:'西安 · 大雁塔',points:[[34.2198,108.9594,1450]],focus:'大雁塔',left:'50%'},
 {key:'GZ',name:'广州 · 广州塔',points:[[23.109,113.319,1650],[23.119,113.322,1300]],focus:'广州塔',left:'28%'},
 {key:'ANY',name:'通用人像',points:[],focus:'远景',left:'50%'}
];
export const GENERAL=locations.findIndex(p=>p.key==='ANY');
export const general=['左侧留白','居中人像','右侧留白'].map((title,i)=>({
 id:'ANY'+i,city:'通用',landmark:'人像',spot:'自由取景',title,
 place:'选择光线柔和、背景简洁的开阔处，手机保持竖直。',
 pose:['侧身望向左侧，一只手抬至耳边。','面对镜头，双臂放松垂下。','朝镜头挥手，留出手臂空间。'][i],
 frame:'人物与远处的树干、灯柱错开，脚下留一点空间。',fallback:'空间不足时隐藏轮廓，自由取景。',
 target:{centerX:[.67,.5,.33][i],height:[.55,.65,.45][i],feetY:.91,arms:['handNearHead','relaxed','wave'][i]}
}));
export function nearby(lat,lng,accuracy){
 if(![lat,lng,accuracy].every(Number.isFinite)||Math.abs(lat)>90||Math.abs(lng)>180||accuracy<0||accuracy>1200)return -1;
 const d=Math.PI/180;
 return locations.findIndex(l=>l.points.some(([y,x,r])=>Math.hypot((lat-y)*111195,(lng-x)*111195*Math.cos(y*d))<r));
}
export function crop(w,h){
 const width=Math.min(w,h*.75),height=width/.75;
 return [(w-width)/2,(h-height)/2,width,height];
}
export function rank(scores){
 const [first,second]=scores.map((s,i)=>({s,i})).sort((a,b)=>b.s-a.s);
 return first.s>=.64&&first.s-second.s>.09?first.i:-1;
}
// A possible ordering is for manual lookup only. It may never promote a
// weak match to a location prediction or choose a guide on the user's behalf.
export function lookupOrder(scores){
 const order=locations.map((_,p)=>p);
 if(!Array.isArray(scores)||scores.length!==GENERAL||!scores.every(Number.isFinite)||Math.max(...scores)<.3)return order;
 return [...order.slice(0,GENERAL).sort((a,b)=>scores[b]-scores[a]||a-b),GENERAL];
}
// A common skyline or a neon-lit upper frame alone is not enough. Verify
// the lower bank for an ambiguous waterfront. For other landmarks let two
// strong, agreeing subviews resolve a near tie, never a clear contradiction.
export function confirmScene(scores,region,trace=null){
 const result=(pick,reason)=>{
  if(trace)trace.reason=reason;
  return pick;
 };
 const best=Math.max(...scores),candidate=scores.indexOf(best);
 const direct=rank(scores),waterfront=['SH','CQ'].includes(locations[candidate]?.key);
 if(best<.22)return result(-1,'整图相似度不足');
 if(direct!==-1&&(!waterfront||best>=.8))return result(direct,'整图明确');
 if(waterfront){
  if(best<.52)return result(-1,'江景整体支持不足');
  const lower=region(0,160,360,320);
  const second=Math.max(...lower.filter((_,i)=>i!==candidate));
  if(trace&&rank(lower)>=0&&rank(lower)!==candidate)trace.conflict=true;
  if(lower[candidate]<.60||lower[candidate]-second<=.09)return result(-1,'江景下半幅证据不足');
  if(direct===candidate||rank(lower)===candidate)return result(candidate,'江景下半幅支持');
  return result(-1,'江景没有强匹配');
 }
 const evidence=[];
 for(const size of [280,240]){
  for(const x of [0,360-size])evidence.push(region(x,280-size,size,size));
 }
 const strong=evidence.map(rank).filter(id=>id>=0);
 if(!strong.length)return result(-1,'无强局部匹配');
 if(trace&&strong.some(id=>id!==candidate))trace.conflict=true;
 if(strong.some(id=>id!==strong[0]))return result(-1,'局部冲突');
 const winner=strong[0];
 if(winner!==candidate&&(strong.length<2||best-scores[winner]>.05||scores[winner]<.25))return result(-1,'整图和局部不一致');
 if(['SH','CQ'].includes(locations[winner]?.key))return result(-1,'孤立江景线索');
 const support=evidence.filter(row=>row[winner]>=.52&&row[winner]===Math.max(...row));
 return support.length>=2?result(winner,'局部有支持'):result(-1,'缺少第二处局部支持');
}
export function recommendation(place,{light,warm}){
 if(place===0&&light<95)return [1,'亮度偏低，试试蓝调背影'];
 if(place===1&&warm>.35)return [1,'画面暖色较多，试试红墙回眸'];
 if(place===2&&(warm>.22||light<95))return [1,'试试侧身剪影，保留明亮天空'];
 if(place===3)return light<95?[1,'保留江面灯影，人物可以拍成背影']:[0,'利用层叠楼群，避开头顶招牌'];
 if(place===4)return warm>.3?[1,'借暖色墙面拍侧影']:[0,'把塔尖和人物分开'];
 if(place===5)return light<95?[1,'注意脸部亮度和远处塔灯']:[0,'把塔和人放在江面两侧'];
 if(place===GENERAL)return [1,'先用居中构图，避开杂乱背景'];
 return [0,['让人与塔分居两侧','试试用门洞框住大殿','给湖面留出空间'][place]];
}
export function lighting(rgba){
 let light=0,warm=0,n=0;
 for(let i=0;i<rgba.length;i+=4){
  const r=rgba[i],g=rgba[i+1],b=rgba[i+2];
  light+=.21*r+.72*g+.07*b;warm+=Number(r>g*1.16&&r>b*1.4&&r>85);n++;
 }
 return {light:light/n,warm:warm/n};
}
const valid=p=>p&&Number.isFinite(p.x)&&Number.isFinite(p.y)&&(p.visibility??1)>.52&&(p.presence??1)>.45&&p.x>=0&&p.x<=1&&p.y>=0&&p.y<=1;
export function measure(points){
 const p=i=>points[i];
 if(![11,12,23,24].every(i=>valid(p(i))))return null;
 const x=(p(11).x+p(12).x+p(23).x+p(24).x)/4;
 const nose=[0,7,8].map(p).filter(valid);
 if(!nose.length||![27,28].every(i=>valid(p(i))))return {x,partial:true};
 const face=nose.reduce((a,b)=>({x:a.x+b.x/nose.length,y:a.y+b.y/nose.length}),{x:0,y:0});
 const ankle=Math.max(p(27).y,p(28).y);
 const height=(ankle-face.y)/.87, feet=ankle+height*.04;
 if(height<=.09||feet>1.015||feet-height<-.015)return {x,partial:true};
 const wrists=[p(15),p(16)].filter(valid);
 const near=wrists.some(w=>Math.hypot((w.x-face.x)*.75,w.y-face.y)<height*.155);
 const high=wrists.some(w=>w.y<face.y+height*.04&&Math.abs(w.x-face.x)*.75>height*.155);
 const low=wrists.length===2&&wrists.every(w=>w.y>Math.min(p(23).y,p(24).y)-.055*height);
 return {x,height,feet,face,near,high,low,wrists:wrists.length,...armFeatures(points,face,height,valid)};
}
export function armKind(m){
 if(m.bothUp)return 'bothUp';
 if(m.high)return 'wave';
 if(m.near)return 'handNearHead';
 if(m.together)return 'handsTogether';
 if(m.onHip)return 'hip';
 return m.low?'relaxed':'unknown';
}
export function advice(people,t){
 if(!people.length)return '请让人物全身入镜';
 if(people.length>1)return '检测到多人，请单独取景';
 const m=people[0];
 if(m.partial)return '请让头部和双脚都入镜';
 if(Math.abs(m.x-t.centerX)>.05)return m.x<t.centerX?'人物往画面右侧移':'人物往画面左侧移';
 if(Math.abs(m.height-t.height)>.055)return m.height<t.height?'人物再大一点':'人物再小一点';
 if(Math.abs(m.feet-t.feetY)>.06)return m.feet<t.feetY?'镜头稍微上抬':'镜头稍微下压';
 if(t.arms==='unknown')return '位置已对齐，动作参考原图';
 if(!m.wrists||(['relaxed','bothUp','handsTogether'].includes(t.arms)&&m.wrists!==2))return '手腕被遮挡，请参考轮廓';
 if(armKind(m)===t.arms)return '位置和手势已对齐';
 return {
  handNearHead:'一只手抬到耳边',
  hip:m.elbowVisible?'一只手轻搭腰间，手肘朝外':'请让手肘和手腕都入镜',
  handsTogether:'双手在腰前轻轻合拢',
  bothUp:'双臂向两侧举起，手掌别出框',
  wave:'抬起一只手，另一只放下',
  relaxed:'双手自然垂下'
 }[t.arms]||'请按参考图手动对齐';
}
export function referenceTarget(people){
 if(people?.length!==1)return null;
 const m=people[0];
 if(m.partial||m.height<.14||m.feet>1||m.feet-m.height<0)return null;
 const arms=armKind(m);
 return {centerX:m.x,height:m.height,feetY:m.feet,arms};
}
export class Stable {
 last=''; current=''; since=0;
 update(message,now){
  if(message!==this.last){
   this.last=message;this.since=now;
   // Do not keep pointing the old way during the settling interval.
   this.current='';
  }
  if(now-this.since>=(message==='位置和手势已对齐'?650:330))this.current=message;
  return this.current;
 }
}
