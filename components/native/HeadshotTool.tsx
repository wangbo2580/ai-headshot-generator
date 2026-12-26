"use client";
import { useLayoutEffect, useRef, useState, type PointerEvent } from 'react';
import { Dropzone, Fields, Field, ToolFrame, PrimaryAction } from '@/components/Layout';
import { formatMessage, type UiStrings } from '@/lib/ui-strings';
import { gradePhoto } from '@/lib/headshot-engine';
import { analyse, defaults, png, prepare, render, type Stroke, type Settings, type Portrait } from '@/lib/portrait';

type Photo={name:string; url:string; bitmap:ImageBitmap; warning:string; portrait?:Portrait; strokes:Stroke[]};
const pause=()=>new Promise(resolve=>setTimeout(resolve,25));
function release(p:Photo){p.bitmap.close(); URL.revokeObjectURL(p.url)}
export default function HeadshotTool({ui:t}:{ui:UiStrings}){
 const [photos,setPhotos]=useState<Photo[]>([]),[index,select]=useState(0),[options,setOptions]=useState(defaults);
 const [sample,setSample]=useState(false),[drag,setDrag]=useState(false),[reading,setReading]=useState(false);
 const [running,setRunning]=useState(false),[percent,setPercent]=useState(0),[count,setCount]=useState(0);
 const [error,setError]=useState(''),[issue,setIssue]=useState(''),[saveError,setSaveError]=useState('');
 const [saving,setSaving]=useState(false),[compare,setCompare]=useState(100),[brush,setBrush]=useState('keep'),[painting,setPainting]=useState(false);
 const chooser=useRef<HTMLInputElement>(null),job=useRef(0),original=useRef<HTMLCanvasElement>(null),output=useRef<HTMLCanvasElement>(null);
 const frame=useRef<ReturnType<typeof render>|null>(null),drawing=useRef<Stroke|null>(null);
 const photo=photos[index],portrait=photo?.portrait,busy=running||reading;
 const choices={style:{studio:t.studio,editorial:t.editorial,mono:t.mono},background:{light:t.light,dark:t.dark,gradient:t.gradient},attire:{keep:t.keep,dark:t.darkCloth,light:t.lightCloth}};
 function redraw(){if(portrait&&original.current&&output.current)frame.current=render(portrait,options,photo.strokes,output.current,original.current)}
 useLayoutEffect(()=>{try{redraw()}catch{setError(t.errorRender)}},[portrait,options]);
 useLayoutEffect(()=>{
  if(!portrait || !output.current) return;
  const proof=output.current.closest('.hs-proof');
  if(proof && proof.getBoundingClientRect().bottom>window.innerHeight) proof.scrollIntoView({block:'nearest'});
 },[portrait]);
 function reset(){job.current++;photos.forEach(release);setPhotos([]);select(0);setPainting(false);setSample(false);setOptions(defaults);setCompare(100);setError('');setIssue('');setSaveError('')}
 async function add(files:File[],demo=false){
  if(busy||!files.length)return;
  setReading(true);setIssue('');setError('');const next:Photo[]=[];const problems:string[]=[];
  for(const file of files){
   try{
    if(!/^image\/(png|jpeg|webp)$/.test(file.type))throw Error();
    const bitmap=await createImageBitmap(file);const reason=gradePhoto(bitmap,file.name).reason;
    const warning=reason?formatMessage(t.warning,{issue:reason==='dark'?t.darkPhoto:reason==='small'?t.small:reason==='bright'?t.bright:t.blurry}):'';
    next.push({name:file.name,bitmap,url:URL.createObjectURL(file),warning,strokes:[]});
   }catch{problems.push(formatMessage(t.errorBadFile,{name:file.name}))}
  }
  if(next.length){
   if(sample)photos.forEach(release);
   const old=sample?[]:photos;
   setSample(demo);setPhotos([...old,...next]);select(old.length);setPainting(false);setCompare(100);
   void prepare(setPercent).catch(()=>setPercent(0));
  }
  setIssue(problems.join(' '));setReading(false);
  if(demo&&next.length)await run(next);
 }
 async function example(){
  setReading(true);
  try{const r=await fetch('/sample.jpg');if(!r.ok)throw Error();await add([new File([await r.blob()],'sample.jpg',{type:'image/jpeg'})],true)}
  catch{setIssue(t.errorSample)}finally{setReading(false)}
 }
 async function run(list=photos){
  if(running){job.current++;setRunning(false);return}
  if(reading)return;
  if(!list.length){chooser.current?.focus();chooser.current?.click();return}
  const id=++job.current;setRunning(true);setCount(0);setError('');setSaveError('');setCompare(100);
  let loaded=false;
  try{
   const models=await prepare(setPercent);loaded=true;
   for(let i=0;i<list.length;i++){
    await pause();if(id!==job.current)return;
    const p=list[i];p.portrait??=analyse(models,p.bitmap);
    setPhotos([...list]);if(!i)select(0);setCount(i+1);
   }
  }catch{if(id===job.current)setError(loaded?t.errorRender:t.errorModel)}
  finally{if(id===job.current)setRunning(false)}
 }
 async function download(){
  if(!output.current||saving)return;
  setSaving(true);setSaveError('');
  try{const blob=await png(output.current);const link=document.createElement('a');link.href=URL.createObjectURL(blob);link.download=`headshot-${index+1}.png`;link.click();setTimeout(()=>URL.revokeObjectURL(link.href),30000)}
  catch{setSaveError(t.errorExport)}finally{setSaving(false)}
 }
 function paint(e:PointerEvent<HTMLCanvasElement>,start=false){
  const f=frame.current;if(!painting||!f||!photo||(!start&&!drawing.current))return;
  const rect=e.currentTarget.getBoundingClientRect();
  if(start){e.currentTarget.setPointerCapture(e.pointerId);drawing.current={points:[],keep:brush==='keep',size:f.cw*.055};photo.strokes.push(drawing.current)}
  drawing.current!.points.push([f.x+(e.clientX-rect.left)*f.cw/rect.width,f.y+(e.clientY-rect.top)*f.ch/rect.height]);redraw();
  if(start)setPhotos([...photos]);
 }
 function range(key:'zoom'|'position'|'compare',min:number,max:number){
  const value=key==='compare'?compare:options[key];
  return <Field label={t[key]} htmlFor={key} value={`${value}%`}><input type="range" id={key} name={key} min={min} max={max} value={value} onChange={e=>key==='compare'?setCompare(+e.target.value):setOptions({...options,[key]:+e.target.value})}/></Field>
 }
 const state=running?'working':error||(!photos.length&&issue)?'error':portrait?'result':'idle';
 const progress=Math.round(percent+30*count/Math.max(1,photos.length));
 const input=<div className="hs-stack">
  <div className="hs-pick" onDragOver={e=>{e.preventDefault();setDrag(true)}} onDragLeave={()=>setDrag(false)} onDrop={e=>{e.preventDefault();setDrag(false);void add(Array.from(e.dataTransfer.files))}}>
   <Dropzone over={drag} className={photo?'hs-filled':''} choose={reading?t.checking:photo&&!sample?t.add:t.uploadChoose} file={<input ref={chooser} type="file" id="photos" name="photos" data-primary-upload multiple accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={e=>{void add(Array.from(e.target.files||[]));e.target.value=''}}/>}>
    {!photo?<div className="hs-drop-inner"><svg width="38" height="38" viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M5 20v7h22v-7M16 21V4M9 11l7-7 7 7"/></svg><strong>{drag?t.uploadOver:t.uploadLabel}</strong><small>{t.uploadHint}</small></div>:<div className="hs-thumbs">{photos.map((p,i)=><div key={p.url}><button type="button" aria-pressed={i===index} onClick={()=>{select(i);setCompare(100);setSaveError('')}}><img src={p.url} alt={p.name} width="64" height="64"/></button><button type="button" className="hs-remove" aria-label={formatMessage(t.removePhoto,{name:p.name})} disabled={busy} onClick={()=>{if(photos.length===1)return reset();release(p);setPhotos(photos.filter(x=>x!==p));select(0)}}>×</button></div>)}</div>}
   </Dropzone>
  </div>
  {issue&&<p role="alert">{issue}</p>}{photo?.warning&&<p>{photo.warning}</p>}
  <Fields columns={portrait?1 as never:3}>{(Object.keys(choices) as (keyof typeof choices)[]).map(key=><Field key={key} label={t[key]} htmlFor={key}><select id={key} name={key} value={options[key]} onChange={e=>setOptions({...options,[key]:e.target.value})}>{Object.entries(choices[key]).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></Field>)}</Fields>
  <div className="hs-run"><PrimaryAction aria-disabled={!photo||reading} onClick={()=>void run()} data-tool-primary>{running?t.cancel:reading?t.checking:photo?t.generateReady:t.generateWaiting}</PrimaryAction></div>
  {running&&<div className="hs-wait" role="status"><strong>{percent<70?t.loading:t.making}</strong> {percent<70?`${percent}%`:`${count} / ${photos.length}`}<progress aria-label={t.making} role="progressbar" aria-valuenow={progress} max="100" value={progress}/></div>}
  {error&&<p role="alert">{error}</p>}
  <details className="ss-tool-more"><summary>{t.more}</summary><div className="hs-stack">{range('zoom',70,220)}{range('position',-35,35)}</div></details>
  {photo&&<button className="hs-link" disabled={busy} onClick={reset}>{t.resetLabel}</button>}
 </div>;
 const result=portrait?<div className="hs-proof" data-tool-output>
  <div role="status">{sample?t.example:t.ready} — {choices.style[options.style as keyof typeof choices.style]}</div>
  <div className="hs-portrait" data-paint={painting}><canvas ref={original} aria-label={t.before}/><canvas ref={output} aria-label={t.after} style={{clipPath:`inset(0 ${100-compare}% 0 0)`}} onPointerDown={e=>paint(e,true)} onPointerMove={e=>paint(e)} onLostPointerCapture={()=>drawing.current=null}/></div>
  {range('compare',0,100)}
  <button type="button" className="ss-primary hs-save" aria-busy={saving} onClick={download}>{saving?t.exporting:t.download}</button>
  {saveError&&<p role="alert">{saveError}</p>}
  {(portrait.empty||portrait.uncertain)&&<p>{portrait.empty?t.emptyMask:t.uncertain}</p>}
  <details onToggle={e=>{setPainting(e.currentTarget.open);if(e.currentTarget.open){setCompare(100);e.currentTarget.closest('.hs-proof')?.scrollIntoView({block:'center',behavior:'instant'})}}}><summary>{t.edit}</summary><p>{t.tip}</p><Field label={t.brush} htmlFor="brush"><select id="brush" name="brush" value={brush} onChange={e=>setBrush(e.target.value)}><option value="keep">{t.restore}</option><option value="remove">{t.erase}</option></select></Field><button className="hs-link" disabled={!photo.strokes.length} onClick={()=>{photo.strokes.pop();redraw();setPhotos([...photos])}}>{t.undo}</button></details>
 </div>:null;
 return <div className="hs-tool-surface" data-capability="headshot-generator" data-operation="check-render-headshots" data-state={state} data-error={error?'render':issue?'file':undefined} data-shipsite-sample={sample?'':undefined}>
  <ToolFrame label={t.toolLabel} state={state} input={input} result={result}/>
  {!photo&&<div className="hs-example" data-shipsite-sample><img src="/sample.jpg" alt={t.sampleAlt} width="84" height="105"/><img src="/sample-result.png" alt={t.sampleResult} width="84" height="105"/><button className="ss-secondary" disabled={reading} onClick={example}>{t.sample}</button></div>}
 </div>;
}
