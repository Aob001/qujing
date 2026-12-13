import {armKind} from './core.mjs';
const clamp=(x,low=0,high=1)=>Math.min(high,Math.max(low,x));
const W=96,H=128;
const shallow=Array.from({length:13},(_,i)=>(i-6)/32);
const inclined=Array.from({length:11},(_,i)=>(i+5)/16).flatMap(v=>[-v,v]);
const slopes=shallow.concat(inclined);
// Vote for consistent horizontal or diagonal edges. Keep signed contrast and
// count a column only once per candidate. A roof or railing can also trigger
// this check, so these are line estimates, not a semantic horizon detector.
export function lines(y){
 const edges=[];
 for(let x=2;x<W-2;x++){
  for(let row=7;row<H-7;row++){
   const i=row*W+x;
   const gy=2*(y[i+W]-y[i-W])+y[i+W-1]+y[i+W+1]-y[i-W-1]-y[i-W+1];
   if(Math.abs(gy)<108)continue;
   const gx=2*(y[i+1]-y[i-1])+y[i+1-W]+y[i+1+W]-y[i-1-W]-y[i-1+W];
   if(Math.abs(gx)>Math.abs(gy)*1.55)continue;
   edges.push([x,row,gy>0?0:1,-gx/gy]);
  }
 }
 let horizontal=0,diagonal=0,bestSlope=0,center=0;
 if(edges.length>=20&&edges.length<W*H*.25){
  const size=H*2,bins=new Uint8Array(size),last=new Uint8Array(size);
  const run=new Uint8Array(size),longest=new Uint8Array(size);
  for(const slope of slopes){
   bins.fill(0);last.fill(0);run.fill(0);longest.fill(0);
   const flat=Math.abs(slope)<.2;
   for(const [x,row,sign,normal] of edges){
    if(Math.abs(normal-slope)>(flat ? .43 : .55))continue;
    const b=Math.round(row-slope*(x-W/2));
    if(b<7||b>H-7||flat&&(b<20||b>109))continue;
    for(let d=-1;d<=1;d++){
     const j=b+d+sign*H;
     if(last[j]===x)continue;
     run[j]=last[j]===x-1?run[j]+1:1;
     longest[j]=Math.max(longest[j],run[j]);
     last[j]=x;
     const coverage=++bins[j]/(W-4);
     // Dense foliage and gravel generate isolated votes in almost every
     // direction. Require at least one connected stretch of the edge.
     if(longest[j]<15)continue;
     if(!flat)diagonal=Math.max(diagonal,coverage);
     else if(coverage>horizontal||coverage===horizontal&&Math.abs(slope)<Math.abs(bestSlope)){
      horizontal=coverage;bestSlope=slope;center=b+d;
     }
    }
   }
  }
 }
 return {
  waterline:clamp((horizontal-.35)/.56),
  diagonal:clamp((diagonal-.29)/.49),
  tilt:horizontal>=.69?Math.round(Math.atan(bestSlope)*180/Math.PI):null,
  center:center/H
 };
}
export function personFeatures(people){
 if(people?.length!==1||people[0].partial)return null;
 const p=people[0];return {x:p.x,height:p.height,arms:armKind(p)};
}
// Count small, high-contrast light clusters in the portrait zone. A
// single lamp, an exposure boundary or a continuous line is insufficient.
// All positions refer to the same visible (including mirrored) 3:4 crop.
export function lightClusters(grey){
 const cells=new Uint8Array(12*10);
 // A single diagonal railing or ring can cross many cells. Join adjacent
 // bright pixels first, and count only separate, compact sources. Padding
 // the work area keeps all eight neighbor offsets inside the buffer.
 const bright=new Uint8Array(W*H),queue=new Uint16Array(80*W);
 const neighbors=[-W-1,-W,-W+1,-1,1,W-1,W,W+1];
 for(let y=16;y<96;y++)for(let x=2;x<W-2;x++){
  const i=y*W+x;
  if(grey[i]>=136)bright[i]=1;
 }
 let groups=0;
 for(let start=16*W;start<96*W;start++){
  if(!bright[start])continue;
  queue[0]=start;bright[start]=0;
  let n=1,x0=W,x1=0,y0=H,y1=0;
  for(let p=0;p<n;p++){
   const i=queue[p],x=i%W,y=Math.floor(i/W);
   x0=Math.min(x,x0);x1=Math.max(x,x1);y0=Math.min(y,y0);y1=Math.max(y,y1);
   for(const delta of neighbors){
    const next=i+delta;
    if(bright[next]){bright[next]=0;queue[n++]=next}
   }
  }
  if(n>128||x1-x0>=20||y1-y0>=20)continue;
  let active=false;
  for(let p=0;p<n;p++){
   const i=queue[p],v=grey[i];
   if(v<148)continue;
   const across=Math.max(grey[i-2],grey[i+2]);
   const down=Math.max(grey[i-2*W],grey[i+2*W]);
   if(Math.min(across,down)>Math.min(108,v-60))continue;
   cells[((Math.floor(i/W)-16)>>3)*12+((i%W)>>3)]++;active=true;
  }
  if(active)groups++;
 }
 if(groups<5)return '';
 let total=0,rows=0,columns=0,mask=0,left=0,right=0;
 for(let y=0;y<10;y++){
  let active=false;
  for(let x=0;x<12;x++){
   if(cells[y*12+x]<2)continue;
   active=true;total++;
   if(!(mask&(1<<x))){mask|=1<<x;columns++}
   if(x<4)left++;else if(x>=8)right++;
  }
  if(active)rows++;
 }
 if(total<7||rows<3||columns<3)return '';
 if(left*2>=total&&left>=right*2)return 'left';
 if(right*2>=total&&right>=left*2)return 'right';
 return 'spread';
}
export function composition({width,height,data},people=[]){
 const grey=new Uint8Array(W*H);
 let warm=0,total=0,sum2=0,darkTop=0;
 // The same visible 3:4 crop as the camera. Only aggregate values survive.
 for(let y=0;y<H;y++){
  const row=Math.min(height-1,Math.floor((y+.5)*height/H))*width;
  for(let x=0;x<W;x++){
   const i=4*(row+Math.min(width-1,Math.floor((x+.5)*width/W)));
   const r=data[i],g=data[i+1],b=data[i+2];
   const l=(54*r+183*g+19*b)>>8;
   grey[y*W+x]=l;total+=l;sum2+=l*l;
   if(y<26&&l<65)darkTop++;
   if(r>1.16*g&&r>b*1.4&&r>85)warm++;
  }
 }
 const mean=total/(W*H),variance=sum2/(W*H)-mean*mean;
 const blocked=mean<7||mean>249;
 let left=0,right=0,open=0,top=0;
 for(let y=1;y<H-1;y++){
  for(let x=1;x<W-1;x++){
   const i=y*W+x;
   const grad=Math.abs(grey[i+1]-grey[i-1])+Math.abs(grey[i+W]-grey[i-W]);
   if(y<44){top++;if(grey[i]>=108&&grad<18)open++}
   if(y>18&&y<108&&grad>36){
    if(x<34)left++;else if(x>=62)right++;
   }
  }
 }
 const night=blocked?0:clamp((120-mean)/68);
 // Deep shade under a bright sky also has many fine edges. Require a
 // dark upper background unless the exposure is already very low.
 const isDim=night>=.68||night>=.32&&darkTop>=.4*W*26;
 return {...lines(grey),night,lights:isDim&&variance>=110?lightClusters(grey):'',
  warm:clamp((warm/(W*H)-.095)/.34),
  space:variance<110?0:clamp((open/top-.43)/.51),
  quietSide:clamp((left-right)/750,-1,1),
  blocked,hasDetail:variance>=110,bodyInFrame:people.length>0,person:personFeatures(people)};
}
export function levelHint(scene,id){
 if(scene?.tilt==null||Math.abs(scene.tilt)<4||!/^SH|^HZ|^CQ02$|^GZ01$/.test(id))return '';
 return (scene.tilt>0?'横线右侧偏低':'横线左侧偏低')+'，试试调平手机';
}
