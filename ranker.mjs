// Pairwise linear ranker. It can only reorder shots from a confirmed group.
// A score is a relative ordering, never a probability of success.
export const signals=['standard','night','warm','space','diagonal','waterline','quietSide','position','scale','hands'];
const clamp=(v,lo=0,hi=1)=>Math.min(hi,Math.max(lo,v));
// For a free portrait only, describe the side with fewer bright clusters
// using the ranker's existing background feature. Keep actual stance,
// gesture, saved preferences and every landmark profile unchanged.
function freeSide(card,c){
 if(!/^ANY[012]$/.test(card.id)||c.blocked||c.hasDetail===false||!(c.night>=.32))return 0;
 return c.lights==='left'?1:c.lights==='right'?-1:0;
}
export function vector(card,profile,context){
 const t=card.target,c=context,m=c.person;
 const side=freeSide(card,c),quiet=clamp(c.quietSide||0,-1,1);
 const pos=m&&Number.isFinite(m.x)?1-clamp(Math.abs(m.x-t.centerX)/.46):0;
 const size=m&&Number.isFinite(m.height)?1-clamp(Math.abs(m.height-t.height)/.33):0;
 return [profile[0],...['night','warm','space','diagonal','waterline'].map((key,i)=>profile[i+1]*clamp(c[key]||0)),
  clamp((t.centerX-.5)/.21,-1,1)*(side ? .92*side+.08*quiet : quiet),
  pos,size,Number(!!m?.arms&&m.arms===t.arms)];
}
// Every bucket spans several destinations. One choice increments one shared
// counter. The persisted result does not depend on the order of the choices.
export const styles=['扶发或叉腰','多留环境','挥手或伸展','放松或合手'];
export function style(card){
 const t=card.target;
 if(['bothUp','wave'].includes(t.arms))return 2;
 if(t.height<=.43)return 1;
 return ['relaxed','handsTogether'].includes(t.arms)?3:0;
}
export function cleanTaste(t){
 if(!t||!Array.isArray(t.counts)||t.counts.length!==4||
    !t.counts.every(x=>Number.isInteger(x)&&x>=0&&x<=99)||!t.counts.some(Boolean))return null;
 return {counts:[...t.counts]};
}
export function learnTaste(taste,chosen){
 const {counts}=cleanTaste(taste)||{counts:[0,0,0,0]};
 const k=style(chosen);
 counts[k]=Math.min(99,counts[k]+1);
 return {counts};
}
const reasons=['从稳妥的构图开始','光线较暗，借背景光取景','画面暖色较多','上方留白充足','斜线可以引导视线','横向线条适合分层构图','','接近人物当前站位','人物大小与目标接近','符合当前手势','符合你记下的风格'];
function explain(row,runner,context){
 const t=row.card.target,c=context,p=c.person;
 const where=t.centerX>.57?'右侧':t.centerX<.43?'左侧':'中间';
 const eligible=[true,c.night>=.37,c.warm>=.35,c.space>=.44,c.diagonal>=.5,c.waterline>=.56,
  !!freeSide(row.card,c)||Math.abs(c.quietSide)>=.35,p&&Math.abs(p.x-t.centerX)<=.05,p&&Math.abs(p.height-t.height)<=.055,
  p?.arms===t.arms,true];
 let best=0,key=0;
 row.contributions.forEach((value,k)=>{
  const support=value-(runner?.contributions[k]||0);
  if(eligible[k]&&value>.08&&support>best){key=k;best=support}
 });
 if(runner&&context.blocked)return '先检查镜头和光线';
 if(!runner||key===0&&!best){
  const pose={handNearHead:'一手抬至耳边',hip:'一手叉腰',wave:'抬手挥动',bothUp:'双手上举',handsTogether:'双手轻合',relaxed:'双臂放松'};
  return '人物站在'+where+'，'+(row.card.id==='HZ02'?'抬手遮光':pose[t.arms]);
 }
 if(key===6&&freeSide(row.card,c))return (c.lights==='left'?'左':'右')+'侧灯点密，人物靠'+where;
 if(key===6)return '画面'+where+'较简洁';
 return reasons[key];
}
export function rankShots(cards,context={},model,taste=null){
 const pref=cleanTaste(taste);
 const usable=(arr,length)=>Array.isArray(arr)&&arr.length===length&&arr.every(Number.isFinite);
 const valid=model?.version===1&&Array.isArray(model.order)&&model.order.join('|')===signals.join('|')&&
  usable(model.weights,signals.length)&&cards.every(c=>usable(model.profiles?.[c.id],6));
 const rows=cards.map((card,index)=>{
  const contributions=valid?vector(card,model.profiles[card.id],context).map((x,i)=>x*model.weights[i]):[Number(card.id.startsWith('ANY')?index===1:index===0)];
  const bonus=pref&&valid ? .55*pref.counts[style(card)]/Math.max(4,pref.counts.reduce((a,b)=>a+b,0)) : 0;
  contributions.push(bonus);
  return {index,card,contributions,score:contributions.reduce((s,v)=>s+v,0)};
 });
 rows.sort((a,b)=>b.score-a.score||a.index-b.index);
 rows.forEach((row,i)=>{row.reason=explain(row,i===0?rows[1]:null,context)});
 return rows;
}
