import {verifyRiver} from './river.mjs?v=09';
// Scene assets can take much longer to download than a pose frame. Give
// each model its own worker and fallback state. A missing scene index or
// stalled scene worker must not stop or reset guidance in the viewfinder.
function runner(type){
 let worker,local=false,id=0;
 const pending=new Map();
 function terminate(instance){
  if(!instance||instance!==worker)return;
  worker.terminate();worker=null;local=true;
  for(const job of pending.values())job.reject(Error('模型没有及时响应'));
  pending.clear();
 }
 function start(){
  const instance=new Worker(new URL('./worker.mjs?v=09',import.meta.url),{type:'module'});
  instance.onerror=()=>terminate(instance);
  instance.onmessage=({data})=>{
   if(instance!==worker)return;
   const job=pending.get(data.id);
   if(!job)return;
   pending.delete(data.id);
   if(data.error)job.reject(Error(data.error));else job.resolve(data.value);
  };
  worker=instance;
 }
 return async canvas=>{
  if(!local&&typeof OffscreenCanvas!=='undefined'&&typeof createImageBitmap==='function'){
   const key=++id;let timer,bitmap,instance;
   try{
    if(!worker)start();
    instance=worker;
    bitmap=await createImageBitmap(canvas);
    if(worker!==instance)throw Error('识别已停止');
    return await new Promise((resolve,reject)=>{
     pending.set(key,{resolve,reject});
     timer=setTimeout(()=>terminate(instance),30000);
     instance.postMessage({id:key,type,bitmap},[bitmap]);
     bitmap=null;
    });
   }catch(error){
    console.warn('切换到浏览器主线程',error);local=true;terminate(instance);
   }finally{clearTimeout(timer);pending.delete(key);bitmap?.close()}
  }
  const {analyze}=await import('./inference.mjs?v=09');
  let timer;
  try{
   return await Promise.race([analyze(type,canvas),new Promise((_,reject)=>{
    timer=setTimeout(()=>reject(Error('模型加载超时')),20000)
   })]);
  }finally{clearTimeout(timer)}
 };
}
const pose=runner('pose'),scene=runner('scene');
export async function predict(type,canvas){
 if(type==='pose')return pose(canvas);
 const result=await scene(canvas);
 // Scene requests own a still 3:4 canvas, distinct from the pose loop.
 return verifyRiver(result,()=>canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height));
}
