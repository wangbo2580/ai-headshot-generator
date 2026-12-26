// Browser-only inference. Models and both SIMD builds are staged by portrait-assets.mjs.
export type Settings = {style:string; background:string; attire:string; position:number; zoom:number};
export const defaults:Settings = {style:'studio',background:'light',attire:'keep',position:0,zoom:100};
export type Stroke = {keep:boolean; points:[number,number][]; size:number};
const root='/portrait';
async function init(report:(percent:number)=>void) {
  const v = await import('@mediapipe/tasks-vision');
  const files=await v.FilesetResolver.forVisionTasks(root);
  report(6);
  const face=await v.FaceDetector.createFromOptions(files,{baseOptions:{modelAssetPath:root+'/blaze_face_short_range.tflite'},minDetectionConfidence:0.42});
  report(32);
  const pose=await v.PoseLandmarker.createFromOptions(files,{baseOptions:{modelAssetPath:root+'/pose_landmarker_lite.task'}}).catch(e=>{face.close();throw e});
  report(47);
  const segment=await v.ImageSegmenter.createFromOptions(files,{baseOptions:{modelAssetPath:root+'/selfie_multiclass_256x256.tflite'},outputConfidenceMasks:true,outputCategoryMask:false}).catch(e=>{face.close(); pose.close();throw e});
  return {segment,face,pose};
}
let loaded:ReturnType<typeof init>|undefined;
export async function prepare(report:(percent:number)=>void){
  loaded??=init(report).catch(e=>{loaded=undefined;throw e});
  const models=await loaded;
  report(70);
  return models;
}
function canvas(w:number,h:number){
  const c=document.createElement('canvas'); c.width=w; c.height=h;
  return c.getContext('2d',{willReadFrequently:true})!;
}
const clamp=(v:number,lo=0,hi=1)=>Math.min(hi,Math.max(lo,v));
export function analyse(models:Awaited<ReturnType<typeof init>>, bitmap:ImageBitmap){
  // Bound mask memory independently from the full resolution source.
  const scale=Math.min(1,960/Math.max(bitmap.width,bitmap.height));
  const w=Math.max(1,Math.round(bitmap.width*scale)),h=Math.max(1,Math.round(bitmap.height*scale));
  const ctx=canvas(w,h);ctx.drawImage(bitmap,0,0,w,h);
  const faces=models.face.detect(ctx.canvas).detections;
  const box=faces.sort((a,b)=>(b.boundingBox?.width||0)-(a.boundingBox?.width||0))[0]?.boundingBox;
  const joints=models.pose.detect(ctx.canvas).landmarks[0];
  const shoulders=joints && Math.min(joints[11].visibility,joints[12].visibility)>.4;
  const span=shoulders?Math.abs(joints[11].x-joints[12].x)*w:0;
  const head=box?box.height:span*.51;
  const cx=box?box.originX+box.width/2:shoulders?joints[0].x*w:w/2;
  const cy=box?box.originY+box.height/2:shoulders?joints[0].y*h:h*.4;
  const height=clamp(Math.max(head*2.55,span*1.48),Math.min(w,h)*.3,Math.min(w*1.25,h));
  const res=models.segment.segment(ctx.canvas);
  const mask=canvas(w,h);
  let count=0;
  try{
    const bg=res.confidenceMasks![0].getAsFloat32Array(), clothing=res.confidenceMasks![4].getAsFloat32Array();
    const pixels=mask.createImageData(w,h);
    for(let p=0;p<w*h;p++){
      const a=clamp((.88-bg[p])/.76);
      count+=a;
      pixels.data[p*4]=255*a*a*(3-2*a);
      pixels.data[p*4+1]=255*clothing[p];
      pixels.data[p*4+3]=255;
    }
    mask.putImageData(pixels,0,0);
  }finally{res.close()}
  return {bitmap, mask:mask.canvas, cx,cy,height:head?height:Math.min(w*1.25,h), uncertain:faces.length!==1, empty:count<w*h*.015};
}
export type Portrait=ReturnType<typeof analyse>;
export function render(photo:Portrait,s:Settings,strokes:Stroke[],after:HTMLCanvasElement,before:HTMLCanvasElement){
  const {mask,bitmap}=photo;
  const W=768,H=960,w=mask.width,h=mask.height;
  const ch=Math.min(h,w*1.25,photo.height*100/s.zoom),cw=ch*.8;
  const x=clamp(photo.cx-cw/2,0,w-cw),y=clamp(photo.cy-ch*(.4+s.position/100),0,h-ch);
  after.width=before.width=W;after.height=before.height=H;
  const orig=before.getContext('2d',{willReadFrequently:true})!;
  orig.drawImage(bitmap,x*bitmap.width/w,y*bitmap.height/h,cw*bitmap.width/w,ch*bitmap.height/h,0,0,W,H);
  const map=canvas(W,H);
  map.drawImage(mask,x,y,cw,ch,0,0,W,H);
  const m=map.getImageData(0,0,W,H).data;
  // Store retouches relative to the source image so framing changes keep them in place.
  if(strokes.length){
    map.clearRect(0,0,W,H);map.lineCap='round';map.lineJoin='round';
    for(const stroke of strokes){
      map.lineWidth=stroke.size*W/cw;map.strokeStyle=stroke.keep?'white':'black';map.beginPath();
      for(const [i,[u,v]] of stroke.points.entries()){
        const px=(u-x)*W/cw,py=(v-y)*H/ch;
        if(i===0)map.moveTo(px-.01,py);
        map.lineTo(px,py);
      }
      if(stroke.points.length===1){
        const [u,v]=stroke.points[0];
        map.beginPath();map.arc((u-x)*W/cw,(v-y)*H/ch,map.lineWidth/2,0,Math.PI*2);
        map.fillStyle=map.strokeStyle;map.fill();
      }else map.stroke();
    }
    const edits=map.getImageData(0,0,W,H).data;
    for(let i=0;i<m.length;i+=4)m[i]+=(edits[i]-m[i])*edits[i+3]/255;
  }
  const pixels=orig.getImageData(0,0,W,H),d=pixels.data;
  for(let i=0;i<d.length;i+=4){
    const u=(i/4%W)/W,v=i/(4*W*H);
    const grey=s.background==='dark'?52:s.background==='gradient'?219-74*v-20*u:224;
    const lum=.2126*d[i]+.7152*d[i+1]+.0722*d[i+2];
    const a=m[i]/255*d[i+3]/255;
    const cloth=s.attire==='keep'?0:clamp((m[i+1]-15)/210);
    const tone=s.attire==='dark'?21+.32*lum:126+.47*lum;
    const light=s.style==='editorial'?1.24-.5*u:1.07-.06*v;
    for(let j=0;j<3;j++){
      const color=s.style==='mono'?lum:d[i+j];
      const lit=(((color*(1-cloth)+tone*cloth)-110)*1.06+115)*light;
      d[i+j]=lit*a+(grey+(s.style==='mono'?0:j*2))*(1-a);
    }
    d[i+3]=255;
  }
  after.getContext('2d')!.putImageData(pixels,0,0);
  return {x,y,cw,ch};
}
export async function png(c:HTMLCanvasElement){
  const file=await new Promise<Blob|null>(resolve=>c.toBlob(resolve,'image/png'));
  if(!file?.size)throw Error('png');
  return file;
}
