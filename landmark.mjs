// Optional geometric corroboration after the scene model abstains.
// Upright, multiscale corners are described by a 4x4 grid of gradient
// histograms. Nothing here detects a person's identity or absolute position.
export const detailVersion=3;
export const detailHash='5fc1fce2e9f87f9e6a102ebe76cf98ac10d7b8cfee46545c85a82c2461045e9c';
export const referenceSide=780;
// Symmetric budgets preserve lower-contrast corners when a browser smooths
// the 3:4 crop before returning image data.
export const referenceLimit=780,queryLimit=780;

// Camera and reference use the same integer luminance conversion.
export function grayPixels({data,width,height}){
 const gray=new Uint8Array(width*height);
 for(let i=0,k=0;i<gray.length;i++,k+=4)gray[i]=(54*data[k]+183*data[k+1]+19*data[k+2])>>8;
 return gray;
}
function weights(w,unit,bins){
 const out=[];
 for(let y=-unit*2;y<=unit*2;y++)for(let x=-unit*2;x<=unit*2;x++){
  const dx=x/unit+1.5,dy=y/unit+1.5;
  const f=Math.exp(-(x*x+y*y)/(8*unit*unit));
  for(let j=Math.floor(dy);j<=dy+1;j++)for(let i=Math.floor(dx);i<=dx+1;i++){
   if(i<0||i>3||j<0||j>3)continue;
   out.push({offset:y*w+x,weight:f*(1-Math.abs(dx-i))*(1-Math.abs(dy-j)),base:(4*j+i)*bins});
  }
 }
 return out;
}
function gradient(image,w,h,bins,full){
 const first=new Float32Array(w*h),second=new Float32Array(w*h),index=new Uint8Array(w*h),next=new Uint8Array(w*h);
 for(let i=w+2;i<(h-1)*w-2;i++){
  const u=image[i+1]-image[i-1],v=image[i+w]-image[i-w];
  const mag=Math.sqrt(u*u+v*v);
  if(mag<1.5)continue;
  const angle=(Math.atan2(v,u)*bins/(full?2*Math.PI:Math.PI)+bins)%bins;
  const a=Math.floor(angle),f=angle-a;
  first[i]=mag*(1-f);second[i]=mag*f;index[i]=a;next[i]=(a+1)%bins;
 }
 return {first,second,index,next}
}
// Clip very bright edges, normalize and quantize to six bits per bin.
function descriptor(grad,p,k,len){
 const a=new Float32Array(len),{first,second,index,next}=grad;
 for(let i=0;i<p.length;i++){
  const {offset,base,weight}=p[i],m=k+offset;
  a[base+index[m]]+=first[m]*weight;
  a[base+next[m]]+=second[m]*weight;
 }
 let total=1;
 for(let i=0;i<len;i++)total+=a[i]**2;
 const peak=Math.sqrt(total)*.22;
 total=1;
 for(let i=0;i<len;i++){a[i]=Math.min(peak,a[i]);total+=a[i]}
 const result=new Uint8Array(len);
 for(let i=0;i<len;i++)result[i]=Math.min(63,Math.round(255*Math.sqrt(a[i]/total)));
 return result;
}
function resized(gray,width,height,s){
 const w=Math.floor(width/s),h=Math.floor(height/s);
 const output=new Float32Array(w*h);
 for(let y=0;y<h;y++){
  const yy=(y+.5)*s-.5,r=yy|0,dy=yy-r;
  for(let x=0;x<w;x++){
   const xx=(x+.5)*s-.5,c=xx|0,dx=xx-c,k=r*width+c;
   output[y*w+x]=gray[k]*(1-dy)*(1-dx)+gray[k+1]*(1-dy)*dx+gray[k+width]*dy*(1-dx)+gray[k+width+1]*dy*dx;
  }
 }
 return [output,w,h];
}
function blur(image,w,h){
 const tmp=new Float32Array(w*h);
 for(let j=w+1;j<image.length-w-1;j++)tmp[j]=(image[j-1]+2*image[j]+image[j+1])*.25;
 const buf=new Float32Array(w*h);
 for(let j=w+1;j<image.length-w-1;j++)buf[j]=(tmp[j-w]+2*tmp[j]+tmp[j+w])*.25;
 return buf;
}
// Prefer two-dimensional structure over a single straight edge. Limit
// duplicate detections by suppressing the neighborhood of each corner.
function points(a,w,h,max,margin=15){
 const scores=new Float32Array(w*h),x2=new Float32Array(w*h),y2=new Float32Array(w*h),xy=new Float32Array(w*h);
 for(let k=w*2;k<(h-2)*w;k++){
  const dx=a[k+1]-a[k-1],dy=a[k+w]-a[k-w];
  x2[k]=dx*dx;y2[k]=dy*dy;xy[k]=dx*dy;
 }
 for(let y=margin;y<h-margin;y++)for(let x=margin;x<w-margin;x++){
  const k=y*w+x;
  let a=0,b=0,c=0;
  for(let p=k-w;p<=k+w;p+=w){
   a+=x2[p-1]+x2[p]*2+x2[p+1];b+=y2[p-1]+y2[p]*2+y2[p+1];c+=xy[p-1]+xy[p]*2+xy[p+1];
  }
  const sum=a+b;
  if(sum>800)scores[k]=(a*b-c*c)/sum;
 }
 const corners=[];
 for(let y=margin;y<h-margin;y++)for(let x=margin;x<w-margin;x++){
  const k=y*w+x,v=scores[k];
  if(v<220||v<scores[k+1]||v<=scores[k-1]||v<scores[k-w]||v<=scores[k+w]||
     v<scores[k-w-1]||v<scores[k-w+1]||v<=scores[k+w-1]||v<=scores[k+w+1])continue;
  corners.push({v,x,y,k});
 }
 const selected=[],used=new Uint8Array(w*h);
 for(const p of corners.sort((a,b)=>b.v-a.v)){
  if(used[p.k])continue;
  selected.push(p);
  if(selected.length>=max)break;
  for(let q=p.k-5*w;q<=p.k+5*w;q+=w)used.fill(1,q-5,q+6);
 }
 return selected;
}
function sketchFor(desc){
 const sketch=new Uint32Array(8);
 for(let i=0;i<128;i++){
  if(desc[i]>=13)sketch[i>>5]|=1<<(i&31);
  if(desc[i]>=30)sketch[4+(i>>5)]|=1<<(i&31);
 }
 return sketch;
}
function* pyramid(image,width,height,max){
 const levels=[1,1.34,1.8,2.42,3.25,4.36,5.85];
 for(const [n,level] of levels.entries()){
  if(Math.min(width,height)/level<64)break;
  const [a,w,h]=n?resized(image,width,height,level):[image,width,height];
  const low=blur(a,w,h);
  const corners=points(low,w,h,Math.round(max*[.26,.23,.18,.14,.1,.06,.03][n]));
  if(!corners.length)continue;
  const bins=8,unit=5;
  const grad=gradient(low,w,h,bins,true),offsets=weights(w,unit,bins);
  const output=[];
  for(const {x,y,k} of corners){
   const desc=descriptor(grad,offsets,k,16*bins);
   const sketch=sketchFor(desc);
   output.push({sketch,x:(x+.5)*level,y:(y+.5)*level,n,desc});
  }
  yield output;
 }
}
export function features(image,width,height,max=queryLimit){
 return Array.from(pyramid(image,width,height,max)).flat();
}
function pop(v){
 v-=(v>>>1)&0x55555555;
 v=(v&0x33333333)+((v>>>2)&0x33333333);
 return (((v+(v>>>4))&0x0f0f0f0f)*0x01010101)>>>24;
}
// The binary sketch rejects distant pairs before the more expensive full
// distance check. Match in both directions. A lone sketch neighbor still
// needs a small absolute distance even if no runner-up passes the sketch.
function* findPairs(a,b,ratio=.97,threshold=22000,batch=false){
 const hits=[];
 const bestA=new Int32Array(b.length),distA=new Int32Array(b.length).fill(999999);
 for(let i=0;i<a.length;i++){
  if(batch&&i>0&&i%32===0)yield;
  const pt=a[i],u=pt.desc;
  let d=999999,t=24000,j0=-1;
  for(let j=0;j<b.length;j++){
   const p=b[j];if(Math.abs(pt.n-p.n)>4)continue;
   const v=p.desc;
   const f=p.sketch,g=pt.sketch;
   if(pop(g[0]^f[0])+pop(g[1]^f[1])+pop(g[2]^f[2])+pop(g[3]^f[3])+
      pop(g[4]^f[4])+pop(g[5]^f[5])+pop(g[6]^f[6])+pop(g[7]^f[7])>63)continue;
   let s=0;
   for(let k=0;k<128;k+=8){
    s+=(u[k]-v[k])**2+(u[k+1]-v[k+1])**2+(u[k+2]-v[k+2])**2+(u[k+3]-v[k+3])**2+
       (u[k+4]-v[k+4])**2+(u[k+5]-v[k+5])**2+(u[k+6]-v[k+6])**2+(u[k+7]-v[k+7])**2;
    if(s>=t&&s>=distA[j])break;
   }
   if(s<distA[j]){distA[j]=s;bestA[j]=i}
   if(s<d){t=Math.min(t,d);d=s;j0=j}else if(s<t)t=s;
  }
  if(j0!==-1&&d<threshold&&d<ratio*ratio*t)hits.push({i,j:j0,d,r:Math.sqrt(d/t),q:pt,p:b[j0]});
 }
 return hits.filter(({i,j})=>bestA[j]===i).sort((a,b)=>a.r-b.r);
}
export function pairsFor(a,b,ratio,threshold){
 return findPairs(a,b,ratio,threshold).next().value;
}
// Fit a two-point similarity transform. Require independent positions at
// a compatible image scale. Several votes on the same corner count once.
function* fit(hits,batch=false){
 let best=[],bestArea=0,model=null;
 const sel=hits.slice(0,65);
 outer: for(let i=0;i<sel.length;i++)for(let j=i+1;j<sel.length;j++){
  if(batch&&j===i+1&&i%3===0)yield;
  const p=sel[i].p,q=sel[i].q;
  const x=sel[j].p.x-p.x,y=sel[j].p.y-p.y;
  const u=sel[j].q.x-q.x,v=sel[j].q.y-q.y;
  if(u*u+v*v<27**2||x*x+y*y<15**2)continue;
  const A=(x*u+y*v)/(x*x+y*y),B=(x*v-y*u)/(x*x+y*y);
  if(A<.22||A>4.1||Math.abs(B)>A*.36)continue;
  const n=Math.log(A)/Math.log(1.34);
  const result=[];
  let x0=Infinity,x1=0,y0=Infinity,y1=0;
  for(const m of hits){
   if(Math.abs(m.q.n-m.p.n-n)>1.5)continue;
   const px=m.p.x-p.x,py=m.p.y-p.y;
   const eu=q.x+A*px-B*py-m.q.x,ev=q.y+B*px+A*py-m.q.y;
   if(eu*eu+ev*ev>36)continue;
   if(result.some(z=>(z.q.x-m.q.x)**2+(z.q.y-m.q.y)**2<100||
     ((z.p.x-m.p.x)**2+(z.p.y-m.p.y)**2)*(A*A+B*B)<100))continue;
   result.push(m);x0=Math.min(x0,m.q.x);y0=Math.min(y0,m.q.y);x1=Math.max(x1,m.q.x);y1=Math.max(y1,m.q.y);
  }
  const area=result.length>1?(x1-x0)*(y1-y0):0;
  if(result.length>best.length||result.length===best.length&&area>bestArea){
   best=result;bestArea=area;model=[A,B,q.x-A*p.x+B*p.y,q.y-B*p.x-A*p.y];
   if(best.length>=22&&bestArea>=12000)break outer;
  }
 }
 return {votes:hits.length,count:best.length,area:Math.round(bestArea),matched:best,model};
}
export function verify(hits){return fit(hits).next().value}


// Each point occupies 101 bytes. Two 16-bit coordinates in units of
// 1/32 px, one scale level, then 128 six-bit histogram bins.
const pointBytes=101;
export async function validateIndex(index){
 if(index?.version!==detailVersion||index.side!==referenceSide||!index.groups)return false;
 for(const [groups,counts] of [[index.groups,{SH:1,BJ:1,HZ:1,CQ:3,XA:3,GZ:3}],[index.evening,{SH:2,CQ:1}]]){
  if(!groups||Object.keys(groups).length!==Object.keys(counts).length)return false;
  for(const [key,count] of Object.entries(counts)){
   const group=groups[key];
   if(!Array.isArray(group)||group.length!==count||group.some(raw=>typeof raw!=='string'||!raw||raw.length>Math.ceil(pointBytes*referenceLimit/3)*4))return false;
  }
 }
 const ids=['SH','BJ','HZ','CQ','CQ2','CQ3','XA','XA2','XA3','GZ','GZ2','GZ3','SHN1','SHN2','CQN1'];
 if(!index.views||Object.keys(index.views).length!==ids.length||
  ids.some(id=>typeof index.views[id]!=='string'||index.views[id].length!==20480))return false;
 const bytes=new TextEncoder().encode(JSON.stringify(index)+'\n');
 const digest=await globalThis.crypto.subtle.digest('SHA-256',bytes);
 return Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('')===detailHash;
}
export function encodeView(points){
 if(!points.length||points.length>referenceLimit)throw Error('无效参考图');
 const bytes=new Uint8Array(pointBytes*points.length),view=new DataView(bytes.buffer);
 let n=0;
 for(const p of points){
  view.setUint16(n,Math.round(p.x*32),true);view.setUint16(n+2,Math.round(p.y*32),true);
  bytes[n+4]=p.n;n+=5;
  for(let j=0;j<128;j+=4){
   const v=p.desc[j]|(p.desc[j+1]<<6)|(p.desc[j+2]<<12)|(p.desc[j+3]<<18);
   bytes[n++]=v;bytes[n++]=v>>>8;bytes[n++]=v>>>16;
  }
 }
 let str='';
 for(let i=0;i<bytes.length;i+=8192)str+=String.fromCharCode(...bytes.subarray(i,i+8192));
 return btoa(str);
}
export function decodeView(encoded){
 if(typeof encoded!=='string'||!encoded.length||encoded.length>Math.ceil(pointBytes*referenceLimit/3)*4)throw Error('无效索引');
 const raw=atob(encoded);
 if(!raw.length||raw.length%pointBytes)throw Error('无效长度');
 const points=[];
 for(let i=0;i<raw.length;i+=pointBytes){
  const x=(raw.charCodeAt(i)+256*raw.charCodeAt(i+1))/32;
  const y=(raw.charCodeAt(i+2)+256*raw.charCodeAt(i+3))/32,n=raw.charCodeAt(i+4);
  if(!(x>0&&y>0&&x<=referenceSide&&y<=referenceSide&&n<=6))throw Error('无效坐标');
  const desc=new Uint8Array(128);
  for(let j=0,k=i+5;j<128;j+=4,k+=3){
   const v=raw.charCodeAt(k)|(raw.charCodeAt(k+1)<<8)|(raw.charCodeAt(k+2)<<16);
   desc[j]=v&63;desc[j+1]=(v>>>6)&63;desc[j+2]=(v>>>12)&63;desc[j+3]=v>>>18;
  }
  points.push({x,y,n,desc,sketch:sketchFor(desc)});
 }
 return points;
}

// Both images need real two-dimensional support. Even with a wide bounding
// box, noise along a single railing must not look like a building. Measure
// area and shortest triangle altitude in viewfinder pixels on both sides.
export function spread(points,side='q',scale=1){
 if(!Number.isFinite(scale)||scale<=0)return false;
 for(let i=0;i<points.length;i++){
  const a=points[i][side];
  for(let j=i+1;j<points.length;j++){
   const b=points[j][side];
   for(let k=j+1;k<points.length;k++){
    const c=points[k][side];
    const twiceArea=Math.abs((a.x-b.x)*(a.y-c.y)-(a.y-b.y)*(a.x-c.x))*scale*scale;
    if(twiceArea<2000)continue;
    const longest=scale*Math.max(Math.hypot(a.x-b.x,a.y-b.y),Math.hypot(a.x-c.x,a.y-c.y),Math.hypot(b.x-c.x,b.y-c.y));
    if(twiceArea>=14*longest)return true;
   }
  }
 }
 return false;
}
export function corroborates(result){
 const {count,area,matched,model}=result;
 return !!model&&count===matched.length&&count>=6&&area>=5000&&matched.filter(m=>m.d<=14000&&m.r<=.91).length>=2&&
  spread(matched)&&spread(matched,'p',Math.hypot(model[0],model[1]));
}
// The regular gallery pass only supports an unambiguous first choice.
// The optional two-city night pass below has an independent conflict veto.
export function detailCandidate(result){
 if(!result||result.pick!==-1||result.conflict||result.blocked)return -1;
 const scores=result.scores;
 if(!Array.isArray(scores)||scores.length!==6||!scores.every(Number.isFinite))return -1;
 const best=Math.max(...scores),id=scores.indexOf(best);
 if(best<.32||best-Math.max(...scores.filter((_,i)=>i!==id))<.06)return -1;
 return id;
}
const tick=()=>new Promise(resolve=>setTimeout(resolve,0));
// On browsers without workers, let camera controls and pending pose frames
// run between small batches. Worker inference does not need this scheduling.
async function cooperate(iterator){
 let start=performance.now();
 for(;;){
  const part=iterator.next();
  if(part.done)return part.value;
  if(performance.now()-start>=9){await tick();start=performance.now()}
 }
}
export async function prepareQuery(pixels,onMainThread=false){
 if(pixels.width!==360||pixels.height!==480)return [];
 const query=[];
 for(const layer of pyramid(grayPixels(pixels),360,480,queryLimit)){
  query.push(...layer);
  if(onMainThread)await tick();
 }
 return query;
}
export async function checkViews(pixels,views,onMainThread=false){
 return checkQuery(await prepareQuery(pixels,onMainThread),views,onMainThread);
}
// Test both sets, even if the first succeeds. Two plausible matches retain
// the original fallback. Never break ties by file order or point count.
export async function checkEvening(query,evening,onMainThread=false,trace=null){
 const sh=await checkQuery(query,evening.SH,onMainThread);
 const cq=await checkQuery(query,evening.CQ,onMainThread);
 if(sh&&cq&&trace)trace.conflict=true;
 if(!!sh===!!cq)return null;
 return {key:sh?'SH':'CQ',points:sh||cq};
}
export async function checkQuery(query,views,onMainThread=false){
 if(query.length<6||!Array.isArray(views)||!views.length||views.length>3)return 0;
 for(const data of views){
  const reference=decodeView(data);
  const choices=onMainThread?await cooperate(findPairs(query,reference,undefined,undefined,true)):pairsFor(query,reference);
  if(choices.length>=6){
   const result=onMainThread?await cooperate(fit(choices,true)):verify(choices);
   if(corroborates(result))return result.count;
  }
  if(onMainThread)await tick();
 }
 return 0;
}
