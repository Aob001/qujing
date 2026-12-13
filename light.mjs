// Deliberately coarse heuristics on the visible crop. Do not infer a person's
// skin colour, identity or expression. No pixel buffers leave this function.
const clamp=(v,max)=>Math.max(0,Math.min(max,v));
// A point of light behind the subject may be completely hidden. Compare
// only the upper ring outside the estimated head, in viewfinder coordinates.
// Require a small, bright patch next to the outline against a dark surround.
// These are geometric cues, never a claim about what emitted the light.
function headLights(at,w,h,x,y,r){
 if(![x,y,r].every(Number.isFinite)||r<8||x<2.2*r||x+2.2*r>=w||y<2.2*r||y+.7*r>=h)return '';
 const step=Math.max(1,Math.floor(r/14));
 const sectors=[0,0,0],close=[0,0,0],coherent=[0,0,0];
 let n=0,dark=0;
 for(let j=Math.ceil(y-r*2.2);j<=y+r*.65;j+=step){
  for(let i=Math.ceil(x-r*2.2);i<=x+r*2.2;i+=step){
   const dx=(i-x)/r,dy=(j-y)/r,d2=dx*dx+dy*dy;
   if(d2<1.44||d2>4.84)continue;
   const l=at(i,j);n++;
   if(l<104)dark++;
   if(l<176)continue;
   const k=-dy>Math.abs(dx)?1:dx<0?0:2;
   sectors[k]++;
   if(d2<2.89)close[k]++;
   if(at(i+step,j)>=154&&at(i,j+step)>=154)coherent[k]++;
  }
 }
 if(!n||dark/n<.5||sectors.reduce((s,v)=>s+v,0)>.28*n)return '';
 const near=sectors.map((v,k)=>v>=Math.max(5,n*.012)&&close[k]>=Math.max(2,n*.004)&&coherent[k]>=2);
 if(near[1])return '头顶';
 if(near[0]&&near[2])return '头部两侧';
 return near[0]?'头部左侧':near[2]?'头部右侧':'';
}
export function inspectFrame({data,width:w,height:h},people=[],silhouette=false){
 const person=people.length===1&&!people[0].partial?people[0]:null;
 const head=person?.face;
 const radius=person?person.height*h*.055:0;
 const x0=head?.x*w,y0=head?.y*h;
 let total=0,white=0,black=0,n=0;
 let inside=0,count=0,nearby=0,outer=0,hot=0;
 const at=(x,y)=>{
  const i=4*(clamp(y,h-1)*w+clamp(x,w-1));
  return (54*data[i]+183*data[i+1]+19*data[i+2])/256;
 };
 for(let y=1;y<h;y+=3){
  for(let x=1;x<w;x+=3){
   const v=at(x,y);
   total+=v;n++;white+=Number(v>248);black+=Number(v<18);
   if(!head||radius<6)continue;
   const dist=(x-x0)**2+(y-y0)**2;
   if(dist<radius*radius*.64){inside+=v;count++;hot+=Number(v>247)}
   else if(dist>radius*radius*3&&dist<radius*radius*12&&y<y0+radius){
    nearby+=v;outer++;
   }
  }
 }
 const mean=total/n;
 const localized=count>=12&&outer>=30;
 let exposure='未发现大面积过暗或高光溢出',tip='',edge=false,dimSilhouette=false;
 if(localized&&hot/count>.32){
  exposure='头部附近的高光很强';tip='避开直射光，稍微降低曝光';
 }else if(white/n>.26){
  exposure='画面有大片高光';tip='稍微降低曝光，保留亮部细节';
 }else if(localized&&outer&&inside/count<82&&nearby/outer-inside/count>74){
  exposure='头部区域比周围暗很多';dimSilhouette=silhouette;
  tip=silhouette?'':'逆光较强，试试侧身朝向光源';
 }else if(mean<41||black/n>.56){
  exposure='画面整体偏暗';dimSilhouette=silhouette;tip=silhouette?'':'光线偏暗，握稳手机再拍';
 }
 // Check for a near-vertical high-contrast line immediately above the head.
 // Do not claim that a specific landmark or an object has been recognised.
 if(head&&radius>=8&&y0>radius*3.1){
  for(let dx=-Math.round(radius*.6);dx<=radius*.6&&!edge;dx+=2){
   let pos=0,neg=0,k=0;
   for(let y=Math.round(y0-radius*3);y<y0-radius*1.35;y+=2){
    const x=Math.round(x0+dx),diff=at(x+2,y)-at(x-2,y);
    if(diff>48)pos++;if(diff< -48)neg++;k++;
   }
   if(k>=6&&Math.max(pos,neg)/k>.78)edge=true;
  }
 }
 // Avoid misinterpreting a deliberate silhouette or a bright sky.
 const shine=localized&&!silhouette&&!edge&&mean>=7&&mean<110?headLights(at,w,h,x0,y0,radius):'';
 const move=shine?shine+'有亮点，微调机位错开':'';
 return {exposure,detail:localized,tip,edge,dimSilhouette,shine,
  background:move||(!head?'需要清晰的单人全身画面':edge?'头顶附近有明显竖线，请检查背景':
   radius<8||y0<=radius*3.1?'头顶区域不足，暂不判断':'头顶附近未见明显竖线'),
  subject:people.length>1?'画面中有多个人':!people.length?'未识别到清晰人物':
   !person?'未看清完整身形':'人物约占画面高度的 '+Math.round(person.height*100)+'%',
  message:tip||move||(edge?'头顶有竖线，试试稍微横移机位':'')};
}
export function composeHint(placement,report){
 if(report?.context?.blocked)return '先检查镜头和光线';
 if(placement==='位置和手势已对齐'||placement==='位置已对齐，动作参考原图'){
  return report.message||placement;
 }
 return placement;
}
