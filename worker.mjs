import {analyze} from './inference.mjs?v=09';
self.onmessage=async ({data:{id,type,bitmap}})=>{
 try{self.postMessage({id,value:await analyze(type,bitmap)})}
 catch(err){self.postMessage({id,error:String(err)})}
 finally{bitmap.close()}
};
