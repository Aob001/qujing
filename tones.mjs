export const tones=['原片','清透','暖阳','蓝调'];
// Subtle channel curves. Returning to original always reuses the first JPEG.
export function suggestTone({light,warm}){
 if(light<90)return 3;
 return warm>.18?2:1;
}
export function grade(bytes,style){
 if(style===0)return bytes;
 const lut=Array.from({length:3},()=>new Uint8ClampedArray(256));
 for(let i=0;i<256;i++){
  const t=i/255,mid=4*t*(1-t);
  const v=style===1?[i+11*mid,i+14*mid,i+15*mid]:
   style===2?[i+17*mid+3*(1-t),i+5*mid,i-10*mid+5*(1-t)]:
   [i-9*mid,i+3*mid,i+13*mid+7*(1-t)];
  for(let c=0;c<3;c++)lut[c][i]=v[c];
 }
 for(let k=0;k<bytes.length;k+=4){
  bytes[k]=lut[0][bytes[k]];bytes[k+1]=lut[1][bytes[k+1]];bytes[k+2]=lut[2][bytes[k+2]];
 }
 return bytes;
}
export function encode(canvas,style){
 let output=canvas;
 if(style){
  const {width,height}=canvas;
  output=document.createElement('canvas');output.width=width;output.height=height;
  const pixels=canvas.getContext('2d').getImageData(0,0,width,height);
  grade(pixels.data,style);
  output.getContext('2d').putImageData(pixels,0,0);
 }
 return new Promise((resolve,reject)=>output.toBlob(b=>b?resolve(b):reject(Error('编码失败')),'image/jpeg',.95));
}
export function review(canvas,original,recommended,article){
 const preview=article.querySelector('img'),download=article.querySelector('a'),share=article.querySelector('#share');
 const choices=article.querySelector('.tones'),status=article.querySelector('small');
 let current=0,disposed=false,url=null;
 function install(blob,style){
  const name='FrameMate-'+Date.now()+'-'+tones[style]+'.jpg';
  const file=new File([blob],name,{type:'image/jpeg'});
  const previous=url;
  url=URL.createObjectURL(blob);
  preview.src=download.href=url;download.download=name;
  if(previous)URL.revokeObjectURL(previous);
  current=style;
  [...choices.children].forEach((b,i)=>b.setAttribute('aria-pressed',String(style===i)));
  share.hidden=true;
  try{share.hidden=typeof navigator.share!=='function'||!navigator.canShare?.({files:[file]})}
  catch{ /* A restricted sharing API must not disable preview or download. */ }
  share.onclick=async()=>{
   if(disposed||share.hidden||share.disabled)return;
   share.disabled=true;
   for(const item of choices.children)item.disabled=true;
   try{await navigator.share({files:[file]})}
   catch(e){if(!disposed&&e?.name!=='AbortError')status.textContent='分享未完成，请长按图片保存。'}
   finally{
    if(!disposed){
     share.disabled=false;
     for(const item of choices.children)item.disabled=false;
    }
   }
  };
  status.textContent='当前为'+tones[current]+'。长按图片或使用下方按钮保存。';
 }
 choices.innerHTML=tones.map((tone,i)=>'<button data-tone="'+i+'">'+tone+(i===recommended?'<span>推荐</span>':'')+'</button>').join('');
 choices.onclick=async e=>{
  const b=e.target.closest('button');
  if(!b||disposed||b.disabled)return;
  const style=Number(b.dataset.tone);
  if(style===current)return;
  for(const item of choices.children)item.disabled=true;
  share.disabled=true;download.removeAttribute('href');
  status.textContent='正在生成预览…';
  const former=url;
  try{
   const blob=style?await encode(canvas,style):original;
   if(!disposed)install(blob,style);
  }catch{
   download.href=former;
   status.textContent='生成失败，已保留'+tones[current]+'。';
  }finally{
   share.disabled=false;
   for(const item of choices.children)item.disabled=false;
  }
 };
 install(original,0);
 return ()=>{
  disposed=true;
  share.onclick=null;choices.onclick=null;
  if(url)URL.revokeObjectURL(url);
  canvas.width=canvas.height=0;
 };
}
