import {FilesetResolver,ImageEmbedder,PoseLandmarker} from './vision.mjs';
import {locations,confirmScene,measure} from './core.mjs?v=09';
import {composition} from './composition.mjs?v=09';
import {facadeCandidate,facadeScores,supportsFacade,agreeOnFacade} from './facades.mjs?v=09';
import {possibleEvening,unresolvedEvening,riverPlaces} from './place-review.mjs?v=09';
// MediaPipe clears ModuleFactory after each task. Give each dynamic import
// its own loader URL, so cached modules cannot skip initialization.
async function files(name){
 const config=await FilesetResolver.forVisionTasks(new URL('./wasm',import.meta.url).href,typeof document==='undefined');
 return {...config,wasmLoaderPath:config.wasmLoaderPath+'?task='+name};
}
let pose,embedder,examples,indexRequest;
const downloads=new Map();
// Never hold MediaPipe's shared initialization lock while a model downloads.
// This also works if module workers are unavailable. Release the byte buffer
// once the task has copied it, including failures that can be retried.
async function readAsset(path,json=false){
 const controller=new AbortController();
 const timer=setTimeout(()=>controller.abort(),18500);
 try{
  const response=await fetch(new URL(path,import.meta.url),{signal:controller.signal});
  if(!response.ok)throw Error(json?'景点索引加载失败':'视觉模型加载失败');
  return json?await response.json():new Uint8Array(await response.arrayBuffer());
 }finally{clearTimeout(timer)}
}
function download(type){
 if(!downloads.has(type)){
  const request=readAsset(type==='pose'?'media/pose.task':'media/scene.tflite');
  downloads.set(type,request);
  request.catch(()=>downloads.delete(type));
 }
 return downloads.get(type);
}
async function poses(bitmap,modelAssetBuffer) {
 if(!pose) pose=await PoseLandmarker.createFromOptions(await files('pose'),{
  baseOptions:{modelAssetBuffer},
  runningMode:'IMAGE',numPoses:2,minPoseDetectionConfidence:.53,minPosePresenceConfidence:.55
 });
 return pose.detect(bitmap).landmarks.map(measure).filter(Boolean);
}
function vector(bitmap){
 // A zero-size input can poison subsequent MediaPipe graph requests.
 if(!(bitmap?.width>0&&bitmap.height>0))throw Error('等待完整画面');
 return embedder.embed(bitmap).embeddings[0];
}
async function scene(bitmap,modelAssetBuffer,local){
 if(!embedder)embedder=await ImageEmbedder.createFromOptions(await files('scene'),{
  baseOptions:{modelAssetBuffer},l2Normalize:true
 });
 function compare(input){
  return examples.map(views=>Math.max(...views.map(ref=>ImageEmbedder.cosineSimilarity(ref,input))));
 }
 const input=vector(bitmap);
 const scores=compare(input);
 local.whole=Float32Array.from(input.floatEmbedding);
 let tile;
 const trace={};
 const pick=confirmScene(scores,(x,y,w,h)=>{
  tile??=typeof document==='undefined'?new OffscreenCanvas(w,h):document.createElement('canvas');
  tile.width=w;tile.height=h;
  tile.getContext('2d').drawImage(bitmap,x,y,w,h,0,0,w,h);
  return compare(vector(tile));
 },trace);
 return {pick,scores,reason:trace.reason,conflict:!!trace.conflict};
}
async function loadIndex(){
 const index=await readAsset('./scene-index.json',true);
 examples=locations.filter(l=>l.points.length).map(l=>index[l.key].map(floatEmbedding=>({floatEmbedding})));
}
// Without module workers, both tasks live in the same document. Only
// MediaPipe initialization needs serialization. Keep network index fetches
// outside that lock and let initialized tasks run while another one loads.
let initializing=Promise.resolve();
async function infer(type,bitmap,local){
 if(type==='scene'&&!examples){
  indexRequest??=loadIndex().finally(()=>{indexRequest=null});
  await indexRequest;
 }
 const run=type==='pose'?poses:scene;
 if(type==='pose'?pose:embedder)return run(bitmap,undefined,local);
 const request=download(type),bytes=await request;
 const job=initializing.then(()=>run(bitmap,bytes,local)).finally(()=>{
  if(downloads.get(type)===request)downloads.delete(type);
 });
 initializing=job.catch(()=>{});
 return job;
}

// One optional resource covers all six places. A request URL must not
// indicate which location the phone is checking. Never hold the model
// initialization queue or the shutter while waiting for this resource.
let details,detailRequest,retryAfter=0;
export async function analyze(type,bitmap){
 // A request owns its vectors. Only the decision leaves this function.
 const local={};
 const first=await infer(type,bitmap,local);
 if(type!=='scene'||first.conflict||Date.now()<retryAfter||bitmap.width!==360||bitmap.height!==480)return first;
 const waterfront=possibleEvening(first);
 if(first.pick!==-1&&!waterfront)return first;
 let timer;
 const timeout=new Promise(resolve=>{timer=setTimeout(()=>resolve(null),750)});
 try{
  const module=await Promise.race([import('./landmark.mjs?v=09'),timeout]);
  if(!module)return first;
  const {detailCandidate,prepareQuery,checkQuery,checkEvening,validateIndex}=module;
  const id=detailCandidate(first);
  if(id<0&&!waterfront)return first;
  const isPage=typeof document!=='undefined';
  const canvas=isPage?document.createElement('canvas'):new OffscreenCanvas(360,480);
  canvas.width=360;canvas.height=480;
  const ctx=canvas.getContext('2d',{willReadFrequently:true});
  ctx.drawImage(bitmap,0,0);
  const pixels=ctx.getImageData(0,0,360,480);
  canvas.width=canvas.height=0;
  const context=waterfront?composition(pixels):null;
  const night=waterfront&&unresolvedEvening(first,context,()=>pixels);
  if(id<0&&!night)return first;
  if(!details){
   detailRequest??=readAsset('./detail-index.json?v=09',true).then(async index=>{
    if(!await validateIndex(index))throw Error('参考索引不兼容');
    details=index;
   }).catch(()=>{details=null;retryAfter=Date.now()+60000}).finally(()=>{detailRequest=null});
   await Promise.race([detailRequest,timeout]);
   if(!details)return first;
  }
  const query=await prepareQuery(pixels,isPage);
  if(id>=0){
   const points=await checkQuery(query,details.groups[locations[id].key],isPage);
   if(points)return {...first,pick:id,points,reason:'整图候选得到局部几何支持'};
  }
  if(night){
   const trace={};
   const match=await checkEvening(query,details.evening,isPage,trace);
   if(match){
    const pick=locations.findIndex(p=>p.key===match.key);
    return {...first,pick,points:match.points,nightMatch:true,reason:'一处夜景的建筑细节位置相符'};
   }
   if(!trace.conflict&&facadeCandidate(first,context,pixels)){
    const whole=facadeScores(details.views,local.whole);
    if(!supportsFacade(whole))return first;
    // One additional inference on the center band. Avoid keeping a
    // second copy of the original frame or returning any embeddings.
    if(isPage)await new Promise(resolve=>setTimeout(resolve,0));
    canvas.width=360;canvas.height=240;
    ctx.drawImage(bitmap,0,120,360,240,0,0,360,240);
    const center=facadeScores(details.views,vector(canvas).floatEmbedding);
    if(agreeOnFacade(whole,center))return {...first,pick:riverPlaces[1],viewMatch:true,reason:'整幅夜景和中部楼群分别得到两张样图支持'};
   }
  }
 }catch{
  // The optional finer check cannot suppress the ordinary portrait fallback.
  details=null;retryAfter=Date.now()+60000;
 }finally{clearTimeout(timer)}
 return first;
}
