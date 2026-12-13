// Head, spine and shoulders occupy the first quarter of a standing person.
// Coordinates are percentage points of standing height. Keep the feet on y=100.
const head='M-3.1 14 C-3 12 -6 11 -6.1 6.9 C-6.3 2.6 -4.3 .3 -.5 .3 Q5.9 .1 5.9 6.8 C5.8 10.2 4.2 11.7 2.9 13 L3.3 15.8 L9 18 Q12.2 19 12.4 22.4';
const torso='M-3.1 14 L-3.3 16 L-9.1 18 Q-12.2 19 -12.5 22.4 M-9.8 22 C-9.5 30 -7.1 33 -7.9 39 C-8.5 43 -11.4 46 -10.5 54 M9.9 22 C9.6 30 6.8 34 7.6 39 C8.1 43 10.6 46 10.1 54';
const legs=[
 'M-10.5 54 Q-10 62 -7 72 C-7.4 79 -5 85 -4.8 94 L-7.8 98 Q-8.2 99.8 -1.5 99 L-1.1 94 Q1 80 -.6 72 L.2 54 Q3 62 7.3 71 Q9 84 14 94 L14.4 99 L21 99 Q21.6 98 17.4 94 C16.4 86 16.3 79 13.2 70 L10.1 54',
 'M-10.5 54 Q-10.1 63 -9 72 C-9.5 79 -7.2 86 -7.9 94 L-12.8 98 Q-13 100 -5.1 99 L-4.6 95 Q-2 80 -3 72 L-.6 54 L4.1 72 Q5.7 83 6.3 94 L6.2 99 L13.6 99 Q14 98 9.8 94 C10.1 85 11.7 77 9.7 71 Q10 63 10.1 54',
 'M-10.5 54 Q-10.3 63 -7 71 C-8.5 78 -6.5 85 -6 94 L-10 98 Q-10 100 -2.6 99 L-2 94 C-.6 86 -.2 79 -1.4 72 L-.4 54 Q2 65 3 72 Q.4 81 -2.8 91 L-2.4 96 L3 98 Q4.2 97 1.1 93 C4.7 87 9.1 79 9 72 Q10 63 10.1 54'
];
const down='M12.3 21.7 Q14 27 14.8 36 C16 40 15.1 45 15.6 49 L16.4 54.8 Q16 57 14.4 55.8 L12.9 52 Q13 49 12.4 46 C11.6 43 11.3 39 11.5 36 L9.8 25';
const bent='M12 20 Q16 24 20 32 Q21 34 18.7 35.2 L11.7 41 Q7 43.5 6.2 41.8 L10 38.7 Q13.5 34 16.2 33 L10 26';
const lift='M10.6 19 Q16 21 21 20.7 L24.7 10.6 L24.5 6 Q24.6 2.8 26.6 3.2 Q28 4 27.5 10 L25.4 22 Q25 25 22 25.4 L10 24.7';
const ear='M11.4 19.2 L17 21 C15 18.3 12.8 15.3 10.6 13 L8.9 9.8 Q7.4 7 8.8 6.1 Q10.1 6 12.8 11 Q20 18 23.4 23 Q24.8 25.7 21.4 26 L9.8 24';
const together='M12.3 21 Q14.4 27 14.2 35.6 Q14.4 38 11 40 L4 45 Q0 46.7 -.4 44.7 L3.1 42.5 Q6 38.9 10.2 35.8 L9.7 24';
const arms={
 relaxed:[down,down],wave:[down,lift],handNearHead:[down,ear],
 hip:[down,bent],bothUp:[lift,lift],handsTogether:[together,together]
};
function limb(d,mirror){
 return '<g transform="scale('+(mirror?-1:1)+' 1)"><path d="'+d+'" stroke-width="1.5" stroke="#161912a6" fill="#ffe58028"/><path d="'+d+'" stroke-width=".78" stroke="#ffedaa"/></g>';
}
export function silhouette(target,step=0){
 const {centerX:x,feetY:y,height:h,arms:pose}=target;
 const [left,right]=arms[pose]||arms.relaxed;
 const figure=head+' '+torso+' '+legs[step%3];
 const scale=h*4.8;
 const mirror=target.mirror??(x>.7);
 return `<g transform="translate(${360*x} ${480*(y-h)}) scale(${mirror?-scale:scale} ${scale})" stroke-linecap="round" stroke-linejoin="round" fill="none">
 <path d="${figure}" stroke="#1c1711ba" stroke-width="1.5"/>
 <path d="${figure}" stroke="#ffedaa" stroke-width=".78"/>
 ${limb(left,true)}${limb(right,false)}
 <path d="M-7.7 39 Q0 40.4 7.6 39" stroke="#ffedaaae" stroke-width=".55" stroke-dasharray="1.4 1.4"/>
 </g>`;
}
export function armFeatures(points,face,h,valid){
 const wrist=[15,16].map(i=>points[i]);
 const hip=[23,24].map(i=>points[i]);
 const raised=wrist.filter(p=>valid(p)&&p.y<face.y+.035*h&&Math.abs(p.x-face.x)*.75>.155*h);
 const visible=wrist.every(valid);
 const bothUp=raised.length===2&&(raised[0].x-face.x)*(raised[1].x-face.x)<0;
 const mid=(hip[0].y+hip[1].y)*.5;
 const together=visible&&Math.hypot((wrist[0].x-wrist[1].x)*.75,wrist[0].y-wrist[1].y)<.13*h&&
  wrist.every(p=>Math.abs(p.y-mid)<.16*h&&Math.abs(p.x-(hip[0].x+hip[1].x)*.5)*.75<.14*h);
 const onHip=wrist.some((p,i)=>{
  const elbow=points[13+i];
  return valid(p)&&valid(elbow)&&Math.hypot((p.x-hip[i].x)*.75,p.y-hip[i].y)<.145*h&&
   Math.abs(elbow.x-hip[i].x)*.75>.073*h&&elbow.y<p.y;
 });
 return {bothUp,together,onHip,elbowVisible:[0,1].some(i=>valid(points[13+i])&&valid(wrist[i]))};
}
